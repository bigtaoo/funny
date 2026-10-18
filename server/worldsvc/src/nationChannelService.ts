// Nation/world public-channel service (B7, §6.4 social channels).
// All players within the same world can post; messages are fanned out to online gateway members via
// Redis pub/sub. Without Redis the service degrades to O(n) HTTP push. Offline members fetch
// history via REST (TTL 30 days).
import { randomBytes } from 'node:crypto';
import { FAMILY_MSG_BODY_MAX, SlgError, censorChat, UNRESOLVED_SENDER_NAME, type ChatRegion, type WordlistCache } from '@nw/shared';
import type { WorldCollections, NationMessageDoc } from './db';
import type { WorldGatewayClient } from './gatewayClient';
import type { WorldCommercialClient } from './commercialClient';
import { nullWorldSocialsvcClient, type WorldSocialsvcClient } from './socialsvcClient';
import type { WorldMetaClient } from './metaClient';
import { nullWorldMetaClient } from './metaClient';

const WORLD_CHAT_COST = 50;

export interface NationMessageView {
  id: string;
  senderId: string;
  senderName: string;
  /** 9-digit public id (display-only); empty if unknown (meta unavailable or message predates this field). */
  senderPublicId: string;
  /** Sender's equipped title (称号), if any. */
  title?: string;
  /** Sender's sect name (宗门), if any. */
  sectName?: string;
  /** Sender's family name (家族), if any. */
  familyName?: string;
  body: string;
  ts: number;
}

interface Deps {
  cols: WorldCollections;
  gateway: WorldGatewayClient; // 2026-08-19: was the concrete HttpWorldGatewayClient, but only `broadcast` is used — the interface is the honest dependency (and what every test fake supplies).
  commercial: WorldCommercialClient;
  now: () => number;
  /** socialsvc client (push delegation, SOCIAL_SVC_DESIGN §5); omit to degrade to direct gateway push. */
  socialsvc?: WorldSocialsvcClient;
  /** meta client for publicId resolution in chat messages; omit to leave fromPublicId empty. */
  meta?: WorldMetaClient;
  /** Content-moderation word list overlay cache (CONTENT_MODERATION_DESIGN.md §3.2); omit = built-in REGION_WORDLISTS only. */
  wordlists?: WordlistCache;
}

let msgSeq = 0;

export class NationChannelService {
  private readonly socialsvc: WorldSocialsvcClient;
  private readonly meta: WorldMetaClient;
  constructor(private readonly deps: Deps) {
    this.socialsvc = deps.socialsvc ?? nullWorldSocialsvcClient;
    this.meta = deps.meta ?? nullWorldMetaClient;
  }

  /**
   * Send a nation/world public-channel message. World chat is a social feature scoped to the
   * player's shard, not an SLG-map feature — posting must not require a playerWorld record (i.e.
   * having actually settled a base in that world); the message is persisted then broadcast to all
   * other online players in the world.
   */
  async sendMessage(
    worldId: string,
    accountId: string,
    _clientSenderName: string,
    body: string,
    clientPlatform?: string,
    region: ChatRegion = 'global',
  ): Promise<NationMessageView> {
    const { cols } = this.deps;

    if (!body || body.length > FAMILY_MSG_BODY_MAX) throw new SlgError('BAD_REQUEST');

    // Resolve publicId + display name + title from meta (source of truth for renames); best-effort,
    // falls back to a neutral placeholder if meta is unavailable or profile not found — never to the
    // client-supplied name, which would bypass the display-name filter (Guideline 1.2).
    // Family + sect name (world chat spans every family/sect, unlike the family/sect-scoped channels
    // where the sender's own family/sect is already known) is independent of the profile fetch — run
    // both in parallel instead of sequentially (comm-audit batch F item 8), and read sectId straight off
    // getMember (no more getFamiliesByIds([mem.familyId]) round trip).
    // Fetched BEFORE the coin charge below (moved up 2026-07-29, CONTENT_MODERATION_DESIGN.md CM7.1):
    // profile.mutedUntil is the mute-enforcement check, and a muted post must be rejected before
    // spending WORLD_CHAT_COST, not after.
    const [profile, mem] = await Promise.all([
      this.meta.available ? this.meta.getProfile(accountId).catch(() => null) : Promise.resolve(null),
      this.socialsvc.available ? this.socialsvc.getMember(accountId).catch(() => null) : Promise.resolve(null),
    ]);
    if (profile?.mutedUntil && profile.mutedUntil > this.deps.now()) throw new SlgError('ACCOUNT_MUTED');

    // CONTENT_MODERATION_DESIGN.md CM5: world/nation chat is ephemeral like DM/family chat —
    // mask on hit, never reject delivery.
    body = censorChat(body, region, this.deps.wordlists).text;

    const ts = this.deps.now();

    // Charge the post BEFORE persisting. This is intentionally unconditional (mirrors every
    // other coin sink in worldsvc, e.g. city.ts speedup/recover): the old `if (commercial.available)`
    // guard let posts through for free whenever worldsvc was started without NW_COMMERCIAL_INTERNAL_URL.
    // If commercial is unconfigured, spend() throws → the message is rejected, never posted free.
    const orderId = `world_chat:${worldId}:${accountId}:${ts}`;
    await this.deps.commercial.spend(accountId, WORLD_CHAT_COST, orderId, clientPlatform);
    const seq = ++msgSeq;
    // 2026-08-03 (worldsvc code review): worldsvc fans out across multiple instances (Redis pub/sub for
    // cross-instance push, per this file's header comment) but `msgSeq` is a per-process in-memory
    // counter — two instances could produce the same (worldId, ts, seq) within the same millisecond,
    // colliding on this _id. A random suffix makes that astronomically unlikely without needing any
    // cross-instance coordination.
    const msgId = `nm:${worldId}:${ts}:${seq}:${randomBytes(4).toString('hex')}`;
    const senderPublicId = profile?.publicId ?? '';
    const resolvedSenderName = profile?.displayName ?? UNRESOLVED_SENDER_NAME;
    const title = profile?.equippedTitle;

    const familyName = mem?.name;
    const sectName = mem?.sectId ? (await cols.sects.findOne({ _id: mem.sectId }))?.name : undefined;

    const msgDoc: NationMessageDoc = {
      _id: msgId,
      worldId,
      senderId: accountId,
      senderName: resolvedSenderName,
      senderPublicId,
      ...(title ? { title } : {}),
      ...(sectName ? { sectName } : {}),
      ...(familyName ? { familyName } : {}),
      body,
      ts: new Date(ts),
    };
    try {
      await cols.nationMessages.insertOne(msgDoc);
    } catch (e) {
      // Coins were already charged above — if the message never actually persists (duplicate key or
      // any other write failure), refund rather than silently charging for a post that never appears.
      await this.deps.commercial.grant(accountId, WORLD_CHAT_COST, `${orderId}:refund`);
      throw e;
    }

    // Push: prefer delegating to socialsvc (push hub, §5); fall back to direct gateway push O(n) when socialsvc is unavailable.
    const payload = { worldId, fromPublicId: senderPublicId, fromName: resolvedSenderName, title, sectName, familyName, body, ts };
    if (this.socialsvc.available) {
      const recipients = await this.worldMemberAccountIds(worldId, accountId);
      void this.socialsvc.push({ kind: 'world', worldId }, 'nation_msg', payload, recipients);
    } else {
      const recipients = await this.worldMemberAccountIds(worldId, accountId);
      void this.deps.gateway.broadcast(recipients, { kind: 'nation_msg', ...payload });
    }

    return { id: msgId, senderId: accountId, senderName: resolvedSenderName, senderPublicId, title, sectName, familyName, body, ts };
  }

  /**
   * Fetch nation/world public-channel history (reverse-chronological pagination; before is an ms
   * epoch cursor; limit ≤ 50). Read access must not require a playerWorld record — a player who
   * has never settled a base in this world's SLG map can still read/post its social chat.
   */
  async getChannel(
    worldId: string,
    accountId: string,
    before?: number,
    limit = 30,
  ): Promise<NationMessageView[]> {
    const { cols } = this.deps;

    const realLimit = Math.min(Math.max(limit, 1), 50);
    const query: Record<string, unknown> = { worldId };
    if (before != null) query['ts'] = { $lt: new Date(before) };

    const docs = await cols.nationMessages
      .find(query)
      .sort({ ts: -1 })
      .limit(realLimit)
      .toArray();

    return docs.map((d) => ({
      id: d._id,
      senderId: d.senderId,
      senderName: d.senderName,
      senderPublicId: d.senderPublicId ?? '',
      title: d.title,
      sectName: d.sectName,
      familyName: d.familyName,
      body: d.body,
      ts: d.ts.getTime(),
    }));
  }

  /**
   * Staff removal of one reported world/sect chat message (App Store Review Guideline 1.2, reached via
   * /admin/world/moderation/*). Both channels' ids are globally unique (`nm:`/`sm:` + random suffix), so the
   * id alone is enough. Returns whether a message was removed (false = already gone / TTL-expired).
   */
  async deleteMessage(channel: 'world' | 'sect', messageId: string): Promise<boolean> {
    const col = channel === 'world' ? this.deps.cols.nationMessages : this.deps.cols.sectMessages;
    return (await col.deleteOne({ _id: messageId })).deletedCount > 0;
  }

  /** Staff purge of every world/sect chat message one account authored (Guideline 1.2). Idempotent. */
  async purgeAuthor(accountId: string): Promise<{ worldMessages: number; sectMessages: number }> {
    const [w, s] = await Promise.all([
      this.deps.cols.nationMessages.deleteMany({ senderId: accountId }),
      this.deps.cols.sectMessages.deleteMany({ senderId: accountId }),
    ]);
    return { worldMessages: w.deletedCount, sectMessages: s.deletedCount };
  }

  private async worldMemberAccountIds(worldId: string, exclude: string): Promise<string[]> {
    const members = await this.deps.cols.playerWorld
      .find({ worldId })
      .project<{ accountId: string }>({ accountId: 1 })
      .toArray();
    return members.map((m) => m.accountId).filter((id) => id !== exclude);
  }
}

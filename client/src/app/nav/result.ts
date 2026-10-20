// Result screen, replay playback, state-replay share/deep-link, and the online netplay match loop.
// Extracted from createAppCore.
import * as analytics from '../../analytics';
import { createGameEngine, RecordingInputSource, achievementStatDelta } from '../../game';
import type { OwnerId, PlayerStats, Replay, MatchStartInfo } from '../../game';
import { matchStateHash } from '../../net/judgeRunner';
import { MatchMode } from '../../net/proto/transport';
import { stateRecorder } from '../../game/replay/StateRecorder';
import { decodeStateReplay, type EncodedStateReplay } from '../../game/replay/StateReplay';
import { ApiError } from '../../net/ApiClient';
import { t } from '../../i18n';
import { showToastMessage } from '../../net/log';
import { matchBadgeTelemetry } from '../../scenes/ResultScene/badges';
import type { EloResult, ResultRetentionPreview, ResultSceneCallbacks } from '../../scenes/ResultScene';
import { checkinClaimedCount, nextCheckinDay, tomorrowCheckinDay } from '../../game/meta/retention';
import type { ProfileData } from '../../ui/dialogs/ProfilePopup';
import { WorldApiClient } from '../../net/WorldApiClient';
import { allEquippedSkins } from '../../game/meta/skinDefs';
import type { NetGameView } from '../AppViews';
import type { AppCtx, Nav, ResultExtras } from '../appCtx';
import { log, PLAYER_PUBLIC_ID_KEY, inkHintGate } from '../appConstants';

type ResultNav = Pick<Nav, 'goResult' | 'goReplay' | 'goStatePlayer' | 'goGameNet'>;

export function createResultNav(ctx: AppCtx): ResultNav {
  const { api, saveManager, platform, state, views, nav, keepReplay, playerName, featureFlags } = ctx;

  function goReplay(replay: Replay, onExit: () => void = () => nav.goLobby()): void {
    state.inLobby = false;
    // Watching a replay is not gameplay (CRAZYGAMES_LAUNCH §4): every caller arrives from a menu
    // (result / records), which already reported the stop, so no gameplayStart here.
    views.showReplay(replay, {
      onExit() { onExit(); },
      ...(api ? { onShare: () => void doShareReplay({ mode: replay.mode, winner: replay.meta?.winner }) } : {}),
    }, undefined, allEquippedSkins(saveManager.get().equipped));
  }

  /**
   * Share the in-memory state-stream replay (REPLAY_SHARE_DESIGN §4.3). Reads the {@link stateRecorder}
   * single slot → uploads to mint a share code → platform share (Web copy-link / WeChat card).
   * No engine re-run, no server re-evaluation. Requires api (online).
   */
  async function doShareReplay(overrides: { mode?: string; winner?: number } = {}): Promise<void> {
    if (!api) return;
    // Only the sharer's own name is passed: which *side* it belongs on (and the opponent's name, and both
    // sides' skins) comes from the roster the render layer reported — the netplay joiner plays owner 1, so
    // hardcoding the local name onto side 0 used to mislabel half of all shared matches.
    const enc = stateRecorder.build({ ...overrides, localName: playerName() });
    if (!enc) return;
    try {
      const { shareCode } = await api.createStateReplayShare(enc);
      const res = await platform.shareReplay(shareCode, t('share.title'));
      // Confirm the outcome so the button never feels dead (the previous silent success was the bug).
      // native / card: the OS share sheet or WeChat card is its own confirmation → no toast.
      if (res.method === 'clipboard') showToastMessage(t('share.copied'), 'success');
      else if (res.method === 'manual') showToastMessage(t('share.manual'), 'success');
    } catch (e) {
      // Classify share failures by cause so the player gets an actionable message. The two most common
      // reasons: payload too large (this match was too long, still exceeds the limit after compression)
      // / minting rate-limited (too many shares in a short window). All others are treated as network / unknown.
      const code = e instanceof ApiError ? e.code : null;
      const reason =
        code === 'BAD_REQUEST' ? 'too_large' : code === 'RATE_LIMITED' ? 'rate_limited' : 'error';
      log.error('state replay share failed', { reason, err: String(e) });
      const key =
        reason === 'too_large' ? 'share.errTooLarge'
        : reason === 'rate_limited' ? 'share.errRateLimited'
        : 'share.errGeneric';
      showToastMessage(t(key));
    }
  }

  /**
   * Deep-link to the mute state player without login (REPLAY_SHARE_DESIGN §4.1): anonymously fetch
   * the blob by share code → decode → enter StatePlayerScene. On failure (not found / expired /
   * network error) fall back to the login screen (which includes a play-demo entry).
   */
  async function goStatePlayer(shareCode: string): Promise<void> {
    state.inLobby = false;
    if (!api) { nav.goLogin(); return; }
    try {
      const { blob } = await api.getStateReplayShare(shareCode);
      const enc = blob as EncodedStateReplay;
      const replay = decodeStateReplay(enc);
      // A shared replay is playback, not gameplay — no gameplayStart (see goReplay).
      views.showStatePlayer(
        replay,
        {
          onPlayDemo() { nav.goLobby({ offline: !api }); },
          onBackToLogin() { nav.goLogin(); },
        },
        enc,
      );
    } catch (e) {
      log.error('open shared state replay failed', { err: String(e) });
      nav.goLogin();
    }
  }

  function goGameNet(info: MatchStartInfo): void {
    const session = state.netSession;
    if (!session) { nav.goLobby(); return; }
    state.inLobby = false;
    platform.onGameplayStart();
    const isRankedMode = info.mode === MatchMode.RANKED;
    analytics.track('pvp_match_start', { mode: isRankedMode ? 'ranked' : 'friendly' });
    analytics.track('game_start', { mode: isRankedMode ? 'pvp_ranked' : 'pvp_friendly' });
    const netGameStartTs = Date.now();

    const localOwner = info.localSide as OwnerId;

    const localPvp = saveManager.get().pvp;
    const oppProfile: ProfileData = {
      name: info.opponentName,
      publicId: info.opponentPublicId,
      ...(info.opponentTitle ? { equippedTitle: info.opponentTitle } : {}),
      ...(info.opponentAvatarId ? { avatarId: info.opponentAvatarId } : {}),
    };
    const localProfile: ProfileData = {
      name: playerName(),
      publicId: platform.storage.getItem(PLAYER_PUBLIC_ID_KEY) ?? '',
      rankKey: localPvp.rank,
      elo: localPvp.elo,
      isSelf: true,
    };
    // Cheap/stateless (just wraps platform.storage) — the in-battle profile popup fetches
    // rank/ELO/family/sect straight from socialsvc by publicId, same as the social surfaces.
    const worldApi = api ? new WorldApiClient(platform.storage) : null;
    const profiles = {
      opponent: oppProfile,
      local: localProfile,
      ...(worldApi ? { getProfileExtra: (publicId: string) => worldApi.getProfileExtra(publicId) } : {}),
    };

    const recorder = new RecordingInputSource(session.input);
    const engine = createGameEngine(
      {
        seed: info.seed,
        players: [{ id: 0 }, { id: 1 }],
        mode: 'netplay',
        ...(info.decks ? { decks: { top: info.decks.top, bottom: info.decks.bottom } } : {}),
      },
      recorder,
    );
    // Owner-indexed display names for the replay player (bottom = owner 0, top = owner 1).
    const replayPlayers = {
      bottom: localOwner === 0 ? playerName() : info.opponentName,
      top:    localOwner === 0 ? info.opponentName : playerName(),
    };
    const buildNetReplay = (winner: OwnerId | null): Replay =>
      recorder.snapshot({
        seed: info.seed,
        mode: 'netplay',
        ...(info.decks ? { decks: { top: info.decks.top, bottom: info.decks.bottom } } : {}),
        meta: { recordedAt: Date.now(), winner: winner ?? -1, players: replayPlayers },
      });

    const isRanked = isRankedMode;
    let netResultShown = false;
    let lastElo: EloResult | undefined;
    let pending: { winner: OwnerId | null; stats: [PlayerStats, PlayerStats]; replay?: Replay } | null = null;
    let eloWaitTimer: ReturnType<typeof setTimeout> | null = null;
    const finishNet = (
      winner: OwnerId | null,
      stats: [PlayerStats, PlayerStats],
      elo?: EloResult,
      replay?: Replay,
    ): void => {
      if (netResultShown) return;
      netResultShown = true;
      if (eloWaitTimer) { clearTimeout(eloWaitTimer); eloWaitTimer = null; }
      // GameScene is about to be torn down for ResultScene (goResult below) — for a friendly
      // (non-ranked) match neither onPlayAgain nor onReturnToLobby is set, so session.close()
      // never runs and these handlers (closures over this now-finishing `view`) would otherwise
      // sit bound until some later scene overwrites them wholesale. Clear them now so a late/
      // duplicate net event in that window is simply dropped rather than reaching `view` (2026-08-03,
      // paired with GameScene's own destroyed-guard on applyNetState/applyPeerDc/applyMatchOver).
      session.handlers = {};
      // The friend room is over with its match (the platform's room presence, e.g. CrazyGames).
      platform.rooms?.left();
      if (isRanked) void saveManager.refresh();
      // Ranked: "play again" re-enters the ranked queue (fresh session), and a
      // secondary "back to lobby" gives an explicit exit. Friendly/AI keep the
      // default (play again == back to lobby), so no extra lobby button there.
      const onPlayAgain = isRanked
        ? () => { session.close(); state.netSession = null; nav.goRoom({ autoRanked: true }); }
        : undefined;
      const onReturnToLobby = isRanked
        ? () => { session.close(); state.netSession = null; nav.goLobby({ fade: true }); } // exiting a match
        : undefined;
      void nav.goResult(
        winner, stats, localOwner, keepReplay(replay), elo, profiles,
        undefined, onPlayAgain, undefined, onReturnToLobby,
      );
    };

    const view: NetGameView = views.showGameNet(localOwner, {
      onGameEnd(winner: OwnerId | null, stats: [PlayerStats, PlayerStats]) {
        // S9-6: attach local-side per-match achievement counters (kill.*/cast.*). Meta accumulates only in ranked + L1 verification; friendly matches are ignored.
        session.reportResult(matchStateHash(winner, stats), winner ?? 0, achievementStatDelta(stats[localOwner]));
        const replay = buildNetReplay(winner);
        const result = winner === null ? 'draw' : winner === localOwner ? 'win' : 'loss';
        analytics.track('game_end', {
          mode: isRanked ? 'pvp_ranked' : 'pvp_friendly',
          result,
          duration_sec: Math.round((Date.now() - netGameStartTs) / 1000),
        });
        // Post-match badge/title distribution (ANALYTICS_DESIGN §5.8) — same computeBadges the
        // ResultScene renders, so what we log is exactly what the player sees on the result screen.
        analytics.track('match_badges', { mode: isRanked ? 'pvp_ranked' : 'pvp_friendly', result, ...matchBadgeTelemetry(stats[localOwner], result) });
        if (isRanked) {
          pending = { winner, stats, replay };
          // gameserver awaits meta's report() before sending match_over, and that internal
          // call itself allows up to 10s (metaReport.ts AbortSignal.timeout(10_000)) — this
          // fallback must exceed that worst case or the ELO line silently disappears on any
          // report call that's merely slow, not actually failed.
          eloWaitTimer = setTimeout(() => finishNet(winner, stats, lastElo, replay), 12000);
        } else {
          finishNet(winner, stats, undefined, replay);
        }
      },
      onNetMatchOver(winner: OwnerId | null, stats: [PlayerStats, PlayerStats]) {
        finishNet(winner, stats, lastElo, buildNetReplay(winner));
      },
      onExitToLobby() {
        analytics.track('game_end', { mode: isRanked ? 'pvp_ranked' : 'pvp_friendly', result: 'abandon', duration_sec: Math.round((Date.now() - netGameStartTs) / 1000) });
        platform.rooms?.left();
        session.close(); nav.goLobby({ fade: true }); // exiting a match — one of the transitions that cross-fade
      },
    }, { engine, net: true, profiles, equippedSkins: allEquippedSkins(saveManager.get().equipped), opponentSkins: info.opponentSkins, inkHint: inkHintGate(saveManager) });

    session.handlers = {
      onMatchStart: (i) => goGameNet(i),
      onNetState:   (s) => view.applyNetState(s),
      onPeerDc:     (p) => view.applyPeerDc(p),
      onMatchOver:  (m) => {
        lastElo = m.elo
          ? { delta: m.elo.delta, after: m.elo.after, rankAfter: m.elo.rankAfter, protectedGame: m.elo.protectedGame, protectedTotal: m.elo.protectedTotal, protectedKind: m.elo.protectedKind }
          : undefined;
        view.applyMatchOver(m);
        if (pending) finishNet(pending.winner, pending.stats, lastElo, pending.replay);
      },
    };
  }

  /**
   * Whether the result screen should even try fetching a retention preview, and which check-in
   * slot it would be — split out of {@link getRetentionPreview} as a plain sync function so the
   * overwhelmingly common "no" case (offline, a loss, or the streak already started) costs
   * `goResult` zero extra microtask ticks: an `await` on an async function's early return is
   * still an `await`, and campaign-real-layer-interlude-nav.test.ts's un-awaited continuation
   * after `driveToEnd()` turned out to be timed against exactly that many ticks (2026-09-23).
   */
  function retentionPreviewDay(winner: OwnerId | null, localOwner: OwnerId): number | null {
    if (!api || winner !== localOwner) return null;
    if (featureFlags?.isOn('disable_retention_preview')) return null;
    const now = Date.now();
    const claimed = checkinClaimedCount(saveManager.get(), now);
    // The first session's own claim (the reward loop's daily card) turns the hook into tomorrow's
    // slot — the D1 reason to return (ONBOARDING_DESIGN §15.6). Later in the streak it stays quiet.
    if (claimed === 1) return tomorrowCheckinDay(saveManager.get(), now);
    if (claimed > 0) return null;
    return nextCheckinDay(saveManager.get(), now);
  }

  /**
   * "Come back tomorrow" check-in hook for the result screen (RETENTION_LAUNCH_PLAN.md §3.3).
   * Deliberately narrow: only on a win, and only while the account hasn't started its check-in
   * streak yet this month — a simple, robust proxy for "still early" that doesn't need to chase
   * down every path that could count as a literal "first win" (tutorial graduation never reaches
   * this screen at all — see ONBOARDING_DESIGN.md §9 item 4). Best-effort: any failure (offline,
   * request error) just means no hint, never blocks the result screen itself. Returns `undefined`
   * synchronously (no promise, no extra `await` in `goResult`) whenever {@link retentionPreviewDay}
   * says there is nothing to fetch — see that function's doc for why that distinction matters.
   */
  function getRetentionPreview(winner: OwnerId | null, localOwner: OwnerId): Promise<ResultRetentionPreview | undefined> | undefined {
    const day = retentionPreviewDay(winner, localOwner);
    if (day === null) return undefined;
    return api!.getRetention()
      .then((retention) => {
        const reward = retention.defs.rewards[day - 1];
        return reward ? { day, reward } : undefined;
      })
      .catch(() => undefined);
  }

  async function goResult(
    winner: OwnerId | null,
    stats: [PlayerStats, PlayerStats],
    localOwner: OwnerId = 0,
    replay?: Replay,
    elo?: EloResult,
    profiles?: { opponent?: ProfileData; local?: ProfileData },
    outroTexts?: string[],
    onPlayAgain?: () => void,
    playAgainLabel?: string,
    onReturnToLobby?: () => void,
    secondaryAction?: ResultSceneCallbacks['secondaryAction'],
    autoContinueSec?: number,
    extras?: ResultExtras,
  ): Promise<void> {
    state.inLobby = false;
    platform.onGameplayStop();
    analytics.track('screen_view', { scene: 'ResultScene' });
    // No ad between the tutorial-adjacent early levels (ONBOARDING_DESIGN §15.5): the first minutes
    // decide whether a portal player stays, and an interstitial there costs more than it earns.
    const wantsAd = !extras?.skipAd;
    if (wantsAd && !platform.interstitialOnTap) await platform.showMidgameAd();
    // Tap-only portals (IPlatform.interstitialOnTap): the ad runs on the play-again press instead.
    // Not on an auto-continue result — that button can fire by itself, which is not a player press.
    const tapAd = wantsAd && !!platform.interstitialOnTap && !autoContinueSec;
    let leaving = false;
    // Cheap/stateless (just wraps platform.storage) — the opponent/local profile popups fetch
    // rank/ELO/family/sect straight from socialsvc by publicId, same as the social surfaces.
    const worldApi = api ? new WorldApiClient(platform.storage) : null;
    // Not `await getRetentionPreview(...)` unconditionally — `await` costs a microtask tick even
    // on an already-`undefined` value, and the common case (offline/loss/already-claimed) must
    // cost goResult nothing extra; see retentionPreviewDay's doc.
    const retentionPreviewP = getRetentionPreview(winner, localOwner);
    const retentionPreview = retentionPreviewP ? await retentionPreviewP : undefined;
    views.showResult({
      winner,
      stats,
      localOwner,
      ...(elo ? { elo } : {}),
      ...(profiles ? { profiles } : {}),
      ...(outroTexts ? { outroTexts } : {}),
      ...(retentionPreview ? { retentionPreview } : {}),
      cb: {
        // Falling through to the lobby (no dedicated "play again") is leaving the match — fades.
        onPlayAgain() {
          const go = onPlayAgain ?? (() => nav.goLobby({ fade: true }));
          if (!tapAd) { go(); return; }
          // A second tap while the ad is up must not start the next match twice.
          if (leaving) return;
          leaving = true;
          void platform.showMidgameAd().then(go, go);
        },
        // Top-left back chip always exits to the lobby, even when onPlayAgain re-enters a
        // match instead. Reuses onReturnToLobby's session-teardown when the caller supplied
        // one (e.g. ranked's session.close()); otherwise a plain lobby nav is correct. Either
        // way this leaves the match, so it fades.
        onBack() { (onReturnToLobby ?? (() => nav.goLobby({ fade: true })))(); },
        ...(replay ? { onWatchReplay: () => goReplay(replay) } : {}),
        ...(api ? { onShare: () => void doShareReplay({ winner: winner ?? -1 }) } : {}),
        ...(playAgainLabel ? { playAgainLabel } : {}),
        ...(secondaryAction ? { secondaryAction } : {}),
        ...(autoContinueSec ? { autoContinueSec } : {}),
        ...(extras?.firstWin ? { firstWin: extras.firstWin } : {}),
        ...(extras?.extraSecondary ? { extraSecondary: extras.extraSecondary } : {}),
        ...(worldApi ? { getProfileExtra: (publicId: string) => worldApi.getProfileExtra(publicId) } : {}),
      },
    });
  }

  return { goResult, goReplay, goStatePlayer, goGameNet };
}

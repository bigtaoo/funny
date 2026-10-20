// analyticsvc end-to-end (A9-6/A9-7): real Mongo + real node:http.
//   • POST /analytics/events batch ingestion
//   • GET  /internal/query?type=event_counts/dau/funnel (X-Internal-Key)
//   • runFunnelEtl + queryFunnel funnel ETL closed loop
//   • /health no auth; missing key → 401; unknown type → 400
// Entire suite is skipped when Mongo is unreachable (CI must run docker compose up -d first).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { createAnalyticsMongo, type AnalyticsMongo } from '../src/db';
import { AnalyticsService } from '../src/service';
import { startHttpApi } from '../src/httpApi';
import { createInternalAuth, signToken } from '@nw/shared';

const URI = process.env.NW_MONGO_URI ?? 'mongodb://127.0.0.1:27017/?replicaSet=rs0';
const DB = 'nw_analytics_test';
const SECRET = 'test-jwt-secret';
const INTERNAL_KEY = 'test-internal-key';

async function tryConnect(): Promise<AnalyticsMongo | null> {
  try {
    return await createAnalyticsMongo(URI, DB);
  } catch (err) {
    if (process.env.NW_REQUIRE_DB) throw err;
    return null;
  }
}

const mongo = await tryConnect();
if (!mongo) console.warn(`[analyticsvc.e2e] Mongo unreachable (${URI}) — skipping.`);

describe.skipIf(!mongo)('analyticsvc e2e', () => {
  let server: Server;
  let base: string;
  let svc: AnalyticsService;

  const TODAY = new Date().toISOString().slice(0, 10);

  beforeAll(async () => {
    await mongo!.ensureIndexes();
    // Clear test DB
    await mongo!.db.dropDatabase();
    await mongo!.ensureIndexes();

    svc = new AnalyticsService(mongo!.collections);
    server = startHttpApi(
      {
        host: '127.0.0.1',
        port: 0,
        jwtSecret: SECRET,
        internalAuth: createInternalAuth({ legacyKey: INTERNAL_KEY }),
      },
      svc,
    );
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const addr = server.address() as AddressInfo;
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    await mongo!.db.dropDatabase();
    await mongo!.close();
  });

  // ─── Health probe ────────────────────────────────────────────────────────────

  it('GET /health no auth required → 200', async () => {
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; service: string };
    expect(body.ok).toBe(true);
    expect(body.service).toBe('analyticsvc');
  });

  // ─── CORS preflight ─────────────────────────────────────────────────────────

  it('OPTIONS any path → 204 (CORS preflight, handled before route dispatch)', async () => {
    const res = await fetch(`${base}/analytics/events`, { method: 'OPTIONS' });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-methods')).toContain('POST');
    expect(res.headers.get('access-control-allow-headers')).toContain('authorization');
  });

  it('the preflight is cacheable and carries no body (2026-08-24)', async () => {
    // Both halves matter for the client's hide/unload flush (analytics/queue.ts flushSync). That POST
    // carries an Authorization header, so it is preflighted, and it has to complete while the page is
    // being torn down. Without max-age every flush pays an extra OPTIONS round trip first and the
    // unload one races teardown to do it; with it, the periodic flush keeps the preflight warm.
    const res = await fetch(`${base}/analytics/events`, { method: 'OPTIONS' });
    expect(Number(res.headers.get('access-control-max-age'))).toBeGreaterThan(0);
    // A 204 must not carry a body — it used to be answered through the JSON sender, which wrote `{}`.
    expect(await res.text()).toBe('');
  });

  // ─── Unmatched route ────────────────────────────────────────────────────────

  it('GET an unmatched route → 404 not found (final fallback, past the /internal/query block)', async () => {
    const res = await fetch(`${base}/no-such-route`);
    expect(res.status).toBe(404);
    const body = (await res.json()) as { ok: boolean; error: { code: string } };
    expect(body.ok).toBe(false);
  });

  // ─── Config endpoint ────────────────────────────────────────────────────────────

  it('GET /analytics/config returns sampling configuration', async () => {
    const res = await fetch(`${base}/analytics/config`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { enabled: boolean; defaultSample: number } };
    expect(body.ok).toBe(true);
    expect(body.data.enabled).toBe(true);
    expect(typeof body.data.defaultSample).toBe('number');
  });

  /**
   * The launch counter (ANALYTICS_DESIGN §3.6b). This endpoint is the only thing every client hits
   * before the age/consent gates, so it is the only place a player who leaves at one of them can be
   * counted — but it is unauthenticated, which is why `?p=` is clamped to a known build target
   * rather than stored as sent: an unclamped value would become part of a document `_id`.
   */
  it('GET /analytics/config counts the launch, bucketing an unknown platform instead of storing it', async () => {
    await mongo!.collections.boots_daily.deleteMany({});
    await fetch(`${base}/analytics/config?p=web`);
    await fetch(`${base}/analytics/config?p=web`);
    await fetch(`${base}/analytics/config?p=../../etc/passwd`);
    await fetch(`${base}/analytics/config`);
    // The self-test web portals and the own-domain guest build (WEB_PORTALS.md) are counted under their own names.
    await fetch(`${base}/analytics/config?p=itch`);
    await fetch(`${base}/analytics/config?p=newgrounds`);
    await fetch(`${base}/analytics/config?p=site`);

    // The counter write is fire-and-forget (it must never delay the config body), so give it a tick.
    await new Promise((r) => setTimeout(r, 150));
    const docs = await mongo!.collections.boots_daily.find({}).toArray();
    expect(docs.map((d) => [d.platform, d.count]).sort()).toEqual([['itch', 1], ['newgrounds', 1], ['site', 1], ['unknown', 2], ['web', 2]]);
  });

  /**
   * The refusal column (§3.6c). `?d=1` is the same endpoint called a second time by a client whose
   * player chose "essentials only" — it must move the refusal count and leave the launch count
   * alone, or a refusing player would be counted as two launches and drag the whole funnel's
   * denominator with them.
   */
  it('GET /analytics/config?d=1 counts a refused launch on the same row, not another launch', async () => {
    await mongo!.collections.boots_daily.deleteMany({});
    await fetch(`${base}/analytics/config?p=web`);
    await fetch(`${base}/analytics/config?p=web&d=1`);
    await fetch(`${base}/analytics/config?p=web&d=0`); // anything but `1` is an ordinary launch

    await new Promise((r) => setTimeout(r, 150));
    const docs = await mongo!.collections.boots_daily.find({}).toArray();
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ platform: 'web', count: 2, declined: 1 });
  });

  it('clamps the platform on the refusal tick too — it mints document _ids just like a launch does', async () => {
    // The `?p=` allowlist exists because this endpoint needs no auth and its value becomes part of
    // a document `_id`. `?d=1` reaches the same upsert, so an unclamped platform there would be the
    // same unbounded-document hole through a second door.
    await mongo!.collections.boots_daily.deleteMany({});
    await fetch(`${base}/analytics/config?p=../../etc/passwd&d=1`);

    await new Promise((r) => setTimeout(r, 150));
    const docs = await mongo!.collections.boots_daily.find({}).toArray();
    expect(docs.map((d) => d.platform)).toEqual(['unknown']);
    expect(docs[0]).toMatchObject({ count: 0, declined: 1 });
  });

  /**
   * The anonymous first-session funnel tick (COMPLIANCE_GLOBAL §3.3b). `?t=<step>` is sent by every
   * launch as it passes a tutorial step or a first try / first clear of levels 1–5. It is not a
   * launch — counting it as one would inflate the funnel's denominator — and a step outside the
   * allow-list mints nothing.
   */
  it('GET /analytics/config?t=<step> counts a funnel step, never a launch, and only allow-listed steps', async () => {
    await mongo!.collections.boots_daily.deleteMany({});
    await mongo!.collections.funnel_anon_daily.deleteMany({});
    await fetch(`${base}/analytics/config?p=crazygames&t=tutorial_start`);
    await fetch(`${base}/analytics/config?p=crazygames&t=tutorial_start`);
    await fetch(`${base}/analytics/config?p=crazygames&t=beat_unit`);
    await fetch(`${base}/analytics/config?p=crazygames&t=lv1_clear`);
    await fetch(`${base}/analytics/config?p=crazygames&t=lv9_clear`);
    await fetch(`${base}/analytics/config?p=crazygames&t=../../etc/passwd`);
    await fetch(`${base}/analytics/config?p=nope&t=graduate`);

    await new Promise((r) => setTimeout(r, 150));
    expect(await mongo!.collections.boots_daily.countDocuments({}), 'a step tick is not a launch').toBe(0);
    const docs = await mongo!.collections.funnel_anon_daily.find({}).toArray();
    expect(docs.map((d) => [d.platform, d.step, d.count]).sort()).toEqual([
      ['crazygames', 'beat_unit', 1],
      ['crazygames', 'lv1_clear', 1],
      ['crazygames', 'tutorial_start', 2],
      ['unknown', 'graduate', 1],
    ]);
  });

  it('GET /analytics/config?t=<step>&v=<build> splits the tick by build, and drops a malformed version', async () => {
    await mongo!.collections.funnel_anon_daily.deleteMany({});
    await fetch(`${base}/analytics/config?p=crazygames&t=gift_shown&v=a9d7a6d`);
    await fetch(`${base}/analytics/config?p=crazygames&t=gift_shown&v=a9d7a6d`);
    await fetch(`${base}/analytics/config?p=crazygames&t=gift_shown&v=6bfc1a8`);
    await fetch(`${base}/analytics/config?p=crazygames&t=gift_shown&v=${encodeURIComponent('x|y')}`);

    await new Promise((r) => setTimeout(r, 150));
    const docs = await mongo!.collections.funnel_anon_daily.find({}).toArray();
    expect(docs.map((d) => [d.version ?? '-', d.count]).sort()).toEqual([
      ['-', 1], // `x|y` would have split the `_id` — counted, but without a version
      ['6bfc1a8', 1],
      ['a9d7a6d', 2],
    ]);
  });

  it('GET /analytics/config?t=<step>&c=m|d splits the tick by input class, and drops an unknown one', async () => {
    await mongo!.collections.funnel_anon_daily.deleteMany({});
    await fetch(`${base}/analytics/config?p=crazygames&t=alive_60s&v=a9d7a6d&c=m`);
    await fetch(`${base}/analytics/config?p=crazygames&t=alive_60s&v=a9d7a6d&c=m`);
    await fetch(`${base}/analytics/config?p=crazygames&t=alive_60s&v=a9d7a6d&c=d`);
    await fetch(`${base}/analytics/config?p=crazygames&t=alive_60s&c=d`);
    await fetch(`${base}/analytics/config?p=crazygames&t=alive_60s&c=tablet`);

    await new Promise((r) => setTimeout(r, 150));
    const docs = await mongo!.collections.funnel_anon_daily.find({}).toArray();
    expect(docs.map((d) => [d.version ?? '-', d.device ?? '-', d.count]).sort()).toEqual([
      ['-', '-', 1], // `tablet` is not an input class — counted, but without one
      ['-', 'desktop', 1],
      ['a9d7a6d', 'desktop', 1],
      ['a9d7a6d', 'mobile', 2],
    ]);
  });

  // ─── Event ingestion ────────────────────────────────────────────────────────────

  it('POST /analytics/events ingests event batch → 200', async () => {
    const now = Date.now();
    const batch = {
      session_id: 'sess-001',
      device_id: 'dev-001',
      platform: 'web',
      os: 'Windows',
      game_version: '0.1.0',
      locale: 'zh',
      events: [
        { event: 'session_start', ts: now },
        { event: 'game_start',    ts: now + 1000 },
        { event: 'level_attempt', ts: now + 2000 },
        { event: 'level_complete', ts: now + 5000 },
      ],
    };
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(batch),
    });
    expect(res.status).toBe(200);
    // fire-and-forget: give the background write a moment to complete
    await new Promise((r) => setTimeout(r, 200));
  });

  // Regression for the 2026-07-29 audit fix: a client-declared `ts` used to be trusted verbatim (only
  // `typeof === 'number'` checked). `events.ts` is the field the 90-day TTL index keys off — an unbounded
  // future value would let the record evade expiry forever; an unbounded past/negative value would land
  // in the wrong day-bucket for DAU/retention aggregation. Both are now clamped to server time.
  it('POST /analytics/events clamps an out-of-range client ts to server time (TTL escape / day-bucket poisoning)', async () => {
    const before = Date.now();
    const batch = {
      session_id: 'sess-ts-abuse',
      // Reuses 'dev-001' (already counted toward today's DAU by the first test above) and non-funnel-step
      // event names — a fresh device_id or a FUNNEL_STEPS name here would itself inflate the DAU/funnel
      // assertions later in this file; this test only cares about where `ts` lands, not those aggregates.
      device_id: 'dev-001',
      platform: 'web',
      os: 'Windows',
      game_version: '0.1.0',
      locale: 'en',
      events: [
        { event: 'ts_abuse_future', ts: before + 365 * 24 * 60 * 60 * 1000 }, // 1 year in the future
        { event: 'ts_abuse_past', ts: -1_000_000_000 }, // deep in the past / effectively negative
        { event: 'ts_abuse_nan', ts: NaN },
      ],
    };
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(batch),
    });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
    const after = Date.now();
    const docs = await mongo!.collections.events.find({ session_id: 'sess-ts-abuse' }).toArray();
    expect(docs).toHaveLength(3);
    for (const d of docs) {
      const stored = d.ts.getTime();
      expect(stored).toBeGreaterThanOrEqual(before - 1000);
      expect(stored).toBeLessThanOrEqual(after + 1000);
    }
  });

  it('POST /analytics/events second device + screen_view (partial funnel)', async () => {
    const now = Date.now();
    const batch = {
      session_id: 'sess-002',
      device_id: 'dev-002',
      platform: 'web',
      os: 'macOS',
      game_version: '0.1.0',
      locale: 'en',
      events: [
        { event: 'session_start', ts: now },
        { event: 'screen_view',   ts: now + 500, props: { screen: 'lobby' } },
        { event: 'game_start',    ts: now + 1000 },
      ],
    };
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(batch),
    });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
  });

  // P0-1 (comm-audit-2026-07-27 finding B1): identified batches (JWT present) require consent=true
  // to be persisted — the client-side consent field is new (this test proves the server side of the
  // contract, which was already correctly implemented; the bug was entirely client-side never sending it).
  it('identified batch (JWT) without consent=true is silently discarded, not persisted', async () => {
    const token = signToken('acc-consent-1', { secret: SECRET });
    const now = Date.now();
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        session_id: 'sess-consent-1', device_id: 'dev-consent-1', platform: 'web', os: '', game_version: '', locale: '',
        // A neutral event name — session_start specifically is aggregated by other tests in this file
        // (event_counts/dau/funnel/login_hour/retention all hardcode totals against it), and this
        // shared-DB suite doesn't reset between tests.
        events: [{ event: 'consent_test_marker', ts: now }],
        // consent omitted (as a pre-fix client would have sent)
      }),
    });
    expect(res.status).toBe(200); // discarded silently, not an error (preserves UX per the design)
    await new Promise((r) => setTimeout(r, 200));
    const count = await mongo!.collections.events.countDocuments({ session_id: 'sess-consent-1' });
    expect(count).toBe(0);
  });

  it('identified batch (JWT) with consent=true is persisted', async () => {
    const token = signToken('acc-consent-2', { secret: SECRET });
    const now = Date.now();
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        // Reuses dev-001 (already counted as a unique device by the first ingestion test above) rather
        // than a fresh device_id, so this doesn't bump the DAU total other tests assert against.
        session_id: 'sess-consent-2', device_id: 'dev-001', platform: 'web', os: '', game_version: '', locale: '',
        consent: true,
        events: [{ event: 'consent_test_marker', ts: now }],
      }),
    });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
    const count = await mongo!.collections.events.countDocuments({ session_id: 'sess-consent-2' });
    expect(count).toBeGreaterThan(0);
  });

  it('anonymous batch (no JWT) is persisted regardless of consent (no PII to gate)', async () => {
    const now = Date.now();
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        // Same reasoning as above — reuse dev-002 to avoid changing the DAU/retention cohort size.
        session_id: 'sess-consent-3', device_id: 'dev-002', platform: 'web', os: '', game_version: '', locale: '',
        events: [{ event: 'consent_test_marker', ts: now }],
      }),
    });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
    const count = await mongo!.collections.events.countDocuments({ session_id: 'sess-consent-3' });
    expect(count).toBeGreaterThan(0);
  });

  it('POST /analytics/events empty events array → 400', async () => {
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session_id: 'x', device_id: 'x', platform: 'web', os: '', game_version: '', locale: '', events: [] }),
    });
    expect(res.status).toBe(400);
  });

  it('POST /analytics/events with no body at all → 400 (readJson resolves {} on empty body, then events check fails)', async () => {
    const res = await fetch(`${base}/analytics/events`, { method: 'POST', headers: { 'content-type': 'application/json' } });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(false);
  });

  it('POST /analytics/events with malformed JSON body → 400 invalid JSON', async () => {
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not valid json',
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(false);
  });

  // readJson's req.destroy()/reject('payload too large') branch (P0-9 OOM guard) — body over the 1MiB cap.
  // req.destroy() tears down the shared request/response socket, so the client never receives an HTTP
  // response at all (connection reset) — this is the correct behavior of the OOM guard, not a bug to
  // route around; the request-level fetch() call itself rejects rather than resolving with a status.
  it('POST /analytics/events with an oversized (>1MiB) body resets the connection rather than buffering forever', async () => {
    const hugeProp = 'x'.repeat(1 << 20); // 1MiB of padding alone exceeds the cap once framed in JSON
    await expect(
      fetch(`${base}/analytics/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          session_id: 'sess-oversized', device_id: 'dev-oversized', platform: 'web', os: '', game_version: '', locale: '',
          events: [{ event: 'x', ts: Date.now(), props: { pad: hugeProp } }],
        }),
      }),
    ).rejects.toThrow();
  });

  it('POST /analytics/events with more than 100 events in one batch → 400', async () => {
    const now = Date.now();
    const events = Array.from({ length: 101 }, (_, i) => ({ event: 'ui_click', ts: now + i }));
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session_id: 'sess-max-events', device_id: 'dev-max-events', platform: 'web', os: '', game_version: '', locale: '', events }),
    });
    expect(res.status).toBe(400);
  });

  // An invalid/garbage bearer token must not reject the request — the JWT verify catch swallows it and
  // the batch is treated as anonymous (analytics data is lenient, see the handler's comment).
  // Reuses dev-001 (already counted toward today's DAU by the first ingestion test) and a non-funnel-step
  // event name so this doesn't perturb the exact-total assertions later in this file (event_counts/dau/
  // funnel/login_hour/retention all hardcode totals against session_start count and DAU for "today").
  it('POST /analytics/events with an invalid bearer token is treated as anonymous (JWT verify catch), not rejected', async () => {
    const now = Date.now();
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer not-a-real-jwt' },
      body: JSON.stringify({
        session_id: 'sess-bad-jwt', device_id: 'dev-001', platform: 'web', os: '', game_version: '', locale: '',
        events: [{ event: 'anon_fallback_marker', ts: now }],
      }),
    });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
    // Persisted as anonymous (no consent needed, since userId ends up undefined after the failed verify).
    const count = await mongo!.collections.events.countDocuments({ session_id: 'sess-bad-jwt' });
    expect(count).toBe(1);
  });

  // clientIp() reads X-Forwarded-For when present (Caddy-injected first hop); resolveGeo then looks it
  // up via geoip-lite. 61.135.169.121 is a fixed geoip-lite fixture IP with country+region+city all
  // populated (Beijing, CN) so this also exercises resolveGeo's `hit?.field || undefined` truthy side.
  // Reuses dev-002 (already counted toward today's DAU) and a non-funnel-step/non-session_start event
  // name for the same reason as the invalid-bearer-token test above — the sessions-doc upsert this test
  // asserts on doesn't require a session_start event, only a truthy session_id (see ingest.ts).
  it('POST /analytics/events with X-Forwarded-For resolves full geo (country+region+city) onto the session doc', async () => {
    const now = Date.now();
    const res = await fetch(`${base}/analytics/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '61.135.169.121' },
      body: JSON.stringify({
        session_id: 'sess-geo-xff', device_id: 'dev-002', platform: 'web', os: 'Windows', game_version: '0.1.0', locale: 'zh',
        events: [{ event: 'geo_probe_marker', ts: now }],
      }),
    });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
    const doc = await mongo!.collections.sessions.findOne({ _id: 'sess-geo-xff' });
    expect(doc?.ip).toBe('61.135.169.121');
    expect(doc?.geo_country).toBe('CN');
    expect(doc?.geo_region).toBe('BJ');
    expect(doc?.geo_city).toBe('Beijing');
  });

  // ─── /internal/query auth ────────────────────────────────────────────────

  it('GET /internal/query missing key → 401', async () => {
    const res = await fetch(`${base}/internal/query?type=event_counts&days=7`);
    expect(res.status).toBe(401);
  });

  it('GET /internal/query unknown type → 400', async () => {
    const res = await fetch(`${base}/internal/query?type=unknown`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(400);
  });

  it('GET /internal/query with no type param defaults to event_counts', async () => {
    const res = await fetch(`${base}/internal/query?days=7`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string } };
    expect(body.data.type).toBe('event_counts');
  });

  // ─── event_counts ────────────────────────────────────────────────────────

  it('GET /internal/query?type=event_counts returns counts by date and event', async () => {
    const res = await fetch(`${base}/internal/query?type=event_counts&days=7`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; counts: { date: string; event: string; count: number }[] } };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('event_counts');
    // Confirm there is data for today
    const today = body.data.counts.filter((r) => r.date === TODAY);
    expect(today.length).toBeGreaterThan(0);
    // session_start should have 2 entries (dev-001 + dev-002)
    const ssRow = today.find((r) => r.event === 'session_start');
    expect(ssRow?.count).toBe(2);
  });

  // ─── dau ─────────────────────────────────────────────────────────────────

  it('GET /internal/query?type=dau returns daily unique device count', async () => {
    const res = await fetch(`${base}/internal/query?type=dau&days=7`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; dau: { date: string; dau: number }[] } };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('dau');
    const todayRow = body.data.dau.find((r) => r.date === TODAY);
    // Two different device_ids reported → DAU = 2
    expect(todayRow?.dau).toBe(2);
  });

  // ─── ETL + funnel ────────────────────────────────────────────────────────

  it('runFunnelEtl computes today\'s funnel and writes to funnels_daily', async () => {
    await svc.runFunnelEtl(TODAY);
    const rows = await svc.queryFunnel(1);
    // web platform should have four steps: session_start / game_start / level_attempt / level_complete
    const webRows = rows.filter((r) => r.platform === 'web');
    const steps = webRows.map((r) => r.funnel_step);
    expect(steps).toContain('session_start');
    expect(steps).toContain('game_start');
    expect(steps).toContain('level_attempt');
    expect(steps).toContain('level_complete');
    // session_start: 2 devices; level_complete: 1 device (only dev-001 completed)
    const ssRow = webRows.find((r) => r.funnel_step === 'session_start');
    expect(ssRow?.count).toBe(2);
    const lcRow = webRows.find((r) => r.funnel_step === 'level_complete');
    expect(lcRow?.count).toBe(1);
    // conversion rate = 1/2 = 0.5 (game_start → level_attempt → level_complete)
    expect(lcRow?.conversion_rate).toBeCloseTo(1 / 1); // level_attempt→level_complete: 1/1
  });

  it('GET /internal/query?type=funnel reads pre-aggregated funnel data', async () => {
    const res = await fetch(`${base}/internal/query?type=funnel&days=7`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { type: string; funnel: { date: string; platform: string; funnel_step: string; count: number }[] };
    };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('funnel');
    expect(body.data.funnel.length).toBeGreaterThan(0);
  });

  it('GET /internal/query?type=funnel&platform=web filters by platform', async () => {
    const res = await fetch(`${base}/internal/query?type=funnel&days=7&platform=web`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { funnel: { platform: string }[] };
    };
    expect(body.data.funnel.length).toBeGreaterThan(0);
    expect(body.data.funnel.every((r) => r.platform === 'web')).toBe(true);
  });

  it('runFunnelEtl idempotent: rerun same day does not change results', async () => {
    await svc.runFunnelEtl(TODAY);
    const rows = await svc.queryFunnel(1);
    const ssRow = rows.find((r) => r.funnel_step === 'session_start' && r.platform === 'web');
    // counts unchanged after rerun
    expect(ssRow?.count).toBe(2);
  });

  // A platform that only ever emits the funnel's first step: every downstream step is absent from the
  // ETL's per-platform `counts` map entirely (not merely zero), exercising the `counts.get(step) ?? 0`
  // fallback in runFunnelEtl (funnel.ts) — the happy-path platform above ('web') has every step present.
  // Anchored on a fixed past date (own AnalyticsService clock) with events inserted directly (acknowledged
  // write) rather than through today's shared HTTP/DAU fixtures, so this can't perturb the exact-total
  // assertions (event_counts/dau/login_hour/retention) that run later in this file against real "today".
  it('runFunnelEtl fills in 0 for funnel steps a platform never emitted at all', async () => {
    const ANCHOR_DATE = '2022-06-15';
    const anchorMs = Date.parse(ANCHOR_DATE + 'T12:00:00Z');
    await mongo!.collections.events.insertOne({
      session_id: 'sess-etl-partial', device_id: 'dev-etl-partial', platform: 'wechat-etl-partial',
      os: '', game_version: '', locale: '', event: 'session_start', props: {}, ts: new Date(anchorMs),
      // no game_start / level_attempt / level_complete for this platform
    });

    const etlSvc = new AnalyticsService(mongo!.collections, () => anchorMs);
    await etlSvc.runFunnelEtl(ANCHOR_DATE);
    const rows = await etlSvc.queryFunnel(1);
    const partialRows = rows.filter((r) => r.platform === 'wechat-etl-partial');
    const ssRow = partialRows.find((r) => r.funnel_step === 'session_start');
    const gsRow = partialRows.find((r) => r.funnel_step === 'game_start');
    expect(ssRow?.count).toBe(1);
    expect(gsRow?.count).toBe(0); // step never emitted for this platform → counts.get() undefined → ?? 0
    expect(gsRow?.conversion_rate).toBe(0); // 0 / 1 (prevCount session_start=1 > 0) — defined, just zero
  });

  // ─── region_dist ─────────────────────────────────────────────────────────

  it('GET /internal/query?type=region_dist returns region distribution', async () => {
    const res = await fetch(`${base}/internal/query?type=region_dist&days=7`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; regions: { locale: string; devices: number }[] } };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('region_dist');
    // dev-001=zh, dev-002=en → two locales
    const locales = body.data.regions.map((r) => r.locale).sort();
    expect(locales).toContain('zh');
    expect(locales).toContain('en');
    // sorted by device count descending
    expect(body.data.regions[0]!.devices).toBeGreaterThanOrEqual(body.data.regions[body.data.regions.length - 1]!.devices);
  });

  // ─── os_dist ─────────────────────────────────────────────────────────────

  it('GET /internal/query?type=os_dist returns OS distribution', async () => {
    const res = await fetch(`${base}/internal/query?type=os_dist&days=7`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; os_dist: { os: string; devices: number }[] } };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('os_dist');
    // dev-001=Windows, dev-002=macOS
    const oses = body.data.os_dist.map((r) => r.os).sort();
    expect(oses).toContain('Windows');
    expect(oses).toContain('macOS');
  });

  // ─── badge_dist ────────────────────────────────────────────────────────────

  it('GET /internal/query?type=badge_dist aggregates hero badges by mode + result', async () => {
    const now = Date.now();
    const mk = (hero: string, result: string) => ({ event: 'match_badges', ts: now, props: { mode: 'pvp_ranked', result, hero } });
    const batch = {
      session_id: 'sess-badge', device_id: 'dev-badge', platform: 'web', os: 'Windows', game_version: '0.1.0', locale: 'en',
      events: [mk('EFFICIENT', 'win'), mk('EFFICIENT', 'win'), mk('FLOOD', 'win'), mk('IRON_WALL', 'loss')],
    };
    const post = await fetch(`${base}/analytics/events`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch),
    });
    expect(post.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));

    const res = await fetch(`${base}/internal/query?type=badge_dist&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; badge_dist: { mode: string; result: string; badge: string; count: number }[] } };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('badge_dist');
    const dist = body.data.badge_dist;
    const eff = dist.find((r) => r.badge === 'EFFICIENT' && r.result === 'win' && r.mode === 'pvp_ranked');
    expect(eff?.count).toBe(2);
    expect(dist.find((r) => r.badge === 'FLOOD' && r.result === 'win')?.count).toBe(1);
    expect(dist.find((r) => r.badge === 'IRON_WALL' && r.result === 'loss')?.count).toBe(1);
  });

  // ─── feature_guide_funnel (design-doc-audit-2026-07) ──────────────────────

  it('GET /internal/query?type=feature_guide_funnel aggregates shown/closed/replays by feature', async () => {
    const now = Date.now();
    const mk = (device: string, feature: string, event: string) => ({
      session_id: `sess-fg-${device}`, device_id: device, platform: 'web', os: 'Windows', game_version: '0.1.0', locale: 'en',
      events: [{ event, ts: now, props: { feature } }],
    });
    for (const batch of [
      mk('fg-1', 'shop', 'feature_guide_shown'),
      mk('fg-1', 'shop', 'feature_guide_closed'),
      mk('fg-2', 'shop', 'feature_guide_shown'),
      mk('fg-3', 'social', 'feature_guide_shown'),
      mk('fg-3', 'social', 'feature_guide_closed'),
    ]) {
      const post = await fetch(`${base}/analytics/events`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch),
      });
      expect(post.status).toBe(200);
    }
    await new Promise((r) => setTimeout(r, 200));

    const res = await fetch(`${base}/internal/query?type=feature_guide_funnel&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: { type: string; feature_guide_funnel: { feature: string; shown: number; closed: number; replays: number; close_rate?: number }[] };
    };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('feature_guide_funnel');
    const rows = body.data.feature_guide_funnel;
    const shop = rows.find((r) => r.feature === 'shop');
    expect(shop?.shown).toBe(2);
    expect(shop?.closed).toBe(1);
    expect(shop?.replays).toBe(0);
    expect(shop?.close_rate).toBeCloseTo(0.5);
    const social = rows.find((r) => r.feature === 'social');
    expect(social?.shown).toBe(1);
    expect(social?.closed).toBe(1);
    expect(social?.close_rate).toBeCloseTo(1);
  });

  // ─── remaining /internal/query type dispatch (httpApi.ts A9-9 tail) ──────
  // These types are already covered by direct svc.* calls in service-domains.e2e.test.ts — these
  // additions only exercise the HTTP dispatch branch itself (httpApi.ts:172-203), not the underlying
  // aggregation logic, so a bare 200 + `type` echo is sufficient.

  it('GET /internal/query?type=first_session dispatches to queryFirstSession', async () => {
    const res = await fetch(`${base}/internal/query?type=first_session&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; first_session: { cohort_size: number } } };
    expect(body.data.type).toBe('first_session');
    expect(typeof body.data.first_session.cohort_size).toBe('number');
  });

  it('GET /internal/query?type=level_funnel dispatches to queryLevelFunnel', async () => {
    const res = await fetch(`${base}/internal/query?type=level_funnel&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; level_funnel: unknown[] } };
    expect(body.data.type).toBe('level_funnel');
    expect(Array.isArray(body.data.level_funnel)).toBe(true);
  });

  it('GET /internal/query?type=tutorial_funnel dispatches to queryTutorialFunnel', async () => {
    const res = await fetch(`${base}/internal/query?type=tutorial_funnel&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; tutorial_funnel: { cohort_size: number } } };
    expect(body.data.type).toBe('tutorial_funnel');
    expect(typeof body.data.tutorial_funnel.cohort_size).toBe('number');
  });

  it('GET /internal/query?type=scene_funnel dispatches to querySceneFunnel', async () => {
    const res = await fetch(`${base}/internal/query?type=scene_funnel&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; scene_funnel: { cohort_size: number } } };
    expect(body.data.type).toBe('scene_funnel');
    expect(typeof body.data.scene_funnel.cohort_size).toBe('number');
  });

  it('GET /internal/query?type=browser_dist dispatches to queryBrowserDist', async () => {
    const res = await fetch(`${base}/internal/query?type=browser_dist&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; browser_dist: unknown[] } };
    expect(body.data.type).toBe('browser_dist');
    expect(Array.isArray(body.data.browser_dist)).toBe(true);
  });

  it('GET /internal/query?type=webview_dist dispatches to queryWebViewDist', async () => {
    const res = await fetch(`${base}/internal/query?type=webview_dist&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; webview_dist: unknown[] } };
    expect(body.data.type).toBe('webview_dist');
    expect(Array.isArray(body.data.webview_dist)).toBe(true);
  });

  it('GET /internal/query?type=device_type_dist dispatches to queryDeviceTypeDist', async () => {
    const res = await fetch(`${base}/internal/query?type=device_type_dist&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; device_type_dist: unknown[] } };
    expect(body.data.type).toBe('device_type_dist');
    expect(Array.isArray(body.data.device_type_dist)).toBe(true);
  });

  it('GET /internal/query?type=geo_dist dispatches to queryGeoDist', async () => {
    const res = await fetch(`${base}/internal/query?type=geo_dist&days=7`, { headers: { 'x-internal-key': INTERNAL_KEY } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; geo_dist: unknown[] } };
    expect(body.data.type).toBe('geo_dist');
    expect(Array.isArray(body.data.geo_dist)).toBe(true);
  });

  // ─── login_hour ──────────────────────────────────────────────────────────

  it('GET /internal/query?type=login_hour returns 24 hour buckets', async () => {
    const res = await fetch(`${base}/internal/query?type=login_hour&days=7`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; data: { type: string; login_hour: { hour: number; count: number }[] } };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('login_hour');
    // Always returns 24 hour buckets (0-23); hours with data have count > 0
    expect(body.data.login_hour).toHaveLength(24);
    const total = body.data.login_hour.reduce((s, r) => s + r.count, 0);
    expect(total).toBe(2); // two session_start events
    // hour buckets in ascending order
    for (let i = 1; i < 24; i++) {
      expect(body.data.login_hour[i]!.hour).toBe(i);
    }
  });

  // ─── retention ───────────────────────────────────────────────────────────

  it('GET /internal/query?type=retention returns retention array', async () => {
    const res = await fetch(`${base}/internal/query?type=retention&days=7`, {
      headers: { 'x-internal-key': INTERNAL_KEY },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        type: string;
        retention: {
          date: string;
          cohort_size: number;
          d: Partial<Record<1 | 2 | 3 | 4 | 5 | 6 | 7, number>>;
          d_rate: Partial<Record<1 | 2 | 3 | 4 | 5 | 6 | 7, number>>;
        }[];
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.type).toBe('retention');
    // Returns 7 rows (one per day)
    expect(body.data.retention).toHaveLength(7);
    // Today's cohort has 2 devices
    const todayRow = body.data.retention.find((r) => r.date === TODAY);
    expect(todayRow?.cohort_size).toBe(2);
    // Future offsets (D1–D7) are all undefined for today — that data does not exist yet
    for (const n of [1, 2, 3, 4, 5, 6, 7] as const) {
      expect(todayRow?.d[n]).toBeUndefined();
      expect(todayRow?.d_rate[n]).toBeUndefined();
    }
  });

  it('queryRetention computes each D1–D7 offset from a backdated cohort', async () => {
    // Anchor far in the past so these events fall outside every other test's real-now window.
    const ANCHOR = Date.UTC(2020, 0, 10); // cohort day-start (UTC midnight)
    const DAY = 86400_000;
    // Insert session_start events directly (acknowledged write concern, unlike ingestEvents' w:0)
    // so they are durable before we query.
    const seeds: { dayOffset: number; device: string }[] = [
      { dayOffset: 0, device: 'ret-A' }, { dayOffset: 0, device: 'ret-B' }, { dayOffset: 0, device: 'ret-C' }, // cohort {A,B,C}
      { dayOffset: 1, device: 'ret-A' }, { dayOffset: 1, device: 'ret-Z1' }, // D1: only A in cohort → 1
      { dayOffset: 2, device: 'ret-A' }, { dayOffset: 2, device: 'ret-B' },  // D2: A + B → 2
      { dayOffset: 3, device: 'ret-Z2' },                                    // D3: activity exists but no cohort member → 0
      { dayOffset: 7, device: 'ret-C' },                                     // D7: C → 1
      // Days +4/+5/+6 have no activity at all → those offsets stay undefined (insufficient data).
    ];
    await mongo!.collections.events.insertMany(
      seeds.map((s) => ({
        session_id: `ret-${s.device}-${s.dayOffset}`,
        device_id: s.device,
        platform: 'web',
        os: 'test',
        game_version: '1',
        locale: 'en',
        event: 'session_start',
        props: {},
        ts: new Date(ANCHOR + s.dayOffset * DAY + 3600_000),
      })),
    );

    // Query with a clock pinned to the anchor day so the cohort day is the sole row.
    const retSvc = new AnalyticsService(mongo!.collections, () => ANCHOR + 12 * 3600_000);
    const rows = await retSvc.queryRetention(1);
    const cohort = rows.find((r) => r.date === '2020-01-10');
    expect(cohort?.cohort_size).toBe(3);
    expect(cohort?.d[1]).toBe(1);
    expect(cohort?.d[2]).toBe(2);
    expect(cohort?.d[3]).toBe(0);
    expect(cohort?.d[4]).toBeUndefined();
    expect(cohort?.d[5]).toBeUndefined();
    expect(cohort?.d[6]).toBeUndefined();
    expect(cohort?.d[7]).toBe(1);
    expect(cohort?.d_rate[1]).toBeCloseTo(1 / 3);
    expect(cohort?.d_rate[2]).toBeCloseTo(2 / 3);
    expect(cohort?.d_rate[3]).toBe(0);
    expect(cohort?.d_rate[7]).toBeCloseTo(1 / 3);
  });

  // RETENTION_LAUNCH_PLAN.md §1.2: platform scopes BOTH cohort membership and "did they come back"
  // to that platform's own session_start events — a crazygames-only read must not count a web
  // session as a return, and vice versa.
  it('queryRetention({platform}) scopes cohort AND return-tracking to that platform only', async () => {
    const ANCHOR = Date.UTC(2020, 1, 1); // separate anchor month, isolated from the 2020-01-10 seed above
    const DAY = 86400_000;
    const ev = (device: string, platform: string, dayOffset: number) => ({
      session_id: `plat-${device}-${dayOffset}`,
      device_id: device,
      platform,
      os: 'test',
      game_version: '1',
      locale: 'en',
      event: 'session_start',
      props: {},
      ts: new Date(ANCHOR + dayOffset * DAY + 3600_000),
    });
    await mongo!.collections.events.insertMany([
      // Day 0 cohort: cg-A/cg-B on crazygames, web-A on web.
      ev('cg-A', 'crazygames', 0), ev('cg-B', 'crazygames', 0), ev('web-A', 'web', 0),
      // Day 1: cg-A returns on crazygames (counts); web-A returns but on WEB, not crazygames — must
      // not inflate the crazygames-scoped D1 even though it's the "same kind of return" conceptually.
      ev('cg-A', 'crazygames', 1), ev('web-A', 'web', 1),
    ]);

    const retSvc = new AnalyticsService(mongo!.collections, () => ANCHOR + 12 * 3600_000);
    const rows = await retSvc.queryRetention(1, { platform: 'crazygames' });
    const cohort = rows.find((r) => r.date === '2020-02-01');
    expect(cohort?.cohort_size).toBe(2); // cg-A, cg-B only — web-A excluded from the platform-scoped cohort
    expect(cohort?.d[1]).toBe(1); // only cg-A returned ON crazygames
    expect(cohort?.d_rate[1]).toBeCloseTo(1 / 2);
  });

  // RETENTION_LAUNCH_PLAN.md §1.2: newCohort restricts each day's cohort to devices whose first-ever
  // session_start falls on that day — a returning player re-appearing on a later day must not be
  // double-counted as "new" again, which the default rolling-cohort mode would do.
  it('queryRetention({newCohort:true}) excludes returning devices from later cohorts', async () => {
    const ANCHOR = Date.UTC(2020, 2, 1); // separate anchor month again
    const DAY = 86400_000;
    const ev = (device: string, dayOffset: number) => ({
      session_id: `new-${device}-${dayOffset}`,
      device_id: device,
      platform: 'web',
      os: 'test',
      game_version: '1',
      locale: 'en',
      event: 'session_start',
      props: {},
      ts: new Date(ANCHOR + dayOffset * DAY + 3600_000),
    });
    await mongo!.collections.events.insertMany([
      // Day 0: new-A, new-B first appear.
      ev('new-A', 0), ev('new-B', 0),
      // Day 1: new-A returns (a rolling-cohort read would count them again as "active"), new-C is
      // genuinely new.
      ev('new-A', 1), ev('new-C', 1),
    ]);

    const retSvc = new AnalyticsService(mongo!.collections, () => ANCHOR + DAY + 12 * 3600_000);
    const rolling = await retSvc.queryRetention(2, {});
    const rollingDay1 = rolling.find((r) => r.date === '2020-03-02');
    expect(rollingDay1?.cohort_size).toBe(2); // new-A (returning) + new-C — rolling counts both as "active"

    const newOnly = await retSvc.queryRetention(2, { newCohort: true });
    const newDay0 = newOnly.find((r) => r.date === '2020-03-01');
    const newDay1 = newOnly.find((r) => r.date === '2020-03-02');
    expect(newDay0?.cohort_size).toBe(2); // new-A, new-B — both genuinely new on day 0
    expect(newDay1?.cohort_size).toBe(1); // new-C only — new-A's first session was day 0, not day 1
    expect(newDay0?.d[1]).toBe(1); // of day-0's new cohort, only new-A came back on day 1
  });

  // ─── first-session / onboarding ────────────────────────────────────────────

  it('queryFirstSession builds the onboarding funnel + action breakdown for new users only', async () => {
    // Anchored in 2021 → isolated from the 2020 retention seed and the 2026 real-now DAU seed.
    const ANCHOR = Date.UTC(2021, 5, 10); // cohort day-start
    const DAY = 86400_000;
    const ev = (sid: string, device: string, event: string, offsetMs: number, scene?: string) => ({
      session_id: sid,
      device_id: device,
      platform: 'web',
      os: 'test',
      game_version: '1',
      locale: 'en',
      event,
      props: scene ? { scene } : {},
      ts: new Date(ANCHOR + offsetMs),
    });

    await mongo!.collections.events.insertMany([
      // N1 — full graduation: reaches every funnel step, plus a shop_open action.
      ev('fs-n1', 'fs-N1', 'session_start', 3600_000),
      ev('fs-n1', 'fs-N1', 'screen_view', 3600_100, 'IntroScene'),
      ev('fs-n1', 'fs-N1', 'tutorial_start', 3600_200),
      ev('fs-n1', 'fs-N1', 'tutorial_complete', 3600_300),
      ev('fs-n1', 'fs-N1', 'screen_view', 3600_400, 'LobbyScene'),
      ev('fs-n1', 'fs-N1', 'game_start', 3600_500),
      ev('fs-n1', 'fs-N1', 'level_complete', 3600_600),
      ev('fs-n1', 'fs-N1', 'shop_open', 3600_700),
      // N2 — drops out mid-tutorial: session_start → intro → tutorial_start, nothing more.
      ev('fs-n2', 'fs-N2', 'session_start', 7200_000),
      ev('fs-n2', 'fs-N2', 'screen_view', 7200_100, 'IntroScene'),
      ev('fs-n2', 'fs-N2', 'tutorial_start', 7200_200),
      // V1 — veteran: first session predates the window (5 days earlier) so must be excluded,
      // even though it is also active in-window.
      ev('fs-v1a', 'fs-V1', 'session_start', -5 * DAY),
      ev('fs-v1b', 'fs-V1', 'session_start', 7200_000),
      ev('fs-v1b', 'fs-V1', 'tutorial_complete', 7200_500),
    ]);

    const fsSvc = new AnalyticsService(mongo!.collections, () => ANCHOR + 12 * 3600_000);
    const res = await fsSvc.queryFirstSession(1);

    // Only N1 + N2 are new in-window; V1 is a returning veteran.
    expect(res.cohort_size).toBe(2);

    // Funnel is built from 100%-sampled events only (no screen_view-derived steps).
    const step = (k: string) => res.funnel.find((f) => f.step === k);
    expect(res.funnel.map((f) => f.step)).toEqual([
      'session_start', 'tutorial_start', 'tutorial_complete', 'first_battle', 'first_clear',
    ]);
    expect(step('session_start')?.count).toBe(2);
    expect(step('tutorial_start')?.count).toBe(2);
    expect(step('tutorial_complete')?.count).toBe(1); // only N1 finished
    expect(step('first_battle')?.count).toBe(1);
    expect(step('first_clear')?.count).toBe(1);
    // Tutorial completion rate = tutorial_complete / tutorial_start = 1/2.
    expect(step('tutorial_complete')?.conversion_rate).toBeCloseTo(0.5);
    expect(step('session_start')?.conversion_rate).toBeUndefined();

    // Action/scene breakdown (distinct new-user devices).
    const act = (k: string) => res.actions.find((a) => a.key === k);
    expect(act('IntroScene')).toMatchObject({ kind: 'scene', devices: 2 });
    expect(act('LobbyScene')).toMatchObject({ kind: 'scene', devices: 1 });
    expect(act('tutorial_start')).toMatchObject({ kind: 'action', devices: 2 });
    expect(act('shop_open')).toMatchObject({ kind: 'action', devices: 1 });
    // Lifecycle noise is never reported as an action.
    expect(act('session_start')).toBeUndefined();
    // Sorted by reach descending.
    expect(res.actions[0]!.devices).toBeGreaterThanOrEqual(res.actions[res.actions.length - 1]!.devices);
  });

  it('queryFirstSession returns a zero-filled result (empty funnel, no actions) when no device\'s first session falls in-window', async () => {
    // Anchor far in the future — the events window (queryFirstSession's cohortRows $match) never finds a
    // session_start whose firstTs lands inside [windowStart, windowEnd), so cohortSize === 0 and the
    // early-return branch (traffic.ts) fires before pass 2 runs at all.
    const farFuture = Date.now() + 400 * 86400_000;
    const emptySvc = new AnalyticsService(mongo!.collections, () => farFuture);
    const res = await emptySvc.queryFirstSession(1);
    expect(res.cohort_size).toBe(0);
    expect(res.actions).toEqual([]);
    expect(res.funnel.length).toBeGreaterThan(0);
    expect(res.funnel.every((f) => f.count === 0)).toBe(true);
    expect(res.funnel.every((f) => f.conversion_rate === undefined)).toBe(true);
  });
});

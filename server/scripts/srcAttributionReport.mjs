#!/usr/bin/env node
// Per-channel table for the core-loop validation experiment (design/game/CORE_LOOP_VALIDATION.md §3.2,
// ANALYTICS_DESIGN §3.6j): for every recruiting-link tag (`accounts.signupSrc`) — or, for accounts that
// arrived without one, their signup platform (`platform:<name>`) — players, D1, any-return, session length
// and how far they got. Read-only.
//
// Two phases, because metaserver and analyticsvc hold separate Mongo credentials (each container only has
// its own) and accounts live in one database while sessions live in the other:
//
//   1. accounts — run in the metaserver container (NW_MONGO_URI / NW_MONGO_DB). Writes one JSON line per
//      eligible account created in [--from, --to] (UTC dates, inclusive) to stdout.
//   2. sessions — run in the analyticsvc container (NW_ANALYTICS_MONGO_URI / NW_ANALYTICS_MONGO_DB). Reads
//      phase 1's output on stdin, joins sessions by user_id or device_id, prints the table.
//
//   ssh funny-vps
//   docker cp srcAttributionReport.mjs server-metaserver-1:/app/ && docker cp srcAttributionReport.mjs server-analyticsvc-1:/app/
//   docker exec -w /app server-metaserver-1 node srcAttributionReport.mjs accounts --from=2026-10-21 --to=2026-11-10 \
//     --exclude=<accountId or publicId>,... > /tmp/src-accounts.jsonl
//   docker exec -i -w /app server-analyticsvc-1 node srcAttributionReport.mjs sessions < /tmp/src-accounts.jsonl
//   rm /tmp/src-accounts.jsonl
//
// Excluded, same as the server retention report (metaserver activityDays.ts eligibleAccountFilter): players
// who objected to analytics (counted, in their own column, but never measured), deleted / purged accounts,
// and botsvc's `bot-` devices. `--exclude` removes the owner's own test accounts on top of that.
//
// D1 = active in the 24h window [createdAt+24h, createdAt+48h) (accounts.activeDays offset 1); an account
// whose window has not closed yet is left out of the D1 denominator. Any-return = active in any later window.
// The phase-1 file carries account and device ids (pseudonymous, no names or contact data): keep it on the
// VPS and delete it afterwards.
import { pathToFileURL } from 'node:url';
import { MongoClient } from 'mongodb';

export const DAY_MS = 24 * 3600 * 1000;
const LEVEL_ID = /^ch(\d+)_lv(\d+)$/;

/** Mirror of metaserver/src/activityDays.ts eligibleAccountFilter() (parity is asserted by a test). */
export function eligibleAccountFilter() {
  return {
    'flags.gdprConsent': { $ne: false },
    deletedAt: { $exists: false },
    purgedAt: { $exists: false },
    deviceId: { $not: /^bot-/ },
  };
}

/** `2026-10-21` → epoch ms at 00:00 UTC; `end` gives the end of that day instead. */
export function parseUtcDate(s, end = false) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ''));
  if (!m) throw new Error(`expected YYYY-MM-DD, got ${JSON.stringify(s)}`);
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return end ? t + DAY_MS - 1 : t;
}

export function parseArgs(argv) {
  const [phase, ...rest] = argv;
  const opts = {};
  for (const a of rest) {
    const m = /^--([a-z]+)=(.*)$/.exec(a);
    if (!m) throw new Error(`unrecognised argument ${a}`);
    opts[m[1]] = m[2];
  }
  return { phase, opts };
}

/** Row key: the recruiting tag, else the signup platform. */
export function attributionKey(acc) {
  return acc.signupSrc ? acc.signupSrc : `platform:${acc.signupPlatform ?? 'unknown'}`;
}

/** Furthest of a list of `ch<N>_lv<M>` ids, or null. */
export function furthestLevel(cleared) {
  let best = null;
  for (const id of cleared ?? []) {
    const m = LEVEL_ID.exec(id);
    if (!m) continue;
    const v = [+m[1], +m[2]];
    if (!best || v[0] > best[0] || (v[0] === best[0] && v[1] > best[1])) best = v;
  }
  return best ? `ch${best[0]}_lv${best[1]}` : null;
}

function levelRank(id) {
  const m = id ? LEVEL_ID.exec(id) : null;
  return m ? +m[1] * 1000 + +m[2] : 0;
}

/** One phase-1 record from an account doc and its save (save may be null). */
export function summarizeAccount(acc, save, now) {
  const days = Array.isArray(acc.activeDays) ? acc.activeDays : [];
  const cleared = Array.isArray(save?.progress?.cleared) ? save.progress.cleared : [];
  return {
    id: acc._id,
    deviceId: acc.deviceId ?? null,
    key: attributionKey(acc),
    createdAt: acc.createdAt,
    d1: acc.createdAt + 2 * DAY_MS <= now ? days.includes(1) : null,
    returned: days.some((d) => d >= 1),
    tutorialDone: save?.flags?.tutorial_done === true,
    clearedCount: cleared.length,
    ch1lv3: cleared.includes('ch1_lv3'),
    furthest: furthestLevel(cleared),
  };
}

export function median(xs) {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * Per-key rows. `objected` maps key → objector count; `sessions` is the analytics sessions with a
 * duration, each already attributed to an account id.
 *
 * Two session medians. `medianSessionMin` covers only the sessions analytics recorded, and a session is
 * only recorded once the player has met the consent / notice strip, which on the web builds sits in the
 * lobby: whoever leaves during the tutorial or ch1_lv1 has no session at all, so that median leans high.
 * `consMedianSessionMin` adds one 0-minute session for every eligible player without any session, and
 * is the one the decision rule reads (CORE_LOOP_VALIDATION §2). Objectors are not players here, so they
 * are not padded in.
 */
export function buildRows(accounts, objected, sessions) {
  const byKey = new Map();
  const row = (key) => {
    if (!byKey.has(key)) byKey.set(key, { key, accounts: [], objected: 0, durations: [], playersWithSession: new Set() });
    return byKey.get(key);
  };
  const keyOf = new Map();
  for (const a of accounts) { row(a.key).accounts.push(a); keyOf.set(a.id, a.key); }
  for (const [k, n] of Object.entries(objected ?? {})) row(k).objected += n;
  for (const s of sessions ?? []) {
    const k = keyOf.get(s.accountId);
    if (!k) continue;
    row(k).durations.push(s.durationSec);
    row(k).playersWithSession.add(s.accountId);
  }
  return [...byKey.values()].map((r) => {
    const closed = r.accounts.filter((a) => a.d1 !== null);
    const furthest = r.accounts.map((a) => a.furthest).filter(Boolean).sort((x, y) => levelRank(x) - levelRank(y));
    return {
      key: r.key,
      players: r.accounts.length,
      objected: r.objected,
      d1Eligible: closed.length,
      d1: closed.filter((a) => a.d1).length,
      returned: r.accounts.filter((a) => a.returned).length,
      tutorialDone: r.accounts.filter((a) => a.tutorialDone).length,
      ch1lv3: r.accounts.filter((a) => a.ch1lv3).length,
      medianCleared: median(r.accounts.map((a) => a.clearedCount)),
      furthestMedian: furthest.length ? furthest[(furthest.length - 1) >> 1] : null,
      furthestMax: furthest.length ? furthest[furthest.length - 1] : null,
      sessions: r.durations.length,
      playersWithSession: r.playersWithSession.size,
      medianSessionMin: r.durations.length ? median(r.durations) / 60 : null,
      consMedianSessionMin: r.accounts.length
        ? median([...r.durations, ...Array(r.accounts.length - r.playersWithSession.size).fill(0)]) / 60
        : null,
      meanSessionMin: r.durations.length ? mean(r.durations) / 60 : null,
    };
  }).sort((a, b) => b.players - a.players || a.key.localeCompare(b.key));
}

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(0)}%` : '-');
const num = (v, digits = 1) => (v === null || v === undefined ? '-' : Number(v).toFixed(digits));

export function formatTable(rows) {
  const header = ['src', 'players', 'objected', 'D1 (n/closed)', 'D1%', 'any-return%', 'sessions (players)',
    'median min (cons.)', 'median min (measured)', 'mean min', 'tutorial%', 'ch1_lv3%', 'median cleared', 'furthest median', 'furthest max'];
  const body = rows.map((r) => [
    r.key, String(r.players), String(r.objected), `${r.d1}/${r.d1Eligible}`, pct(r.d1, r.d1Eligible),
    pct(r.returned, r.players), `${r.sessions} (${r.playersWithSession})`, num(r.consMedianSessionMin), num(r.medianSessionMin), num(r.meanSessionMin),
    pct(r.tutorialDone, r.players), pct(r.ch1lv3, r.players), num(r.medianCleared, 1), r.furthestMedian ?? '-', r.furthestMax ?? '-',
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
  const line = (cells) => cells.map((c, i) => c.padEnd(widths[i])).join('  ');
  return [line(header), line(widths.map((w) => '-'.repeat(w))), ...body.map(line)].join('\n');
}

async function withDb(uriEnv, dbEnv, defaultDb, fn) {
  const uri = process.env[uriEnv];
  if (!uri) throw new Error(`${uriEnv} is not set — run this phase inside the matching container`);
  const client = new MongoClient(uri);
  await client.connect();
  try {
    return await fn(client.db(process.env[dbEnv] || defaultDb));
  } finally {
    await client.close();
  }
}

async function runAccounts(opts) {
  const from = parseUtcDate(opts.from);
  const to = parseUtcDate(opts.to, true);
  const exclude = new Set((opts.exclude ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  const now = Date.now();
  await withDb('NW_MONGO_URI', 'NW_MONGO_DB', 'notebook_wars', async (db) => {
    const inRange = { createdAt: { $gte: from, $lte: to } };
    const notExcluded = (a) => !exclude.has(a._id) && !(a.publicId && exclude.has(a.publicId));
    const proj = { _id: 1, publicId: 1, deviceId: 1, createdAt: 1, activeDays: 1, signupSrc: 1, signupPlatform: 1 };
    const objected = {};
    for (const a of await db.collection('accounts')
      .find({ ...inRange, 'flags.gdprConsent': false, deletedAt: { $exists: false }, deviceId: { $not: /^bot-/ } }, { projection: proj })
      .toArray()) {
      if (notExcluded(a)) objected[attributionKey(a)] = (objected[attributionKey(a)] ?? 0) + 1;
    }
    const accounts = (await db.collection('accounts').find({ ...inRange, ...eligibleAccountFilter() }, { projection: proj }).toArray())
      .filter(notExcluded);
    const saves = new Map();
    const ids = accounts.map((a) => a._id);
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = await db.collection('saves')
        .find({ _id: { $in: ids.slice(i, i + 500) } }, { projection: { 'save.progress.cleared': 1, 'save.flags.tutorial_done': 1 } })
        .toArray();
      for (const s of chunk) saves.set(s._id, s.save ?? null);
    }
    process.stdout.write(JSON.stringify({ kind: 'meta', from, to, generatedAt: now, objected }) + '\n');
    for (const a of accounts) process.stdout.write(JSON.stringify(summarizeAccount(a, saves.get(a._id) ?? null, now)) + '\n');
    process.stderr.write(`accounts: ${accounts.length} eligible, ${Object.values(objected).reduce((x, y) => x + y, 0)} objected\n`);
  });
}

/** Phase-1 JSON lines → { meta, accounts }. */
export function parseAccountsDump(text) {
  let meta = null;
  const accounts = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const o = JSON.parse(line);
    if (o.kind === 'meta') meta = o;
    else accounts.push(o);
  }
  if (!meta) throw new Error('no meta line — pipe in the output of the accounts phase');
  return { meta, accounts };
}

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

async function runSessions() {
  const { meta, accounts } = parseAccountsDump(await readStdin());
  const byUser = new Map(accounts.map((a) => [a.id, a.id]));
  const byDevice = new Map(accounts.filter((a) => a.deviceId).map((a) => [a.deviceId, a.id]));
  const sessions = [];
  await withDb('NW_ANALYTICS_MONGO_URI', 'NW_ANALYTICS_MONGO_DB', 'notebook_wars_analytics', async (db) => {
    const userIds = [...byUser.keys()];
    const deviceIds = [...byDevice.keys()];
    const seen = new Set();
    for (const [field, list] of [['user_id', userIds], ['device_id', deviceIds]]) {
      for (let i = 0; i < list.length; i += 500) {
        const docs = await db.collection('sessions')
          .find({ [field]: { $in: list.slice(i, i + 500) }, started_at: { $gte: new Date(meta.from) }, duration_sec: { $type: 'number' } },
            { projection: { _id: 1, user_id: 1, device_id: 1, duration_sec: 1 } })
          .toArray();
        for (const s of docs) {
          if (seen.has(s._id)) continue;
          const accountId = (s.user_id && byUser.get(s.user_id)) || byDevice.get(s.device_id);
          if (!accountId) continue;
          seen.add(s._id);
          sessions.push({ accountId, durationSec: s.duration_sec });
        }
      }
    }
  });
  const rows = buildRows(accounts, meta.objected, sessions);
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  process.stdout.write(`Signups ${day(meta.from)} .. ${day(meta.to)} (UTC), generated ${new Date(meta.generatedAt).toISOString()}\n`);
  process.stdout.write('Decision rule (CORE_LOOP_VALIDATION §2): D1 >= 10% and median min (cons.) >= 8 at n >= 30.\n'
    + 'median min (cons.) counts every player without a recorded session as one 0-minute session; (measured) is sessions only.\n\n');
  process.stdout.write(formatTable(rows) + '\n');
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { phase, opts } = parseArgs(process.argv.slice(2));
  const run = phase === 'accounts' ? runAccounts(opts) : phase === 'sessions' ? runSessions() : null;
  if (!run) {
    process.stderr.write('usage: srcAttributionReport.mjs accounts --from=YYYY-MM-DD --to=YYYY-MM-DD [--exclude=id,...]\n'
      + '       srcAttributionReport.mjs sessions < accounts.jsonl\n');
    process.exit(2);
  }
  run.catch((e) => { process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`); process.exit(1); });
}

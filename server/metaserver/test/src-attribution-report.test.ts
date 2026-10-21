// server/scripts/srcAttributionReport.mjs — the per-channel table for the core-loop validation experiment
// (CORE_LOOP_VALIDATION.md §3.2, ANALYTICS_DESIGN §3.6j). The Mongo phases only fetch; everything that
// decides a number lives in pure functions, covered here. The eligibility filter is a hand copy of
// activityDays.ts (the script runs standalone inside a container), so its parity is pinned too.
import { describe, it, expect } from 'vitest';
import { eligibleAccountFilter as metaEligibleAccountFilter } from '../src/activityDays.js';
import {
  DAY_MS, attributionKey, buildRows, eligibleAccountFilter, formatTable, furthestLevel, median, parseAccountsDump, parseArgs,
  parseUtcDate, summarizeAccount,
// @ts-expect-error — plain .mjs ops script without type declarations (same pattern as provision-mongo-users.test.ts).
} from '../../scripts/srcAttributionReport.mjs';

const NOW = Date.UTC(2026, 10, 10);

describe('srcAttributionReport', () => {
  it('uses the same eligibility filter as the server retention report', () => {
    expect(JSON.stringify(eligibleAccountFilter())).toBe(JSON.stringify(metaEligibleAccountFilter()));
    const meta = metaEligibleAccountFilter() as { deviceId: { $not: RegExp } };
    expect(String(eligibleAccountFilter().deviceId.$not)).toBe(String(meta.deviceId.$not));
  });

  it('keys a row by the recruiting tag, else by the signup platform', () => {
    expect(attributionKey({ signupSrc: 'reddit_rts', signupPlatform: 'site' })).toBe('reddit_rts');
    expect(attributionKey({ signupPlatform: 'itch' })).toBe('platform:itch');
    expect(attributionKey({})).toBe('platform:unknown');
  });

  it('parses UTC day bounds and arguments', () => {
    expect(parseUtcDate('2026-10-21')).toBe(Date.UTC(2026, 9, 21));
    expect(parseUtcDate('2026-10-21', true)).toBe(Date.UTC(2026, 9, 22) - 1);
    expect(() => parseUtcDate('21.10.2026')).toThrow();
    expect(parseArgs(['accounts', '--from=2026-10-21', '--exclude=a,b'])).toEqual({ phase: 'accounts', opts: { from: '2026-10-21', exclude: 'a,b' } });
  });

  it('orders levels by chapter, then level number', () => {
    expect(furthestLevel(['ch1_lv9', 'ch1_lv10', 'ch2_lv1', 'bogus'])).toBe('ch2_lv1');
    expect(furthestLevel(['ch1_lv2', 'ch1_lv10'])).toBe('ch1_lv10');
    expect(furthestLevel([])).toBeNull();
  });

  it('leaves D1 open until the second 24h window has closed', () => {
    const fresh = summarizeAccount({ _id: 'a', createdAt: NOW - DAY_MS, activeDays: [0, 1] }, null, NOW);
    expect(fresh.d1).toBeNull();
    expect(fresh.returned).toBe(true);
    const closed = summarizeAccount({ _id: 'b', createdAt: NOW - 2 * DAY_MS, activeDays: [0, 3] },
      { progress: { cleared: ['ch1_lv1', 'ch1_lv3'] }, flags: { tutorial_done: true } }, NOW);
    expect(closed).toMatchObject({ d1: false, returned: true, tutorialDone: true, clearedCount: 2, ch1lv3: true, furthest: 'ch1_lv3' });
  });

  it('builds per-key rows with D1 over closed windows only and session minutes', () => {
    const acc = (id: string, key: string, d1: boolean | null, returned: boolean, furthest: string | null) =>
      ({ id, deviceId: `dev-${id}`, key, createdAt: 0, d1, returned, tutorialDone: true, clearedCount: furthest ? 1 : 0, ch1lv3: false, furthest });
    const rows = buildRows(
      [acc('a', 'reddit_rts', true, true, 'ch1_lv5'), acc('b', 'reddit_rts', false, false, 'ch1_lv2'), acc('c', 'reddit_rts', null, true, null),
        acc('d', 'platform:itch', false, false, null)],
      { reddit_rts: 2, 'platform:web': 1 },
      [{ accountId: 'a', durationSec: 600 }, { accountId: 'a', durationSec: 300 }, { accountId: 'b', durationSec: 120 }, { accountId: 'zz', durationSec: 9 }],
    );
    const rts = rows.find((r: { key: string }) => r.key === 'reddit_rts');
    expect(rts).toMatchObject({
      players: 3, objected: 2, d1Eligible: 2, d1: 1, returned: 2, sessions: 3, playersWithSession: 2,
      medianSessionMin: 5, meanSessionMin: 1020 / 3 / 60, furthestMedian: 'ch1_lv2', furthestMax: 'ch1_lv5',
      // c has no session: padded in as one 0-minute session → median of [0, 120, 300, 600] = 210 s.
      consMedianSessionMin: 3.5,
    });
    expect(rows.find((r: { key: string }) => r.key === 'platform:web'))
      .toMatchObject({ players: 0, objected: 1, medianSessionMin: null, consMedianSessionMin: null });
    // Nobody reached a recorded session: measured has nothing to say, the conservative median is 0.
    expect(rows.find((r: { key: string }) => r.key === 'platform:itch'))
      .toMatchObject({ players: 1, sessions: 0, medianSessionMin: null, consMedianSessionMin: 0 });
    expect(rows[0].key).toBe('reddit_rts');
    const table = formatTable(rows);
    expect(table).toContain('reddit_rts');
    expect(table).toContain('1/2');
    expect(table).toContain('median min (cons.)');
    expect(table).toContain('median min (measured)');
  });

  it('pads unmeasured players in, so early leavers pull the conservative median down', () => {
    const acc = (id: string) =>
      ({ id, deviceId: `dev-${id}`, key: 'reddit_td', createdAt: 0, d1: null, returned: false, tutorialDone: false, clearedCount: 0, ch1lv3: false, furthest: null });
    // Two long sessions from the one player who reached the lobby; three players who never did.
    const [r] = buildRows([acc('a'), acc('b'), acc('c'), acc('d')], {}, [
      { accountId: 'a', durationSec: 900 }, { accountId: 'a', durationSec: 1200 },
    ]);
    expect(r.medianSessionMin).toBe(17.5);
    expect(r.consMedianSessionMin).toBe(0);
  });

  it('median handles even and empty inputs', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it('reads the phase-1 dump and refuses one without its meta line', () => {
    const dump = `${JSON.stringify({ kind: 'meta', from: 0, to: 1, generatedAt: 2, objected: {} })}\n${JSON.stringify({ id: 'a', key: 'x' })}\n`;
    expect(parseAccountsDump(dump).accounts).toHaveLength(1);
    expect(() => parseAccountsDump('{"id":"a"}\n')).toThrow(/meta/);
  });
});

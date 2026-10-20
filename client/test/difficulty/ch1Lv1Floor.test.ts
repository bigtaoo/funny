// ─────────────────────────────────────────────────────────────────────────────
// ch1_lv1 floor — the first real match must be winnable by a player who never builds.
//
// CrazyGames ch1_lv1 losers (2026-10) built nothing and only dropped units; before the
// non-unit hand cap their hand clogged with tower/meteor/barracks within ~9 s and every
// unit-only strategy lost. These checks pin the floor the cap restores (ONBOARDING_DESIGN §18):
//   - doing nothing still loses (the level is not a free win);
//   - unit-only play at a human pace wins on every eval seed;
//   - a "tower first, then units" player wins inside the 35–75 s window.
// ─────────────────────────────────────────────────────────────────────────────

import { describe, expect, it } from 'vitest';
import { runScripted } from '../scriptedPlayers';
import { EVAL_SEEDS } from '../difficultySim';

const LEVEL = 'ch1_lv1';

describe('ch1_lv1 floor (ONBOARDING_DESIGN §18)', () => {
  it('an idle player loses on every eval seed', () => {
    for (const seed of EVAL_SEEDS) {
      const r = runScripted(LEVEL, { strategy: 'idle', seed });
      expect(r.reachedGameOver, `seed ${seed}`).toBe(true);
      expect(r.win, `seed ${seed}`).toBe(false);
    }
  });

  it('a unit-only player wins on every eval seed at a 1.5 s and 2.5 s play gap', () => {
    for (const gapSec of [1.5, 2.5]) {
      for (const seed of EVAL_SEEDS) {
        const r = runScripted(LEVEL, { strategy: 'units-react', gapSec, seed });
        expect(r.win, `units-react gap ${gapSec} seed ${seed}`).toBe(true);
        expect(r.buildingsPlayed).toBe(0);
      }
    }
  });

  it('unit-only play into random lanes still wins at a 2.5 s gap', () => {
    for (const seed of EVAL_SEEDS) {
      const r = runScripted(LEVEL, { strategy: 'units-random', gapSec: 2.5, seed });
      expect(r.win, `units-random seed ${seed}`).toBe(true);
    }
  });

  it('a tower-then-units player wins within 35–75 s', () => {
    for (const seed of EVAL_SEEDS) {
      const r = runScripted(LEVEL, { strategy: 'build-then-units', gapSec: 2.5, seed });
      expect(r.win, `seed ${seed}`).toBe(true);
      expect(r.seconds, `seed ${seed}`).toBeGreaterThanOrEqual(35);
      expect(r.seconds, `seed ${seed}`).toBeLessThanOrEqual(75);
    }
  });
});

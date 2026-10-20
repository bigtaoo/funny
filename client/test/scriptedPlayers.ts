// ─────────────────────────────────────────────────────────────────────────────
// Scripted "new player" strategies for first-level difficulty checks.
//
// The baseline AI in difficultySim.ts plays like a serious player: it holds every incoming
// lane, builds a tower skeleton, a barracks and upgrades the base. Real first-match players
// on the web portals mostly do not — CrazyGames ch1_lv1 losers (2026-10) built nothing and
// only dropped units. This module runs a level against a handful of deliberately naive,
// human-paced strategies so a level JSON change can be checked against the players it is
// actually meant for (CORE_LOOP_VALIDATION §3.1, ONBOARDING_DESIGN §18).
// ─────────────────────────────────────────────────────────────────────────────

import { createGameEngine } from '@nw/engine/GameEngine';
import { CAMPAIGN_LEVELS } from '@nw/engine/campaign/levels';
import type { GameConfig } from '@nw/engine/types';
import { Side, CardType, GamePhase } from '@nw/engine/types';
import { ATTACK_LANES } from '@nw/engine/config';
import { fromFp } from '@nw/engine/math/fixed';
import type { LevelDefinition } from '@nw/engine/campaign/LevelDefinition';
import { computeStars, buildStarContext } from '@nw/engine/campaign/stars';

const TICK_DT = 1 / 30;
const TICK_RATE = 30;

type Engine = ReturnType<typeof createGameEngine>;

export type ScriptedStrategy =
  /** Never plays a card. */
  | 'idle'
  /** Unit cards only, each into the lane whose enemy is closest to our base (empty board: centre lane). */
  | 'units-react'
  /** Unit cards only, each into a pseudo-random attack lane, ignoring where enemies are. */
  | 'units-random'
  /** Unit cards only, all into one lane next to the base (col 4). */
  | 'units-one-lane'
  /** One arrow tower in the most threatened lane as soon as affordable, then units-react. */
  | 'build-then-units';

export const SCRIPTED_STRATEGIES: readonly ScriptedStrategy[] = [
  'idle', 'units-react', 'units-random', 'units-one-lane', 'build-then-units',
];

export interface ScriptedOptions {
  strategy: ScriptedStrategy;
  /** Minimum seconds between two plays — a first-match human drags a card every few seconds, not 8×/s. */
  gapSec?: number;
  /** Seconds before the first play (reading the screen). */
  firstPlaySec?: number;
  /** Seed override (deal order); also seeds the random-lane picker. */
  seed?: number;
  maxTicks?: number;
}

export interface ScriptedResult {
  strategy: ScriptedStrategy;
  win: boolean;
  /** False when cut off by maxTicks. */
  reachedGameOver: boolean;
  seconds: number;
  finalBaseHp: number;
  minBaseHp: number;
  stars: 0 | 1 | 2 | 3;
  cardsPlayed: number;
  buildingsPlayed: number;
}

/** Lane of the enemy closest to our base (row 0); -1 if no enemy is on the board. */
function closestEnemyLane(engine: Engine): number {
  let lane = -1, row = Infinity;
  for (const u of engine.state.board.units.values()) {
    if (u.isDead || u.side !== Side.Top) continue;
    if (u.row < row && (ATTACK_LANES as readonly number[]).includes(u.col)) { row = u.row; lane = u.col; }
  }
  return lane;
}

export function runScripted(levelOrId: string | LevelDefinition, opts: ScriptedOptions): ScriptedResult {
  const level = typeof levelOrId === 'string' ? CAMPAIGN_LEVELS[levelOrId] : levelOrId;
  if (!level) throw new Error(`unknown level: ${String(levelOrId)}`);
  const seed = opts.seed ?? level.seed;
  const config: GameConfig = {
    seed,
    players: [{ id: 0 }, { id: 1 }],
    mode: 'campaign',
    level,
    cardInstances: [],
  };
  const engine = createGameEngine(config);
  const gapTicks = Math.round((opts.gapSec ?? 2) * TICK_RATE);
  let nextPlayTick = Math.round((opts.firstPlaySec ?? 2) * TICK_RATE);
  const maxTicks = opts.maxTicks ?? 240 * TICK_RATE;
  let rng = (seed >>> 0) || 1;
  const nextRandom = (): number => { rng = (rng * 1103515245 + 12345) >>> 0; return rng; };

  let cardsPlayed = 0, buildingsPlayed = 0;
  let minBaseHp = fromFp(engine.state.bottomPlayer.baseHp_fp);
  let tick = 0;

  const findCard = (kind: CardType): number => {
    const slots = engine.state.bottomPlayer.hand.slots;
    const ink = engine.state.bottomPlayer.ink;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (s && s.card.cardType === kind && s.card.cost <= ink) return i;
    }
    return -1;
  };

  while (engine.state.phase !== GamePhase.GameOver && tick < maxTicks) {
    if (opts.strategy !== 'idle' && tick >= nextPlayTick) {
      let played = false;
      if (opts.strategy === 'build-then-units' && buildingsPlayed === 0) {
        // Wait for the tower rather than spending the ink on units first.
        const slots = engine.state.bottomPlayer.hand.slots;
        const towerIdx = slots.findIndex((s) => s?.card.buildingType === 'arrow_tower');
        if (towerIdx >= 0 && slots[towerIdx]!.card.cost <= engine.state.bottomPlayer.ink) {
          const lane = closestEnemyLane(engine);
          engine.playCard(towerIdx, lane >= 0 ? lane : 4);
          buildingsPlayed++; played = true;
        } else if (towerIdx < 0) {
          played = playUnit();
        }
      } else {
        played = playUnit();
      }
      if (played) { cardsPlayed++; nextPlayTick = tick + gapTicks; }
    }
    engine.tick(TICK_DT);
    tick++;
    const bh = fromFp(engine.state.bottomPlayer.baseHp_fp);
    if (bh < minBaseHp) minBaseHp = bh;
  }

  function playUnit(): boolean {
    const idx = findCard(CardType.Unit);
    if (idx < 0) return false;
    let lane: number;
    if (opts.strategy === 'units-random') lane = ATTACK_LANES[nextRandom() % ATTACK_LANES.length]!;
    else if (opts.strategy === 'units-one-lane') lane = 4;
    else { lane = closestEnemyLane(engine); if (lane < 0) lane = 4; }
    engine.playCard(idx, lane);
    return true;
  }

  const win = engine.state.winner === Side.Bottom;
  const stats = engine.state.snapshotStats();
  const summary = engine.state.snapshotSummary();
  const stars = win
    ? computeStars(level.rewards?.starThresholds, buildStarContext(level, {
        damageTakenByBase: stats[0].damageTakenByBase,
        elapsedTicks: summary.elapsedTicks,
        enemyLeaks: summary.enemyLeaks,
        escortMinHpPct: summary.escortMinHpPct,
        unitsKilled: stats[0].unitsKilled,
      }))
    : 0;
  return {
    strategy: opts.strategy,
    win,
    reachedGameOver: engine.state.phase === GamePhase.GameOver,
    seconds: Math.round((tick / TICK_RATE) * 10) / 10,
    finalBaseHp: fromFp(engine.state.bottomPlayer.baseHp_fp),
    minBaseHp,
    stars,
    cardsPlayed,
    buildingsPlayed,
  };
}

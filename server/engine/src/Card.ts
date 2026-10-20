import { CARD_DEFINITIONS, CARD_REFRESH_TICKS, HAND_SIZE } from './config';
import { Prng } from './math/prng';
import { CardType, type CardDefinition } from './types';

// ─── Draw policy ─────────────────────────────────────────────────────────────

/**
 * Determines which card is drawn next.
 * MVP: uniform random from the full pool.
 * Future: weighted by phase, tier, base level — replace implementation only.
 */
export interface ICardDrawPolicy {
  /**
   * @param heldNonUnits  Non-unit cards (buildings / spells) in the *other* hand slots at draw
   *                      time. Policies built with a non-unit cap use it; others ignore it.
   */
  draw(heldNonUnits?: number): CardDefinition;
  /**
   * Mid-battle card unlock (level `cardUnlocks`, ONBOARDING_DESIGN §17.1): add `card` to the pool and make
   * it the very next draw. Deterministic — called from the engine step at a fixed tick.
   */
  unlock?(card: CardDefinition): void;
}

export class UniformCardDrawPolicy implements ICardDrawPolicy {
  private readonly pool: CardDefinition[];
  private forced: CardDefinition[] = [];

  /**
   * @param maxNonUnits  Level `maxNonUnitCardsInHand` (ONBOARDING_DESIGN §18): once the other
   *                     slots hold this many non-unit cards, draw from the unit cards only.
   *                     Undefined = plain uniform draw (every non-capped level, all PvP).
   */
  constructor(private readonly prng: Prng, pool?: readonly CardDefinition[], private readonly maxNonUnits?: number) {
    this.pool = [...(pool && pool.length > 0 ? pool : CARD_DEFINITIONS)];
  }

  unlock(card: CardDefinition): void {
    if (!this.pool.some((c) => c.id === card.id)) this.pool.push(card);
    this.forced.push(card);
  }

  draw(heldNonUnits = 0): CardDefinition {
    const f = this.forced.shift();
    if (f) return f;
    if (this.maxNonUnits !== undefined && heldNonUnits >= this.maxNonUnits) {
      const units = this.pool.filter((c) => c.cardType === CardType.Unit);
      if (units.length > 0) return units[this.prng.nextInt(units.length)]!;
    }
    const idx = this.prng.nextInt(this.pool.length);
    return this.pool[idx]!;
  }
}

/**
 * Scripted draw policy for the dedicated tutorial level `ch0_tutorial` (ONBOARDING_DESIGN §3.3).
 *
 * The first draws deterministically return the teaching cards in beat order
 * (infantry → tower → meteor) so the tutorial director always finds
 * them in a known hand slot; every later draw pulls deterministically from a
 * filler pool that *excludes* the teaching cards, so refilling a played teaching
 * card never wastes another and never duplicates one. This is a pure-engine,
 * seed-deterministic component — it never calls Math.random and so preserves replay / arbitration.
 *
 * Why not search a "magic seed" of {@link UniformCardDrawPolicy}? The draw
 * *request order* is coupled to the player's click timing, HAND_SIZE, and cooldown
 * constants, so any balance change would silently shuffle the teaching cards out of
 * position (§3.3 note). This policy is immune to all of that.
 */
export class TutorialDrawPolicy implements ICardDrawPolicy {
  private idx = 0;
  private readonly filler: CardDefinition[];
  private forced: CardDefinition[] = [];

  constructor(
    private readonly script: readonly CardDefinition[],
    filler: readonly CardDefinition[],
    private readonly prng: Prng,
  ) {
    this.filler = [...filler];
  }

  unlock(card: CardDefinition): void {
    if (!this.filler.some((c) => c.id === card.id)) this.filler.push(card);
    this.forced.push(card);
  }

  draw(): CardDefinition {
    if (this.idx < this.script.length) return this.script[this.idx++]!;
    const f = this.forced.shift();
    if (f) return f;
    const pool = this.filler.length > 0 ? this.filler : this.script;
    return pool[this.prng.nextInt(pool.length)]!;
  }
}

// ─── Hand slot ────────────────────────────────────────────────────────────────

/** One slot in the player's hand. */
export interface HandSlot {
  card: CardDefinition;
  /** Ticks remaining before auto-refresh. Counts down to 0. */
  refreshRemainingTicks: number;
  /** Original duration set when the card was drawn (for client progress bar). */
  refreshDurationTicks: number;
}

// ─── Hand ─────────────────────────────────────────────────────────────────────

export class Hand {
  readonly slots: (HandSlot | null)[];

  constructor() {
    this.slots = new Array(HAND_SIZE).fill(null);
  }

  /** Place a card into a slot with a given refresh timer. */
  drawIntoSlot(index: number, card: CardDefinition, refreshDurationTicks: number): void {
    this.slots[index] = {
      card,
      refreshRemainingTicks: refreshDurationTicks,
      refreshDurationTicks,
    };
  }

  /**
   * Play the card at `index`. Clears the slot and returns the card, or null if empty.
   */
  play(index: number): CardDefinition | null {
    const slot = this.slots[index] ?? null;
    this.slots[index] = null;
    return slot?.card ?? null;
  }

  /**
   * Decrement all occupied slot timers by one tick.
   * Returns the indices of slots whose timer reached 0 (auto-refresh needed).
   */
  tickTimers(): number[] {
    const expired: number[] = [];
    for (let i = 0; i < HAND_SIZE; i++) {
      const slot = this.slots[i];
      if (!slot) continue;
      slot.refreshRemainingTicks--;
      if (slot.refreshRemainingTicks <= 0) {
        expired.push(i);
      }
    }
    return expired;
  }

  /** Non-unit cards (buildings / spells) in every slot except `exceptIndex`. */
  countNonUnits(exceptIndex: number): number {
    let n = 0;
    for (let i = 0; i < HAND_SIZE; i++) {
      const slot = this.slots[i];
      if (i !== exceptIndex && slot && slot.card.cardType !== CardType.Unit) n++;
    }
    return n;
  }

  /** Convenience accessor — same card array shape as old API for AI compat. */
  get cards(): (CardDefinition | null)[] {
    return this.slots.map((s) => s?.card ?? null);
  }

  hasCards(): boolean {
    return this.slots.some((s) => s !== null);
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Compute the refresh duration for a freshly drawn card.
 * On initial deal, add a random stagger offset so slots don't all expire together.
 *
 * @param staggerTicks  Random offset in [0, CARD_REFRESH_INITIAL_OFFSET_MAX].
 *                      Pass 0 for cards drawn mid-game (after play or expiry).
 */
export function cardRefreshDuration(staggerTicks = 0): number {
  return CARD_REFRESH_TICKS + staggerTicks;
}

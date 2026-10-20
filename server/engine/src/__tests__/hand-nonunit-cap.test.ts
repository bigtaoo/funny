/**
 * Level `maxNonUnitCardsInHand` (ONBOARDING_DESIGN §18): once the other hand slots hold the cap of
 * non-unit cards, further draws are unit cards only — a player who only drops soldiers can no longer
 * be dealt an all-building hand on ch1_lv1.
 */

import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { UniformCardDrawPolicy } from '../Card';
import { CARD_DEFINITIONS } from '../config';
import { createGameEngine } from '../GameEngine';
import { CAMPAIGN_LEVELS } from '../campaign/levels';
import { parseLevelDefinition } from '../campaign/levelSchema';
import { Prng } from '../math/prng';
import { CardType } from '../types';
import type { CardDefinition } from '../types';

const pool = (ids: string[]): CardDefinition[] => CARD_DEFINITIONS.filter((c) => ids.includes(c.id));
const LV1_POOL = pool(['infantry_1', 'tower_1', 'meteor_1', 'archer_1', 'barracks_1']);

test('capped policy draws only units once the other slots hold the cap', () => {
  const policy = new UniformCardDrawPolicy(new Prng(7), LV1_POOL, 2);
  for (let i = 0; i < 200; i++) assert.equal(policy.draw(2).cardType, CardType.Unit);
});

test('capped policy below the cap still draws non-units', () => {
  const policy = new UniformCardDrawPolicy(new Prng(7), LV1_POOL, 2);
  const drawn = Array.from({ length: 200 }, () => policy.draw(1));
  assert.ok(drawn.some((c) => c.cardType !== CardType.Unit));
});

test('uncapped policy ignores the held count', () => {
  const policy = new UniformCardDrawPolicy(new Prng(7), LV1_POOL);
  const drawn = Array.from({ length: 200 }, () => policy.draw(6));
  assert.ok(drawn.some((c) => c.cardType !== CardType.Unit));
});

test('ch1_lv1 hand never holds more than 2 non-unit cards while the player plays nothing', () => {
  const level = CAMPAIGN_LEVELS['ch1_lv1']!;
  assert.equal(level.maxNonUnitCardsInHand, 2);
  for (const seed of [65537, 1234567, 99991, 424242, 7777]) {
    const engine = createGameEngine({ seed, players: [{ id: 0 }, { id: 1 }], mode: 'campaign', level, cardInstances: [] });
    for (let t = 0; t < 30 * 40; t++) {
      engine.tick(1 / 30);
      const nonUnits = engine.state.bottomPlayer.hand.slots.filter((s) => s && s.card.cardType !== CardType.Unit).length;
      assert.ok(nonUnits <= 2, `seed ${seed} tick ${t}: ${nonUnits} non-unit cards in hand`);
    }
  }
});

test('levelSchema accepts a non-negative integer cap and rejects a negative one', () => {
  const raw = JSON.parse(JSON.stringify(CAMPAIGN_LEVELS['ch1_lv1']!)) as Record<string, unknown>;
  assert.equal(parseLevelDefinition({ ...raw, maxNonUnitCardsInHand: 2 }).maxNonUnitCardsInHand, 2);
  assert.throws(() => parseLevelDefinition({ ...raw, maxNonUnitCardsInHand: -1 }));
});

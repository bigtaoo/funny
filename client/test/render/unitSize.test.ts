/**
 * unitSize.test.ts — the board-unit size factor (render/unitSize.ts, ADR-109).
 *
 * Unit tier heights are literal design px while the board cell is `floor(70·k)` (landscape) /
 * `floor(84·k)` (portrait). ADR-105's 2026-10-08 amendment capped units at `min(1, cell / 54)`,
 * which left a Medium unit at ~0.77 cell on a 1568×744 desktop — too small to read in the first
 * minute. ADR-109 sizes every tier off the cell instead: Medium is `UNIT_M_CELLS` (1.25) cells on
 * every board, and S/L/XL keep their 46/54/64/81 proportions to it.
 *
 * Cell sizes come from the real `createLayout`, so a layout constant change shows up here as a
 * changed cell rather than as silently resized units.
 */
import { describe, it, expect } from 'vitest';
import { UnitType } from '@nw/engine/types';
import { createLayout } from '../../src/layout/ScalingManager';
import {
  BUILDING_BASE_SIZE, BUILDING_CELLS, SizeTier, TARGET_SCREEN_PX, UNIT_M_CELLS, UNIT_SIZE_TIER,
  boardBuildingSize, boardUnitHeight, unitSizeScale,
} from '../../src/render/unitSize';

const cellAt = (w: number, h: number): number => createLayout(w, h).cellSize;
const TIERS = [SizeTier.Small, SizeTier.Medium, SizeTier.Large, SizeTier.Giant];
const typeOf = (tier: SizeTier): UnitType =>
  (Object.keys(UNIT_SIZE_TIER) as UnitType[]).find((t) => UNIT_SIZE_TIER[t] === tier)!;

describe('unitSizeScale — Medium is UNIT_M_CELLS cells on every board', () => {
  it.each([
    ['722×406 (CrazyGames preview tile)', 722, 406, 42],
    ['1100×574 (CrazyGames reviewer canvas)', 1100, 574, 60],
    ['1568×744 desktop', 1568, 744, 70],
    ['1920×1080', 1920, 1080, 70],
    ['390×844 phone (portrait)', 390, 844, 60],
    ['360×640 phone (portrait)', 360, 640, 56],
    ['800×1280 tablet (portrait)', 800, 1280, 84],
  ])('%s', (_name, w, h, cell) => {
    expect(cellAt(w, h)).toBe(cell);
    expect(boardUnitHeight(UnitType.Infantry, cell) / cell).toBeCloseTo(UNIT_M_CELLS, 9);
  });

  it('lands in the 1.2–1.5 cell readability band for Medium', () => {
    expect(UNIT_M_CELLS).toBeGreaterThanOrEqual(1.2);
    expect(UNIT_M_CELLS).toBeLessThanOrEqual(1.5);
  });

  it('keeps the S/M/L/XL proportions', () => {
    for (const cell of [42, 60, 70, 84]) {
      const m = boardUnitHeight(UnitType.Infantry, cell);
      for (const tier of TIERS) {
        expect(boardUnitHeight(typeOf(tier), cell) / m)
          .toBeCloseTo(TARGET_SCREEN_PX[tier] / TARGET_SCREEN_PX[SizeTier.Medium], 9);
      }
    }
  });

  it('is linear in the cell size', () => {
    expect(unitSizeScale(54 / UNIT_M_CELLS)).toBeCloseTo(1, 9);
    expect(unitSizeScale(140) / unitSizeScale(70)).toBeCloseTo(2, 9);
  });

  it('a missing or non-positive cell size (headless stubs) means the literal tier size', () => {
    expect(unitSizeScale(undefined)).toBe(1);
    expect(unitSizeScale(0)).toBe(1);
    expect(unitSizeScale(Number.NaN)).toBe(1);
    for (const tier of TIERS) expect(boardUnitHeight(typeOf(tier), undefined)).toBe(TARGET_SCREEN_PX[tier]);
  });
});

describe('boardBuildingSize — buildings follow the cell too', () => {
  it('is BUILDING_CELLS cells, rounded', () => {
    for (const cell of [42, 60, 70, 84]) {
      expect(boardBuildingSize(cell)).toBe(Math.round(cell * BUILDING_CELLS));
    }
  });

  it('stays below a Medium unit so a tower does not dwarf the units next to it', () => {
    for (const cell of [42, 60, 70, 84]) {
      expect(boardBuildingSize(cell)).toBeLessThan(boardUnitHeight(UnitType.Infantry, cell));
    }
  });

  it('falls back to the local sprite size without a cell', () => {
    expect(boardBuildingSize(undefined)).toBe(BUILDING_BASE_SIZE);
    expect(boardBuildingSize(0)).toBe(BUILDING_BASE_SIZE);
  });
});

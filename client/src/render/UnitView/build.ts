// UnitView's sprite construction (stickman-container acquire/pool-reuse/build, circle-placeholder
// build, faction-marker/draft-body painting), extracted as form① free functions
// (claudedocs/client-modules.md "单文件 500 行收敛"). All host collections are plain readonly Map/
// ObjectPool references, mutated in place — no getter/setter needed.
import * as PIXI from 'pixi.js-legacy';
import { Side, UnitType } from '@nw/engine/types';
import type { UnitViewUnit } from '../viewInput';
import { ObjectPool } from '../../cache/ObjectPool';
import { StickmanRuntime } from '../stickman/StickmanRuntime';
import type { TaoAsset } from '../stickman/StickmanRuntime';
import { FrameRuntime } from '../frames/FrameRuntime';
import type { FrameSheet } from '../frames/frameSheet';
import type { UnitRuntime, UnitRuntimeOptions } from '../unitRuntime';
import { fx } from '../theme';
import { drawStickmanDraft, draftTexture } from '../stickmanDraft';
import { boardUnitHeight } from '../unitSize';
import { barSprite } from '../barSprite';
import {
  DRAFT_SEED, drawFactionMarker, factionMarkerTexture, stickmanHpBarY,
  RADIUS, MARKER_Y, hpBarSize,
} from './assets';

export interface BuildHost {
  readonly pool: ObjectPool<PIXI.Container>;
  readonly stickmanPools: Map<string, Array<{ wrapper: PIXI.Container; runtime: UnitRuntime }>>;
  readonly stickmanPoolKeys: Map<number, string>;
  readonly stickmanRuntimes: Map<number, UnitRuntime>;
  /** Baked frame sheets (FRAME_ASSETS) that have loaded; they win over the type's default .tao. */
  readonly frameSheets: Map<UnitType, FrameSheet>;
  readonly localSkinAssets: Map<UnitType, TaoAsset>;
  readonly opponentSkinAssets: Map<UnitType, TaoAsset>;
  /** Frame sheets of equipped skins (SKIN_FRAME_ASSETS); they win over the same side's skin .tao. */
  readonly localSkinSheets: Map<UnitType, FrameSheet>;
  readonly opponentSkinSheets: Map<UnitType, FrameSheet>;
  readonly assets: Map<UnitType, TaoAsset>;
  readonly localSide: Side;
  /**
   * The board's cell size (design px) — sizes every unit through `boardUnitHeight`, which shrinks
   * units on small cells so they stay inside their lane. Undefined (headless stubs) = full size.
   */
  readonly cellSize: number | undefined;
  applyGear(runtime: UnitRuntime, unit: UnitViewUnit): void;
}

/**
 * Screen-relative side: the local player always renders at the bottom, the
 * opponent at the top — regardless of which game side (owner) they are. Drives
 * both sprite mirroring and faction tint so the joiner's view matches a vs-AI
 * view (own units face up un-mirrored, enemy units mirrored), never flipped twice.
 */
function renderSide(host: BuildHost, unit: UnitViewUnit): Side {
  return unit.side === host.localSide ? Side.Bottom : Side.Top;
}

/**
 * A skin only ever re-skins its owner's own units (S3-4 rule, 2026-08-01 fix): the local player's
 * equipped skins render on their own side, the opponent's (if known — real PvP only, never AI/bot)
 * render on the opponent's side. A same-type unit on the other side always falls back to the
 * default look, exactly like an opponent with nothing equipped.
 */
export function acquireSprite(host: BuildHost, unit: UnitViewUnit): PIXI.Container {
  const isLocal = unit.side === host.localSide;
  // A skin redrawn as a frame sheet wins first; its pool bucket is side-scoped like a skinned .tao's.
  const skinSheet = (isLocal ? host.localSkinSheets : host.opponentSkinSheets).get(unit.unitType);
  if (skinSheet) {
    const key = `${unit.unitType}:frames:${isLocal ? 'local' : 'opp'}`;
    return buildStickmanContainer(host, unit, key, o => new FrameRuntime(skinSheet, o));
  }
  const skinned = (isLocal ? host.localSkinAssets : host.opponentSkinAssets).get(unit.unitType);
  // A skin still on its .tao keeps the bone rig; otherwise the type's baked sheet wins.
  const sheet = skinned ? undefined : host.frameSheets.get(unit.unitType);
  if (sheet) {
    return buildStickmanContainer(host, unit, `${unit.unitType}:frames`, o => new FrameRuntime(sheet, o));
  }
  const asset = skinned ?? host.assets.get(unit.unitType);
  if (asset) {
    return buildStickmanContainer(host, unit, poolKey(host, unit.unitType, isLocal), o => new StickmanRuntime(asset, o));
  }
  return buildCircleContainer(host, unit);
}

/**
 * Whether {@link acquireSprite} would now build a real figure (frame sheet or rig) for `unit`
 * instead of the procedural draft placeholder — i.e. some art for it has finished loading. Mirrors
 * acquireSprite's own lookup order so the two can't disagree; UnitView polls it to swap a unit that
 * spawned as a placeholder over to its art the moment that art arrives (see UnitView.sync).
 */
export function hasUnitArt(host: BuildHost, unit: UnitViewUnit): boolean {
  const isLocal = unit.side === host.localSide;
  return (isLocal ? host.localSkinSheets : host.opponentSkinSheets).has(unit.unitType)
    || (isLocal ? host.localSkinAssets : host.opponentSkinAssets).has(unit.unitType)
    || host.frameSheets.has(unit.unitType)
    || host.assets.has(unit.unitType);
}

/**
 * Pool bucket key for a unit's stickman (wrapper + runtime) pair. Plain `unitType` for the common
 * case (no skin override on the relevant side — the vast majority of types, always). Types with a
 * skin equipped on this unit's own side get a distinct suffixed key so a skinned pooled instance is
 * never handed back out for a differently-skinned (or unskinned) reuse — `StickmanRuntime` binds its
 * textures at construction and can't swap them on reset (see {@link acquireSprite}).
 */
function poolKey(host: BuildHost, unitType: UnitType, isLocal: boolean): string {
  const skinMap = isLocal ? host.localSkinAssets : host.opponentSkinAssets;
  return skinMap.has(unitType) ? `${unitType}:${isLocal ? 'local' : 'opp'}` : unitType;
}

// ─── Stickman container (unit type with a loaded .tao asset) ───────────────

function buildStickmanContainer(
  host: BuildHost, unit: UnitViewUnit, key: string, create: (options: UnitRuntimeOptions) => UnitRuntime,
): PIXI.Container {
  const side    = renderSide(host, unit);
  const mirrorX = side === Side.Top;
  const targetHeight = boardUnitHeight(unit.unitType, host.cellSize);
  host.stickmanPoolKeys.set(unit.id, key);

  // Reuse a pooled (wrapper + runtime) pair of the same bucket when available.
  const pooled = host.stickmanPools.get(key)?.pop();
  if (pooled) {
    pooled.runtime.reset({ mirrorX, targetHeight });
    pooled.wrapper.visible = true;
    pooled.wrapper.alpha   = 1;
    pooled.wrapper.scale.set(1);
    // A pooled wrapper may be reused for the opposite side — recolor + reposition.
    const markerSprite = pooled.wrapper.getChildByName('factionMarkerSprite') as PIXI.Sprite | null;
    const markerGfx     = pooled.wrapper.getChildByName('factionMarker') as PIXI.Graphics | null;
    if (markerSprite && markerGfx) drawUnitMarker(markerSprite, markerGfx, pooled.runtime, side);
    const hpBg   = pooled.wrapper.getChildByName('hpBg')   as PIXI.Sprite;
    const hpFill = pooled.wrapper.getChildByName('hpFill') as PIXI.Sprite;
    hpBg.visible = false;
    hpFill.visible = false;
    host.applyGear(pooled.runtime, unit);
    host.stickmanRuntimes.set(unit.id, pooled.runtime);
    return pooled.wrapper;
  }

  const wrapper = new PIXI.Container();
  wrapper.visible = true;

  // Faction ground marker — drawn first so it sits behind the figure (under the shadow).
  const markerSprite = new PIXI.Sprite(); markerSprite.name = 'factionMarkerSprite'; markerSprite.anchor.set(0.5);
  const markerGfx     = new PIXI.Graphics(); markerGfx.name = 'factionMarker';

  const runtime = create({ mirrorX, targetHeight });
  host.stickmanRuntimes.set(unit.id, runtime);
  host.applyGear(runtime, unit);
  drawUnitMarker(markerSprite, markerGfx, runtime, side);

  // ── HP bar (positioned above the character's head) ────────────────────
  // Tier-aware: clears the crown at the unit's rendered height (see stickmanHpBarY).
  const HP_BAR_Y_STICKMAN = stickmanHpBarY(targetHeight);
  const bar = hpBarSize(host.cellSize);

  const hpBg = barSprite(-bar.w / 2, HP_BAR_Y_STICKMAN, bar.w, bar.h, 0xcccccc, 0.7);
  hpBg.name    = 'hpBg';
  hpBg.visible = false;

  const hpFill = barSprite(-bar.w / 2, HP_BAR_Y_STICKMAN, bar.w, bar.h, fx.hpHigh);
  hpFill.name    = 'hpFill';
  hpFill.visible = false;

  wrapper.addChild(markerSprite, markerGfx, runtime.container, hpBg, hpFill);
  return wrapper;
}

// ─── Circle container (a unit type whose art has not loaded yet, or failed to) ──

function buildCircleContainer(host: BuildHost, unit: UnitViewUnit): PIXI.Container {
  const c = host.pool.acquire();
  c.visible = true;
  const side = renderSide(host, unit);

  // Procedural skeleton draft (§5.5) in faction ink — blue = us / red = enemy.
  // Keyed off render side so the joiner's own units stay "us"-colored.
  const height = boardUnitHeight(unit.unitType, host.cellSize);
  paintDraftBody(
    c.getChildByName('bodySprite') as PIXI.Sprite, c.getChildByName('body') as PIXI.Graphics,
    side, height, DRAFT_SEED[unit.unitType],
  );

  // HP bar over the draft's crown at the board's bar size — the pooled bar is built at the literal
  // 20x3 / HP_BAR_Y, which would sit inside a board-sized draft's chest.
  const bar = hpBarSize(host.cellSize);
  for (const name of ['hpBg', 'hpFill']) {
    const s = c.getChildByName(name) as PIXI.Sprite;
    s.x = -bar.w / 2;
    s.y = stickmanHpBarY(height);
    s.width  = bar.w;
    s.height = bar.h;
  }

  // Faction ground marker (also grounds the figure on the board).
  paintMarker(
    c.getChildByName('ringSprite') as PIXI.Sprite, c.getChildByName('ring') as PIXI.Graphics,
    side, 0, MARKER_Y, RADIUS * 1.1, RADIUS * 0.42,
  );

  return c;
}

/**
 * Draw the faction ground marker for a stickman unit, aligned to its shadow
 * (slightly larger than the shadow so it reads as a colored patch under it).
 * Falls back to a default ground ellipse when the shadow ground is unavailable.
 */
function drawUnitMarker(markerSprite: PIXI.Sprite, markerGfx: PIXI.Graphics, runtime: UnitRuntime, side: Side): void {
  const g = runtime.getShadowGround();
  if (g) paintMarker(markerSprite, markerGfx, side, g.x, g.y, g.rx * 1.3, g.ry * 1.3);
  else   paintMarker(markerSprite, markerGfx, side, 0, MARKER_Y, 12, 4.4);
}

/**
 * Show a faction ground marker at `(cx, cy)` with half-extents `(rx, ry)`: the bake-texture sprite
 * when a bake renderer is available (real client, on-screen), the live `drawFactionMarker` fallback
 * otherwise (headless tests — same contract as `render/bake.ts`'s other callers). Exactly one of
 * `sprite`/`gfx` ends up visible.
 */
function paintMarker(
  sprite: PIXI.Sprite, gfx: PIXI.Graphics, side: Side, cx: number, cy: number, rx: number, ry: number,
): void {
  const tex = factionMarkerTexture(side, cx, cy, rx, ry);
  if (tex) {
    sprite.texture = tex;
    sprite.x = cx;
    sprite.y = cy;
    sprite.visible = true;
    gfx.visible = false;
    gfx.clear();
  } else {
    sprite.visible = false;
    gfx.clear();
    drawFactionMarker(gfx, side, cx, cy, rx, ry);
    gfx.visible = true;
  }
}

/**
 * Show the procedural draft figure (`stickmanDraft.ts`) for a circle-placeholder unit: the
 * bake-texture sprite when a bake renderer is available, the live `drawStickmanDraft` fallback
 * otherwise. Same two-node contract as {@link paintMarker}.
 */
function paintDraftBody(
  sprite: PIXI.Sprite, gfx: PIXI.Graphics, side: Side, targetHeight: number, seed: number,
): void {
  const tex = draftTexture(side, targetHeight, seed);
  if (tex) {
    sprite.texture = tex;
    sprite.visible = true;
    gfx.visible = false;
    gfx.clear();
  } else {
    sprite.visible = false;
    gfx.clear();
    drawStickmanDraft(gfx, side, targetHeight, seed);
    gfx.visible = true;
  }
}

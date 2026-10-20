import * as PIXI from 'pixi.js-legacy';
import type { UnitViewBoard, UnitViewUnit } from './viewInput';
import { Side, UnitType } from '@nw/engine/types';
import { BoardView } from './BoardView';
import { ObjectPool } from '../cache/ObjectPool';
import { registerPool } from '../cache/poolRegistry';
import { StickmanRuntime } from './stickman/StickmanRuntime';
import type { TaoAsset, GearGlyphSpec } from './stickman/StickmanRuntime';
import type { UnitRuntime } from './unitRuntime';
import { loadFrameSheet, type FrameSheet } from './frames/frameSheet';
import { TICK_RATE } from '@nw/engine';
import type { EngineCardInstance, EngineEquipInv } from '@nw/engine';
import { fx } from './theme';
import { targetScreenHeight } from './unitSize';
import { setBarRatio } from './barSprite';
import {
  STICKMAN_ASSETS, FRAME_ASSETS, resolveSkinOverrides, resolveSkinFrameOverrides, createUnitContainer, resetUnitContainer,
  hpBarSize, HP_TOTAL_FRAMES, HP_FADE_FRAMES, type FrameAsset,
} from './UnitView/assets';
import {
  setSpellTargetPreview, playHitEffect, playDeathEffect, getHitPoint, NO_SPELL_TARGETS, type EffectsHost,
} from './UnitView/effects';
import { applyGear, type GearHost } from './UnitView/gear';
import { acquireSprite, hasUnitArt, type BuildHost } from './UnitView/build';

export { STICKMAN_ASSETS, resolveSkinOverrides } from './UnitView/assets';

// ── UnitView ──────────────────────────────────────────────────────────────────
//
// 2026-08-13: per-unit-type asset URL tables + the pool factory/faction-marker/HP-bar-Y pure
// helpers were pulled out into UnitView/assets.ts; the event-driven effects (spell-target outline/
// hit flash/death fade) into UnitView/effects.ts; the equipment-overlay glyph resolution into
// UnitView/gear.ts. 2026-09-22: sprite construction (stickman-pool acquire/build, circle-placeholder
// build, faction-marker/draft-body painting) into UnitView/build.ts — all form① (claudedocs/
// client-modules.md "单文件 500 行收敛"). This file kept the per-frame sync, stickman spawn wiring,
// and sprite-position/HP-bar update logic that ties the pieces together.

export class UnitView {
  readonly container: PIXI.Container;

  private readonly boardView: BoardView;
  /** Full HP bar width on this board (hpBarSize) — constant for the view, read every frame. */
  private readonly hpBarW: number;

  /**
   * The game side the local player controls. The layout already flips unit
   * *positions* 180° for the joiner (localSide=Top) so their own units sit at
   * the screen bottom. Facing/animation must NOT also key off the raw game side
   * or the joiner's units get mirrored twice (wrong way round). Instead every
   * unit renders relative to the screen: own side = bottom (un-mirrored, like
   * owner 0 vs AI), enemy = top (mirrored). See render/UnitView/build.ts's `renderSide`.
   */
  private readonly localSide: Side;

  /** All active unit display containers (circle or stickman wrapper), keyed by unit id. */
  private sprites: Map<number, PIXI.Container> = new Map();

  /** Active animated figures (bone rig or frame sheet), keyed by unit id. */
  private readonly stickmanRuntimes: Map<number, UnitRuntime> = new Map();

  /**
   * Units currently drawn as the procedural draft placeholder because none of their art had loaded
   * when they spawned. {@link sync} swaps each one over to its frame sheet / rig as soon as that
   * arrives — before 2026-10-07 a placeholder stayed a placeholder for the unit's whole life, so a
   * shared-replay deep link (no asset gate) played its opening units as blue/red stick drafts to the end.
   */
  private readonly placeholderIds = new Set<number>();

  /** Set whenever any rig / sheet load resolves; tells {@link sync} a placeholder may now be upgradable. */
  private artArrived = false;

  /** Pool bucket key of each active stickman unit — needed to return its pair to the matching pool. */
  private readonly stickmanPoolKeys: Map<number, string> = new Map();

  /**
   * Pools of idle stickman (wrapper + runtime) pairs for reuse, keyed by
   * {@link poolKey} (unit type, plus a skin-variant suffix for the handful of
   * types with a per-side skin override — see {@link poolKey}). Reusing the
   * ~11-sprite runtimes instead of new/destroy per spawn is the main
   * swarm-performance lever.
   */
  private readonly stickmanPools: Map<string, Array<{ wrapper: PIXI.Container; runtime: UnitRuntime }>> = new Map();

  /**
   * Per-unit HP bar visibility timer (render frames remaining).
   * 0 = hidden. Decremented every render frame in sync().
   */
  private hpTimers: Map<number, number> = new Map();

  /** Baked frame sheets keyed by unit type (FRAME_ASSETS); entries appear as each load resolves. */
  private readonly frameSheets: Map<UnitType, FrameSheet> = new Map();

  /** Default (unskinned) .tao assets keyed by unit type; entries appear as each fetch resolves. */
  private readonly assets: Map<UnitType, TaoAsset> = new Map();

  /**
   * Skin-overridden .tao assets for the LOCAL player's own equipped skins — applied only to units on
   * {@link localSide} (see {@link acquireSprite}). A type absent here has no local skin equipped and
   * always renders from {@link assets}.
   */
  private readonly localSkinAssets: Map<UnitType, TaoAsset> = new Map();

  /**
   * Skin-overridden .tao assets for the OPPONENT's equipped skins — applied only to units on the
   * non-local side. Empty for AI/bot opponents (they never equip skins) and for any match where the
   * server hasn't supplied opponent cosmetics (older client/replay paths) — those always render
   * from {@link assets}, same as an opponent with nothing equipped.
   */
  private readonly opponentSkinAssets: Map<UnitType, TaoAsset> = new Map();

  /** Frame sheets of equipped skins (SKIN_FRAME_ASSETS), side-scoped like the .tao maps above; they win over those. */
  private readonly localSkinSheets: Map<UnitType, FrameSheet> = new Map();
  private readonly opponentSkinSheets: Map<UnitType, FrameSheet> = new Map();

  /**
   * Hero Roster card instances + equipment inventory for the battle-render gear
   * overlay (§20.4). PvE/siege only — PvP passes nothing (A5 hard wall), so PvP
   * units never show gear decals. Null/empty = no overlay.
   */
  private readonly cardInstances: EngineCardInstance[] | null;
  private readonly equipmentInv: EngineEquipInv | null;

  /** Resolved gear glyph specs per equippable unit type (constant per match), memoized. */
  private readonly gearSpecCache: Map<UnitType, GearGlyphSpec[]> = new Map();

  private readonly pool = new ObjectPool<PIXI.Container>(
    createUnitContainer,
    resetUnitContainer,
    20,
    // Circle placeholder container: bodySprite/body/ringSprite/ring/hpBg/hpFill + the container.
    { label: 'unit.circle', bytesEach: 8 * 1024 },
  );

  /**
   * In-flight hit/death effect ticks registered on the shared ticker. Tracked so
   * teardown can unregister any still running — otherwise the closure (which
   * captures the sprite/runtime → this UnitView → the whole battle scene) stays
   * reachable from `PIXI.Ticker.shared` (a GC root) forever, pinning the entire
   * match's display tree + textures in memory. This was the dominant client leak.
   */
  private readonly effectTicks = new Set<() => void>();

  /** Pool monitor deregister function (stickman pool data source); called in destroy(). */
  private readonly unregisterStickmanStat: () => void;

  /** Unit ids currently outlined by {@link setSpellTargetPreview} — tracked so the next call can clear exactly the ones that fell out of the new set. */
  private previewUnitIds: ReadonlySet<number> = NO_SPELL_TARGETS;

  constructor(
    boardView: BoardView,
    localSide: Side = Side.Bottom,
    /** The LOCAL player's own equipped skins — applied only to their own units, never the opponent's (see {@link acquireSprite}). */
    equippedSkins: readonly string[] = [],
    cardInstances: EngineCardInstance[] | null = null,
    equipmentInv: EngineEquipInv | null = null,
    /** The OPPONENT's equipped skins, if known — real PvP opponents who have one equipped; always empty for AI/bot opponents. */
    opponentSkins: readonly string[] = [],
  ) {
    this.boardView = boardView;
    this.localSide = localSide;
    this.cardInstances = cardInstances;
    this.equipmentInv = equipmentInv;
    this.container = new PIXI.Container();
    // Units stand ~1.25 cells tall (ADR-109), so a crown reaches into the lane above: draw in
    // screen-y order (zIndex = y, see updateSprite) so the nearer figure stays in front.
    this.container.sortableChildren = true;
    this.hpBarW = hpBarSize(boardView.cellSize).w;

    // Stickman pool (bucketed by type) registered with the pool monitor: each idle entry is a wrapper + ~11 sprites + outline.
    this.unregisterStickmanStat = registerPool({
      label: 'unit.stickman',
      idle: () => {
        let n = 0;
        for (const arr of this.stickmanPools.values()) n += arr.length;
        return n;
      },
      bytesEach: 16 * 1024,
    });

    // Start loading every stickman asset in the background. Every scene that builds a
    // UnitView sits behind ensureBattleAssets (app/battleGate.ts), so these hit warm
    // caches and settle before the first frame; if one still lands late (failed gate
    // step, a caller that skipped the gate), the unit draws the procedural draft until
    // then and sync() swaps it to the real art when it arrives. The default bundle always
    // loads (an opponent of a type the local player has skinned still needs the
    // unskinned look) — the equipped skin (S3-4) additionally loads into a
    // side-scoped override map, applied only to that side's units (acquireSprite).
    this.loadAssetsInto(STICKMAN_ASSETS, this.assets);
    this.loadSheetsInto(FRAME_ASSETS, this.frameSheets);
    this.loadAssetsInto(resolveSkinOverrides(equippedSkins), this.localSkinAssets);
    this.loadAssetsInto(resolveSkinOverrides(opponentSkins), this.opponentSkinAssets);
    this.loadSheetsInto(resolveSkinFrameOverrides(equippedSkins), this.localSkinSheets);
    this.loadSheetsInto(resolveSkinFrameOverrides(opponentSkins), this.opponentSkinSheets);
  }

  private loadSheetsInto(sheets: Partial<Record<UnitType, FrameAsset>>, into: Map<UnitType, FrameSheet>): void {
    for (const [type, { png, json }] of Object.entries(sheets) as [UnitType, FrameAsset][]) {
      loadFrameSheet(png, json)
        .then(sheet => { into.set(type, sheet); this.artArrived = true; })
        .catch(err => { console.warn(`[UnitView] ${type} frame sheet failed to load:`, err); });
    }
  }

  private loadAssetsInto(urls: Partial<Record<UnitType, string>>, into: Map<UnitType, TaoAsset>): void {
    for (const [type, url] of Object.entries(urls) as [UnitType, string][]) {
      // The unscaled tier height: it only calibrates the URL-cached hit-flash outline, shared by
      // every board size. The on-board size itself comes from boardUnitHeight (UnitView/build.ts).
      StickmanRuntime.loadAsset(url, targetScreenHeight(type))
        .then(asset => { into.set(type, asset); this.artArrived = true; })
        .catch(err  => { console.warn(`[UnitView] ${type} .tao failed to load:`, err); });
    }
  }

  // ── Per-frame sync ────────────────────────────────────────────────────────

  /**
   * @param board  Current board state.
   * @param dt     Wall-clock delta in seconds (used to advance stickman animations).
   */
  sync(board: UnitViewBoard, dt: number): void {
    const seen = new Set<number>();
    // Only look at placeholders on a frame where some art actually landed — a cheap flag test the
    // rest of the time, never a per-frame map lookup per unit.
    const upgrade = this.artArrived && this.placeholderIds.size > 0;
    this.artArrived = false;

    for (const unit of board.units.values()) {
      seen.add(unit.id);

      let sprite = this.sprites.get(unit.id);
      if (!sprite) {
        sprite = this.acquireSprite(unit);
        this.sprites.set(unit.id, sprite);
        this.container.addChild(sprite);
        if (!this.stickmanRuntimes.has(unit.id)) this.placeholderIds.add(unit.id);
      } else if (upgrade && this.placeholderIds.has(unit.id)) {
        sprite = this.upgradePlaceholder(unit, sprite);
      }

      // Update stickman animation state + advance clock. The 'attack' clip is
      // time-scaled to the unit's real attack interval (see
      // StickmanRuntime.setAttackInterval) so the swing animation's cadence
      // matches how often the unit actually deals damage, not the art's
      // authored clip duration.
      const runtime = this.stickmanRuntimes.get(unit.id);
      if (runtime) {
        runtime.setAttackInterval(unit.effectiveAttackIntervalTicks / TICK_RATE);
        runtime.syncState(unit.state);
        runtime.update(dt);
      }

      this.updateSprite(sprite, unit);
    }

    // Tick HP timers
    for (const [id, timer] of this.hpTimers) {
      if (!this.sprites.has(id)) { this.hpTimers.delete(id); continue; }
      const newTimer = timer - 1;
      if (newTimer <= 0) {
        this.hpTimers.delete(id);
        this.setHpBarVisible(id, false, 1);
      } else {
        this.hpTimers.set(id, newTimer);
        const alpha = newTimer <= HP_FADE_FRAMES ? newTimer / HP_FADE_FRAMES : 1;
        this.setHpBarVisible(id, true, alpha);
      }
    }

    // Return sprites for gone units
    for (const [id, sprite] of this.sprites) {
      if (!seen.has(id)) {
        this.releaseUnit(id, sprite);
      }
    }
  }

  // ── Event-driven effects — see render/UnitView/effects.ts ──────────────────

  /**
   * Show the HP bar for `unitId` for ~3 seconds, then fade out.
   * Called when the unit receives a hit.
   */
  showHpBar(unitId: number): void {
    this.hpTimers.set(unitId, HP_TOTAL_FRAMES);
  }

  getHitPoint(unitId: number): { x: number; y: number } | null {
    return getHitPoint(this.effectsHost(), unitId);
  }

  setSpellTargetPreview(unitIds: ReadonlySet<number>): void {
    setSpellTargetPreview(this.effectsHost(), unitIds);
  }

  playHitEffect(unitId: number): void {
    playHitEffect(this.effectsHost(), unitId);
  }

  playDeathEffect(unitId: number): void {
    playDeathEffect(this.effectsHost(), unitId);
  }

  /** Bundles what effects.ts's functions need instead of them closing over `this`. */
  private effectsHost(): EffectsHost {
    const view = this;
    return {
      sprites: this.sprites, stickmanRuntimes: this.stickmanRuntimes, hpTimers: this.hpTimers,
      effectTicks: this.effectTicks,
      get previewUnitIds() { return view.previewUnitIds; },
      set previewUnitIds(v) { view.previewUnitIds = v; },
      releaseUnit: (unitId: number, sprite: PIXI.Container) => this.releaseUnit(unitId, sprite),
    };
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  /** Bundles what build.ts's functions need instead of them closing over `this`. */
  private buildHost(): BuildHost {
    return {
      pool: this.pool, stickmanPools: this.stickmanPools, stickmanPoolKeys: this.stickmanPoolKeys,
      stickmanRuntimes: this.stickmanRuntimes, frameSheets: this.frameSheets, localSkinAssets: this.localSkinAssets,
      opponentSkinAssets: this.opponentSkinAssets,
      localSkinSheets: this.localSkinSheets, opponentSkinSheets: this.opponentSkinSheets, assets: this.assets, localSide: this.localSide,
      cellSize: this.boardView.cellSize,
      applyGear: (runtime: UnitRuntime, unit: UnitViewUnit) => this.applyGear(runtime, unit),
    };
  }

  /** Bundles what gear.ts's functions need instead of them closing over `this`. */
  private gearHost(): GearHost {
    return {
      localSide: this.localSide, cardInstances: this.cardInstances, equipmentInv: this.equipmentInv,
      gearSpecCache: this.gearSpecCache,
    };
  }

  private applyGear(runtime: UnitRuntime, unit: UnitViewUnit): void {
    applyGear(this.gearHost(), runtime, unit);
  }

  /**
   * A skin only ever re-skins its owner's own units (S3-4 rule, 2026-08-01 fix): the local player's
   * equipped skins render on their own side, the opponent's (if known — real PvP only, never AI/bot)
   * render on the opponent's side. A same-type unit on the other side always falls back to the
   * default look, exactly like an opponent with nothing equipped. See render/UnitView/build.ts.
   */
  private acquireSprite(unit: UnitViewUnit): PIXI.Container {
    return acquireSprite(this.buildHost(), unit);
  }

  /**
   * Replace a placeholder unit's draft figure with its real art once some has loaded (see
   * {@link placeholderIds}). The new sprite takes the old one's slot in the container so draw order
   * is unchanged; the HP timer is keyed by unit id and carries over on its own.
   */
  private upgradePlaceholder(unit: UnitViewUnit, placeholder: PIXI.Container): PIXI.Container {
    if (!hasUnitArt(this.buildHost(), unit)) return placeholder;
    const index = this.container.getChildIndex(placeholder);
    this.placeholderIds.delete(unit.id);
    this.pool.release(placeholder);
    const sprite = this.acquireSprite(unit);
    this.sprites.set(unit.id, sprite);
    this.container.addChildAt(sprite, Math.min(index, this.container.children.length));
    return sprite;
  }

  // ─── Sprite position update ───────────────────────────────────────────────

  private updateSprite(sprite: PIXI.Container, unit: UnitViewUnit): void {
    const { x, y } = this.boardView.gridToScreen(unit.colExact, unit.rowExact);
    sprite.x = x;
    sprite.y = y;
    sprite.zIndex = y;

    // HP bar fill — always up-to-date so it's correct when made visible. Two number writes, no
    // geometry: the bar's Y offset is baked into the sprite at build time (stickman containers use
    // their own, see stickmanHpBarY), so only the width and the colour move.
    const hpFill = sprite.getChildByName('hpFill') as PIXI.Sprite | null;
    if (!hpFill) return;
    const ratio = Math.max(0, unit.hp_fp / unit.maxHp_fp);
    setBarRatio(hpFill, ratio, this.hpBarW, ratio > 0.4 ? fx.hpHigh : fx.hpLow);
  }

  // ─── HP bar visibility ────────────────────────────────────────────────────

  private setHpBarVisible(unitId: number, visible: boolean, alpha: number): void {
    const sprite = this.sprites.get(unitId);
    if (!sprite) return;
    const hpBg   = sprite.getChildByName('hpBg')   as PIXI.Sprite | null;
    const hpFill = sprite.getChildByName('hpFill') as PIXI.Sprite | null;
    if (hpBg)   { hpBg.visible   = visible; hpBg.alpha   = alpha; }
    if (hpFill) { hpFill.visible = visible; hpFill.alpha = alpha; }
  }

  // ─── Releasing a unit back to pool ────────────────────────────────────────

  private releaseUnit(unitId: number, sprite: PIXI.Container): void {
    this.sprites.delete(unitId);
    this.hpTimers.delete(unitId);
    this.placeholderIds.delete(unitId);

    const runtime = this.stickmanRuntimes.get(unitId);
    if (runtime) {
      this.stickmanRuntimes.delete(unitId);
      const key = this.stickmanPoolKeys.get(unitId)!;
      this.stickmanPoolKeys.delete(unitId);
      // Return the (wrapper + runtime) pair to its bucket's pool instead of destroying.
      sprite.removeFromParent();
      sprite.visible = false;
      let pool = this.stickmanPools.get(key);
      if (!pool) { pool = []; this.stickmanPools.set(key, pool); }
      pool.push({ wrapper: sprite, runtime });
    } else {
      this.pool.release(sprite);
    }
  }

  // ─── Teardown ─────────────────────────────────────────────────────────────

  /**
   * Release every resource this view holds when the match ends. Critically:
   *  1. Unregister all in-flight effect ticks from the shared ticker (the leak
   *     root — see {@link effectTicks}).
   *  2. Destroy the pooled (detached) stickman pairs and circle containers — they
   *     were `removeFromParent()`'d, so the container subtree below won't reach
   *     them.
   *  3. Destroy the container subtree (live sprites + their runtimes are children
   *     of it). Shared spritesheet textures (cached per-url in StickmanRuntime)
   *     are NOT destroyed — they're reused across battles.
   */
  destroy(): void {
    this.unregisterStickmanStat();
    for (const tick of this.effectTicks) PIXI.Ticker.shared.remove(tick);
    this.effectTicks.clear();

    for (const pool of this.stickmanPools.values()) {
      for (const { wrapper } of pool) wrapper.destroy({ children: true });
    }
    this.stickmanPools.clear();
    this.pool.drain((c) => c.destroy({ children: true }));

    this.stickmanRuntimes.clear();
    this.stickmanPoolKeys.clear();
    this.previewUnitIds = NO_SPELL_TARGETS;
    this.sprites.clear();
    this.hpTimers.clear();
    this.placeholderIds.clear();
    this.assets.clear();
    this.frameSheets.clear();
    this.localSkinAssets.clear();
    this.opponentSkinAssets.clear();
    this.localSkinSheets.clear();
    this.opponentSkinSheets.clear();
    this.gearSpecCache.clear();

    this.container.destroy({ children: true });
  }
}

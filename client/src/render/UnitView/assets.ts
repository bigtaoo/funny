// UnitView's per-unit-type asset URL tables + skin-override resolution, extracted as form① (zero
// classes, zero `this`) — claudedocs/client-modules.md "单文件 500 行收敛". Also the pool
// factory/resetter and the faction-ground-marker/HP-bar-Y pure helpers, since they're used both at
// module scope (the object pool) and by UnitView's instance methods, with no shared mutable state
// of their own either way.
import * as PIXI from 'pixi.js-legacy';
import { Side, UnitType } from '@nw/engine/types';
import { factionInk, fx } from '../theme';
import { barSprite } from '../barSprite';
import { bakeLazy } from '../bake';
import { unitSizeScale } from '../unitSize';
import infantryTaoUrl from '../../assets/units/infantry.tao';
import archerTaoUrl from '../../assets/units/archer.tao';
import shieldBearerTaoUrl from '../../assets/units/shieldbearer.tao';
import maxTaoUrl from '../../assets/units/max.tao';
import lenaTaoUrl from '../../assets/units/lena.tao';
import maraTaoUrl from '../../assets/units/mara.tao';
import ironcladTaoUrl from '../../assets/units/ironclad.tao';
import runnerTaoUrl from '../../assets/units/runner.tao';
import harpyTaoUrl from '../../assets/units/harpy.tao';
import medicTaoUrl from '../../assets/units/medic.tao';
import berserkerTaoUrl from '../../assets/units/berserker.tao';
import splitterTaoUrl from '../../assets/units/splitter.tao';
import skinInfantryTaoUrl from '../../assets/units/skins/skin_infantry.tao';
import skinArcherTaoUrl from '../../assets/units/skins/skin_archer.tao';
import skinShieldBearerTaoUrl from '../../assets/units/skins/skin_shieldbearer.tao';
import skinLenaTaoUrl from '../../assets/units/skins/skin_lena.tao';
import skinMaraTaoUrl from '../../assets/units/skins/skin_mara.tao';
import skinMaxTaoUrl from '../../assets/units/skins/skin_max.tao';
import lenaFramesUrl from '../../assets/units/frames/lena.png';
import lenaFramesJson from '../../assets/units/frames/lena.json';
import maraFramesUrl from '../../assets/units/frames/mara.png';
import maraFramesJson from '../../assets/units/frames/mara.json';
import shieldBearerFramesUrl from '../../assets/units/frames/shieldbearer.png';
import shieldBearerFramesJson from '../../assets/units/frames/shieldbearer.json';
import maxFramesUrl from '../../assets/units/frames/max.png';
import maxFramesJson from '../../assets/units/frames/max.json';
import infantryFramesUrl from '../../assets/units/frames/infantry.png';
import infantryFramesJson from '../../assets/units/frames/infantry.json';
import archerFramesUrl from '../../assets/units/frames/archer.png';
import archerFramesJson from '../../assets/units/frames/archer.json';
import ironcladFramesUrl from '../../assets/units/frames/ironclad.png';
import ironcladFramesJson from '../../assets/units/frames/ironclad.json';
import runnerFramesUrl from '../../assets/units/frames/runner.png';
import runnerFramesJson from '../../assets/units/frames/runner.json';
import harpyFramesUrl from '../../assets/units/frames/harpy.png';
import harpyFramesJson from '../../assets/units/frames/harpy.json';
import medicFramesUrl from '../../assets/units/frames/medic.png';
import medicFramesJson from '../../assets/units/frames/medic.json';
import berserkerFramesUrl from '../../assets/units/frames/berserker.png';
import berserkerFramesJson from '../../assets/units/frames/berserker.json';
import splitterFramesUrl from '../../assets/units/frames/splitter.png';
import splitterFramesJson from '../../assets/units/frames/splitter.json';
import skinArcherFramesUrl from '../../assets/units/frames/skin_archer.png';
import skinArcherFramesJson from '../../assets/units/frames/skin_archer.json';
import skinInfantryFramesUrl from '../../assets/units/frames/skin_infantry.png';
import skinInfantryFramesJson from '../../assets/units/frames/skin_infantry.json';
import skinShieldBearerFramesUrl from '../../assets/units/frames/skin_shieldbearer.png';
import skinShieldBearerFramesJson from '../../assets/units/frames/skin_shieldbearer.json';
import skinLenaFramesUrl from '../../assets/units/frames/skin_lena.png';
import skinLenaFramesJson from '../../assets/units/frames/skin_lena.json';
import skinMaraFramesUrl from '../../assets/units/frames/skin_mara.png';
import skinMaraFramesJson from '../../assets/units/frames/skin_mara.json';
import skinMaxFramesUrl from '../../assets/units/frames/skin_max.png';
import skinMaxFramesJson from '../../assets/units/frames/skin_max.json';
import type { FrameSheetJson } from '../frames/frameSheet';

/**
 * .tao skeletal-animation bundle URL per unit type. Types listed here render as
 * animated stickmen; types absent fall back to the colored-circle placeholder.
 * Exported for reuse by WorldMapRenderer/fog.ts (march-token art picks the deployed
 * team's leader unit-type from this same set, 2026-07-26).
 */
export const STICKMAN_ASSETS: Partial<Record<UnitType, string>> = {
  [UnitType.Infantry]: infantryTaoUrl     as unknown as string,
  [UnitType.Archer]:    archerTaoUrl       as unknown as string,
  [UnitType.ShieldBearer]:  shieldBearerTaoUrl as unknown as string, // shield bearer
  // Anna faction trio — each with a separate .tao animation (A6, individually re-exported in the animator)
  [UnitType.Max]:   maxTaoUrl  as unknown as string,
  [UnitType.Lena]:  lenaTaoUrl as unknown as string,
  [UnitType.Mara]:  maraTaoUrl as unknown as string,
  // PvE myth creatures (PVP-P5 art) — 6 units authored 2026-07, wired in 2026-07-27.
  [UnitType.Ironclad]:  ironcladTaoUrl as unknown as string,
  [UnitType.Runner]:    runnerTaoUrl   as unknown as string,
  [UnitType.Harpy]:     harpyTaoUrl    as unknown as string,
  [UnitType.Medic]:     medicTaoUrl    as unknown as string,
  [UnitType.Berserker]: berserkerTaoUrl as unknown as string,
  [UnitType.Splitter]:  splitterTaoUrl as unknown as string,
};

/**
 * Unit types drawn from a baked frame sheet (tools/unit-frames) instead of their bone rig —
 * the 2026-10 pilot (design/product/art-direction.md §4.3). The .tao in STICKMAN_ASSETS stays the
 * fallback until the sheet loads, and keeps drawing equipped skins without a sheet of their own
 * (SKIN_FRAME_ASSETS), the lobby and the world map.
 * `?frames=0` turns the sheets off on web, to compare against the rig.
 */
export interface FrameAsset { png: string; json: FrameSheetJson }

export const FRAME_ASSETS: Partial<Record<UnitType, FrameAsset>> =
  framesDisabled() ? {} : {
    [UnitType.Lena]: { png: lenaFramesUrl as unknown as string, json: lenaFramesJson as unknown as FrameSheetJson },
    [UnitType.Mara]: { png: maraFramesUrl as unknown as string, json: maraFramesJson as unknown as FrameSheetJson },
    [UnitType.ShieldBearer]: { png: shieldBearerFramesUrl as unknown as string, json: shieldBearerFramesJson as unknown as FrameSheetJson },
    [UnitType.Max]:          { png: maxFramesUrl as unknown as string, json: maxFramesJson as unknown as FrameSheetJson },
    [UnitType.Infantry]:     { png: infantryFramesUrl as unknown as string, json: infantryFramesJson as unknown as FrameSheetJson },
    [UnitType.Archer]:       { png: archerFramesUrl as unknown as string, json: archerFramesJson as unknown as FrameSheetJson },
    [UnitType.Ironclad]:     { png: ironcladFramesUrl as unknown as string, json: ironcladFramesJson as unknown as FrameSheetJson },
    [UnitType.Runner]:       { png: runnerFramesUrl as unknown as string, json: runnerFramesJson as unknown as FrameSheetJson },
    [UnitType.Harpy]:        { png: harpyFramesUrl as unknown as string, json: harpyFramesJson as unknown as FrameSheetJson },
    [UnitType.Medic]:        { png: medicFramesUrl as unknown as string, json: medicFramesJson as unknown as FrameSheetJson },
    [UnitType.Berserker]:    { png: berserkerFramesUrl as unknown as string, json: berserkerFramesJson as unknown as FrameSheetJson },
    [UnitType.Splitter]:     { png: splitterFramesUrl as unknown as string, json: splitterFramesJson as unknown as FrameSheetJson },
  };

function framesDisabled(): boolean {
  const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
  return /[?&]frames=0\b/.test(search);
}

/**
 * Skin → per-type .tao override (S3-4). Each equipped skin (SaveData.equipped, one slot per
 * character — game/meta/skinDefs.ts, LOBBY_IA_REDESIGN §15) swaps ONLY that character's texture
 * bundle — never stats — so a skin carried into PvP changes nothing but the picture (hard wall,
 * §5.2). Since a skin never targets more than one UnitType, several can be equipped at once
 * (one per character) with no risk of one overriding another's entry. An unknown / unmapped skin
 * falls back to the default look in STICKMAN_ASSETS.
 *
 * LAUNCH SKIN CATALOGUE (owner decision 2026-07-02, GACHA_DESIGN §9.5): one skin per
 * character, 6 total, each a full .tao (procedural recolor retired post-v0.4, see
 * art-direction §9.1). Rigged onto each character's base skeleton (animator, 2026-07-30) —
 * see art/skins/<character>/ for the .taoeditor sources.
 */
const SKIN_ASSETS: Record<string, Partial<Record<UnitType, string>>> = {
  skin_shop_c1: { [UnitType.Infantry]:     skinInfantryTaoUrl     as unknown as string }, // Tao/Lichuang  (shop, common)
  skin_shop_r1: { [UnitType.Archer]:       skinArcherTaoUrl       as unknown as string }, // Tao/Suyuan    (shop, rare)
  skin_shop_e1: { [UnitType.ShieldBearer]: skinShieldBearerTaoUrl as unknown as string }, // Tao/Chenshou  (shop, epic)
  skin_e1:      { [UnitType.Lena]:         skinLenaTaoUrl         as unknown as string }, // Anna/Lena     (gacha, epic)
  skin_e2:      { [UnitType.Mara]:         skinMaraTaoUrl         as unknown as string }, // Anna/Mara     (gacha, epic)
  skin_l1:      { [UnitType.Max]:          skinMaxTaoUrl          as unknown as string }, // Anna/Max      (gacha, legendary)
};

/**
 * Per-type skin-override asset URLs for a set of equipped skin ids — overrides ONLY (not merged with
 * the default STICKMAN_ASSETS bundle); a type absent from the result has no equipped skin and falls
 * back to the default at the call site. Kept separate from the default set so the two can be loaded
 * into distinct side-scoped maps (see the UnitView constructor / acquireSprite).
 *
 * Exported for reuse by `assets/battleAssets.ts` (pre-match asset-readiness gate, ASSET_PACKAGING
 * §10) — it needs the exact same skin→url resolution to pre-warm StickmanRuntime's cache before
 * the scene is shown, so it doesn't compute this independently.
 */
export function resolveSkinOverrides(equippedSkins: readonly string[]): Partial<Record<UnitType, string>> {
  let overrides: Partial<Record<UnitType, string>> = {};
  for (const id of equippedSkins) {
    const skin = SKIN_ASSETS[id];
    if (skin) overrides = { ...overrides, ...skin };
  }
  return overrides;
}

/**
 * Skin → per-type baked frame sheet, for skins redrawn for tools/unit-frames (art-direction §4.3.1).
 * A skin listed here draws from its sheet once it loads; its .tao in SKIN_ASSETS stays the fallback
 * until then, exactly as STICKMAN_ASSETS backs FRAME_ASSETS. `?frames=0` turns these off too.
 */
const SKIN_FRAME_ASSETS: Record<string, Partial<Record<UnitType, FrameAsset>>> = framesDisabled() ? {} : {
  skin_shop_c1: { [UnitType.Infantry]: { png: skinInfantryFramesUrl as unknown as string, json: skinInfantryFramesJson as unknown as FrameSheetJson } },
  skin_shop_r1: { [UnitType.Archer]: { png: skinArcherFramesUrl as unknown as string, json: skinArcherFramesJson as unknown as FrameSheetJson } },
  skin_shop_e1: { [UnitType.ShieldBearer]: { png: skinShieldBearerFramesUrl as unknown as string, json: skinShieldBearerFramesJson as unknown as FrameSheetJson } },
  skin_e1: { [UnitType.Lena]: { png: skinLenaFramesUrl as unknown as string, json: skinLenaFramesJson as unknown as FrameSheetJson } },
  skin_e2: { [UnitType.Mara]: { png: skinMaraFramesUrl as unknown as string, json: skinMaraFramesJson as unknown as FrameSheetJson } },
  skin_l1: { [UnitType.Max]: { png: skinMaxFramesUrl as unknown as string, json: skinMaxFramesJson as unknown as FrameSheetJson } },
};

/** Per-type frame-sheet overrides for a set of equipped skin ids — the sheet twin of {@link resolveSkinOverrides}. */
export function resolveSkinFrameOverrides(equippedSkins: readonly string[]): Partial<Record<UnitType, FrameAsset>> {
  let overrides: Partial<Record<UnitType, FrameAsset>> = {};
  for (const id of equippedSkins) {
    const skin = SKIN_FRAME_ASSETS[id];
    if (skin) overrides = { ...overrides, ...skin };
  }
  return overrides;
}

/**
 * Faction ink fills the unit body — blue = us, red = enemy (art-direction §3.2,
 * the primary readability rule). Sourced from theme so a re-skin can't break the
 * friend/foe split. NOTE: Bottom/Top here are render sides, not owners; the local
 * player always sits at Bottom after the localSide-aware layout flip.
 *
 * Placeholder units (PvE-only Ironclad/Runner, or any stickman type before its
 * .tao bundle loads) draw the procedural skeleton draft (stickmanDraft.ts) in
 * faction ink. The figure height now comes from the unit's size tier
 * (boardUnitHeight → unitSize.ts), the SAME source the .tao runtime path uses,
 * so a draft and its eventual .tao render at consistent tiered heights instead of
 * the old hand-tuned per-type px (art-direction §4.5.3 A). Tier still gives the
 * silhouette cue (§3.2: types by silhouette, not color — color is the faction).
 */

/** Stable pen seed per type so each draft scrawls consistently. */
export const DRAFT_SEED: Record<UnitType, number> = {
  [UnitType.Infantry]:     1011,
  [UnitType.ShieldBearer]: 2027,
  [UnitType.Archer]:       3041,
  [UnitType.Ironclad]:     4057,
  [UnitType.Runner]:       5077,
  [UnitType.Harpy]:        6089,
  [UnitType.Medic]:        7103,
  [UnitType.Berserker]:    8117,
  [UnitType.Splitter]:     9131,
  [UnitType.Max]:          10147,
  [UnitType.Lena]:         11161,
  [UnitType.Mara]:         12173,
};

export const RADIUS        = 10;

/**
 * Faction ground marker — a soft highlighter-style color wash under the unit's
 * feet (blue = us / red = enemy). This is the friend/foe signal for full-color
 * art sprites that can't be body-tinted (art-direction §3.2). A low-frequency
 * ground blob deliberately replaces the old per-bone contour outline: a thin
 * traced line competed with the hand-drawn ink linework (high-frequency "moiré"
 * vibration → eye strain); a marker patch at the feet reads instantly without
 * touching the character art, and matches the stationery look.
 */
export const MARKER_Y = 12;   // fallback feet ground Y (circle units / no shadow)

/**
 * Hit-flash outline color — a hot orange impact spark. NOT white: the detached
 * contour sits over the paper-colored gap, where white is near-invisible against
 * the aged-paper background; a saturated warm tone reads instantly as a hit.
 */
export const HIT_FLASH_COLOR = 0xff5a2b;

export const HP_BAR_WIDTH  = 20;
export const HP_BAR_HEIGHT = 3;
/** HP bar Y offset above the unit centre (circle placeholder units). */
export const HP_BAR_Y      = -(RADIUS + 8);

/**
 * On-board HP bar size for a board with `cellSize` cells: the literal 20x3 bar grows with the
 * units' own {@link unitSizeScale} (ADR-109), so a bar keeps its width relative to the figure it
 * sits on. Height never drops under the literal 3 px. Constant for a whole UnitView (one board).
 */
export function hpBarSize(cellSize: number | undefined): { w: number; h: number } {
  const s = unitSizeScale(cellSize);
  return {
    w: Math.round(HP_BAR_WIDTH * s),
    h: Math.max(HP_BAR_HEIGHT, Math.round(HP_BAR_HEIGHT * s)),
  };
}

/**
 * HP bar Y for a stickman unit — sits just above the crown. Now that each tier
 * renders at its own height (art-direction §4.5.3 A), this scales with the unit's
 * rendered on-board height (`boardUnitHeight` → unitSize.ts, passed in as
 * `unitHeight`) instead of the old flat -32 (which would let an L/XL figure's head
 * poke through the bar). ~0.6× height clears the crown for the shared rig
 * proportions (head tip ≈ 0.54·H_nat above root → 0.54·height on screen).
 */
export function stickmanHpBarY(unitHeight: number): number {
  return -Math.round(unitHeight * 0.6);
}
/** Render frames the HP bar stays fully visible after a hit (~2 s at 60 fps). */
export const HP_SHOW_FRAMES  = 120;
/** Render frames to fade out after HP_SHOW_FRAMES. */
export const HP_FADE_FRAMES  = 30;
export const HP_TOTAL_FRAMES = HP_SHOW_FRAMES + HP_FADE_FRAMES;

/**
 * Faction ground marker — a highlighter wash overlaid on the unit's shadow
 * (cx, cy = shadow center; rx, ry = wash half-extents). Three stacked ellipses:
 * a wide soft halo, a stronger mid disc, and a saturated core, so every unit
 * casts an unmistakable blue (us) or red (enemy) footprint readable at a glance
 * across a busy board — this is the primary friend/foe signal for full-colour
 * sprites (art-direction §3.2). Alphas raised from the old faint 0.16/0.22 wash.
 */
export function drawFactionMarker(
  g: PIXI.Graphics, side: Side,
  cx: number, cy: number, rx: number, ry: number,
): void {
  const color = side === Side.Bottom ? factionInk.friend : factionInk.enemy;
  g.clear();
  g.beginFill(color, 0.22); g.drawEllipse(cx,       cy,       rx * 1.12, ry * 1.12); g.endFill();
  g.beginFill(color, 0.38); g.drawEllipse(cx + 1.0, cy + 0.4, rx * 0.82, ry * 0.82); g.endFill();
  g.beginFill(color, 0.55); g.drawEllipse(cx + 1.5, cy + 0.6, rx * 0.5,  ry * 0.5);  g.endFill();
  // A crisp rim on top of the wash: the soft halo alone read as "a faint shadow" in the
  // CrazyGames review audit (2026-10-07) — an enemy unit drawn in blue ink looked like ours.
  g.lineStyle(2.5, color, 0.9); g.drawEllipse(cx, cy, rx, ry); g.lineStyle(0);
}

/**
 * Padding around the marker's own bounds, in bake pixels — the widest ring drawn by
 * {@link drawFactionMarker} is `rx * 1.12` / `ry * 1.12`, plus a few px for the `+1.5/+0.6` core-disc
 * offset. Kept apart from {@link markerBakeSize} so both agree by construction.
 *
 * Exported so a test can pin {@link markerBakeSize}'s formula against the same number the
 * implementation uses, instead of duplicating it as a separate magic value.
 */
export const MARKER_PAD = 6;

/** Bake-texture size for a faction marker of half-extents `(rx, ry)` — see {@link factionMarkerTexture}. */
export function markerBakeSize(rx: number, ry: number): { w: number; h: number } {
  return { w: Math.ceil(rx * 1.12 * 2) + MARKER_PAD * 2, h: Math.ceil(ry * 1.12 * 2) + MARKER_PAD * 2 };
}

/**
 * Baked texture of the faction ground marker, drawn locally centered (the returned texture is
 * positioned by the caller with `anchor.set(0.5)` at the real `(cx, cy)`, so the bake itself never
 * depends on where the marker ends up on screen).
 *
 * `drawFactionMarker` is only ever called once per unit — at spawn, or when a pooled stickman
 * wrapper is reused for the opposite side (never per-frame) — so this is a spawn-time earcut
 * removed, not a per-frame one. `(cx, cy)` are still folded into the key (not just `rx`/`ry`) so a
 * shape that ever comes to depend on its absolute position can't silently share a stale bake; the
 * variant count stays bounded regardless, since both the circle-placeholder path (2 constants) and
 * the stickman path (`getShadowGround()` sampled at `time === 0` — see `StickmanRuntime.reset`) are
 * deterministic per `(unitType, side)`, ~24 combinations total.
 *
 * Returns null with no bake renderer wired (headless tests); the caller must then fall back to
 * drawing {@link drawFactionMarker} live.
 */
export function factionMarkerTexture(
  side: Side, cx: number, cy: number, rx: number, ry: number,
): PIXI.Texture | null {
  const { w, h } = markerBakeSize(rx, ry);
  const key = `faction ground marker ${side}:${cx.toFixed(1)}:${cy.toFixed(1)}:${rx.toFixed(1)}:${ry.toFixed(1)}`;
  return bakeLazy(key, () => {
    const g = new PIXI.Graphics();
    drawFactionMarker(g, side, w / 2, h / 2, rx, ry);
    return g;
  }, w, h);
}

// ── Pool factory / resetter (circle placeholder for non-stickman unit types) ───

export function createUnitContainer(): PIXI.Container {
  const c = new PIXI.Container();

  // body/ring each get a Sprite (the bake path) + a Graphics (the headless fallback — no bake
  // renderer, see render/bake.ts). Exactly one of the pair is visible at a time; the pool resetter
  // must not leave both showing, or a reused container double-draws its figure.
  const bodySprite = new PIXI.Sprite(); bodySprite.name = 'bodySprite'; bodySprite.anchor.set(0.5);
  const bodyGfx     = new PIXI.Graphics(); bodyGfx.name  = 'body';
  const ringSprite = new PIXI.Sprite(); ringSprite.name = 'ringSprite'; ringSprite.anchor.set(0.5);
  const ringGfx     = new PIXI.Graphics(); ringGfx.name  = 'ring';
  const hpBg   = barSprite(-HP_BAR_WIDTH / 2, HP_BAR_Y, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0xcccccc, 0.7);
  const hpFill = barSprite(-HP_BAR_WIDTH / 2, HP_BAR_Y, HP_BAR_WIDTH, HP_BAR_HEIGHT, fx.hpHigh);
  hpBg.name   = 'hpBg';
  hpFill.name = 'hpFill';
  hpBg.visible  = false;
  hpFill.visible = false;

  c.addChild(bodySprite, bodyGfx, ringSprite, ringGfx, hpBg, hpFill);
  return c;
}

export function resetUnitContainer(c: PIXI.Container): void {
  c.removeFromParent();
  c.alpha   = 1;
  c.scale.set(1);
  c.visible = false;
  (c.getChildByName('bodySprite') as PIXI.Sprite).visible   = false;
  (c.getChildByName('ringSprite') as PIXI.Sprite).visible   = false;
  (c.getChildByName('hpBg')   as PIXI.Sprite).visible = false;
  (c.getChildByName('hpFill') as PIXI.Sprite).visible = false;
}

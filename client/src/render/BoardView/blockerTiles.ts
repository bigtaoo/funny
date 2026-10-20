/**
 * BoardView/blockerTiles.ts — hand-drawn art for the static lane blockers (ADR-109): inactive lanes,
 * laneLength-blocked runs and no-build cells. Each tile is drawn at the origin in local coords and
 * baked once per (size, variant) by BoardView.placeTile(); this file only knows how to draw one.
 */
import * as PIXI from 'pixi.js-legacy';
import { SketchPen } from '../sketch';
import { palette, fx } from '../theme';

// ── Lane / cell blocker tiles (ADR-109) ─────────────────────────────────────

/** Seeded look variants per tile size; neighbouring lanes/cells alternate so the hatch never repeats visibly. */
export const TILE_VARIANTS = 3;
/** Room around a baked tile for pen jitter and stroke caps. */
export const TILE_PAD = 4;

export function clearLayer(layer: PIXI.Container): void {
  // Sprites only borrow cached bake textures — destroy the display objects, never the textures.
  for (const child of layer.removeChildren()) child.destroy();
}

/**
 * An inactive lane (or a laneLength-blocked run): rubbed-out graphite. Two broad, very faint
 * smudge strokes along the stripe, a light pencil hatch at 45° and a loose scribbled frame.
 * Neutral pencil grey on purpose — red stays reserved for the timed 断路 barricade.
 */
export function drawBlockedStripe(g: PIXI.Graphics, w: number, h: number, cell: number, variant: number): void {
  const pen = new SketchPen(g, ((variant + 1) * 0x9e3779b1 + 0x51ed27) >>> 0 || 1);
  g.beginFill(palette.pencil, 0.06);
  g.drawRect(0, 0, w, h);
  g.endFill();

  const vertical = h >= w;
  const thick = Math.min(w, h);
  const long = Math.max(w, h);
  for (const f of [0.34, 0.66]) {
    const off = thick * f;
    const along = [thick * 0.3, long / 2, long - thick * 0.3];
    const wobble = [0, thick * 0.08, 0];
    pen.stroke(
      along.map((a, i) => (vertical ? { x: off + wobble[i]!, y: a } : { x: a, y: off + wobble[i]! })),
      { color: palette.pencil, width: thick * 0.32, alpha: 0.05, taper: 0.5, double: false },
    );
  }

  pen.hatch(2, 2, w - 4, h - 4, {
    color: palette.pencil, angle: Math.PI / 4, spacing: Math.max(9, Math.round(cell * 0.2)), width: 1.3, alpha: 0.3,
  });
  pen.rect(2, 2, w - 4, h - 4, { color: palette.pencil, width: 1.6, jitter: 1.4, alpha: 0.45, double: false });
}

/** A no-build cell: faint wash, light counter-hatch, scribbled square and a tapered pencil ✕. */
export function drawNoBuildTile(g: PIXI.Graphics, w: number, h: number, variant: number): void {
  const pen = new SketchPen(g, ((variant + 1) * 0x9e3779b1 + 0x2c1b3d) >>> 0 || 1);
  g.beginFill(fx.noBuild, 0.14);
  g.drawRect(0, 0, w, h);
  g.endFill();
  pen.hatch(3, 3, w - 6, h - 6, {
    color: palette.pencil, angle: -Math.PI / 4, spacing: Math.max(8, Math.round(w * 0.16)), width: 1.1, alpha: 0.22,
  });
  pen.rect(3, 3, w - 6, h - 6, { color: palette.pencil, width: 1.5, jitter: 1.2, alpha: 0.5, double: false });
  const a = 0.24, b = 0.76;
  pen.stroke([{ x: w * a, y: h * a }, { x: w * b, y: h * b }], { color: palette.pencil, width: 2.4, alpha: 0.75, taper: 0.35, double: false });
  pen.stroke([{ x: w * b, y: h * a }, { x: w * a, y: h * b }], { color: palette.pencil, width: 2.4, alpha: 0.75, taper: 0.35, double: false });
}

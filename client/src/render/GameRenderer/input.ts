// Input domain: drag-to-place, tap-select-then-tap-to-place, and the upgrade-button drag, plus the
// shared placement-highlight / card-commit logic they both drive. All hit-testing is manual in design
// space (no PIXI interactive/hitArea). Independent class constructed with `core` (see
// ../GameRenderer.ts's assembly; composition since 2026-08-11, claudedocs/client-modules.md) — never
// reaches into EventsPanel (events.ts reaches cancelDrag/cancelTapSelect/drag/tapSelect via `core.input`).
// `update(dt)` is called by the outer assembly AFTER `core.update(dt)`.
import * as PIXI from 'pixi.js-legacy';
import { ATTACK_LANES, INK_CAP } from '@nw/engine/config';
import type { CardDefinition } from '@nw/engine/types';
import { CardType, SpellType } from '../../game';
import { t, type TranslationKey } from '../../i18n';
import type { GameRendererCore } from './core';
import { buildDragGhost, landingSpot, LandingPreview, GHOST_ALPHA, GHOST_ALPHA_OVER_LANDING } from './dragGhost';
import { EMPTY_UNIT_IDS, updatePlacementHighlights as updatePlacementHighlightsImpl } from './placementHighlights';
import { playSfx } from '../../audio/audioBus';
import { dispatchHit, type Hit } from '../../ui/hits';
import { InkHintBubble, type InkHintGate } from './inkHint';

// ── Drag state ─────────────────────────────────────────────────────────────────

interface CardDragState {
  kind: 'card';
  handIndex: number;
  cardType: CardType;
  spellType?: SpellType;
  /** The card itself — its unit / building type and id drive the landing preview. */
  card: CardDefinition;
  /** The hand card's illustration (null: none loaded) — shared by the ghost and the unit preview. */
  art: PIXI.Texture | null;
  ghost: PIXI.Container;
  landing: LandingPreview;
}

export type DragState = CardDragState;

// ── Tap-select state ───────────────────────────────────────────────────────────

export interface TapSelectState {
  handIndex: number;
  cardType: CardType;
  spellType?: SpellType;
}

const DRAG_THRESHOLD = 8; // px in design space before a press becomes a drag

// Throttle for the board-state-driven highlight refresh (see update() below) — this is a
// display-only staleness fix (occupancy can change while the pointer holds still), not
// something that needs per-frame precision, so recompute at ~10Hz instead of every tick.
const HIGHLIGHT_REFRESH_INTERVAL = 0.1;

export class InputPanel {
  drag:      DragState | null = null;
  dragCol    = -1;
  dragRow    = -1;
  dragOnBoard = false;

  // Tap-select: card selected by tap, placement confirmed by tapping a column
  tapSelect: TapSelectState | null = null;

  // Pending card press — deferred until we know if it's a tap or drag
  pendingCardDown: { x: number; y: number; handIndex: number } | null = null;
  private downX = 0;
  private downY = 0;
  /** The press landed on the board with nothing else taking it — a candidate for the tutorial's lane tap. */
  private boardDown = false;

  // Last pointer position while a drag/tap-select is active, so per-tick highlight
  // refreshes (see update()) can recompute without a fresh pointer-move event.
  private lastPointerX = 0;
  private lastPointerY = 0;

  private highlightRefreshAccum = 0;

  /** One-time "not enough ink" bubble; inert until the scene hands it a gate (see setInkHint). */
  private inkHint: InkHintBubble | null = null;

  constructor(private readonly core: GameRendererCore) {}

  setInkHint(gate: InkHintGate | null): void {
    this.inkHint = gate ? new InkHintBubble(this.core.container, gate) : null;
  }

  // Board state (unit occupancy) changes every tick independent of pointer input,
  // so the active placement highlight must be re-evaluated periodically too — see
  // refreshPlacementHighlights() below for why. Called by the outer assembly right
  // after core.update(dt) — same order the old InputMixin's `super.update(dt)` then
  // own-body sequence ran in.
  update(dt: number): void {
    this.highlightRefreshAccum += dt;
    if (this.highlightRefreshAccum >= HIGHLIGHT_REFRESH_INTERVAL) {
      this.highlightRefreshAccum = 0;
      this.refreshPlacementHighlights();
    }
    this.inkHint?.update(dt);
    this.checkInkFull(dt);
    // Tutorial idle escalation (§11.4): a card in the player's hand (pressed, dragged or
    // tap-selected) pauses the ghost-hand demo and its idle clock.
    this.core.tutorial?.setHoldingCard(!!(this.pendingCardDown || this.drag || this.tapSelect));
  }

  /** "Ink is full — cast a spell" (ONBOARDING_DESIGN §14.1); the bubble times it, the gate decides. */
  private checkInkFull(dt: number): void {
    if (!this.inkHint) return;
    const c = this.core, player = c.localPlayer(c.engine.state);
    const full = !c.tutorial && !c.gameEnded && !c.hudView.isPaused && !this.drag && !this.tapSelect
      && player.ink >= INK_CAP && player.hand.slots.some((s) => !!s && s.card.cardType === CardType.Spell);
    this.inkHint.tickFull(dt, full, c.layout.handRect);
  }

  // ── Input handling (design-space coords) ─────────────────────────────────

  handleDown(x: number, y: number): void {
    this.downX = x;
    this.downY = y;
    this.boardDown = false;

    // Tutorial director intercepts taps first: its own buttons (skip / graduation) and, once the
    // graduation card is up, every tap. Otherwise taps pass through so the player can drag cards.
    // Level-chain banner (ONBOARDING_DESIGN §17.3): a tap advances or leaves for the map. Ahead of the
    // tutorial director, which swallows every tap once it has handed over (and the banner then follows).
    if (this.core.chainBanner?.handleDown(x, y)) return;
    if (this.core.tutorial?.handleDown(x, y)) return;

    // Profile popup open → its own dim backdrop (PIXI interactive) handles the
    // close tap; swallow the manual hit-test so nothing behind it fires.
    if (this.core.profilePopup?.isOpen) return;

    // Match already decided (game_over/game_draw/tutorial graduation): settlement
    // (onGameEnd) is scheduled but deferred a couple seconds (see events.ts/core.ts).
    // Nothing — surrender included — should still be actionable in that window; the
    // player must not be able to fire onExitToLobby while a deferred onGameEnd is
    // still pending (double-settlement / stray navigation after the match ended).
    if (this.core.gameEnded) return;

    // Surrender confirmation overlay intercepts all input
    if (this.core.hudView.isPaused) {
      const cancel  = this.core.hudView.getSurrenderCancelRect();
      const confirm = this.core.hudView.getSurrenderConfirmRect();
      const overlay: Hit[] = [];
      if (cancel)  overlay.push({ rect: cancel, sound: 'sfx.ui.back', fn: () => {
        this.core.hudView.hideSurrenderConfirm();
        this.core.onPauseChange?.(false);
      } });
      if (confirm) overlay.push({ rect: confirm, fn: () => {
        this.core.hudView.hideSurrenderConfirm();
        this.core.onExitToLobby?.();
      } });
      dispatchHit(overlay, x, y);
      return;
    }

    // HUD buttons. Collected into one table (ui/hits.ts) rather than a chain of overRect ifs, for
    // the same reason the menu scenes were: this is where their tap cue comes from. Order below is
    // the old if-chain's order, and hitTest keeps first-pushed-wins, so precedence is unchanged.
    const hud: Hit[] = [
      // Surrender button — opens the confirmation overlay above.
      { rect: this.core.hudView.getSurrenderRect(), fn: () => {
        this.cancelTapSelect();
        this.core.hudView.showSurrenderConfirm();
        this.core.onPauseChange?.(true);
      } },
    ];
    // Upgrade button — tap to upgrade immediately, no drag-onto-base needed.
    if (this.core.hudView.upgradeEnabled) {
      hud.push({ rect: this.core.hudView.getUpgradeRect(), fn: () => {
        this.cancelTapSelect();
        // Drawn enabled but not currently affordable: the tap is a real rejection, so it squeaks
        // rather than tapping (same cue an unaffordable card gets — see rejectPlay).
        if (this.core.localPlayer(this.core.engine.state).canUpgradeBase()) this.core.engine.upgradeBase();
        else this.rejectPlay(true);
      } });
    }
    // Refresh-hand button — simple tap (no drag): spend ink, redraw all cards.
    if (this.core.hudView.refreshEnabled) {
      hud.push({ rect: this.core.hudView.getRefreshRect(), fn: () => {
        this.cancelTapSelect();
        this.cancelDrag();
        this.core.engine.refreshHand();
      } });
    }
    // Opponent profile (top strip, netplay only — no cards live up there).
    if (this.core.profilePopup && this.core.oppProfile) {
      const opp = this.core.oppProfile;
      hud.push({ rect: this.core.hudView.getEnemyInfoRect(), fn: () => this.core.profilePopup!.show(opp) });
    }
    if (dispatchHit(hud, x, y)) return;

    // Hand cards — defer drag start until we see movement (tap vs drag)
    const cardIdx = this.core.handView.hitTestCardIndex(x, y);
    if (cardIdx >= 0) {
      this.pendingCardDown = { x, y, handIndex: cardIdx };
      return;
    }

    // Local profile (bottom-strip info column) — checked AFTER cards so a card
    // in the same area always wins; only empty HUD space opens the popup.
    if (this.core.profilePopup && this.core.selfProfile) {
      const self = this.core.selfProfile;
      if (dispatchHit([{ rect: this.core.hudView.getPlayerInfoRect(), fn: () => this.core.profilePopup!.show(self) }], x, y)) return;
    }

    // Board area while in tap-select: placement handled on handleUp
    this.boardDown = !this.core.layout.isOutsideBoard(x, y);
  }

  handleMove(x: number, y: number): void {
    // Pending card down: check if moved far enough to become a drag
    if (this.pendingCardDown && !this.drag) {
      const dx = x - this.pendingCardDown.x;
      const dy = y - this.pendingCardDown.y;
      if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) {
        const handIndex = this.pendingCardDown.handIndex;
        this.pendingCardDown = null;
        this.cancelTapSelect();
        this.startCardDrag(handIndex);
      }
    }

    this.lastPointerX = x;
    this.lastPointerY = y;

    if (this.drag) {
      this.drag.ghost.x = x;
      this.drag.ghost.y = y;

      const onBoard = !this.core.layout.isOutsideBoard(x, y);
      const col = this.core.layout.screenToCol(x, y);
      const row = this.core.layout.screenToRow(x, y);
      if (col !== this.dragCol || row !== this.dragRow || onBoard !== this.dragOnBoard) {
        this.dragCol     = col;
        this.dragRow     = row;
        this.dragOnBoard = onBoard;
        this.updatePlacementHighlights(this.drag.cardType, this.drag.spellType, col, row, x, y);
      }
      return;
    }

    // Tap-select hover: update Meteor target preview as pointer moves over board
    if (this.tapSelect?.cardType === CardType.Spell && this.tapSelect?.spellType === SpellType.Meteor) {
      if (!this.core.layout.isOutsideBoard(x, y)) {
        const col = this.core.layout.screenToCol(x, y);
        const row = this.core.layout.screenToRow(x, y);
        this.updatePlacementHighlights(CardType.Spell, SpellType.Meteor, col, row, x, y);
      }
    }
  }

  /**
   * Re-evaluate the active drag/tap-select highlight against current board state.
   * Occupancy (e.g. the spawn-row slot a lane is blocked on) can change every tick
   * as units move/die, independent of pointer movement, so a highlight painted once
   * at drag/select-start would otherwise go stale (still red after the slot frees up).
   */
  refreshPlacementHighlights(): void {
    if (this.drag) {
      this.updatePlacementHighlights(
        this.drag.cardType, this.drag.spellType, this.dragCol, this.dragRow,
        this.lastPointerX, this.lastPointerY,
      );
      return;
    }
    if (this.tapSelect) {
      // Meteor's targeting reticle tracks the pointer even in tap-select mode;
      // other card types don't use col/row here (see updatePlacementHighlights).
      if (this.tapSelect.cardType === CardType.Spell && this.tapSelect.spellType === SpellType.Meteor) {
        const col = this.core.layout.screenToCol(this.lastPointerX, this.lastPointerY);
        const row = this.core.layout.screenToRow(this.lastPointerX, this.lastPointerY);
        this.updatePlacementHighlights(
          this.tapSelect.cardType, this.tapSelect.spellType, col, row,
          this.lastPointerX, this.lastPointerY,
        );
      } else {
        this.updatePlacementHighlights(this.tapSelect.cardType, this.tapSelect.spellType, -1, -1, 0, 0);
      }
    }
  }

  handleUp(x: number, y: number): void {
    // Resolve pending card press
    if (this.pendingCardDown) {
      const pd = this.pendingCardDown;
      this.pendingCardDown = null;

      if (this.tapSelect && this.tapSelect.handIndex === pd.handIndex) {
        // Tapped the already-selected card → deselect
        this.cancelTapSelect();
        return;
      }
      // Activate tap-select for this card (cancels any previous selection first)
      this.cancelTapSelect();
      this.startTapSelect(pd.handIndex);
      return;
    }

    if (this.drag) {
      // card drag
      if (this.core.layout.isOutsideBoard(x, y)) { this.cancelDrag(); return; }
      const col = this.core.layout.screenToCol(x, y);
      const row = this.core.layout.screenToRow(x, y);
      this.commitCardPlay(
        this.drag.handIndex, this.drag.cardType, this.drag.spellType, col, row,
      );
      this.cancelDrag();
      return;
    }

    // Tap-select mode: tap the board to place
    if (this.tapSelect) {
      // Tapping the selected card itself cancels
      const cardIdx = this.core.handView.hitTestCardIndex(x, y);
      if (cardIdx === this.tapSelect.handIndex) {
        this.cancelTapSelect();
        return;
      }
      if (!this.core.layout.isOutsideBoard(x, y)) {
        const col = this.core.layout.screenToCol(x, y);
        const row = this.core.layout.screenToRow(x, y);
        const { handIndex, cardType, spellType } = this.tapSelect;
        this.cancelTapSelect();
        this.commitCardPlay(handIndex, cardType, spellType, col, row);
      }
      return;
    }

    // Tutorial unit beat (ONBOARDING_DESIGN §19): a bare tap on the lit lane plays the guided card.
    if (this.boardDown && this.core.tutorial && !this.core.layout.isOutsideBoard(x, y)) {
      const col = this.core.layout.screenToCol(x, y), row = this.core.layout.screenToRow(x, y);
      const slot = this.core.tutorial.tapBoard(col);
      const card = slot >= 0 ? this.core.localPlayer(this.core.engine.state).hand.slots[slot]?.card : undefined;
      if (card) this.commitCardPlay(slot, card.cardType, card.spellType, col, row);
    }
  }

  // ── Card drag ──────────────────────────────────────────────────────────────

  private startCardDrag(handIndex: number): void {
    const player = this.core.localPlayer(this.core.engine.state);
    const slot   = player.hand.slots[handIndex];
    if (!slot || player.ink < slot.card.cost) { this.rejectPlay(!!slot, !!slot); return; }

    const card    = slot.card;
    const art     = this.core.handView.artTextureAt(handIndex);
    const ghost   = buildDragGhost(card.cardType, t(card.nameKey as TranslationKey), card.cost, art);
    const landing = new LandingPreview();
    const center  = this.core.handView.slotCenter(handIndex);
    ghost.x = center.x;
    ghost.y = center.y;
    this.core.container.addChild(landing.sprite, ghost);

    this.drag = { kind: 'card', handIndex, cardType: card.cardType, spellType: card.spellType, card, art, ghost, landing };
    this.dragCol     = -1;
    this.dragRow     = -1;
    this.dragOnBoard = false;
    this.core.handView.setSelectedCard(handIndex);
    this.updatePlacementHighlights(card.cardType, card.spellType, -1, -1, center.x, center.y);
  }

  // ── Tap-select ─────────────────────────────────────────────────────────────

  private startTapSelect(handIndex: number): void {
    const player = this.core.localPlayer(this.core.engine.state);
    const slot   = player.hand.slots[handIndex];
    if (!slot || player.ink < slot.card.cost) { this.rejectPlay(!!slot, !!slot); return; }

    const card = slot.card;
    this.tapSelect = { handIndex, cardType: card.cardType, spellType: card.spellType };
    this.core.handView.setSelectedCard(handIndex);
    // Show placement highlights immediately (static for unit/building, empty for meteor until hover)
    this.updatePlacementHighlights(card.cardType, card.spellType, -1, -1, 0, 0);
  }

  cancelTapSelect(): void {
    if (!this.tapSelect) return;
    this.tapSelect = null;
    this.core.handView.clearSelection();
    this.core.boardView.clearHighlights();
    this.core.tutorial?.markHighlightDirty(); // the tutorial's lit target lives on the same layer
    this.core.unitView.setSpellTargetPreview(EMPTY_UNIT_IDS);
  }

  // ── Shared placement logic ─────────────────────────────────────────────────

  /**
   * `sfx.card.invalid` — "费不够/非法出牌" (AUDIO_DESIGN.md §2.1). The one battle cue with no engine
   * event behind it: an illegal play is rejected HERE, client-side, and `@nw/engine` is never told
   * (deliberately — AUDIO_DESIGN.md §6; it would be a display concern living in the deterministic sim).
   *
   * Fires at most once per press: every caller has already consumed the gesture, so mashing an
   * unaffordable card gives one squeak per press. `real` = a card you cannot afford / place there; an
   * empty hand slot is not a rejection, and making blank space squeak would cheapen the sound.
   */
  private rejectPlay(real: boolean, inkShort = false): void {
    if (real) playSfx('sfx.card.invalid');
    // Real matches only — the tutorial deals enough ink that the hint could never be earned there.
    if (inkShort && !this.core.tutorial) this.inkHint?.offer(this.core.layout.handRect);
  }


  private commitCardPlay(
    handIndex: number, cardType: CardType, spellType: SpellType | undefined,
    col: number, row: number,
  ): void {
    // Tutorial: only the guided card is allowed, aim-assisted onto the target;
    // anything else is rejected and the director replays the ghost demo (ONBOARDING_DESIGN §11.4).
    if (this.core.tutorial) {
      const cardId = this.core.localPlayer(this.core.engine.state).hand.slots[handIndex]?.card.id ?? '';
      const target = this.core.tutorial.allowCardPlay(cardId, col, row);
      if (!target) { this.rejectPlay(true); return; }
      col = target.col;
      row = target.row;
    }
    switch (cardType) {
      case CardType.Unit: {
        if (!(ATTACK_LANES as readonly number[]).includes(col)) { this.rejectPlay(true); return; }
        if (this.core.engine.state.board.isCellOccupiedByUnit(col, this.core.localSpawnRow)) { this.rejectPlay(true); return; }
        this.core.engine.playCard(handIndex, col);
        break;
      }
      case CardType.Building: {
        if (!(ATTACK_LANES as readonly number[]).includes(col)) { this.rejectPlay(true); return; }
        if (this.core.engine.state.board.hasBuildingAt(col, this.core.localBuildRow)) { this.rejectPlay(true); return; }
        if (this.core.engine.state.board.isNoBuild(col, this.core.localBuildRow)) { this.rejectPlay(true); return; }
        this.core.engine.playCard(handIndex, col);
        break;
      }
      case CardType.Spell: {
        if (spellType === SpellType.Haste)       this.core.engine.playCard(handIndex, 0);
        else if (spellType === SpellType.Meteor)  this.core.engine.playCard(handIndex, col, row);
        else if (spellType === SpellType.Rockslide || spellType === SpellType.BridgeCollapse) {
          this.core.engine.playCard(handIndex, col);
        }
        break;
      }
    }
  }

  /** See ./placementHighlights.ts for the actual highlight logic. */
  private updatePlacementHighlights(
    cardType: CardType, spellType: SpellType | undefined,
    col: number, row: number, x: number, y: number,
  ): void {
    updatePlacementHighlightsImpl(this.core, cardType, spellType, col, row, x, y);
    if (this.drag) this.updateLanding(this.drag, col, row, !this.core.layout.isOutsideBoard(x, y));
  }

  /**
   * Show the translucent unit / building where this drop would place it, or hide it when the drop
   * would be rejected — the same checks commitCardPlay makes, and in the tutorial the same aim assist
   * (snapped onto the guided lane). The ghost fades while the preview is up so the finger's card does
   * not cover what it is about to place (art-direction-map-ui.md §7.2.2).
   */
  private updateLanding(drag: CardDragState, col: number, row: number, onBoard: boolean): void {
    const spot = onBoard ? landingSpot(this.core, drag.card, drag.art, col, row) : null;
    if (spot) drag.landing.show(spot.tex, spot.x, spot.y, spot.w, spot.h);
    else drag.landing.hide();
    drag.ghost.alpha = drag.landing.visible ? GHOST_ALPHA_OVER_LANDING : GHOST_ALPHA;
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  cancelDrag(): void {
    this.pendingCardDown = null;
    if (!this.drag) return;
    this.drag.ghost.parent?.removeChild(this.drag.ghost);
    this.drag.ghost.destroy({ children: true });
    this.drag.landing.destroy();
    this.drag        = null;
    this.dragCol     = -1;
    this.dragRow     = -1;
    this.dragOnBoard = false;
    this.core.handView.clearSelection();
    this.core.boardView.clearHighlights();
    this.core.tutorial?.markHighlightDirty(); // the tutorial's lit target lives on the same layer
    this.core.unitView.setSpellTargetPreview(EMPTY_UNIT_IDS);
  }

  /** The drag ghost of the card in hand slot `handIndex` — the tutorial's ghost-hand demo reuses it. */
  buildCardGhost(handIndex: number): PIXI.Container | null {
    const slot = this.core.localPlayer(this.core.engine.state).hand.slots[handIndex];
    if (!slot) return null;
    const card = slot.card;
    return buildDragGhost(card.cardType, t(card.nameKey as TranslationKey), card.cost, this.core.handView.artTextureAt(handIndex));
  }

  /**
   * Reset drag/tap-select/pending-press state and free the drag ghost — called from
   * GameRendererCore.destroy() as an isolated step (see its file-header comment: this
   * deliberately does NOT call cancelDrag()/cancelTapSelect(), which touch
   * handView/boardView/unitView — those sub-views are already destroyed by the time this
   * runs in the destroy() sequence).
   */
  destroy(): void {
    this.drag?.ghost.destroy({ children: true });
    this.drag?.landing.destroy();
    this.drag            = null;
    this.tapSelect       = null;
    this.pendingCardDown = null;
  }
}

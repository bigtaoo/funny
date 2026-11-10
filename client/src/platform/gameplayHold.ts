/**
 * A platform-requested gameplay freeze (WEB_PORTALS.md §11.6): a portal that tells the game to pause
 * (Playgama Bridge `pause_state_changed`) expects the battle to stop, not just the sound. The battle
 * renderer skips engine ticks while held, exactly as it does under the surrender dialog.
 */
let held = false;

export function setGameplayHeld(on: boolean): void {
  held = on;
}

export function isGameplayHeld(): boolean {
  return held;
}

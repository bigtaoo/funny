import type { IStorage } from '../IPlatform';
import { PortalPlatform } from '../portal/PortalPlatform';
import { setAudioSuspended } from '../../audio/audioSettings';
import { setEventMirror } from '../../analytics';
import { untilVisibleAndSettled } from '../web/visibleBoot';
import { PlaygamaBridge } from './bridge';
import { BridgeStore } from './bridgeStore';

/**
 * Playgama build — design/game/WEB_PORTALS.md §11.
 *
 * Playgama's sandbox lets no request leave Playgama's own hosts, so this is the portal guest shape
 * ({@link PortalPlatform}) with no backend at all: webpack bakes every base URL empty, the app boots
 * straight into offline mode, and {@link offlineOnly} hides every entry that would need a server.
 * What Bridge adds: the save lives in Bridge storage ({@link BridgeStore}, falling back to
 * localStorage without the SDK), interstitials on the result screen's play-again tap, the
 * game_ready / gameplay messages, and our funnel events mirrored to Bridge analytics.
 *
 * Build with `create()`: Bridge storage is asynchronous, so the save has to be read before startApp.
 */
export class PlaygamaPlatform extends PortalPlatform {
  readonly interstitialOnTap = true;
  readonly offlineOnly = true;
  override readonly storage: IStorage;

  /** Why audio is held off right now; sound comes back only when every reason has cleared. */
  private readonly silencedBy = new Set<'ad' | 'pause' | 'platform'>();

  private constructor(canvasId: string, private readonly bridge: PlaygamaBridge, storage: IStorage) {
    super(canvasId);
    this.storage = storage;
  }

  static async create(canvasId = 'game-canvas'): Promise<PlaygamaPlatform> {
    const bridge = new PlaygamaBridge();
    const ready = await bridge.init();
    const store = ready ? await BridgeStore.create(bridge) : null;
    const platform = new PlaygamaPlatform(canvasId, bridge, store ?? localStorage); // dom-ok: Playgama web build only
    platform.wire(store);
    return platform;
  }

  private wire(store: BridgeStore | null): void {
    if (store && typeof window !== 'undefined') {
      const flush = (): void => store.flush();
      window.addEventListener('pagehide', flush); // dom-ok: Playgama web build only
      document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }); // dom-ok: Playgama web build only
    }
    this.bridge.onPause((paused) => {
      if (paused) store?.flush();
      this.silence('pause', paused);
    });
    this.bridge.onMute((muted) => this.silence('platform', muted));
    if (this.bridge.isReady()) {
      const device = this.bridge.deviceType() ?? 'unknown';
      const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      const sentOnce = new Set<string>();
      setEventMirror((event, props) => {
        if (!MIRRORED.has(event)) return;
        // tutorial_* arrive both as a tracked event and as a funnel step: forward a step once.
        if (!REPEATABLE.has(event)) {
          if (sentOnce.has(event)) return;
          sentOnce.add(event);
        }
        this.bridge.track(event, { ...flatProps(props), device, touch });
      });
      startActiveClock((sec) => this.bridge.track(`active_${sec}s`, { device, touch }));
    }
  }

  private silence(reason: 'ad' | 'pause' | 'platform', on: boolean): void {
    if (on) this.silencedBy.add(reason);
    else this.silencedBy.delete(reason);
    setAudioSuspended(this.silencedBy.size > 0);
  }

  override async onLoadingComplete(): Promise<void> {
    // Same iframe boot hazard as CrazyGames and Y8: a background-tab boot measures the wrong
    // viewport and the first (tutorial) match is never rebuilt — see visibleBoot.ts.
    await untilVisibleAndSettled();
    this.bridge.send('game_ready');
  }

  override onGameplayStart(): void {
    this.bridge.send('gameplay_started');
  }

  override onGameplayStop(): void {
    this.bridge.send('gameplay_stopped');
  }

  /** The result screen's play-again / continue tap ({@link interstitialOnTap}); Bridge enforces the cooldown. */
  override showMidgameAd(): Promise<void> {
    return this.bridge.interstitial(
      () => this.silence('ad', true),
      () => this.silence('ad', false),
    );
  }

  /** No chat in a build with no server (ui/chatPolicy.ts). */
  watchChatDisabled(cb: (disabled: boolean) => void): void {
    cb(true);
  }
}

/**
 * The events worth a Bridge analytics row: the funnel steps (once per launch each), match start/end
 * and level results. Everything else (`screen_view`, clicks, perf samples) stays local.
 */
const MIRRORED = new Set<string>([
  'loaded_desktop', 'loaded_mobile', 'alive_60s',
  'tutorial_start', 'beat_unit', 'beat_building', 'beat_spell', 'graduate', 'tutorial_complete', 'tutorial_skip',
  'lv1_start', 'lv1_first_play', 'lv1_clear', 'lv2_start', 'lv2_clear', 'lv3_start', 'lv3_clear',
  'lv4_start', 'lv4_clear', 'lv5_start', 'lv5_clear', 'return_launch',
  'game_start', 'game_end', 'level_complete', 'level_abandon',
]);
/** The mirrored events that may happen many times per launch; the rest are one-shot funnel steps. */
const REPEATABLE = new Set<string>(['game_start', 'game_end', 'level_complete', 'level_abandon']);

/** Bridge takes flat string/number/boolean values; nested objects (battle probes) are dropped. */
function flatProps(props: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}

/** Seconds of foreground play after which `active_<n>s` is sent, once each per launch. */
export const ACTIVE_MARKS_SEC = [60, 180, 300, 600, 900] as const;

/**
 * Counts seconds while the page is visible and sends each {@link ACTIVE_MARKS_SEC} mark once. A
 * hidden tab does not count, so `active_300s / loaded_*` is the share of launches that really played
 * five minutes — the number Playgama's sandbox target is about (§11.6), measured on our side.
 */
export function startActiveClock(
  emit: (sec: number) => void,
  visible: () => boolean = () => typeof document === 'undefined' || !document.hidden, // dom-ok: guarded, Playgama web build only
  every: (fn: () => void, ms: number) => unknown = setInterval,
): void {
  let active = 0;
  let next = 0;
  every(() => {
    if (next >= ACTIVE_MARKS_SEC.length || !visible()) return;
    active++;
    if (active >= ACTIVE_MARKS_SEC[next]!) emit(ACTIVE_MARKS_SEC[next++]!);
  }, 1000);
}

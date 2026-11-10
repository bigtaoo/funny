import type { IStorage } from '../IPlatform';
import { PortalPlatform } from '../portal/PortalPlatform';
import { setAudioSuspended } from '../../audio/audioSettings';
import { battleProps, setEventMirror } from '../../analytics';
import { CAMPAIGN_LEVEL_ORDER } from '../../game';
import { setGameplayHeld } from '../gameplayHold';
import { untilVisibleAndSettled } from '../web/visibleBoot';
import { PlaygamaBridge } from './bridge';
import { BridgeStore } from './bridgeStore';
import { PlaygamaTelemetry, countLaunch, deviceFamily, type Props } from './telemetry';

/**
 * Playgama build — design/game/WEB_PORTALS.md §11.
 *
 * Playgama's sandbox lets no request leave Playgama's own hosts, so this is the portal guest shape
 * ({@link PortalPlatform}) with no backend at all: webpack bakes every base URL empty, the app boots
 * straight into offline mode, and {@link offlineOnly} hides every entry that would need a server.
 * What Bridge adds: the save lives in Bridge storage ({@link BridgeStore}, falling back to
 * localStorage without the SDK), interstitials on the result screen's play-again tap, the
 * game_ready / gameplay messages, a battle freeze on Bridge's pause, and our analytics translated
 * into Playgama's event families ({@link PlaygamaTelemetry}).
 *
 * Build with `create()`: Bridge storage is asynchronous, so the save has to be read before startApp.
 */
export class PlaygamaPlatform extends PortalPlatform {
  readonly interstitialOnTap = true;
  readonly offlineOnly = true;
  override readonly storage: IStorage;

  /** Why audio is held off right now; sound comes back only when every reason has cleared. */
  private readonly silencedBy = new Set<'ad' | 'pause' | 'platform'>();
  private telemetry: PlaygamaTelemetry | null = null;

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
      // Playgama's QA rejects a build whose battle keeps running under the platform's pause.
      setGameplayHeld(paused);
      this.silence('pause', paused);
    });
    this.bridge.onMute((muted) => this.silence('platform', muted));
    if (this.bridge.isReady()) this.startTelemetry();
  }

  /** §11.6: every analytics event goes through {@link PlaygamaTelemetry} to Bridge analytics. */
  private startTelemetry(): void {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const { session, day } = countLaunch(this.storage, Date.now());
    const fixed: Props = {
      device: deviceFamily(nav?.userAgent ?? '', nav?.maxTouchPoints ?? 0),
      form: this.bridge.deviceType() ?? 'unknown',
      touch: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
      session,
      day,
      build_version: (globalThis as { __NW_BUILD_VERSION__?: string }).__NW_BUILD_VERSION__ ?? '0.0.0',
    };
    const telemetry: PlaygamaTelemetry = new PlaygamaTelemetry({
      send: (event, props) => this.bridge.track(event, props),
      now: () => performance.now(),
      common: (): Props => ({
        ...fixed,
        focus: typeof document === 'undefined' || document.hasFocus(), // dom-ok: Playgama web build only
        input: telemetry.inputSeen,
      }),
      battle: () => (battleProps().battle as Record<string, unknown> | undefined) ?? null,
      levelIndex: (id) => CAMPAIGN_LEVEL_ORDER.indexOf(id) + 1,
      memoryMb: () => {
        const used = (performance as { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize;
        return typeof used === 'number' ? used / 1_048_576 : null;
      },
    });
    this.telemetry = telemetry;
    setEventMirror((event, props, kind) => telemetry.onEvent(event, props, kind));
    startActiveClock((sec) => telemetry.send(`active_${sec}s`));
    if (typeof window === 'undefined') return;
    const input = (): void => telemetry.onInput();
    for (const type of ['pointerdown', 'keydown', 'touchstart']) {
      window.addEventListener(type, input, { capture: true, passive: true }); // dom-ok: Playgama web build only
    }
    document.addEventListener('visibilitychange', () => { // dom-ok: Playgama web build only
      if (document.hidden) telemetry.onHidden('hidden'); // dom-ok: Playgama web build only
    });
    window.addEventListener('pagehide', () => telemetry.onHidden('pagehide')); // dom-ok: Playgama web build only
    const frame = (t: number): void => {
      telemetry.onFrame(t, this.silencedBy.has('pause') || this.silencedBy.has('ad'));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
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
    this.telemetry?.onReady();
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

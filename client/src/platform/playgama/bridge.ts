// The Playgama Bridge SDK (v2, https://wiki.playgama.com/playgama/bridge-sdk) — design/game/WEB_PORTALS.md §11.
//
// Wrapped so nothing in the game can be broken by it: the script is missing in local dev, under an
// ad blocker and in tests, so every call is a no-op without it, every throw or rejection is
// swallowed, and init() is bounded (BRIDGE_WAIT_MS). Ported from Holy Kicker
// (D:\standing\client\src\platform\playgama\bridge.ts), trimmed to what this build uses: no
// rewarded ads (the shop is hidden), one interstitial kind.

type Listener = (...args: unknown[]) => void;

interface Emitter {
  on?: (event: string, cb: Listener) => unknown;
}

/** The SDK as used here; every member optional because it is a remote script. */
export interface BridgeShape {
  initialize?: () => unknown;
  platform?: Emitter & {
    id?: string;
    language?: string;
    isAudioEnabled?: boolean;
    sendMessage?: (message: string) => unknown;
  };
  storage?: {
    get?: (keys: string[], tryParseJson?: boolean) => unknown;
    set?: (keys: string[], values: string[]) => unknown;
  };
  advertisement?: Emitter & {
    isInterstitialSupported?: boolean;
    showInterstitial?: (placement?: string) => unknown;
  };
  device?: { type?: string };
  analytics?: { send?: (event: string, data?: Record<string, string | number | boolean>) => unknown };
}

export interface BridgeGlobal {
  bridge?: BridgeShape;
}

/** How long boot waits for initialize(); a blocked platform script never answers. */
export const BRIDGE_WAIT_MS = 5000;
/** An interstitial that never opens — never hold the next match for longer than this. */
const AD_START_TIMEOUT_MS = 8000;
/** Upper bound once an ad is on screen: an SDK that loses its callbacks must not leave the game muted. */
const AD_PLAYING_TIMEOUT_MS = 90_000;

async function settle(fn: () => unknown): Promise<unknown> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

function guard(fn: () => void): void {
  try {
    fn();
  } catch {
    /* the game's problem, never the SDK's */
  }
}

export class PlaygamaBridge {
  private sdk: BridgeShape | null = null;
  /** The interstitial waiting for its end; a state event goes to it and nowhere else. */
  private adListener: ((state: unknown) => void) | null = null;
  private subscribed = false;

  constructor(
    private readonly global: BridgeGlobal = globalThis as BridgeGlobal,
    private readonly wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Runs initialize(); false without the script, on a rejection or after BRIDGE_WAIT_MS. */
  async init(): Promise<boolean> {
    const sdk = this.global.bridge;
    if (!sdk || typeof sdk.initialize !== 'function') return false;
    const done = settle(async () => {
      await sdk.initialize?.();
      return true;
    });
    const ready = (await Promise.race([done, this.wait(BRIDGE_WAIT_MS).then(() => false)])) === true;
    if (ready) this.sdk = sdk;
    return ready;
  }

  isReady(): boolean {
    return this.sdk !== null;
  }

  /** The platform Bridge runs on ('playgama', 'playgama_sandbox', 'mock', …); null without it. */
  platformId(): string | null {
    const id = this.sdk?.platform?.id;
    return typeof id === 'string' && id !== '' ? id : null;
  }

  /** 'mobile', 'tablet', 'desktop' or 'tv'; null without it. */
  deviceType(): string | null {
    const v = this.sdk?.device?.type;
    return typeof v === 'string' && v !== '' ? v : null;
  }

  /** game_ready, gameplay_started, gameplay_stopped, … */
  send(message: string): void {
    this.echo('message', message);
    void settle(() => this.sdk?.platform?.sendMessage?.(message));
  }

  /** One custom analytics event (Bridge 2.3.0 and newer; a no-op before). */
  track(event: string, data?: Record<string, string | number | boolean>): void {
    this.echo('event', event, data);
    void settle(() => this.sdk?.analytics?.send?.(event, data));
  }

  /** On Bridge's local `mock` platform, print what would be sent: the pre-upload check reads the console. */
  private echo(kind: string, name: string, data?: unknown): void {
    if (this.platformId() !== 'mock') return;
    guard(() => console.info(`[bridge] ${kind} ${name}`, data ?? ''));
  }

  /** The platform's pause: true when it asks the game to stop (an ad, the tab hidden). */
  onPause(cb: (paused: boolean) => void): void {
    void settle(() => this.sdk?.platform?.on?.('pause_state_changed', (p) => guard(() => cb(p === true))));
  }

  /** The platform's sound switch: called now with whether to mute, then on every change. */
  onMute(cb: (muted: boolean) => void): void {
    if (!this.sdk) return;
    guard(() => cb(this.sdk?.platform?.isAudioEnabled === false));
    void settle(() => this.sdk?.platform?.on?.('audio_state_changed', (on) => guard(() => cb(on === false))));
  }

  /** Reads one key; null when it is unset, the SDK is missing or the call fails. */
  async load(key: string): Promise<string | null> {
    const got = await settle(() => this.sdk?.storage?.get?.([key], false));
    const v: unknown = Array.isArray(got) ? got[0] : undefined;
    if (typeof v === 'string') return v;
    if (v !== null && v !== undefined) return JSON.stringify(v);
    return null;
  }

  save(key: string, value: string): void {
    void settle(() => this.sdk?.storage?.set?.([key], [value]));
  }

  /**
   * One interstitial. Resolves when it closed, failed (a platform cooldown fails at once) or timed
   * out; `opened` runs when it is on screen, `ended` once it is over in every case that opened.
   */
  interstitial(opened: () => void, ended: () => void): Promise<void> {
    const ad = this.sdk?.advertisement;
    if (!ad || ad.isInterstitialSupported !== true || typeof ad.on !== 'function') return Promise.resolve();
    if (this.adListener) return Promise.resolve(); // one at a time
    if (!this.subscribed) {
      this.subscribed = true;
      void settle(() => ad.on?.('interstitial_state_changed', (s) => this.adListener?.(s)));
    }
    return new Promise<void>((resolve) => {
      let shown = false;
      const finish = (): void => {
        clearTimeout(timer);
        this.adListener = null;
        if (shown) guard(ended);
        resolve();
      };
      let timer = setTimeout(finish, AD_START_TIMEOUT_MS);
      this.adListener = (state) => {
        if (state === 'opened' && !shown) {
          shown = true;
          clearTimeout(timer);
          timer = setTimeout(finish, AD_PLAYING_TIMEOUT_MS);
          guard(opened);
        } else if (state === 'closed' || state === 'failed') {
          finish();
        }
      };
      void settle(() => ad.showInterstitial?.()).then((r) => {
        // A synchronous throw lands here as undefined too; only an ad that never reports keeps waiting.
        if (r === false) finish();
      });
    });
  }
}

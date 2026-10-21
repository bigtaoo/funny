import { PortalPlatform } from '../portal/PortalPlatform';
import { setAudioSuspended } from '../../audio/audioSettings';
import { untilVisibleAndSettled } from '../web/visibleBoot';

/**
 * Y8 (y8.com) portal build — design/game/WEB_PORTALS.md §10.
 *
 * The self-test portal shape ({@link PortalPlatform}: silent guest account, notice instead of an entry
 * gate, free PvE, no commerce) plus the one thing Y8 requires: ads served by the Y8 SDK and nothing
 * else. No Y8 account, cloud save or leaderboard — the game keeps its own anonymous account.
 * SDK docs: https://docs.y8.com/sdk/intro/ and https://docs.y8.com/sdk/advertising/ (minimal SDK 2.0;
 * `showAd` follows the H5 Ad Placement API).
 *
 * The SDK script is loaded `async` by public/y8/index.html, so it can arrive before or after this
 * bundle: the `y8sdk.ready` listener catches the late case and `emitReadyEvent()` replays it for the
 * early one. The ids come from the build (NW_Y8_APP_ID / NW_Y8_GAME_ID, webpack.config.js); without
 * a game id — local dev, a build made before the Y8 draft existed — the SDK is never initialised and
 * every ad call below is a no-op, the same shape CrazyGamesPlatform has off-portal.
 *
 * Portal rules this class carries (Y8 SDK "Ads" guidelines):
 *  * interstitials only on a player's button press — {@link interstitialOnTap} moves the match-end
 *    ad onto the result screen's play-again button (app/nav/result.ts);
 *  * no preroll request — the portal runs its own;
 *  * rewarded ads are optional and player-initiated (the shop's Ads tab), rewarded only on `adViewed`;
 *  * **the game is silent while an ad plays**: muted in `beforeAd`, restored in `afterAd` and on
 *    every other exit. A break that is skipped (frequency cap, no fill) calls neither, so nothing is
 *    muted ahead of the call;
 *  * no outbound links (platform/externalLink.ts) and no chat ({@link watchChatDisabled}).
 */

// ─── SDK type shim ────────────────────────────────────────────────────────────

/** `adBreakDone`'s `breakStatus`: 'viewed' and 'dismissed' mean an ad ran; the rest mean none did. */
type Y8BreakStatus =
  | 'viewed' | 'dismissed' | 'noAdPreloaded' | 'frequencyCapped' | 'notReady'
  | 'timeout' | 'error' | 'ignored' | 'other';

interface Y8AdBreak {
  type: 'start' | 'pause' | 'next' | 'browse' | 'reward';
  name: string;
  beforeAd?(): void;
  afterAd?(): void;
  adBreakDone?(info: { breakStatus: Y8BreakStatus }): void;
  beforeReward?(showAdFn: () => void): void;
  adViewed?(): void;
  adDismissed?(): void;
}

interface Y8Sdk {
  init(
    account: { appId: string; autoLogin: boolean },
    ads: { gameId: string; preloadAdBreaks: 'on' | 'auto'; sound: 'on' | 'off'; onReady?(): void },
  ): void;
  showAd(adBreak: Y8AdBreak): Promise<unknown> | void;
}

declare global {
  interface Window {
    y8?: { sdk(): Y8Sdk; emitReadyEvent?(): void };
  }
}

const y8AppId = (): string => (globalThis as { __NW_Y8_APP_ID__?: string }).__NW_Y8_APP_ID__ ?? '';
const y8GameId = (): string => (globalThis as { __NW_Y8_GAME_ID__?: string }).__NW_Y8_GAME_ID__ ?? '';

// ─── Y8Platform ───────────────────────────────────────────────────────────────

export class Y8Platform extends PortalPlatform {
  readonly interstitialOnTap = true;

  private sdk: Y8Sdk | null = null;
  /** Settles once the SDK is up, or once waiting for it stops being worth holding the boot for. */
  private readonly initDone: Promise<void>;

  /** Bounds how long the loading screen waits for the SDK script (ad-blocked, offline, slow CDN).
   *  A later `y8sdk.ready` still initialises it; only the first ads may then be missed. */
  private static readonly INIT_WAIT_MS = 5000;
  /** A break that never starts (no `beforeAd`) — never hold the next match for longer than this. */
  private static readonly MIDGAME_START_TIMEOUT_MS = 8000;
  /** Upper bound once an ad is on screen, and for the whole rewarded flow: a real video (15–30 s)
   *  never reaches it, and an SDK that loses its callbacks must not leave the game muted. */
  private static readonly AD_PLAYING_TIMEOUT_MS = 90_000;

  constructor(canvasId = 'game-canvas') {
    super(canvasId);
    this.initDone = this.ready();
  }

  /** Never rejects: no game id, no SDK script, or a throwing init all leave {@link sdk} null. */
  private ready(): Promise<void> {
    const gameId = y8GameId();
    if (!gameId || typeof window === 'undefined') return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, Y8Platform.INIT_WAIT_MS);
      window.addEventListener('y8sdk.ready', () => {
        try {
          const sdk = window.y8!.sdk();
          // autoLogin off: the game never uses the Y8 account, and an automatic sign-in prompt
          // would only stand between a guest and the first match.
          sdk.init({ appId: y8AppId(), autoLogin: false }, { gameId, preloadAdBreaks: 'on', sound: 'on' });
          this.sdk = sdk;
        } catch (e) {
          console.warn('[Y8] init failed:', e);
        }
        clearTimeout(timer);
        resolve();
      }, { once: true });
      // The script ran first and its own ready event is already gone: ask it to fire again.
      try { window.y8?.emitReadyEvent?.(); } catch { /* the listener's timeout covers it */ }
    });
  }

  override async onLoadingComplete(): Promise<void> {
    await this.initDone;
    // Same iframe boot hazard as CrazyGames: a background-tab boot measures the wrong viewport and
    // the first (tutorial) match is never rebuilt — see visibleBoot.ts.
    await untilVisibleAndSettled();
  }

  /**
   * One `next` break. Resolves when the break is over or was skipped; the caller only waits, it
   * never learns which. Called from the result screen's play-again tap ({@link interstitialOnTap}).
   */
  override showMidgameAd(): Promise<void> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      let timer = setTimeout(() => done(), Y8Platform.MIDGAME_START_TIMEOUT_MS);
      const done = (): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        setAudioSuspended(false);
        resolve();
      };
      try {
        const p = sdk.showAd({
          type: 'next',
          name: 'match-end',
          beforeAd: () => {
            // The ad is on screen now: the short "never started" bound no longer applies.
            clearTimeout(timer);
            timer = setTimeout(() => done(), Y8Platform.AD_PLAYING_TIMEOUT_MS);
            setAudioSuspended(true);
          },
          afterAd: () => setAudioSuspended(false),
          adBreakDone: () => done(),
        });
        if (p && typeof p.catch === 'function') p.catch(() => done());
      } catch {
        done();
      }
    });
  }

  /** True once the SDK is initialised — with no game id baked in, or no SDK, the Ads tab stays hidden. */
  override hasRewardedAd(): boolean {
    return this.sdk !== null;
  }

  /**
   * Y8 pays the ad revenue share itself, so there is no platform-signed receipt to verify: like
   * CrazyGames this submits `platform: 'dev'` (the server's open path, held in check by the
   * per-account cooldown and daily cap). The reward is granted only if `adViewed` fired.
   */
  override showRewardedAd(_accountId: string): Promise<{ adToken: string; platform: string } | null> {
    const sdk = this.sdk;
    if (!sdk) return Promise.resolve(null);
    return new Promise((resolve) => {
      let settled = false;
      let viewed = false;
      const done = (): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        setAudioSuspended(false);
        resolve(viewed ? { adToken: `y8-${Date.now()}-${Math.random().toString(36).slice(2)}`, platform: 'dev' } : null);
      };
      const timer = setTimeout(done, Y8Platform.AD_PLAYING_TIMEOUT_MS);
      try {
        const p = sdk.showAd({
          type: 'reward',
          name: 'daily-ads-tab',
          beforeAd: () => setAudioSuspended(true),
          afterAd: () => setAudioSuspended(false),
          // The player already chose to watch by tapping the Ads tab's button: start it at once.
          beforeReward: (showAdFn) => showAdFn(),
          adViewed: () => { viewed = true; },
          adDismissed: () => { viewed = false; },
          adBreakDone: () => done(),
        });
        if (p && typeof p.catch === 'function') p.catch(() => done());
      } catch {
        done();
      }
    });
  }

  /** Chat is off on Y8 (no moderation commitment to a general-audience portal): ui/chatPolicy.ts. */
  watchChatDisabled(cb: (disabled: boolean) => void): void {
    cb(true);
  }
}

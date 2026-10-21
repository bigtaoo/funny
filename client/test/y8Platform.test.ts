// Y8Platform (client/src/platform/y8/Y8Platform.ts, design/game/WEB_PORTALS.md §10).
//
// What has to hold on the portal: ads come only from the Y8 SDK, a missing SDK or game id degrades
// every ad call to a no-op instead of wedging a match end, the reward is granted only on `adViewed`,
// and the game is silent exactly while an ad is on screen.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const suspended: boolean[] = [];
vi.mock('../src/audio/audioSettings', () => ({ setAudioSuspended: (v: boolean) => { suspended.push(v); } }));

type AdBreak = {
  type: string;
  beforeAd?(): void; afterAd?(): void;
  adBreakDone?(info: { breakStatus: string }): void;
  beforeReward?(showAdFn: () => void): void;
  adViewed?(): void; adDismissed?(): void;
};

function stubMinimalDom(): { listeners: Map<string, () => void> } {
  const listeners = new Map<string, () => void>();
  const fakeCanvas = { id: '', style: {} } as unknown as HTMLCanvasElement;
  vi.stubGlobal('document', {
    getElementById: () => null,
    createElement: () => fakeCanvas,
    body: { appendChild: () => {}, style: {} },
  });
  vi.stubGlobal('window', {
    devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720,
    addEventListener: (type: string, cb: () => void) => { listeners.set(type, cb); },
  });
  vi.stubGlobal('localStorage', new Map<string, string>());
  vi.stubGlobal('navigator', { language: 'en' });
  return { listeners };
}

async function makePlatform(sdk: { showAd(b: AdBreak): unknown } | null) {
  const { Y8Platform } = await import('../src/platform/y8/Y8Platform');
  const p = new Y8Platform();
  (p as unknown as { sdk: unknown }).sdk = sdk;
  return p;
}

describe('Y8Platform', () => {
  beforeEach(() => {
    vi.resetModules();
    suspended.length = 0;
    stubMinimalDom();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (globalThis as { __NW_Y8_GAME_ID__?: string }).__NW_Y8_GAME_ID__;
  });

  it('is the portal guest shape, ads on tap only, chat off', async () => {
    const p = await makePlatform(null);
    expect(p.silentAccountOnly).toBe(true);
    expect(p.freePveStamina).toBe(true);
    expect(p.iapKind()).toBeNull();
    expect(p.interstitialOnTap).toBe(true);
    const chat: boolean[] = [];
    p.watchChatDisabled((d) => chat.push(d));
    expect(chat).toEqual([true]);
  });

  it('without a game id never waits for the SDK, and every ad call is a no-op', async () => {
    const p = await makePlatform(null);
    await p.onLoadingComplete();
    expect(p.hasRewardedAd()).toBe(false);
    await p.showMidgameAd();
    expect(await p.showRewardedAd('acc')).toBeNull();
    expect(suspended).toEqual([]);
  });

  it('with a game id initialises on y8sdk.ready, ads off and no auto sign-in', async () => {
    (globalThis as { __NW_Y8_GAME_ID__?: string }).__NW_Y8_GAME_ID__ = 'g1';
    const { listeners } = stubMinimalDom();
    const init = vi.fn();
    (window as unknown as { y8: unknown }).y8 = { sdk: () => ({ init, showAd: () => {} }) };
    const { Y8Platform } = await import('../src/platform/y8/Y8Platform');
    const p = new Y8Platform();
    expect(p.hasRewardedAd()).toBe(false);
    listeners.get('y8sdk.ready')!();
    await p.onLoadingComplete();
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({ autoLogin: false }),
      expect.objectContaining({ gameId: 'g1' }),
    );
    expect(p.hasRewardedAd()).toBe(true);
  });

  it('an SDK script that never arrives does not hold the loading screen forever', async () => {
    (globalThis as { __NW_Y8_GAME_ID__?: string }).__NW_Y8_GAME_ID__ = 'g1';
    const { Y8Platform } = await import('../src/platform/y8/Y8Platform');
    const p = new Y8Platform();
    const loaded = p.onLoadingComplete();
    await vi.advanceTimersByTimeAsync(5000);
    await loaded;
    expect(p.hasRewardedAd()).toBe(false);
  });

  it('interstitial: a `next` break, silent while it plays, done on adBreakDone', async () => {
    let brk: AdBreak | undefined;
    const p = await makePlatform({ showAd: (b) => { brk = b; return Promise.resolve(); } });
    let settled = false;
    const ad = p.showMidgameAd().then(() => { settled = true; });
    expect(brk?.type).toBe('next');
    brk!.beforeAd!();
    expect(suspended).toEqual([true]);
    await vi.advanceTimersByTimeAsync(20_000); // past the "never started" bound: an ad is on screen
    expect(settled).toBe(false);
    brk!.afterAd!();
    brk!.adBreakDone!({ breakStatus: 'viewed' });
    await ad;
    expect(suspended[suspended.length - 1]).toBe(false);
  });

  it('interstitial: a break that never starts resolves on its own timeout', async () => {
    const p = await makePlatform({ showAd: () => undefined });
    const ad = p.showMidgameAd();
    await vi.advanceTimersByTimeAsync(8000);
    await ad;
  });

  it('rewarded: granted only when adViewed fired', async () => {
    let brk: AdBreak | undefined;
    const p = await makePlatform({ showAd: (b) => { brk = b; } });

    const viewed = p.showRewardedAd('acc');
    expect(brk?.type).toBe('reward');
    const show = vi.fn();
    brk!.beforeReward!(show);
    expect(show).toHaveBeenCalled();
    brk!.beforeAd!();
    brk!.adViewed!();
    brk!.afterAd!();
    brk!.adBreakDone!({ breakStatus: 'viewed' });
    const got = await viewed;
    expect(got?.platform).toBe('dev');
    expect(got?.adToken).toMatch(/^y8-/);

    const dismissed = p.showRewardedAd('acc');
    brk!.beforeReward!(() => {});
    brk!.adDismissed!();
    brk!.adBreakDone!({ breakStatus: 'dismissed' });
    expect(await dismissed).toBeNull();

    const capped = p.showRewardedAd('acc');
    brk!.adBreakDone!({ breakStatus: 'frequencyCapped' });
    expect(await capped).toBeNull();
    expect(suspended[suspended.length - 1]).toBe(false);
  });

  it('rewarded: a rejected showAd promise is "no reward", not a hang', async () => {
    const p = await makePlatform({ showAd: () => Promise.reject(new TypeError('x')) });
    expect(await p.showRewardedAd('acc')).toBeNull();
  });
});

describe('canOpenExternalLinks()', () => {
  const g = globalThis as { TARGET?: string };
  afterEach(() => { delete g.TARGET; vi.resetModules(); });

  it.each([['y8', false], ['wechat', false], ['itch', true], ['crazygames', true], ['web', true]])(
    'TARGET=%s → %s', async (target, allowed) => {
      g.TARGET = target;
      const { canOpenExternalLinks } = await import('../src/platform/externalLink');
      expect(canOpenExternalLinks()).toBe(allowed);
    },
  );
});

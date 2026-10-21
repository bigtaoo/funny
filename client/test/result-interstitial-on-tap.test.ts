// IPlatform.interstitialOnTap (Y8, design/game/WEB_PORTALS.md §10): a portal that only allows an
// interstitial in answer to a player's button press gets the match-end ad on the result screen's
// play-again tap, never before the result screen appears. Other platforms keep the old timing.
import { describe, it, expect } from 'vitest';
import { createResultNav } from '../src/app/nav/result';
import type { AppCtx, AppState, Nav } from '../src/app/appCtx';
import type { AppViews, ResultViewProps } from '../src/app/AppViews';
import type { PlayerStats } from '@nw/engine/types';

const zeroStats = (owner: 0 | 1): PlayerStats => ({
  owner,
  damageDealtToBase: 0,
  damageTakenByBase: 0,
  unitsSent: 0,
  unitsKilled: 0,
  spellHits: 0,
  killsByType: {},
  castsByType: {},
  buildingSurvivalTicks: 0,
  goldSpent: 0,
});

function buildCtx(nav: Partial<Nav>, platform: Record<string, unknown>): { ctx: AppCtx; getResult: () => ResultViewProps | null } {
  let captured: ResultViewProps | null = null;

  const views = {
    showResult: (props: ResultViewProps) => { captured = props; },
  } as unknown as AppViews;

  const ctx: AppCtx = {
    platform: { onGameplayStop: () => {}, ...platform } as unknown as AppCtx['platform'],
    views,
    api: undefined,
    baseUrl: null,
    saveManager: {} as unknown as AppCtx['saveManager'],
    replayStore: {} as unknown as AppCtx['replayStore'],
    featureFlags: null,
    state: { inLobby: true } as unknown as AppState,
    nav: nav as Nav,
    getNetSession: () => null,
    applyGatewayUrl: () => {},
    playerName: () => 'tester',
    avatarId: () => undefined,
    gateConsent: (next) => next(),
    resolvePvpDeck: () => [],
    keepReplay: (r) => r,
    resolveWorldShard: () => {},
  };

  return { ctx, getResult: () => captured };
}

function adPlatform(onTap: boolean) {
  const calls = { ads: 0 };
  let finish: () => void = () => {};
  const platform = {
    ...(onTap ? { interstitialOnTap: true } : {}),
    showMidgameAd: () => { calls.ads++; return new Promise<void>((r) => { finish = r; }); },
  };
  return { platform, calls, finish: () => finish() };
}

const stats: [PlayerStats, PlayerStats] = [zeroStats(0), zeroStats(1)];

describe('nav/result — interstitialOnTap', () => {
  it('default platforms: the ad runs before the result screen, the tap goes straight on', async () => {
    const { platform, calls, finish } = adPlatform(false);
    const { ctx, getResult } = buildCtx({ goLobby: () => {} }, platform);
    const shown = createResultNav(ctx).goResult(0, stats);
    expect(calls.ads).toBe(1);
    expect(getResult()).toBeNull();
    finish();
    await shown;
    let again = 0;
    const second = createResultNav(ctx).goResult(0, stats, 0, undefined, undefined, undefined, undefined, () => { again++; });
    finish();
    await second;
    getResult()!.cb.onPlayAgain();
    expect(again).toBe(1);
    expect(calls.ads).toBe(2); // one per match end, none on the tap
  });

  it('tap-only platforms: no ad until play-again is tapped, then the ad, then the next match (once)', async () => {
    const { platform, calls, finish } = adPlatform(true);
    const { ctx, getResult } = buildCtx({ goLobby: () => {} }, platform);
    let again = 0;
    await createResultNav(ctx).goResult(0, stats, 0, undefined, undefined, undefined, undefined, () => { again++; });
    expect(calls.ads).toBe(0);
    const props = getResult()!;
    props.cb.onPlayAgain();
    props.cb.onPlayAgain(); // double tap while the ad is up
    expect(calls.ads).toBe(1);
    expect(again).toBe(0);
    finish();
    await Promise.resolve(); await Promise.resolve();
    expect(again).toBe(1);
  });

  it('tap-only platforms: no ad on an auto-continue result, nor when the caller skips ads', async () => {
    const { platform, calls } = adPlatform(true);
    const { ctx, getResult } = buildCtx({ goLobby: () => {} }, platform);
    const nav = createResultNav(ctx);
    let again = 0;
    await nav.goResult(0, stats, 0, undefined, undefined, undefined, undefined, () => { again++; },
      undefined, undefined, undefined, 5);
    getResult()!.cb.onPlayAgain();
    await nav.goResult(0, stats, 0, undefined, undefined, undefined, undefined, () => { again++; },
      undefined, undefined, undefined, undefined, { skipAd: true });
    getResult()!.cb.onPlayAgain();
    expect(calls.ads).toBe(0);
    expect(again).toBe(2);
  });
});

// The Playgama build (client/src/platform/playgama/, design/game/WEB_PORTALS.md §11).
//
// What has to hold: the save survives as one Bridge key and is written back without losing a change,
// the play-time marks count only foreground seconds, a missing or misbehaving SDK never blocks a
// match, and the build bakes no backend address at all.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'path';
import { createRequire } from 'module';
import { PlaygamaBridge, BRIDGE_WAIT_MS, type BridgeShape } from '../src/platform/playgama/bridge';
import { BridgeStore, STORE_KEY, parseBlob } from '../src/platform/playgama/bridgeStore';
import { ACTIVE_MARKS_SEC, startActiveClock } from '../src/platform/playgama/PlaygamaPlatform';

vi.mock('../src/audio/audioSettings', () => ({ setAudioSuspended: () => {} }));

function readyBridge(sdk: BridgeShape): Promise<PlaygamaBridge> {
  const b = new PlaygamaBridge({ bridge: { initialize: () => Promise.resolve(), ...sdk } });
  return b.init().then(() => b);
}

describe('PlaygamaBridge.init', () => {
  it('is false without the script, and every call is then a no-op', async () => {
    const b = new PlaygamaBridge({});
    expect(await b.init()).toBe(false);
    expect(b.isReady()).toBe(false);
    b.send('game_ready');
    b.track('x');
    expect(await b.load('k')).toBeNull();
    await expect(b.interstitial(() => {}, () => {})).resolves.toBeUndefined();
  });

  it('gives up after BRIDGE_WAIT_MS when initialize() never answers', async () => {
    const waited: number[] = [];
    const b = new PlaygamaBridge(
      { bridge: { initialize: () => new Promise(() => {}) } },
      (ms) => { waited.push(ms); return Promise.resolve(); },
    );
    expect(await b.init()).toBe(false);
    expect(waited).toEqual([BRIDGE_WAIT_MS]);
  });

  it('survives initialize() throwing', async () => {
    const b = new PlaygamaBridge({ bridge: { initialize: () => { throw new Error('x'); } } });
    expect(await b.init()).toBe(false);
  });
});

describe('PlaygamaBridge.load', () => {
  it('returns strings as is, re-encodes parsed values, and null for unset', async () => {
    const vals: unknown[] = ['{"a":"1"}', { a: '1' }, null];
    const b = await readyBridge({ storage: { get: () => [vals.shift()] } });
    expect(await b.load('k')).toBe('{"a":"1"}');
    expect(await b.load('k')).toBe('{"a":"1"}');
    expect(await b.load('k')).toBeNull();
  });
});

describe('PlaygamaBridge.interstitial', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function adSdk(supported = true) {
    let listener: ((s: unknown) => void) | null = null;
    const shown = vi.fn();
    const sdk: BridgeShape = {
      advertisement: {
        isInterstitialSupported: supported,
        on: (_e, cb) => { listener = cb as (s: unknown) => void; },
        showInterstitial: shown,
      },
    };
    return { sdk, shown, emit: (s: string) => listener?.(s) };
  }

  it('does nothing where interstitials are unsupported (the local mock)', async () => {
    const { sdk, shown } = adSdk(false);
    const b = await readyBridge(sdk);
    await b.interstitial(() => {}, () => {});
    expect(shown).not.toHaveBeenCalled();
  });

  it('mutes from opened to closed', async () => {
    const { sdk, emit } = adSdk();
    const b = await readyBridge(sdk);
    const log: string[] = [];
    const p = b.interstitial(() => log.push('opened'), () => log.push('ended'));
    emit('opened');
    emit('closed');
    await p;
    expect(log).toEqual(['opened', 'ended']);
  });

  it('a failed ad (platform cooldown) resolves at once and never mutes', async () => {
    const { sdk, emit } = adSdk();
    const b = await readyBridge(sdk);
    const log: string[] = [];
    const p = b.interstitial(() => log.push('opened'), () => log.push('ended'));
    emit('failed');
    await p;
    expect(log).toEqual([]);
  });

  it('an ad that never opens releases the next match after the start timeout', async () => {
    const { sdk } = adSdk();
    const b = await readyBridge(sdk);
    let done = false;
    void b.interstitial(() => {}, () => {}).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(7999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it('an ad that opens and loses its callbacks unmutes after the playing timeout', async () => {
    const { sdk, emit } = adSdk();
    const b = await readyBridge(sdk);
    const log: string[] = [];
    const p = b.interstitial(() => log.push('opened'), () => log.push('ended'));
    emit('opened');
    await vi.advanceTimersByTimeAsync(90_000);
    await p;
    expect(log).toEqual(['opened', 'ended']);
  });
});

describe('BridgeStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function store(initial: string | null) {
    const saves: [string[], string[]][] = [];
    const b = await readyBridge({
      storage: { get: () => [initial], set: (k, v) => { saves.push([k, v]); } },
    });
    return { s: await BridgeStore.create(b), saves };
  }

  it('reads the boot blob from one key', async () => {
    const { s } = await store('{"nw_a":"1","nw_b":"2"}');
    expect(s.getItem('nw_a')).toBe('1');
    expect(s.getItem('nw_missing')).toBeNull();
  });

  it('coalesces writes into one save after the delay, holding every key', async () => {
    const { s, saves } = await store(null);
    s.setItem('nw_a', '1');
    s.setItem('nw_b', '2');
    s.removeItem('nw_a');
    expect(saves).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saves).toEqual([[[STORE_KEY], ['{"nw_b":"2"}']]]);
  });

  it('flush() writes the pending change now, once, and is a no-op when clean', async () => {
    const { s, saves } = await store(null);
    s.flush();
    expect(saves).toEqual([]);
    s.setItem('nw_a', '1');
    s.flush();
    await vi.advanceTimersByTimeAsync(5000);
    expect(saves).toHaveLength(1);
  });

  it('an unchanged value schedules nothing', async () => {
    const { s, saves } = await store('{"nw_a":"1"}');
    s.setItem('nw_a', '1');
    s.removeItem('nw_none');
    await vi.advanceTimersByTimeAsync(5000);
    expect(saves).toEqual([]);
  });
});

describe('parseBlob', () => {
  it.each([[null], [''], ['not json'], ['[1,2]'], ['"str"'], ['null']])('%s is an empty store', (raw) => {
    expect(parseBlob(raw).size).toBe(0);
  });

  it('keeps only string values', () => {
    expect([...parseBlob('{"a":"1","b":2,"c":null}')]).toEqual([['a', '1']]);
  });
});

describe('startActiveClock', () => {
  it('sends each mark once, counting only visible seconds', () => {
    let tick: () => void = () => {};
    let visible = true;
    const sent: number[] = [];
    startActiveClock((s) => sent.push(s), () => visible, (fn) => { tick = fn; });
    for (let i = 0; i < 59; i++) tick();
    visible = false;
    for (let i = 0; i < 1000; i++) tick();
    expect(sent).toEqual([]);
    visible = true;
    tick();
    expect(sent).toEqual([60]);
    for (let i = 0; i < 2000; i++) tick();
    expect(sent).toEqual([...ACTIVE_MARKS_SEC]);
  });
});

describe('the playgama build', () => {
  const requireJs = createRequire(path.join(__dirname, 'playgamaPlatform.test.ts'));
  type Plugin = { constructor: { name: string }; [k: string]: unknown };
  const configFactory = requireJs('../webpack.config.js') as (env: { TARGET: string }, argv: { mode: string }) => { entry: string; plugins: Plugin[] };

  it.each(['production', 'development'])('bakes every backend base empty (%s), even with env set', (mode) => {
    const saved = process.env.NW_API_BASE;
    process.env.NW_API_BASE = 'https://api.gamestao.com/api';
    try {
      const cfg = configFactory({ TARGET: 'playgama' }, { mode });
      expect(cfg.entry).toBe('./src/entries/playgama.ts');
      const d = cfg.plugins.find((p) => p.constructor?.name === 'DefinePlugin') as unknown as { definitions: Record<string, string> };
      for (const key of ['__NW_API_BASE__', '__NW_GATEWAY_WS__', '__NW_WORLD_BASE__', '__NW_SOCIAL_BASE__', '__NW_AUCTION_BASE__']) {
        expect(JSON.parse(d.definitions[`globalThis.${key}`]!), key).toBe('');
      }
      expect(JSON.parse(d.definitions['globalThis.TARGET']!)).toBe('playgama');
    } finally {
      if (saved === undefined) delete process.env.NW_API_BASE;
      else process.env.NW_API_BASE = saved;
    }
  });
});

describe('the analytics event mirror', () => {
  afterEach(() => vi.resetModules());

  it('sees every track() and each funnel step once, with no base URL configured', async () => {
    const analytics = await import('../src/analytics');
    const seen: string[] = [];
    const kinds: string[] = [];
    analytics.setEventMirror((e, _p, kind) => { seen.push(e); kinds.push(`${e}:${kind}`); });
    analytics.track('game_end', { mode: 'pve', result: 'win' });
    analytics.track('game_end', { mode: 'pve', result: 'loss' });
    analytics.countAnonymousFunnelStep('tutorial_start');
    analytics.countAnonymousFunnelStep('tutorial_start');
    expect(seen.filter((e) => e === 'game_end')).toHaveLength(2);
    expect(seen.filter((e) => e === 'tutorial_start')).toHaveLength(1);
    expect(kinds).toEqual(['game_end:event', 'game_end:event', 'tutorial_start:step']);
  });

  it('a throwing mirror never breaks tracking', async () => {
    const analytics = await import('../src/analytics');
    analytics.setEventMirror(() => { throw new Error('x'); });
    expect(() => analytics.track('game_end', {})).not.toThrow();
    analytics.setEventMirror(null);
  });
});

// platform/acquisitionSource.ts (ANALYTICS_DESIGN §3.6j): only a short slug survives, the first valid
// recruiting link wins over every later one, and blocked storage never throws into startup.
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { IStorage } from '../src/platform/IPlatform';
import {
  ACQUISITION_SOURCE_KEY, acquisitionSource, captureAcquisitionSource, normalizeAcquisitionSource, resolveAcquisitionSource,
} from '../src/platform/acquisitionSource';

function memStorage(seed: Record<string, string> = {}): IStorage & { data: Record<string, string> } {
  const data = { ...seed };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = v; },
    removeItem: (k) => { delete data[k]; },
  };
}

describe('normalizeAcquisitionSource', () => {
  it.each([
    ['reddit_towerdefense', 'reddit_towerdefense'], ['Discord_TD', 'discord_td'], ['  itch_forum ', 'itch_forum'],
    ['a', 'a'], ['x'.repeat(32), 'x'.repeat(32)],
  ])('keeps the slug %j as %j', (raw, want) => {
    expect(normalizeAcquisitionSource(raw)).toBe(want);
  });

  it.each([null, undefined, '', '_lead', '-lead', 'has space', 'me@example.com', 'a/b', 'x'.repeat(33), '中文'])(
    'rejects %j', (raw) => {
      expect(normalizeAcquisitionSource(raw)).toBeNull();
    },
  );
});

describe('resolveAcquisitionSource', () => {
  it('stores and returns the first valid launch value', () => {
    const s = memStorage();
    expect(resolveAcquisitionSource(s, 'Reddit_RTS')).toBe('reddit_rts');
    expect(s.data[ACQUISITION_SOURCE_KEY]).toBe('reddit_rts');
  });

  it('first touch wins: a stored value beats a later link', () => {
    const s = memStorage({ [ACQUISITION_SOURCE_KEY]: 'reddit_rts' });
    expect(resolveAcquisitionSource(s, 'discord_td')).toBe('reddit_rts');
    expect(s.data[ACQUISITION_SOURCE_KEY]).toBe('reddit_rts');
  });

  it('a corrupted stored value is replaced by a valid link, and organic traffic stays null', () => {
    const s = memStorage({ [ACQUISITION_SOURCE_KEY]: 'not valid!' });
    expect(resolveAcquisitionSource(s, 'itch_forum')).toBe('itch_forum');
    expect(resolveAcquisitionSource(memStorage(), null)).toBeNull();
    expect(resolveAcquisitionSource(memStorage(), 'bad value')).toBeNull();
  });

  it('blocked storage still yields the launch value for this session', () => {
    const blocked: IStorage = {
      getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {},
    };
    expect(resolveAcquisitionSource(blocked, 'discord_td')).toBe('discord_td');
  });
});

describe('captureAcquisitionSource', () => {
  it('reads the platform launch value once and exposes it process-wide', () => {
    expect(captureAcquisitionSource({ storage: memStorage(), getLaunchSource: () => 'discord_td' })).toBe('discord_td');
    expect(acquisitionSource()).toBe('discord_td');
  });

  it('a platform without getLaunchSource (WeChat, CrazyGames) captures nothing', () => {
    expect(captureAcquisitionSource({ storage: memStorage() })).toBeNull();
    expect(acquisitionSource()).toBeNull();
  });
});

describe('ApiClient X-NW-Src', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('rides only on the account-creating auth calls, never on ordinary requests', async () => {
    const { ApiClient } = await import('../src/net/ApiClient');
    const { ApiClientCore } = await import('../src/net/ApiClient/core');
    const seen: { path: string; headers?: Record<string, string> }[] = [];
    vi.spyOn(ApiClientCore.prototype, 'request').mockImplementation(async (_m, path, _b, headers) => {
      seen.push({ path, headers });
      return { token: 't', accountId: 'a', isNew: true } as never;
    });
    const api = new ApiClient('https://api.test/api');
    api.setAcquisitionSource('reddit_rts');
    await api.auth({ kind: 'device', deviceId: 'dev-1' });
    await api.register('user', 'pw');
    await api.login('user', 'pw');
    await api.submitFeedback('hi');
    const src = (path: string) => seen.find((r) => r.path === path)?.headers?.['x-nw-src'];
    expect(src('/auth/device')).toBe('reddit_rts');
    expect(src('/auth/register')).toBe('reddit_rts');
    expect(src('/auth/login')).toBe('reddit_rts');
    expect(seen.find((r) => r.path === '/feedback')).toBeTruthy();
    expect(src('/feedback')).toBeUndefined();

    api.setAcquisitionSource(null);
    await api.auth({ kind: 'device', deviceId: 'dev-2' });
    expect(seen[seen.length - 1]!.headers?.['x-nw-src']).toBeUndefined();
  });
});

/**
 * The Playgama event translation (design/game/WEB_PORTALS.md §11.6): our analytics stream in,
 * Playgama's families (progression_*, tutorial_*, first_input, performance_sample) out.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { PERF_WINDOW_MS, PlaygamaTelemetry, countLaunch, deviceFamily, type Props } from '../src/platform/playgama/telemetry';

let clock = 0;
let battle: Record<string, unknown> | null = null;
let sent: { event: string; props: Props }[] = [];

function make(): PlaygamaTelemetry {
  return new PlaygamaTelemetry({
    send: (event, props) => sent.push({ event, props }),
    now: () => clock,
    common: () => ({ device: 'desktop', session: 1 }),
    battle: () => battle,
    levelIndex: (id) => (id === 'ch1_lv3' ? 3 : 0),
    memoryMb: () => 42.4,
  });
}

const names = (): string[] => sent.map((s) => s.event);
const last = (event: string): Props => [...sent].reverse().find((s) => s.event === event)!.props;

beforeEach(() => { clock = 0; battle = null; sent = []; });

describe('PlaygamaTelemetry funnel steps', () => {
  it('forwards each funnel step once by its own name, and ignores unknown steps', () => {
    const t = make();
    t.onEvent('beat_unit', {}, 'step');
    t.onEvent('beat_unit', {}, 'step');
    t.onEvent('gift_shown', {}, 'step');
    t.onEvent('not_a_step', {}, 'step');
    expect(names()).toEqual(['beat_unit', 'gift_shown']);
    expect(sent[0]!.props).toEqual({ device: 'desktop', session: 1 });
  });

  it('a step and a tracked event of the same name do different jobs', () => {
    const t = make();
    t.onEvent('tutorial_start', {}, 'step');
    t.onEvent('tutorial_start', { level_id: 'ch0_tutorial' }, 'event');
    expect(names()).toEqual(['tutorial_start', 'progression_started']);
  });
});

describe('PlaygamaTelemetry matches', () => {
  it('a campaign win: started then completed, with duration, battle state and stars', () => {
    const t = make();
    t.onEvent('game_start', { mode: 'campaign', level_id: 'ch1_lv3' }, 'event');
    expect(last('progression_started')).toMatchObject({ step_id: 'ch1_lv3', step_index: 3, mode: 'campaign', run: 1 });
    clock = 75_000;
    battle = { tick: 2100, kills: 14, base_hp: 50, base_hp_max: 100, buildings: 3 };
    t.onEvent('level_complete', { level_id: 'ch1_lv3', stars: 2, duration_sec: 75 }, 'event');
    expect(last('progression_completed')).toMatchObject({
      step_id: 'ch1_lv3', stars: 2, duration_sec: 75, battle_sec: 70, kills: 14, base_hp_pct: 50, buildings: 3,
      run_frame_count: 0, device: 'desktop',
    });
  });

  it('maps each way a match ends to its reason', () => {
    const t = make();
    const end = (start: Record<string, unknown>, ev: string, props: Record<string, unknown>): Props => {
      t.onEvent('game_start', start, 'event');
      t.onEvent(ev, props, 'event');
      return sent[sent.length - 1]!.props;
    };
    expect(end({ mode: 'campaign', level_id: 'ch1_lv3' }, 'game_end', { result: 'loss' })).toMatchObject({ reason: 'lost' });
    expect(end({ mode: 'campaign', level_id: 'ch1_lv3' }, 'level_abandon', { phase: 'in_game' })).toMatchObject({ reason: 'gave_up' });
    expect(end({ mode: 'pvp_ai' }, 'game_end', { result: 'abandon' })).toMatchObject({ step_id: 'pve_ai', step_index: 900, reason: 'gave_up' });
    expect(end({ mode: 'pvp_ai' }, 'game_end', { result: 'draw' })).toMatchObject({ reason: 'draw' });
    t.onEvent('game_start', { mode: 'pvp_ai' }, 'event');
    t.onEvent('game_end', { result: 'win' }, 'event');
    expect(names()[names().length - 1]).toBe('progression_completed');
  });

  it('a prep-screen back is no match, and an end with no match open sends nothing', () => {
    const t = make();
    t.onEvent('level_abandon', { phase: 'prep' }, 'event');
    t.onEvent('game_end', { result: 'loss' }, 'event');
    expect(sent).toEqual([]);
  });

  it('a second start closes the first match as superseded', () => {
    const t = make();
    t.onEvent('game_start', { mode: 'pvp_ai' }, 'event');
    t.onEvent('game_start', { mode: 'pvp_ai' }, 'event');
    expect(names()).toEqual(['progression_started', 'progression_failed', 'progression_started']);
    expect(sent[1]!.props).toMatchObject({ reason: 'superseded', run: 1 });
    expect(sent[2]!.props).toMatchObject({ run: 2 });
  });
});

describe('PlaygamaTelemetry leaving', () => {
  it('the first of hidden / pagehide in a match sends one left failure; finishing later is marked', () => {
    const t = make();
    t.onEvent('game_start', { mode: 'campaign', level_id: 'ch1_lv3' }, 'event');
    clock = 40_000;
    battle = { tick: 900 };
    t.onHidden('hidden');
    t.onHidden('pagehide');
    const left = sent.filter((s) => s.props['reason'] === 'left');
    expect(left).toHaveLength(1);
    expect(left[0]!.props).toMatchObject({ via: 'hidden', wall_sec: 40, battle_sec: 30, step_id: 'ch1_lv3' });
    t.onEvent('game_end', { result: 'loss' }, 'event');
    expect(last('progression_failed')).toMatchObject({ reason: 'lost', after_leave: true });
  });

  it('outside a match, the first hide sends session_left with where the player was', () => {
    const t = make();
    t.onEvent('screen_view', { scene: 'CampaignMapScene' }, 'event');
    t.onEvent('game_start', { mode: 'pvp_ai' }, 'event');
    t.onEvent('game_end', { result: 'win' }, 'event');
    clock = 90_000;
    t.onHidden('pagehide');
    t.onHidden('hidden');
    expect(sent.filter((s) => s.event === 'session_left')).toHaveLength(1);
    expect(last('session_left')).toMatchObject({ via: 'pagehide', scene: 'CampaignMapScene', wall_sec: 90, runs_started: 1, runs_done: 1 });
  });
});

describe('PlaygamaTelemetry tutorial', () => {
  it('numbers the beats, times them from the tutorial start, and closes with tutorial_completed', () => {
    const t = make();
    clock = 5_000;
    t.onEvent('tutorial_start', {}, 'event');
    clock = 17_000;
    t.onEvent('tutorial_step', { step_key: 'beat_unit' }, 'event');
    clock = 30_000;
    t.onEvent('tutorial_step', { step_key: 'beat_building' }, 'event');
    expect(last('tutorial_step')).toMatchObject({ step_id: 'beat_building', step_index: 2, seconds: 25, wall_sec: 30 });
    t.onEvent('tutorial_complete', {}, 'event');
    expect(last('tutorial_completed')).toMatchObject({ skipped: false, at_step: 'beat_building' });
    expect(last('progression_completed')).toMatchObject({ step_id: 'tutorial', step_index: 0, duration_sec: 25 });
  });

  it('forwards each beat\'s outcome as tutorial_beat_done', () => {
    const t = make();
    t.onEvent('tutorial_beat_done', {
      level_id: 'ch0_tutorial', beat: 'unit', idle_ms: 4200, ghost_shown: true, wrong_drops: 1, wrong_card: 1, wrong_spot: 0,
    }, 'event');
    expect(last('tutorial_beat_done')).toMatchObject({ beat: 'unit', idle_ms: 4200, ghost_shown: true, wrong_card: 1, wrong_spot: 0 });
    expect(last('tutorial_beat_done')).not.toHaveProperty('level_id');
  });

  it('a skip fails the tutorial run as skipped; a resume skip has no run to close', () => {
    const t = make();
    t.onEvent('tutorial_start', {}, 'event');
    t.onEvent('tutorial_skip', { step: 'tutorial' }, 'event');
    expect(last('progression_failed')).toMatchObject({ step_id: 'tutorial', reason: 'skipped' });
    sent = [];
    make().onEvent('tutorial_skip', { step: 'resume' }, 'event');
    expect(names()).toEqual(['tutorial_completed']);
    expect(sent[0]!.props).toMatchObject({ skipped: true, at_step: 'resume' });
  });
});

describe('PlaygamaTelemetry first_input', () => {
  it('sends once, with how long loading took', () => {
    const t = make();
    clock = 4_200;
    t.onReady();
    clock = 9_000;
    t.onInput();
    t.onInput();
    expect(names()).toEqual(['first_input']);
    expect(sent[0]!.props).toMatchObject({ load_sec: 4, wall_sec: 9 });
    expect(t.inputSeen).toBe(true);
  });
});

describe('PlaygamaTelemetry performance', () => {
  it('samples a match every 30 s of foreground frames, with the canonical fields', () => {
    const t = make();
    t.onEvent('game_start', { mode: 'pvp_ai' }, 'event');
    let ts = 0;
    let hitches = 0;
    t.onFrame(ts);
    // 59 frames at 16 ms and one 120 ms hitch per second, until the window fills.
    while (!sent.some((s) => s.event === 'performance_sample')) {
      for (let i = 0; i < 59; i++) t.onFrame((ts += 16));
      t.onFrame((ts += 120));
      hitches++;
    }
    const p = last('performance_sample');
    expect(p).toMatchObject({
      target_fps: 60, frame_time_p50_ms: 16, frame_time_max_ms: 120, step_id: 'pve_ai', mode: 'pvp_ai',
      memory_measurement_supported: true, memory_used_mb: 42, memory_measurement_type: 'performance.memory',
    });
    expect(p['active_ms'] as number).toBeGreaterThanOrEqual(PERF_WINDOW_MS);
    expect(p['frames_over_100ms']).toBe(p['frames_over_50ms']);
    expect(p['frames_over_250ms']).toBe(0);
    expect(p['fps_avg'] as number).toBeGreaterThan(50);
    t.onEvent('game_end', { result: 'win' }, 'event');
    expect(last('progression_completed')).toMatchObject({ run_frame_max_ms: 120, run_frames_over_100ms: hitches, run_frames_over_250ms: 0 });
  });

  it('skips frame gaps (a hidden tab), held frames, and frames outside a match', () => {
    const t = make();
    t.onFrame(0);
    t.onFrame(16);
    t.onEvent('game_start', { mode: 'pvp_ai' }, 'event');
    t.onFrame(32);
    t.onFrame(10_032); // tab came back after 10 s
    t.onFrame(10_048, true); // under Bridge's pause
    t.onFrame(10_064);
    t.onEvent('game_end', { result: 'win' }, 'event');
    expect(last('progression_completed')).toMatchObject({ run_frame_count: 2 });
    expect(t.activeSec).toBe(0);
  });
});

describe('deviceFamily', () => {
  it('reads the family from the user agent, and an iPad from a touch Mac', () => {
    expect(deviceFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5)).toBe('ios');
    expect(deviceFamily('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios');
    expect(deviceFamily('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('desktop');
    expect(deviceFamily('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5)).toBe('android');
    expect(deviceFamily('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('desktop');
    expect(deviceFamily('SomeBot/1.0', 0)).toBe('other');
  });
});

describe('countLaunch', () => {
  it('counts launches and whole days since the first one', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const day0 = 20_000 * 86_400_000;
    expect(countLaunch(store, day0 + 1000)).toEqual({ session: 1, day: 0 });
    expect(countLaunch(store, day0 + 5000)).toEqual({ session: 2, day: 0 });
    expect(countLaunch(store, day0 + 3 * 86_400_000)).toEqual({ session: 3, day: 3 });
  });
});

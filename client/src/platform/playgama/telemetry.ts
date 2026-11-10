import { ANONYMOUS_FUNNEL_STEPS } from '../../analytics';

/**
 * Our analytics stream, translated into the event families Playgama's console charts
 * (design/game/WEB_PORTALS.md §11.6): `progression_*` per match, `tutorial_step` / `tutorial_completed`,
 * `first_input`, `performance_sample`, and a `left` failure for a match the player walked away from.
 *
 * The console aggregates one field over a whole period and cannot cross-tabulate, so whatever a number
 * should be read against (device, frame rate, how far into the match) rides on the same event.
 * Pure: the clock, the sink and the battle probe are injected, so the rules are unit-tested; the
 * DOM wiring (rAF, visibility, input listeners) lives in PlaygamaPlatform.
 */

export type Props = Record<string, string | number | boolean>;

export interface TelemetryDeps {
  send(event: string, props: Props): void;
  /** Milliseconds since the page started (performance.now()). */
  now(): number;
  /** Fields every event carries: device, session, build_version, … ({@link commonProps}). */
  common(): Props;
  /** The live battle (`analytics.battleProps().battle`), null between matches. */
  battle(): Record<string, unknown> | null;
  /** 1-based position of a campaign level in play order, 0 when unknown. */
  levelIndex(levelId: string): number;
  /** JS heap in use, where the browser tells (Chrome's non-standard performance.memory). */
  memoryMb?(): number | null;
}

/** Engine ticks per second (TICK_RATE): battle_sec is the match clock, not the wall clock. */
const TICK_RATE = 30;
/** One `performance_sample` per this much foreground battle time. */
export const PERF_WINDOW_MS = 30_000;
/** A gap this long between frames is a hidden tab or a stall we do not attribute to rendering. */
const FRAME_GAP_MS = 5_000;
const OVER_MS = [50, 100, 250, 500, 1000] as const;
const RUN_OVER_MS = [100, 250, 500, 1000] as const;
/** step_index for matches that are not campaign levels, so they sort apart from ch1…. */
const TUTORIAL_INDEX = 0;
const PVE_AI_INDEX = 900;

const FUNNEL_STEPS = new Set<string>(ANONYMOUS_FUNNEL_STEPS);

interface Run {
  stepId: string;
  stepIndex: number;
  mode: string;
  assist: boolean;
  startMs: number;
  leftSent: boolean;
  frames: RunFrames;
}

interface RunFrames { count: number; totalMs: number; maxMs: number; over: number[] }

export class PlaygamaTelemetry {
  private run: Run | null = null;
  private runsStarted = 0;
  private runsDone = 0;
  private readonly sentSteps = new Set<string>();
  private tutorial: { startMs: number; index: number; lastStep: string } | null = null;
  private scene = '';
  private sessionLeftSent = false;
  private hadInput = false;
  private readyMs: number | null = null;
  private activeMs = 0;
  private lastFrame: number | null = null;
  private perfWindow: { startMs: number; activeMs: number; frames: number[] } | null = null;

  constructor(private readonly deps: TelemetryDeps) {}

  /** Whether the page has had a pointer / key press yet — the `input` common field. */
  get inputSeen(): boolean { return this.hadInput; }
  /** Foreground seconds counted from frames, for `session_left`. */
  get activeSec(): number { return Math.round(this.activeMs / 1000); }
  get inRun(): boolean { return this.run !== null; }

  /** The analytics mirror: every `track()` call (`event`) and each funnel step once (`step`). */
  onEvent(event: string, props: Record<string, unknown>, kind: 'event' | 'step'): void {
    if (kind === 'step') {
      if (FUNNEL_STEPS.has(event) && !this.sentSteps.has(event)) {
        this.sentSteps.add(event);
        this.send(event, {});
      }
      return;
    }
    switch (event) {
      case 'screen_view':
        if (typeof props['scene'] === 'string') this.scene = props['scene'];
        return;
      case 'tutorial_start':
        this.tutorial = { startMs: this.deps.now(), index: 0, lastStep: 'start' };
        this.startRun('tutorial', TUTORIAL_INDEX, 'tutorial', false);
        return;
      case 'tutorial_step': {
        const step = str(props['step_key']);
        if (!this.tutorial || !step) return;
        this.tutorial.index++;
        this.tutorial.lastStep = step;
        this.send('tutorial_step', {
          step_id: step,
          step_index: this.tutorial.index,
          seconds: secSince(this.tutorial.startMs, this.deps.now()),
          wall_sec: secSince(0, this.deps.now()),
        });
        return;
      }
      case 'tutorial_beat_done': {
        // How each guided beat went (ONBOARDING_DESIGN §19): time to the drop, demo shown, wrong drops.
        const beat = str(props['beat']);
        if (!beat) return;
        this.send('tutorial_beat_done', {
          beat,
          idle_ms: num(props['idle_ms']) ?? 0,
          ghost_shown: props['ghost_shown'] === true,
          wrong_card: num(props['wrong_card']) ?? 0,
          wrong_spot: num(props['wrong_spot']) ?? 0,
        });
        return;
      }
      case 'tutorial_complete':
        this.send('tutorial_completed', { skipped: false, at_step: this.tutorial?.lastStep ?? 'none' });
        this.endRun(true, {});
        this.tutorial = null;
        return;
      case 'tutorial_skip':
        // `step: 'resume'` skips a tutorial left last launch, before any run started.
        this.send('tutorial_completed', { skipped: true, at_step: this.tutorial?.lastStep ?? str(props['step']) ?? 'none' });
        if (this.run?.stepId === 'tutorial') this.endRun(false, { reason: 'skipped' });
        this.tutorial = null;
        return;
      case 'game_start': {
        const mode = str(props['mode']) ?? 'unknown';
        const levelId = str(props['level_id']);
        if (levelId) this.startRun(levelId, this.deps.levelIndex(levelId), mode, props['assist'] === true);
        else this.startRun('pve_ai', PVE_AI_INDEX, mode, false);
        return;
      }
      case 'level_complete':
        this.endRun(true, num(props['stars']) !== null ? { stars: num(props['stars'])! } : {});
        return;
      case 'level_abandon':
        if (props['phase'] === 'in_game') this.endRun(false, { reason: 'gave_up' });
        return;
      case 'game_end': {
        const result = str(props['result']);
        if (result === 'win') this.endRun(true, {});
        else this.endRun(false, { reason: result === 'loss' ? 'lost' : result === 'draw' ? 'draw' : 'gave_up' });
        return;
      }
    }
  }

  /** Bridge's game_ready went out: the end of loading, for `first_input.load_sec`. */
  onReady(): void {
    this.readyMs ??= this.deps.now();
  }

  /** A pointer / touch / key press. Only the first one of a launch sends anything. */
  onInput(): void {
    if (this.hadInput) return;
    this.hadInput = true;
    const now = this.deps.now();
    this.send('first_input', {
      ...(this.readyMs !== null ? { load_sec: secSince(0, this.readyMs) } : {}),
      wall_sec: secSince(0, now),
    });
  }

  /**
   * The page went to the background (`hidden`) or is being unloaded (`pagehide`); whichever comes
   * first counts, once per match — pagehide alone loses about half of real leaves on mobile.
   */
  onHidden(via: 'hidden' | 'pagehide'): void {
    this.lastFrame = null;
    const run = this.run;
    if (run) {
      if (run.leftSent) return;
      run.leftSent = true;
      this.send('progression_failed', {
        ...this.runProps(run),
        ...this.battleProps(),
        reason: 'left',
        via,
        wall_sec: secSince(0, this.deps.now()),
      });
      return;
    }
    if (this.sessionLeftSent) return;
    this.sessionLeftSent = true;
    this.send('session_left', {
      via,
      scene: this.scene || 'unknown',
      wall_sec: secSince(0, this.deps.now()),
      active_sec: this.activeSec,
      runs_started: this.runsStarted,
      runs_done: this.runsDone,
    });
  }

  /**
   * One animation frame at `t` (rAF timestamp, ms). Counts foreground time always; frame times only
   * during a match that is not held, and sends a `performance_sample` per {@link PERF_WINDOW_MS}.
   */
  onFrame(t: number, held = false): void {
    const prev = this.lastFrame;
    this.lastFrame = t;
    if (prev === null) return;
    const dt = t - prev;
    if (dt <= 0 || dt > FRAME_GAP_MS) return;
    this.activeMs += dt;
    const run = this.run;
    if (!run || held) return;
    const f = run.frames;
    f.count++;
    f.totalMs += dt;
    if (dt > f.maxMs) f.maxMs = dt;
    RUN_OVER_MS.forEach((ms, i) => { if (dt > ms) f.over[i]!++; });
    this.perfWindow ??= { startMs: t - dt, activeMs: 0, frames: [] };
    this.perfWindow.activeMs += dt;
    this.perfWindow.frames.push(dt);
    if (this.perfWindow.activeMs >= PERF_WINDOW_MS) this.flushPerf(t);
  }

  private flushPerf(t: number): void {
    const w = this.perfWindow;
    this.perfWindow = null;
    if (!w || w.frames.length === 0) return;
    const sorted = [...w.frames].sort((a, b) => a - b);
    const pct = (p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
    const props: Props = {
      target_fps: 60,
      window_ms: Math.round(t - w.startMs),
      active_ms: Math.round(w.activeMs),
      frame_count: w.frames.length,
      fps_avg: round1(w.frames.length / (w.activeMs / 1000)),
      fps_p10: round1(1000 / pct(0.9)),
      frame_time_p50_ms: round1(pct(0.5)),
      frame_time_p95_ms: round1(pct(0.95)),
      frame_time_p99_ms: round1(pct(0.99)),
      frame_time_max_ms: round1(sorted[sorted.length - 1]!),
    };
    for (const ms of OVER_MS) props[`frames_over_${ms}ms`] = w.frames.filter((d) => d > ms).length;
    const mem = this.deps.memoryMb?.() ?? null;
    props['memory_measurement_supported'] = mem !== null;
    if (mem !== null) {
      props['memory_used_mb'] = Math.round(mem);
      props['memory_measurement_type'] = 'performance.memory';
    }
    if (this.run) Object.assign(props, { step_id: this.run.stepId, mode: this.run.mode });
    this.send('performance_sample', props);
  }

  private startRun(stepId: string, stepIndex: number, mode: string, assist: boolean): void {
    // A start with a match still open means its end never reached us; close it rather than merge them.
    if (this.run) this.endRun(false, { reason: 'superseded' });
    this.runsStarted++;
    this.perfWindow = null;
    this.run = {
      stepId, stepIndex, mode, assist, startMs: this.deps.now(), leftSent: false,
      frames: { count: 0, totalMs: 0, maxMs: 0, over: RUN_OVER_MS.map(() => 0) },
    };
    this.send('progression_started', this.runProps(this.run));
  }

  private endRun(won: boolean, extra: Props): void {
    const run = this.run;
    if (!run) return;
    const f = run.frames;
    const props: Props = {
      ...this.runProps(run),
      ...this.battleProps(),
      ...extra,
      duration_sec: secSince(run.startMs, this.deps.now()),
      run_frame_count: f.count,
      run_frame_max_ms: round1(f.maxMs),
      ...(f.totalMs > 0 ? { run_fps_avg: round1(f.count / (f.totalMs / 1000)) } : {}),
      ...(run.leftSent ? { after_leave: true } : {}),
    };
    RUN_OVER_MS.forEach((ms, i) => { props[`run_frames_over_${ms}ms`] = f.over[i]!; });
    this.run = null;
    this.perfWindow = null;
    this.runsDone++;
    this.send(won ? 'progression_completed' : 'progression_failed', props);
  }

  private runProps(run: Run): Props {
    return {
      step_id: run.stepId,
      step_index: run.stepIndex,
      mode: run.mode,
      run: this.runsStarted,
      ...(run.assist ? { assist: true } : {}),
    };
  }

  /** How far into the fight: match clock, kills, own base HP — from the live battle, if any. */
  private battleProps(): Props {
    const b = this.deps.battle();
    if (!b) return {};
    const out: Props = {};
    const tick = num(b['tick']);
    if (tick !== null) out['battle_sec'] = Math.round(tick / TICK_RATE);
    const kills = num(b['kills']);
    if (kills !== null) out['kills'] = kills;
    const hp = num(b['base_hp']);
    const hpMax = num(b['base_hp_max']);
    if (hp !== null && hpMax) out['base_hp_pct'] = Math.round((hp / hpMax) * 100);
    const buildings = num(b['buildings']);
    if (buildings !== null) out['buildings'] = buildings;
    return out;
  }

  /** Send one event with the common fields. */
  send(event: string, props: Props = {}): void {
    this.deps.send(event, { ...props, ...this.deps.common() });
  }
}

/**
 * ios / android / desktop / other from the user agent. iPadOS reports itself as a Mac, so a "Mac"
 * with touch points is an iPad.
 */
export function deviceFamily(ua: string, maxTouchPoints: number): 'ios' | 'android' | 'desktop' | 'other' {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return 'desktop';
  return 'other';
}

const SESSION_KEY = 'nw_pg_sessions';
const FIRST_DAY_KEY = 'nw_pg_first_day';
const DAY_MS = 86_400_000;

/**
 * This launch's number (1 = first) and whole days since the first launch, kept in the game's own
 * storage (Bridge storage on Playgama), so `day` survives as long as the save does.
 */
export function countLaunch(store: { getItem(k: string): string | null; setItem(k: string, v: string): void }, nowMs: number): { session: number; day: number } {
  const session = (Number(store.getItem(SESSION_KEY)) || 0) + 1;
  store.setItem(SESSION_KEY, String(session));
  const today = Math.floor(nowMs / DAY_MS);
  const stored = store.getItem(FIRST_DAY_KEY);
  const first = stored !== null && Number.isFinite(Number(stored)) ? Number(stored) : today;
  if (stored === null) store.setItem(FIRST_DAY_KEY, String(today));
  return { session, day: Math.max(0, today - first) };
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function secSince(fromMs: number, toMs: number): number {
  return Math.max(0, Math.round((toMs - fromMs) / 1000));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

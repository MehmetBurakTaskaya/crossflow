import { DEFAULT_PARAMS, type Control, type Params } from '../sim';

export interface AppState {
  params: Params;
  controls: [Control, Control, Control];
  /** Simulated seconds per second of watching. */
  speed: number;
  /** Id of the car being followed, or -1. */
  follow: number;
}

export const SPEEDS = [1, 2, 4, 8, 16, 32] as const;

export const CONTROLS: Control[] = ['fixed', 'actuated', 'roundabout', 'allway', 'priority'];

export const CONTROL_NAME: Record<Control, string> = {
  fixed: 'Fixed-time lights',
  actuated: 'Actuated lights',
  roundabout: 'Roundabout',
  allway: 'All-way stop',
  priority: 'Priority road',
};

/** For the middle of a sentence. */
export const CONTROL_NOUN: Record<Control, string> = {
  fixed: 'the fixed-time lights',
  actuated: 'the actuated lights',
  roundabout: 'the roundabout',
  allway: 'the all-way stop',
  priority: 'the priority road',
};

export const LIMITS = {
  rate: [0, 900],
  turn: [0, 0.5],
  cycle: [30, 150],
  split: [0.2, 0.8],
  criticalGap: [2.5, 8],
  followUp: [1.5, 4],
  reaction: [0.5, 2],
  accel: [1, 3.5],
  seed: [0, 999999],
} as const;

export const DURATIONS = [300, 600, 1200, 1800];

export const DEFAULT_STATE: AppState = {
  params: DEFAULT_PARAMS,
  controls: ['fixed', 'roundabout', 'allway'],
  speed: 8,
  follow: -1,
};

export function cloneState(state: AppState): AppState {
  return {
    ...state,
    params: { ...state.params, rates: [...state.params.rates] as Params['rates'] },
    controls: [...state.controls] as AppState['controls'],
  };
}

const clamp = (value: number, [min, max]: readonly [number, number]) =>
  Math.min(max, Math.max(min, value));

const trim = (value: number) => String(Number(value.toPrecision(6)));

export function encodeState(state: AppState): string {
  const p = state.params;
  const query = new URLSearchParams({
    n: String(p.rates[0]),
    e: String(p.rates[1]),
    s: String(p.rates[2]),
    w: String(p.rates[3]),
    l: trim(p.left),
    r: trim(p.right),
    cyc: String(p.cycle),
    split: trim(p.split),
    tc: trim(p.criticalGap),
    tf: trim(p.followUp),
    rt: trim(p.reaction),
    acc: trim(p.accel),
    ped: p.pedestrians ? '1' : '0',
    min: trim(p.duration / 60),
    seed: String(p.seed),
    x: String(state.speed),
    c: state.controls.join('-'),
  });
  if (state.follow >= 0) query.set('car', String(state.follow));
  return query.toString();
}

export function decodeState(search: string): AppState {
  const query = new URLSearchParams(search);
  const state = cloneState(DEFAULT_STATE);
  const p = state.params;
  const number = (key: string, fallback: number, range: readonly [number, number]) => {
    const raw = query.get(key);
    const value = raw === null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(value) ? clamp(value, range) : fallback;
  };
  (['n', 'e', 's', 'w'] as const).forEach((key, arm) => {
    p.rates[arm] = Math.round(number(key, p.rates[arm], LIMITS.rate));
  });
  p.left = number('l', p.left, LIMITS.turn);
  p.right = number('r', p.right, LIMITS.turn);
  p.cycle = Math.round(number('cyc', p.cycle, LIMITS.cycle));
  p.split = number('split', p.split, LIMITS.split);
  p.criticalGap = number('tc', p.criticalGap, LIMITS.criticalGap);
  p.followUp = number('tf', p.followUp, LIMITS.followUp);
  p.reaction = number('rt', p.reaction, LIMITS.reaction);
  p.accel = number('acc', p.accel, LIMITS.accel);
  p.pedestrians = query.get('ped') === '1';
  const minutes = number('min', p.duration / 60, [1, 60]);
  p.duration = DURATIONS.reduce((best, d) =>
    Math.abs(d - minutes * 60) < Math.abs(best - minutes * 60) ? d : best,
  );
  p.seed = Math.round(number('seed', p.seed, LIMITS.seed));
  const speed = number('x', state.speed, [1, 32]);
  state.speed = SPEEDS.reduce((best, s) =>
    Math.abs(s - speed) < Math.abs(best - speed) ? s : best,
  );
  const controls = (query.get('c') ?? '').split('-');
  if (controls.length === 3 && controls.every((c) => CONTROLS.includes(c as Control))) {
    state.controls = controls as AppState['controls'];
  }
  state.follow = Math.round(number('car', -1, [-1, 100000]));
  return state;
}

export interface Preset {
  id: string;
  label: string;
  apply: (state: AppState) => void;
}

const set = (
  state: AppState,
  rates: Params['rates'],
  params: Partial<Params> = {},
  controls: AppState['controls'] = DEFAULT_STATE.controls,
) => {
  // A preset is a whole scene: everything it does not name goes back to its default.
  state.params = { ...DEFAULT_PARAMS, seed: state.params.seed, ...params, rates };
  state.controls = [...controls] as AppState['controls'];
  state.follow = -1;
};

export const PRESETS: Preset[] = [
  { id: 'rush', label: 'Balanced rush', apply: (s) => set(s, [300, 300, 300, 300]) },
  { id: 'night', label: 'Quiet night', apply: (s) => set(s, [60, 60, 60, 60]) },
  {
    id: 'main',
    label: 'Heavy main road, quiet side street',
    apply: (s) => set(s, [80, 520, 80, 520], { split: 0.7 }),
  },
  {
    id: 'noleft',
    label: 'Nobody turns left',
    apply: (s) => set(s, [740, 740, 740, 740], { left: 0 }),
  },
  {
    id: 'walk',
    label: 'People on foot',
    apply: (s) => set(s, [300, 300, 300, 300], { pedestrians: true }),
  },
  {
    id: 'rivals',
    label: 'Smarter lights and a yield sign',
    apply: (s) => set(s, [200, 200, 200, 200], {}, ['actuated', 'roundabout', 'priority']),
  },
];

import './styles.css';
import {
  BALANCE_STEPS,
  DEMAND_STEPS,
  DT,
  Junction,
  RUN_OUT,
  generateArrivals,
  generateWalkers,
  mainShare,
  summarise,
  totalDemand,
  type Arrival,
  type Control,
  type Summary,
  type SweepKind,
} from './sim';
import { buildSettings } from './ui/controls';
import { CurveView } from './ui/curveview';
import { FollowView } from './ui/followview';
import { capital, clock, int, list, percent, seconds } from './ui/format';
import { LaneView } from './ui/laneview';
import {
  CONTROL_NAME,
  CONTROL_NOUN,
  DEFAULT_STATE,
  PRESETS,
  SPEEDS,
  cloneState,
  decodeState,
  encodeState,
} from './ui/state';
import { initTheme, readPalette, type Palette } from './ui/theme';
import type { SweepJob, SweepProgress } from './worker/sweep.worker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const SWEEP_REPEATS = 3;
/** The curves use a shorter rush than the stage, so that sixty-odd of them stay quick. */
const SWEEP_MINUTES = 10;

let state = decodeState(location.search);
let palette: Palette = readPalette();
let sims: Junction[] = [];
let arrivals: Arrival[] = [];
let playing = false;
let budget = 0;
let lastFrame = 0;
let lastStats = -1e9;
let dirty = true;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const lanesRoot = $('lanes');
const lanes = [0, 1, 2].map(
  (i) =>
    new LaneView(i, {
      onControl: (lane, control) => {
        state.controls[lane] = control;
        modelChanged();
      },
      onPick: (_lane, car) => follow(car),
    }),
);
lanes.forEach((lane) => lanesRoot.append(lane.root));

const followView = new FollowView(
  $('follow-panel'),
  $('follow-title'),
  $('follow-rows'),
  $<HTMLCanvasElement>('follow-canvas'),
);

// The run

const runEnd = () => state.params.duration + RUN_OUT;
const ended = () => sims.every((sim) => sim.empty) || sims[0].time >= runEnd();

function rebuild(): void {
  arrivals = generateArrivals(state.params);
  const walkers = generateWalkers(state.params);
  sims = state.controls.map((control) => new Junction(control, state.params, arrivals, walkers));
  if (state.follow >= arrivals.length) state.follow = -1;
  followView.start(state.follow);
  budget = 0;
  dirty = true;
  lastStats = -1e9;
  lanes.forEach((lane, i) => lane.setControl(state.controls[i]));
  syncFollowButton();
}

function stepAll(): void {
  for (const sim of sims) sim.step();
  followView.record(sims);
}

function finish(): void {
  while (!ended()) stepAll();
  playing = false;
  dirty = true;
  lastStats = -1e9;
  syncPlayButton();
}

function restart(play: boolean): void {
  rebuild();
  playing = play;
  syncPlayButton();
  if (!play) {
    // Without motion the page shows the finished rush and leaves replaying it to the visitor.
    finish();
  }
}

function frame(now: number): void {
  const elapsed = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (playing) {
    budget += elapsed * state.speed;
    let steps = 0;
    while (budget >= DT && !ended() && steps < 600) {
      stepAll();
      budget -= DT;
      steps++;
    }
    if (steps > 0) dirty = true;
    if (ended()) {
      playing = false;
      lastStats = -1e9;
      syncPlayButton();
    }
  }
  if (dirty) {
    dirty = false;
    lanes.forEach((lane, i) => lane.draw(sims[i], palette, state.follow));
    if (now - lastStats > 240) {
      lastStats = now;
      showStats();
    }
  }
  requestAnimationFrame(frame);
}

// Numbers and words

function showStats(): void {
  const done = ended();
  const summaries = sims.map((sim) => summarise(sim, { everyone: done }));
  lanes.forEach((lane, i) => lane.showStats(summaries[i], done));
  showClock(done);
  showVerdict(summaries, done);
  followView.render(sims, palette);
}

function showClock(done: boolean): void {
  const p = state.params;
  const t = sims[0].time;
  const demand = `<b>${int(totalDemand(p))}</b> cars an hour, ${percent(mainShare(p))} of them on the main road`;
  const when = done
    ? `Rush of <b>${clock(p.duration)}</b> finished`
    : t < p.duration
      ? `<b>${clock(t)}</b> into a rush of ${clock(p.duration)}`
      : `Rush over at ${clock(p.duration)}; <b>${clock(t)}</b>, letting the last cars out`;
  $('clock').innerHTML = `${when} · ${demand} · ${int(arrivals.length)} cars in all`;
}

function showVerdict(summaries: Summary[], done: boolean): void {
  const line = $('verdict-line');
  const detail = $('verdict-detail');
  const p = state.params;
  if (summaries.every((s) => s.cars === 0)) {
    line.textContent = 'Waiting for the first cars to get through.';
    detail.textContent = '';
    return;
  }
  const order = [0, 1, 2].sort((a, b) => summaries[a].meanDelay - summaries[b].meanDelay);
  const name = (i: number) => CONTROL_NOUN[state.controls[i]];
  const costs = order.map((i) => `${seconds(summaries[i].meanDelay)} at ${name(i)}`);
  if (done) {
    line.textContent = `Over a ${p.duration / 60}-minute rush of ${int(totalDemand(p))} cars an hour, the average driver lost ${list(costs)}.`;
  } else {
    line.textContent = `So far the average driver has lost ${list(costs)}.`;
  }

  const parts: string[] = [];
  const best = summaries[order[0]];
  const worst = summaries[order[2]];
  if (done && worst.meanDelay > 0.05 && state.controls[order[0]] !== state.controls[order[2]]) {
    const ratio = worst.meanDelay / Math.max(best.meanDelay, 0.1);
    if (ratio >= 1.5) {
      parts.push(
        `${capital(name(order[2]))} cost ${ratio >= 10 ? int(ratio) : ratio.toFixed(1)} times as much time as ${name(order[0])}.`,
      );
    }
  }
  const stops = order.map((i) => `${summaries[i].stopsPerCar.toFixed(2)} at ${name(i)}`);
  parts.push(`Stops per car, a rough proxy for fuel and annoyance: ${list(stops)}.`);
  const stuck = [0, 1, 2].filter((i) => done && summaries[i].waiting > 0);
  if (stuck.length > 0) {
    parts.push(
      `${capital(list(stuck.map(name)))} could not clear the queue in the ${RUN_OUT / 60} minutes after the rush, so the true cost there is higher than shown.`,
    );
  }
  detail.textContent = parts.join(' ');
}

// Controls

function syncPlayButton(): void {
  $('play').textContent = playing ? 'Pause' : ended() ? 'Replay' : 'Play';
}

function syncFollowButton(): void {
  const button = $('follow');
  button.setAttribute('aria-pressed', String(state.follow >= 0));
  button.textContent = state.follow >= 0 ? 'Follow the next car' : 'Follow one car';
}

function syncUrl(): void {
  history.replaceState(null, '', `${location.pathname}?${encodeState(state)}`);
}

function syncTransport(): void {
  $('rate').textContent = `${state.speed}×`;
  $<HTMLInputElement>('seed').value = String(state.params.seed);
  $<HTMLButtonElement>('slower').disabled = state.speed === SPEEDS[0];
  $<HTMLButtonElement>('faster').disabled = state.speed === SPEEDS[SPEEDS.length - 1];
}

const syncSettings = buildSettings($<HTMLFormElement>('settings'), () => state, modelChanged);

function modelChanged(): void {
  syncSettings();
  syncTransport();
  syncUrl();
  restart(!reducedMotion.matches);
  scheduleSweep();
}

function togglePlay(): void {
  if (ended()) {
    rebuild();
    playing = true;
  } else {
    playing = !playing;
  }
  syncPlayButton();
}

function changeSpeed(direction: number): void {
  const i = SPEEDS.indexOf(state.speed as (typeof SPEEDS)[number]);
  state.speed = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i + direction))];
  syncTransport();
  syncUrl();
}

function follow(car: number): void {
  state.follow = car;
  followView.start(car);
  syncFollowButton();
  syncUrl();
  dirty = true;
  lastStats = -1e9;
}

/** The next car due at a cordon, or once the arrivals are over, any car still on the road. */
function nextCar(): number {
  const t = sims[0].time;
  const due = arrivals.find((a) => a.t > t && a.id !== state.follow);
  if (due) return due.id;
  for (const sim of sims) {
    const car = sim.lanes.flat().find((c) => c.id !== state.follow) ?? sim.inside[0];
    if (car) return car.id;
  }
  return arrivals.length > 0 ? arrivals[0].id : -1;
}

function followNext(): void {
  if (ended()) {
    // Nothing is moving any more: start the rush again with the first car marked.
    state.follow = arrivals.length > 0 ? arrivals[Math.min(20, arrivals.length - 1)].id : -1;
    rebuild();
    playing = !reducedMotion.matches;
    if (!playing) finish();
    syncPlayButton();
    syncUrl();
    return;
  }
  follow(nextCar());
}

function newSeed(): void {
  state.params.seed = Math.floor(Math.random() * 1000000);
  modelChanged();
}

$('play').addEventListener('click', togglePlay);
$('restart').addEventListener('click', () => restart(true));
$('slower').addEventListener('click', () => changeSpeed(-1));
$('faster').addEventListener('click', () => changeSpeed(1));
$('finish').addEventListener('click', finish);
$('follow').addEventListener('click', followNext);
$('follow-stop').addEventListener('click', () => follow(-1));
$('reseed').addEventListener('click', newSeed);
$<HTMLInputElement>('seed').addEventListener('change', (event) => {
  const value = Number((event.target as HTMLInputElement).value);
  if (Number.isFinite(value)) {
    state.params.seed = Math.min(999999, Math.max(0, Math.round(value)));
    modelChanged();
  }
});

const presets = $('presets');
for (const preset of PRESETS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.preset = preset.id;
  button.textContent = preset.label;
  button.addEventListener('click', () => {
    preset.apply(state);
    modelChanged();
  });
  presets.append(button);
}

$('copy-link').addEventListener('click', async () => {
  const button = $('copy-link');
  const url = `${location.origin}${location.pathname}?${encodeState(state)}`;
  try {
    await navigator.clipboard.writeText(url);
    button.textContent = 'Link copied';
  } catch {
    // No clipboard access: the address bar already holds the same link.
    button.textContent = 'Copy it from the address bar';
  }
  setTimeout(() => (button.textContent = 'Copy link to this setup'), 2000);
});

$('reset').addEventListener('click', () => {
  const speed = state.speed;
  state = cloneState(DEFAULT_STATE);
  state.speed = speed;
  modelChanged();
});

const shortcuts = $<HTMLDialogElement>('shortcuts');
$('shortcuts-open').addEventListener('click', () => shortcuts.showModal());

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target as HTMLElement;
  if (target.matches('input[type="number"], select, textarea') || shortcuts.open) return;
  const key = event.key.toLowerCase();
  if (key === ' ') {
    if (target.matches('button, input, summary, a')) return;
    togglePlay();
  } else if (key === '[') changeSpeed(-1);
  else if (key === ']') changeSpeed(1);
  else if (key === '.') {
    playing = false;
    for (let i = 0; i < 1 / DT && !ended(); i++) stepAll();
    dirty = true;
    lastStats = -1e9;
    syncPlayButton();
  } else if (key === 'r') restart(true);
  else if (key === 's') finish();
  else if (key === 'f') {
    if (state.follow >= 0 && !event.shiftKey) follow(-1);
    else followNext();
  } else if (key === 'p') {
    state.params.pedestrians = !state.params.pedestrians;
    modelChanged();
  } else if (key === 'n') newSeed();
  else if (key === 'm') startSweep();
  else if (key === 't') toggleTheme();
  else if (key === '?') shortcuts.showModal();
  else return;
  event.preventDefault();
});

// The curves

const curves: Record<SweepKind, CurveView> = {
  demand: new CurveView($<HTMLCanvasElement>('demand-canvas'), $('demand-summary'), 'demand'),
  balance: new CurveView($<HTMLCanvasElement>('balance-canvas'), $('balance-summary'), 'balance'),
};
const workers: Partial<Record<SweepKind, Worker>> = {};
let sweepId = 0;
let sweepSeen = false;
let sweepStale = true;
let sweepTimer = 0;
const sweepDone: Record<SweepKind, number> = { demand: 0, balance: 0 };

const sweepSteps = (kind: SweepKind) => (kind === 'demand' ? DEMAND_STEPS : BALANCE_STEPS);

function sweepStatus(): void {
  const total = (DEMAND_STEPS.length + BALANCE_STEPS.length) * 3;
  const done = sweepDone.demand + sweepDone.balance;
  $('sweep-status').textContent =
    done < total
      ? `${int(done * SWEEP_REPEATS)} of ${int(total * SWEEP_REPEATS)} rushes simulated…`
      : `${int(total * SWEEP_REPEATS)} rushes simulated.`;
}

function showCurveKey(): void {
  const key = $('curve-key');
  key.replaceChildren(
    ...[...new Set(state.controls)].map((control: Control) => {
      const item = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = palette.control[control];
      item.append(dot, CONTROL_NAME[control]);
      return item;
    }),
  );
}

function startSweep(): void {
  sweepStale = false;
  sweepId++;
  const params = { ...state.params, duration: SWEEP_MINUTES * 60 };
  showCurveKey();
  for (const kind of ['demand', 'balance'] as SweepKind[]) {
    workers[kind]?.terminate();
    const worker = new Worker(new URL('./worker/sweep.worker.ts', import.meta.url), {
      type: 'module',
    });
    workers[kind] = worker;
    sweepDone[kind] = 0;
    const view = curves[kind];
    view.reset(
      sweepSteps(kind),
      [...state.controls],
      kind === 'demand' ? totalDemand(params) : mainShare(params),
    );
    view.draw(palette);
    worker.onmessage = (event: MessageEvent<SweepProgress>) => {
      const message = event.data;
      if (message.id !== sweepId) return;
      view.add(message.step, message.lane, message.point);
      sweepDone[kind]++;
      view.draw(palette);
      sweepStatus();
      if (message.finished) {
        view.describe();
        worker.terminate();
      }
    };
    const job: SweepJob = {
      id: sweepId,
      kind,
      params,
      controls: [...state.controls],
      steps: sweepSteps(kind),
      repeats: SWEEP_REPEATS,
    };
    worker.postMessage(job);
  }
  sweepStatus();
}

/** Restarts the curves a moment after the last change, and only once they have been looked at. */
function scheduleSweep(): void {
  sweepStale = true;
  window.clearTimeout(sweepTimer);
  if (sweepSeen) sweepTimer = window.setTimeout(startSweep, 500);
}

$('sweep-run').addEventListener('click', startSweep);
$('sweep-count').textContent =
  `${SWEEP_REPEATS} ${SWEEP_MINUTES}-minute rushes with different seeds at each step`;

new IntersectionObserver(
  (entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    sweepSeen = true;
    if (sweepStale) startSweep();
  },
  { rootMargin: '200px' },
).observe($('curves'));

// Theme, layout, start

const toggleTheme = initTheme(() => {
  palette = readPalette();
  $('theme-label').textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark';
  dirty = true;
  lastStats = -1e9;
  curves.demand.draw(palette);
  curves.balance.draw(palette);
  if (sweepSeen) showCurveKey();
});
$('theme-toggle').addEventListener('click', toggleTheme);

new ResizeObserver(() => {
  dirty = true;
  curves.demand.draw(palette);
  curves.balance.draw(palette);
}).observe(document.body);

// The rail starts open where there is room for it beside the stage.
$<HTMLDetailsElement>('settings-details').open = window.matchMedia('(min-width: 62rem)').matches;

syncTransport();
syncSettings();
restart(!reducedMotion.matches);
document.fonts.ready.then(() => {
  palette = readPalette();
  dirty = true;
});
requestAnimationFrame((now) => {
  lastFrame = now;
  frame(now);
});

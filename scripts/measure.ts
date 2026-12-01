/**
 * Prints the figures quoted in the README.
 * Usage: npm run measure
 */
import {
  BALANCE_STEPS,
  CAR_LENGTH,
  BRAKE,
  DEFAULT_PARAMS,
  DEMAND_STEPS,
  Junction,
  RIGHT,
  STAND_GAP,
  STRAIGHT,
  V0,
  createJunction,
  crossovers,
  freeTimes,
  generateArrivals,
  greenTimes,
  hcm2010Capacity,
  runCase,
  sieglochCapacity,
  summarise,
  sweepPoint,
  uniformDelay,
  withMainShare,
  withTotal,
  type Arrival,
  type Control,
  type Params,
} from '../src/sim';

const ALL: Control[] = ['fixed', 'actuated', 'roundabout', 'allway', 'priority'];
const TRIO: Control[] = ['fixed', 'roundabout', 'allway'];
const REPEATS = 3;

const title = (text: string) => console.log(`\n${text}\n${'-'.repeat(text.length)}`);
const pad = (text: string | number, width: number) => String(text).padStart(width);
const f = (x: number, digits = 1) => x.toFixed(digits);
const even = (total: number, extra: Partial<Params> = {}): Params => ({
  ...DEFAULT_PARAMS,
  rates: [total / 4, total / 4, total / 4, total / 4],
  ...extra,
});

function streams(flows: Array<[number, number, number]>, until: number): Arrival[] {
  const out: Arrival[] = [];
  for (const [arm, turn, headway] of flows) {
    for (let t = 0; t < until; t += headway) out.push({ id: 0, t, arm, turn });
  }
  return out;
}

function number(arrivals: Arrival[]): Arrival[] {
  arrivals.sort((a, b) => a.t - b.t || a.arm - b.arm);
  arrivals.forEach((a, i) => (a.id = i));
  return arrivals;
}

title('0. Empty road');
console.log(
  `cordon to cordon, left / straight / right: ${freeTimes(DEFAULT_PARAMS).join(' / ')} s`,
);

title(`1. The default run (seed ${DEFAULT_PARAMS.seed}, 4 x 300 cars/h, 10 min)`);
for (const control of TRIO) {
  const sim = createJunction(control, DEFAULT_PARAMS);
  while (!sim.empty && sim.time < 1200) sim.step();
  const s = summarise(sim, { everyone: true });
  console.log(
    `${control.padEnd(11)} mean ${pad(f(s.meanDelay), 6)} s   p95 ${pad(f(s.p95Delay), 6)} s   stops/car ${f(s.stopsPerCar, 2)}   cars ${s.cars}`,
  );
}

function table(label: string, params: Params, controls: Control[], repeats = 20) {
  console.log(label);
  for (const control of controls) {
    let delay = 0;
    let stops = 0;
    let served = 0;
    for (let r = 0; r < repeats; r++) {
      const c = runCase(control, { ...params, seed: 100 + r });
      delay += c.meanDelay / repeats;
      stops += c.stopsPerCar / repeats;
      served += c.served / repeats;
    }
    console.log(
      `  ${control.padEnd(11)} mean delay ${pad(f(delay), 6)} s   stops/car ${f(stops, 2)}   served ${f(served * 100, 0)}%`,
    );
  }
}

title('2. Averages over 20 seeds, 10-minute rushes, first 2 minutes left out');
table('quiet night, 4 x 60/h', even(240), ALL);
table('balanced rush, 4 x 300/h', even(1200), ALL);
table('busy, 4 x 450/h', even(1800), ALL);
table(
  'heavy main road 2 x 520, side 2 x 80, split 70%',
  { ...DEFAULT_PARAMS, rates: [80, 520, 80, 520], split: 0.7 },
  ALL,
);
table('balanced rush with pedestrians', even(1200, { pedestrians: true }), ALL);

title('3. Almost no traffic against theory (4 x 50/h for 2 h, straight on only)');
{
  const params = even(200, { left: 0, right: 0, duration: 7200 });
  const [green] = greenTimes(params);
  for (const control of ALL) {
    const sim = createJunction(control, params);
    while (!sim.empty) sim.step();
    const s = summarise(sim);
    console.log(
      `${control.padEnd(11)} mean delay ${pad(f(s.meanDelay, 2), 6)} s   stops/car ${f(s.stopsPerCar, 2)}`,
    );
  }
  console.log(
    `theory, fixed light: r^2 / (2C(1 - q/s)) = ${f(uniformDelay(params.cycle, green, 50, 1880), 2)} s of waiting, red share ${f((params.cycle - green) / params.cycle, 2)}`,
  );
  console.log(
    `theory, full stop: v/2b + reaction + v/2a = ${f(V0 / (2 * BRAKE) + params.reaction + V0 / (2 * params.accel), 2)} s`,
  );
}

function sweep(label: string, base: Params, controls: Control[]) {
  title(label);
  for (const [kind, steps] of [
    ['demand', DEMAND_STEPS],
    ['balance', BALANCE_STEPS],
  ] as const) {
    const curves = controls.map(() => [] as number[]);
    const firstFail = controls.map(() => -1);
    console.log(`${kind.padEnd(8)} ${controls.map((c) => pad(c, 11)).join('')}`);
    for (const x of steps) {
      const at = kind === 'demand' ? withTotal(base, x) : withMainShare(base, x);
      const row = controls.map((control, k) => {
        const p = sweepPoint(control, at, REPEATS);
        curves[k].push(p.meanDelay);
        if (p.served < 0.95 && firstFail[k] < 0) firstFail[k] = x;
        return pad(`${f(p.meanDelay)}${p.served < 0.95 ? '*' : ' '}`, 11);
      });
      console.log(`${pad(kind === 'demand' ? x : f(x, 2), 8)} ${row.join('')}`);
    }
    for (const c of crossovers([...steps], curves, 90)) {
      console.log(
        `  ${controls[c.from]} falls behind ${controls[c.to]} at ${f(c.x, kind === 'demand' ? 0 : 3)} (${f(c.y)} s)${c.lead ? '  <- first place changes' : ''}`,
      );
    }
    console.log(
      `  under 95% served from: ${controls.map((c, k) => `${c} ${firstFail[k]}`).join(', ')}`,
    );
  }
}

sweep('4. Sweeps as on the page: default settings (* = under 95% served)', DEFAULT_PARAMS, TRIO);
sweep('5. Nobody turns left', { ...DEFAULT_PARAMS, left: 0 }, TRIO);
sweep('6. The other two controls', DEFAULT_PARAMS, ['actuated', 'roundabout', 'priority']);

title('7. Signal capacity (one arm flooded, straight on only)');
{
  const flood = () => number(streams([[1, STRAIGHT, 1.5]], 2400));
  const flow = (params: Params) => {
    const sim = new Junction('fixed', params, flood(), [[], [], [], []]);
    while (sim.time < 2400) sim.step();
    return (sim.cars.filter((c) => c.exited > 600).length / 1800) * 3600;
  };
  const s = flow({ ...DEFAULT_PARAMS, cycle: 1e7 });
  const headway = 1.5 * DEFAULT_PARAMS.reaction + (CAR_LENGTH + STAND_GAP) / V0;
  console.log(
    `saturation flow ${f(s, 0)}/h; from the car-following headway of ${f(headway, 2)} s: ${f(3600 / headway, 0)}/h`,
  );
  for (const [cycle, split] of [
    [60, 0.5],
    [60, 0.7],
    [90, 0.5],
    [120, 0.4],
  ]) {
    const params = { ...DEFAULT_PARAMS, cycle, split };
    const [green] = greenTimes(params);
    const got = flow(params);
    const expected = (s * green) / cycle;
    console.log(
      `cycle ${pad(cycle, 3)} s, green ${pad(green, 2)} s: ${pad(f(got, 0), 5)}/h   s x g/C = ${pad(f(expected, 0), 5)}/h   ratio ${f(got / expected, 3)}`,
    );
  }
}

title('8. Roundabout entry capacity (south entry flooded; west-to-east cars circulate past it)');
console.log('circulating   simulated   Siegloch   ratio   HCM 2010   ratio');
for (const q of [0, 150, 300, 450, 600, 800, 1000, 1200]) {
  const params: Params = {
    ...DEFAULT_PARAMS,
    rates: [0, 0, 0, q],
    left: 0,
    right: 0,
    duration: 3600,
  };
  const arrivals = number([...generateArrivals(params), ...streams([[2, RIGHT, 1.5]], 3600)]);
  const sim = new Junction('roundabout', params, arrivals, [[], [], [], []]);
  while (sim.time < 3600) sim.step();
  const entered = (arm: number) => sim.cars.filter((c) => c.arm === arm && c.committed).length;
  const circ = entered(3);
  const cap = entered(2);
  const sieg = sieglochCapacity(circ, params.criticalGap, params.followUp);
  const hcm = hcm2010Capacity(circ);
  console.log(
    `${pad(circ, 11)}   ${pad(cap, 9)}   ${pad(f(sieg, 0), 8)}   ${f(cap / sieg, 2)}    ${pad(f(hcm, 0), 8)}   ${f(cap / hcm, 2)}`,
  );
}

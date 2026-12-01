import { describe, expect, it } from 'vitest';
import {
  BRAKE,
  CAR_LENGTH,
  DEFAULT_PARAMS,
  RIGHT,
  STAND_GAP,
  STRAIGHT,
  V0,
  createJunction,
  freeTimes,
  generateArrivals,
  greenTimes,
  sieglochCapacity,
  summarise,
  uniformDelay,
  type Params,
} from '../src/sim';
import { junctionWith, runUntil, streams } from './helpers';

const quiet = (extra: Partial<Params> = {}): Params => ({
  ...DEFAULT_PARAMS,
  rates: [50, 50, 50, 50],
  duration: 7200,
  ...extra,
});

/** Cars per hour through the junction between two moments. */
function flowBetween(sim: ReturnType<typeof junctionWith>, arm: number, from: number, to: number) {
  const n = sim.cars.filter((c) => c.arm === arm && c.exited > from && c.exited <= to).length;
  return (n / (to - from)) * 3600;
}

describe('an empty road', () => {
  it('takes the time the distance and the turn speeds say it should', () => {
    const [left, straight, right] = freeTimes(DEFAULT_PARAMS);
    // 296.5 m between the cordons at 13.9 m/s.
    expect(straight).toBeGreaterThan(296.5 / V0);
    expect(straight).toBeLessThan(296.5 / V0 + 0.75);
    expect(left).toBeGreaterThan(straight);
    expect(right).toBeGreaterThan(straight);
  });
});

describe('almost no traffic', () => {
  const run = (control: Parameters<typeof createJunction>[0], params: Params) => {
    const sim = runUntil(createJunction(control, params), params.duration + 600);
    return summarise(sim);
  };

  it('stops every car once at the all-way stop, and costs what one full stop costs', () => {
    const params = quiet({ left: 0, right: 0 });
    const s = run('allway', params);
    expect(s.stopsPerCar).toBeGreaterThan(0.99);
    expect(s.stopsPerCar).toBeLessThan(1.1);
    // Braking to a stand, the driver's reaction, and getting back up to speed.
    const expected = V0 / (2 * BRAKE) + params.reaction + V0 / (2 * params.accel);
    expect(s.meanDelay).toBeGreaterThan(expected - 0.5);
    expect(s.meanDelay).toBeLessThan(expected + 1.5);
  });

  it('holds cars at a fixed-time light for about the red time squared over twice the cycle', () => {
    const params = quiet({ left: 0, right: 0 });
    const s = run('fixed', params);
    const [green] = greenTimes(params);
    const wait = uniformDelay(params.cycle, green, 50, 1880);
    expect(s.meanDelay).toBeGreaterThan(wait);
    // On top of the wait come the braking and the pulling away of the cars that were stopped.
    expect(s.meanDelay).toBeLessThan(wait + 5);
    const redShare = (params.cycle - green) / params.cycle;
    expect(s.stopsPerCar).toBeGreaterThan(redShare - 0.12);
    expect(s.stopsPerCar).toBeLessThan(redShare + 0.12);
  });

  it('hardly stops anyone at the roundabout, which still costs a few seconds of detour', () => {
    const s = run('roundabout', quiet());
    expect(s.stopsPerCar).toBeLessThan(0.1);
    expect(s.meanDelay).toBeGreaterThan(3);
    expect(s.meanDelay).toBeLessThan(6);
  });

  it('ranks stop > light > roundabout by stops, but light > stop > roundabout by delay', () => {
    const params = quiet();
    const light = run('fixed', params);
    const stop = run('allway', params);
    const ring = run('roundabout', params);
    expect(stop.stopsPerCar).toBeGreaterThan(light.stopsPerCar + 0.2);
    expect(light.stopsPerCar).toBeGreaterThan(ring.stopsPerCar + 0.2);
    // With a 60 s cycle the red light costs more time than the forced stop does.
    expect(light.meanDelay).toBeGreaterThan(stop.meanDelay + 2);
    expect(stop.meanDelay).toBeGreaterThan(ring.meanDelay);
  });

  it('puts the light behind the all-way stop only while the cycle is long', () => {
    const params = quiet({ cycle: 30 });
    expect(run('fixed', params).meanDelay).toBeLessThan(run('allway', params).meanDelay + 1);
  });
});

describe('signal capacity', () => {
  const params = DEFAULT_PARAMS;
  // One arm, everyone straight on, more cars than can ever get through.
  const flood = () => streams([[1, STRAIGHT, 1.5]], 2400);
  const saturation = flowBetween(
    runUntil(junctionWith('fixed', { ...params, cycle: 1e7, split: 0.5 }, flood()), 2400),
    1,
    600,
    2400,
  );

  it('discharges a queue at the headway the car-following rule implies', () => {
    // Gipps: one and a half reaction times, plus the time to cover a car and its gap.
    const headway = 1.5 * params.reaction + (CAR_LENGTH + STAND_GAP) / V0;
    expect(saturation).toBeGreaterThan((3600 / headway) * 0.95);
    expect(saturation).toBeLessThan((3600 / headway) * 1.05);
  });

  it('matches saturation flow times green share', () => {
    for (const [cycle, split] of [
      [60, 0.5],
      [60, 0.7],
      [90, 0.5],
      [120, 0.4],
    ]) {
      const p = { ...params, cycle, split };
      const [green] = greenTimes(p);
      const sim = runUntil(junctionWith('fixed', p, flood()), 2400);
      const capacity = flowBetween(sim, 1, 600, 2400);
      const expected = (saturation * green) / cycle;
      // A little above: the cars that run the amber outnumber the ones lost at the start.
      expect(capacity / expected, `cycle ${cycle}, split ${split}`).toBeGreaterThan(0.97);
      expect(capacity / expected, `cycle ${cycle}, split ${split}`).toBeLessThan(1.08);
    }
  });

  it('loses time at the start of every green', () => {
    const p = { ...params, cycle: 60, split: 0.5 };
    const sim = junctionWith('fixed', p, flood());
    // The second green starts one cycle in. Note when each car's nose crosses the line.
    const crossed = new Map<number, number>();
    while (sim.time < 90) {
      sim.step();
      for (const car of sim.inside) {
        if (car.x > 0 && !crossed.has(car.id)) crossed.set(car.id, sim.time);
      }
    }
    const times = [...crossed.values()].filter((t) => t > 60).map((t) => t - 60);
    const headway = 3600 / saturation;
    // Start-up lost time: how much later the tenth car crosses than ten saturation
    // headways after the light changed.
    const lost = times[9] - 10 * headway;
    expect(times[0]).toBeGreaterThanOrEqual(p.reaction);
    expect(lost).toBeGreaterThan(0.5);
    expect(lost).toBeLessThan(4);
  });
});

describe('roundabout entry capacity', () => {
  /** The south entry flooded with right-turners, facing cars from the west that go straight on. */
  function entryCapacity(circulating: number) {
    const params: Params = {
      ...DEFAULT_PARAMS,
      rates: [0, 0, 0, circulating],
      left: 0,
      right: 0,
      duration: 3600,
    };
    const arrivals = [...generateArrivals(params), ...streams([[2, RIGHT, 1.5]], 3600)];
    arrivals.sort((a, b) => a.t - b.t);
    arrivals.forEach((a, i) => (a.id = i));
    const sim = runUntil(junctionWith('roundabout', params, arrivals), 3600);
    expect(sim.audit.overlaps).toBe(0);
    const entered = (arm: number) => sim.cars.filter((c) => c.arm === arm && c.committed).length;
    return { circulating: entered(3), capacity: entered(2) };
  }

  const points = [0, 150, 300, 450, 600, 800, 1000].map(entryCapacity);
  const { criticalGap, followUp } = DEFAULT_PARAMS;

  it('is the follow-up headway when nothing circulates', () => {
    expect(points[0].capacity / (3600 / followUp)).toBeGreaterThan(0.92);
    expect(points[0].capacity / (3600 / followUp)).toBeLessThanOrEqual(1);
  });

  it('falls as the circulating flow rises', () => {
    for (let i = 1; i < points.length; i++) {
      expect(points[i].capacity).toBeLessThan(points[i - 1].capacity * 0.92);
    }
  });

  it('stays within a fifth of the Siegloch formula while the circle is fairly empty', () => {
    for (const p of points.filter((q) => q.circulating <= 350)) {
      const theory = sieglochCapacity(p.circulating, criticalGap, followUp);
      expect(p.capacity / theory, `${p.circulating} veh/h`).toBeGreaterThan(0.8);
      expect(p.capacity / theory, `${p.circulating} veh/h`).toBeLessThan(1.05);
    }
  });

  it('drops below the formula when the circle fills, because its cars are not a random stream', () => {
    // The formula assumes exponential headways. Cars that have queued to get onto the circle
    // come round evenly spaced instead, and evenly spaced cars leave no long gaps.
    for (const p of points.filter((q) => q.circulating > 350)) {
      const theory = sieglochCapacity(p.circulating, criticalGap, followUp);
      expect(p.capacity).toBeLessThan(theory);
    }
    const last = points[points.length - 1];
    expect(last.capacity).toBeLessThan(
      0.5 * sieglochCapacity(last.circulating, criticalGap, followUp),
    );
  });

  it('counts the entries a gap allows the way gap-acceptance theory counts them', () => {
    // One circulating car every 12 s: each gap takes 1 + floor((12 - tc) / tf) entries.
    const params: Params = { ...DEFAULT_PARAMS, duration: 1800 };
    const arrivals = streams(
      [
        [3, STRAIGHT, 12],
        [2, RIGHT, 1.5],
      ],
      1800,
    );
    const sim = runUntil(junctionWith('roundabout', params, arrivals), 1800);
    const entered = sim.cars.filter((c) => c.arm === 2 && c.committed).length;
    const perGap = 1 + Math.floor((12 - criticalGap) / followUp);
    const gaps = 1800 / 12;
    expect(entered / gaps).toBeGreaterThan(perGap - 0.35);
    expect(entered / gaps).toBeLessThan(perGap + 0.35);
  });
});

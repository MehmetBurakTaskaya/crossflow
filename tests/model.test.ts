import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARAMS,
  LEFT,
  STRAIGHT,
  createJunction,
  generateArrivals,
  summarise,
  type Control,
  type Params,
} from '../src/sim';
import { junctionWith, runUntil, streams } from './helpers';

const CONTROLS: Control[] = ['fixed', 'actuated', 'roundabout', 'allway', 'priority'];

const demand = (total: number, extra: Partial<Params> = {}): Params => ({
  ...DEFAULT_PARAMS,
  rates: [total / 4, total / 4, total / 4, total / 4],
  ...extra,
});

describe('determinism', () => {
  it('gives the same run for the same seed', () => {
    for (const control of CONTROLS) {
      const a = runUntil(createJunction(control, demand(1400)), 1200);
      const b = runUntil(createJunction(control, demand(1400)), 1200);
      expect(a.cars.map((c) => c.exited)).toEqual(b.cars.map((c) => c.exited));
      expect(summarise(a)).toEqual(summarise(b));
    }
  });

  it('gives a different run for a different seed', () => {
    const a = generateArrivals(demand(1400));
    const b = generateArrivals(demand(1400, { seed: 7 }));
    expect(a.map((x) => x.t)).not.toEqual(b.map((x) => x.t));
  });

  it('sends the same cars, at the same times, with the same turns, into every junction', () => {
    const params = demand(1600, { pedestrians: true });
    const runs = CONTROLS.map((control) => runUntil(createJunction(control, params), 2400));
    const key = (sim: (typeof runs)[number]) =>
      sim.cars.map((c) => `${c.id}:${c.arm}:${c.turn}:${c.arrived}`).join(' ');
    for (const sim of runs) expect(key(sim)).toBe(key(runs[0]));
  });

  it('leaves the other arms alone when one arm gets busier', () => {
    const a = generateArrivals(demand(800));
    const b = generateArrivals({ ...demand(800), rates: [200, 900, 200, 200] });
    const side = (list: typeof a) => list.filter((x) => x.arm !== 1).map((x) => `${x.t}:${x.turn}`);
    expect(side(b)).toEqual(side(a));
  });
});

describe('conservation', () => {
  it('accounts for every car at every moment and lets all of them out in the end', () => {
    for (const control of CONTROLS) {
      for (const pedestrians of [false, true]) {
        const params = demand(1200, { pedestrians, duration: 300 });
        const arrivals = generateArrivals(params);
        const sim = createJunction(control, params, true);
        while (!sim.empty && sim.time < 3000) {
          sim.step();
          if (Math.round(sim.time * 4) % 40 !== 0) continue;
          const due = arrivals.filter((a) => a.t <= sim.time - 0.25).length;
          const onRoad = sim.lanes.reduce((n, lane) => n + lane.length, 0) + sim.inside.length;
          const outside = sim.outside.reduce((n, lane) => n + lane.length, 0);
          expect(sim.finished + onRoad + outside).toBe(due);
        }
        expect(sim.empty).toBe(true);
        expect(sim.finished).toBe(arrivals.length);
        expect(new Set(sim.cars.map((c) => c.id)).size).toBe(arrivals.length);
      }
    }
  });

  it('never lets a car leave before the empty road would allow', () => {
    for (const control of CONTROLS) {
      const sim = runUntil(createJunction(control, demand(600)), 2000);
      const s = summarise(sim);
      for (const car of sim.cars) expect(car.exited - car.arrived).toBeGreaterThan(21);
      expect(s.meanDelay).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('conflicts', () => {
  it('never has cars from two arms in one quadrant, or two cars in one place', () => {
    for (const control of CONTROLS) {
      for (const total of [600, 1600, 2600]) {
        for (const pedestrians of [false, true]) {
          const params = demand(total, { pedestrians, seed: total + 3, duration: 400 });
          const sim = runUntil(createJunction(control, params, true), 900);
          expect(sim.audit.shared, `${control} ${total}`).toBe(0);
          expect(sim.audit.overlaps, `${control} ${total}`).toBe(0);
        }
      }
    }
  });

  it('holds with lopsided demand and with nothing but left turns', () => {
    for (const control of CONTROLS) {
      const lopsided = { ...demand(0), rates: [80, 900, 120, 700] as Params['rates'] };
      const lefts = demand(1000, { left: 1, right: 0 });
      for (const params of [lopsided, lefts]) {
        const sim = runUntil(createJunction(control, { ...params, duration: 400 }, true), 900);
        expect(sim.audit.shared + sim.audit.overlaps, control).toBe(0);
      }
    }
  });

  it('never asks a driver to brake much harder than the model assumes', () => {
    for (const control of CONTROLS) {
      const sim = runUntil(createJunction(control, demand(1800, { pedestrians: true }), true), 900);
      expect(sim.audit.hardestBrake, control).toBeLessThan(4.5);
    }
  });
});

describe('deadlock', () => {
  it('clears four cars that reach the junction in the same instant, whatever they want', () => {
    for (const control of CONTROLS) {
      for (const turn of [LEFT, STRAIGHT]) {
        const four = streams(
          [0, 1, 2, 3].map((arm) => [arm, turn, 1000] as [number, number, number]),
          1,
        );
        const sim = runUntil(junctionWith(control, DEFAULT_PARAMS, four), 200);
        expect(sim.empty, `${control}, turn ${turn}`).toBe(true);
      }
    }
  });

  it('keeps moving when every arm is full of left-turners', () => {
    for (const control of CONTROLS) {
      const jam = streams(
        [0, 1, 2, 3].map((arm) => [arm, LEFT, 2] as [number, number, number]),
        600,
      );
      const sim = junctionWith(control, DEFAULT_PARAMS, jam);
      let last = 0;
      for (let minute = 1; minute <= 20; minute++) {
        runUntil(sim, minute * 60);
        if (sim.empty) break;
        // A locked junction would stop letting cars out; a slow one still lets some out.
        if (minute >= 2) expect(sim.finished, `${control}, minute ${minute}`).toBeGreaterThan(last);
        last = sim.finished;
      }
      expect(sim.audit.shared + sim.audit.overlaps).toBe(0);
    }
  });

  it('serves an all-way stop in the order the drivers stopped', () => {
    // North stops first, then east, then south; all go straight on, so each crosses the next.
    const cars = streams(
      [
        [0, STRAIGHT, 1000, 0],
        [1, STRAIGHT, 1000, 1.5],
        [3, STRAIGHT, 1000, 3],
      ],
      10,
    );
    const sim = runUntil(junctionWith('allway', DEFAULT_PARAMS, cars), 200);
    const order = [...sim.cars].sort((a, b) => a.exited - b.exited).map((c) => c.arm);
    expect(order).toEqual([0, 1, 3]);
    for (const car of sim.cars) expect(car.stops).toBe(1);
  });
});

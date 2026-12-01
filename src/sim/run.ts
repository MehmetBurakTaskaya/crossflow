import { generateArrivals, generateWalkers } from './demand';
import { Junction, type Car, type Rule } from './junction';
import { DT, type Arrival, type Control, type Params } from './types';

const freeCache = new Map<string, [number, number, number]>();

/**
 * Cordon-to-cordon time of each turn through an empty crossroads with nothing to give way
 * to. Every control is measured against the same three numbers, so the detour and the slow
 * lap of the roundabout count as delay.
 */
export function freeTimes(params: Params): [number, number, number] {
  const key = String(params.accel);
  let times = freeCache.get(key);
  if (!times) {
    times = [0, 0, 0];
    for (let turn = 0; turn < 3; turn++) {
      const lone: Arrival[] = [{ id: 0, t: 0, arm: 2, turn }];
      const sim = new Junction('free', { ...params, pedestrians: false }, lone, [[], [], [], []]);
      while (!sim.empty) sim.step();
      times[turn] = sim.cars[0].exited;
    }
    freeCache.set(key, times);
  }
  return times;
}

export interface Summary {
  /** Cars counted: those that have left, plus, if asked for, those still on the road. */
  cars: number;
  through: number;
  waiting: number;
  meanDelay: number;
  p95Delay: number;
  worstDelay: number;
  stopsPerCar: number;
  /** Cars per hour out of the junction since the start. */
  throughput: number;
  queues: [number, number, number, number];
}

export function delayOf(car: Car, free: readonly number[], now: number): number {
  if (car.done) return Math.max(0, car.exited - car.arrived - free[car.turn]);
  const share = (car.x - car.route.start) / (car.route.end - car.route.start);
  return Math.max(0, now - car.arrived - free[car.turn] * share);
}

/**
 * Delay and stop statistics. With `everyone`, cars still on the road count with the delay
 * they have run up so far, which is a lower bound on what they will end with.
 */
export function summarise(
  sim: Junction,
  options: { everyone?: boolean; from?: number; to?: number } = {},
): Summary {
  const free = freeTimes(sim.params);
  const from = options.from ?? 0;
  const to = options.to ?? Infinity;
  const delays: number[] = [];
  let stops = 0;
  let through = 0;
  let waiting = 0;
  for (const car of sim.cars) {
    if (!car) continue;
    if (car.done) through++;
    else waiting++;
    if (car.arrived < from || car.arrived >= to) continue;
    if (!car.done && !options.everyone) continue;
    delays.push(delayOf(car, free, sim.time));
    stops += car.stops;
  }
  for (const lane of sim.outside) {
    for (const a of lane) {
      waiting++;
      if (options.everyone && a.t >= from && a.t < to) delays.push(sim.time - a.t);
    }
  }
  delays.sort((a, b) => a - b);
  const n = delays.length;
  const sum = delays.reduce((s, d) => s + d, 0);
  return {
    cars: n,
    through,
    waiting,
    meanDelay: n ? sum / n : 0,
    p95Delay: n ? delays[Math.min(n - 1, Math.floor(0.95 * n))] : 0,
    worstDelay: n ? delays[n - 1] : 0,
    stopsPerCar: n ? stops / n : 0,
    throughput: sim.time > 0 ? (through / sim.time) * 3600 : 0,
    queues: [sim.queue(0), sim.queue(1), sim.queue(2), sim.queue(3)],
  };
}

export function createJunction(rule: Rule, params: Params, audit = false): Junction {
  return new Junction(rule, params, generateArrivals(params), generateWalkers(params), { audit });
}

export interface CaseResult {
  meanDelay: number;
  p95Delay: number;
  stopsPerCar: number;
  /** Share of the counted cars that were through within a minute of the end of the window. */
  served: number;
  cars: number;
}

/** Leaves the first minutes out, so that the count starts with the junction already busy. */
export const WARM_UP = 120;
/** How long the cars still inside are given to get out once the arrivals stop. */
export const RUN_OUT = 600;

/**
 * One control under one demand, start to finish. Cars that are still queueing when the
 * run-out ends count with the delay they have by then.
 */
export function runCase(control: Control, params: Params): CaseResult {
  const sim = createJunction(control, params);
  const windowEnd = params.duration + 60;
  let servedAtEnd = -1;
  const steps = Math.ceil((params.duration + RUN_OUT) / DT);
  for (let i = 0; i < steps && !sim.empty; i++) {
    sim.step();
    if (servedAtEnd < 0 && sim.time >= windowEnd) servedAtEnd = countDone(sim, WARM_UP);
  }
  const s = summarise(sim, { everyone: true, from: WARM_UP });
  if (servedAtEnd < 0) servedAtEnd = countDone(sim, WARM_UP);
  return {
    meanDelay: s.meanDelay,
    p95Delay: s.p95Delay,
    stopsPerCar: s.stopsPerCar,
    served: s.cars ? servedAtEnd / s.cars : 1,
    cars: s.cars,
  };
}

function countDone(sim: Junction, from: number): number {
  let n = 0;
  for (const car of sim.cars) if (car && car.done && car.arrived >= from) n++;
  return n;
}

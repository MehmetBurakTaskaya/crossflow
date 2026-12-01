import { createRng } from './rng';
import { LEFT, PEDESTRIANS_PER_HOUR, RIGHT, STRAIGHT, type Arrival, type Params } from './types';

/** No two cars reach the cordon on one arm closer together than this. */
export const MIN_HEADWAY = 1.5;

/**
 * Arrivals at the cordons. Headways on an arm are a minimum plus an exponential, which is a
 * Poisson stream with the impossible bumper-to-bumper arrivals taken out.
 */
export function generateArrivals(params: Params): Arrival[] {
  const arrivals: Arrival[] = [];
  for (let arm = 0; arm < 4; arm++) {
    const rate = params.rates[arm];
    if (rate <= 0) continue;
    const times = createRng(params.seed, arm);
    const turns = createRng(params.seed, 10 + arm);
    const mean = 3600 / rate;
    const spare = Math.max(mean - MIN_HEADWAY, 0.05);
    const floor = mean - spare;
    let t = -Math.log(1 - times.next()) * mean;
    while (t < params.duration) {
      const u = turns.next();
      const turn = u < params.left ? LEFT : u < params.left + params.right ? RIGHT : STRAIGHT;
      arrivals.push({ id: 0, t, arm, turn });
      t += floor - Math.log(1 - times.next()) * spare;
    }
  }
  arrivals.sort((a, b) => a.t - b.t || a.arm - b.arm);
  arrivals.forEach((a, i) => (a.id = i));
  return arrivals;
}

/** Times at which a pedestrian turns up at the crossing of each arm. */
export function generateWalkers(params: Params): number[][] {
  const out: number[][] = [[], [], [], []];
  if (!params.pedestrians) return out;
  const mean = 3600 / PEDESTRIANS_PER_HOUR;
  for (let arm = 0; arm < 4; arm++) {
    const rng = createRng(params.seed, 20 + arm);
    let t = -Math.log(1 - rng.next()) * mean;
    // Stragglers keep coming while the last cars run out.
    while (t < params.duration + 900) {
      out[arm].push(t);
      t += -Math.log(1 - rng.next()) * mean;
    }
  }
  return out;
}

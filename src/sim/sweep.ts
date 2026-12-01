import { runCase, type CaseResult } from './run';
import type { Control, Params } from './types';

export type SweepKind = 'demand' | 'balance';

/** Total arrivals per hour over all four arms. */
export const DEMAND_STEPS = Array.from({ length: 21 }, (_, i) => 200 + 150 * i);
/** Share of all arrivals that come in on the main road. */
export const BALANCE_STEPS = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95];

export const totalDemand = (params: Params) => params.rates.reduce((s, r) => s + r, 0);

export function mainShare(params: Params): number {
  const total = totalDemand(params);
  return total > 0 ? (params.rates[1] + params.rates[3]) / total : 0.5;
}

/** The same pattern of demand with every arm scaled to a new total. */
export function withTotal(params: Params, total: number): Params {
  const now = totalDemand(params);
  const rates = params.rates.map((r) => (now > 0 ? (r / now) * total : total / 4));
  return { ...params, rates: rates as Params['rates'] };
}

/** The same total with a new share on the main road, each pair of arms keeping its own ratio. */
export function withMainShare(params: Params, share: number): Params {
  const total = totalDemand(params);
  const [n, e, s, w] = params.rates;
  const pair = (a: number, b: number, sum: number) =>
    a + b > 0 ? [(a / (a + b)) * sum, (b / (a + b)) * sum] : [sum / 2, sum / 2];
  const [e2, w2] = pair(e, w, total * share);
  const [n2, s2] = pair(n, s, total * (1 - share));
  return { ...params, rates: [n2, e2, s2, w2] };
}

export interface SweepPoint {
  meanDelay: number;
  stopsPerCar: number;
  served: number;
}

/** Averages a few independent rush hours, each with its own seed. */
export function sweepPoint(control: Control, params: Params, repeats: number): SweepPoint {
  const runs: CaseResult[] = [];
  for (let r = 0; r < repeats; r++) {
    runs.push(runCase(control, { ...params, seed: params.seed + 7919 * (r + 1) }));
  }
  const mean = (f: (c: CaseResult) => number) => runs.reduce((s, c) => s + f(c), 0) / runs.length;
  return {
    meanDelay: mean((c) => c.meanDelay),
    stopsPerCar: mean((c) => c.stopsPerCar),
    served: mean((c) => c.served),
  };
}

export interface Crossover {
  x: number;
  /** Delay at which the two curves meet. */
  y: number;
  /** The curve that was lower before the crossover, and the one that is lower after. */
  from: number;
  to: number;
  /** True if the two were the best of all, so the winner changes here. */
  lead: boolean;
}

/** Index of the lowest curve at each step; -1 where a value is still missing. */
export function winners(curves: Array<Array<number | undefined>>): number[] {
  const n = Math.max(...curves.map((c) => c.length));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let best = -1;
    for (let k = 0; k < curves.length; k++) {
      const v = curves[k][i];
      if (v === undefined) {
        best = -1;
        break;
      }
      if (best < 0 || v < (curves[best][i] as number)) best = k;
    }
    out.push(best);
  }
  return out;
}

/**
 * Every place where two curves swap order, lowest pair first in `lead`. Between two steps
 * the curves are taken as straight lines. A swap far above `ceiling` is left out: two
 * junctions that have both collapsed trading places is not a result.
 */
export function crossovers(
  xs: number[],
  curves: Array<Array<number | undefined>>,
  ceiling = Infinity,
): Crossover[] {
  const best = winners(curves);
  const out: Crossover[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    for (let a = 0; a < curves.length; a++) {
      for (let b = 0; b < curves.length; b++) {
        const a0 = curves[a][i];
        const a1 = curves[a][i + 1];
        const b0 = curves[b][i];
        const b1 = curves[b][i + 1];
        if (a === b || a0 === undefined || a1 === undefined) continue;
        if (b0 === undefined || b1 === undefined) continue;
        // a is ahead (lower) at this step and behind at the next.
        if (!(a0 < b0 && a1 > b1)) continue;
        const t = (b0 - a0) / (b0 - a0 + (a1 - b1));
        const y = a0 + (a1 - a0) * t;
        if (y > ceiling) continue;
        out.push({
          x: xs[i] + (xs[i + 1] - xs[i]) * t,
          y,
          from: a,
          to: b,
          lead: best[i] === a && best[i + 1] === b,
        });
      }
    }
  }
  return out.sort((p, q) => p.x - q.x);
}

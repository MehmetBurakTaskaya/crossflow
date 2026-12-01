import { Junction, type Arrival, type Params, type Rule } from '../src/sim';

/** Arrivals at fixed headways: one stream per [arm, turn, seconds between cars, first car]. */
export function streams(
  flows: Array<[arm: number, turn: number, headway: number, offset?: number]>,
  until: number,
): Arrival[] {
  const out: Arrival[] = [];
  for (const [arm, turn, headway, offset = 0] of flows) {
    for (let t = offset; t < until; t += headway) out.push({ id: 0, t, arm, turn });
  }
  out.sort((a, b) => a.t - b.t || a.arm - b.arm);
  out.forEach((a, i) => (a.id = i));
  return out;
}

export function junctionWith(rule: Rule, params: Params, arrivals: Arrival[]): Junction {
  return new Junction(rule, params, arrivals, [[], [], [], []], { audit: true });
}

export function runUntil(sim: Junction, time: number): Junction {
  while (sim.time < time && !sim.empty) sim.step();
  return sim;
}

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARAMS,
  crossovers,
  greenTimes,
  mainShare,
  runCase,
  totalDemand,
  winners,
  withMainShare,
  withTotal,
  type Params,
} from '../src/sim';

describe('demand helpers', () => {
  const lopsided: Params = { ...DEFAULT_PARAMS, rates: [100, 600, 200, 300] };

  it('scales every arm to a new total', () => {
    const p = withTotal(lopsided, 2400);
    expect(totalDemand(p)).toBeCloseTo(2400, 9);
    expect(p.rates[1] / p.rates[0]).toBeCloseTo(6, 9);
  });

  it('moves demand between the roads without changing the total', () => {
    const p = withMainShare(lopsided, 0.9);
    expect(totalDemand(p)).toBeCloseTo(1200, 9);
    expect(mainShare(p)).toBeCloseTo(0.9, 9);
    expect(p.rates[1] / p.rates[3]).toBeCloseTo(2, 9);
    expect(p.rates[2] / p.rates[0]).toBeCloseTo(2, 9);
  });

  it('shares the green as asked, never below the minimum', () => {
    expect(greenTimes({ ...DEFAULT_PARAMS, cycle: 60, split: 0.5 })).toEqual([25, 25]);
    const [main, side] = greenTimes({ ...DEFAULT_PARAMS, cycle: 30, split: 0.9 });
    expect(side).toBe(5);
    expect(main).toBe(15);
  });
});

describe('crossovers', () => {
  it('finds where two curves swap, and says whether the lead changed', () => {
    const xs = [0, 10, 20, 30];
    const a = [1, 2, 3, 5];
    const b = [3, 3, 3.5, 4];
    const c = [9, 9, 9, 9];
    expect(winners([a, b, c])).toEqual([0, 0, 0, 1]);
    const found = crossovers(xs, [a, b, c]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ from: 0, to: 1, lead: true });
    expect(found[0].x).toBeCloseTo(20 + 10 / 3, 9);
    expect(found[0].y).toBeCloseTo(3 + 2 / 3, 9);
  });

  it('also reports a swap behind the leader, and drops swaps above the ceiling', () => {
    const xs = [0, 10];
    const lead = [1, 1];
    const a = [10, 30];
    const b = [20, 20];
    const found = crossovers(xs, [lead, a, b]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ from: 1, to: 2, lead: false });
    expect(found[0].x).toBeCloseTo(5, 9);
    expect(crossovers(xs, [lead, a, b], 12)).toEqual([]);
  });

  it('reports none when the order never changes, and waits for missing points', () => {
    expect(
      crossovers(
        [0, 1, 2],
        [
          [1, 1, 1],
          [2, 2, 2],
        ],
      ),
    ).toEqual([]);
    expect(
      winners([
        [1, undefined],
        [2, 2],
      ]),
    ).toEqual([0, -1]);
    expect(
      crossovers(
        [0, 1],
        [
          [1, undefined],
          [2, 0],
        ],
      ),
    ).toEqual([]);
  });
});

describe('one case', () => {
  it('reports a junction that copes as served, and one that does not as not', () => {
    const light = { ...DEFAULT_PARAMS, rates: [150, 150, 150, 150] as Params['rates'] };
    const heavy = { ...DEFAULT_PARAMS, rates: [700, 700, 700, 700] as Params['rates'] };
    expect(runCase('allway', light).served).toBeGreaterThan(0.97);
    const jammed = runCase('allway', heavy);
    expect(jammed.served).toBeLessThan(0.8);
    expect(jammed.meanDelay).toBeGreaterThan(60);
  });

  it('puts the all-way stop ahead of the fixed light in light traffic and behind it in heavy', () => {
    const at = (total: number): Params => ({
      ...DEFAULT_PARAMS,
      rates: [total / 4, total / 4, total / 4, total / 4],
      duration: 900,
    });
    expect(runCase('allway', at(600)).meanDelay).toBeLessThan(runCase('fixed', at(600)).meanDelay);
    expect(runCase('allway', at(1800)).meanDelay).toBeGreaterThan(
      runCase('fixed', at(1800)).meanDelay,
    );
  });
});

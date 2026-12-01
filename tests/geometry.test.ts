import { describe, expect, it } from 'vitest';
import {
  CORDON_IN,
  CORDON_OUT,
  LEFT,
  RIGHT,
  STRAIGHT,
  drawPose,
  exitOf,
  movementsCross,
  poseOn,
  routeFor,
  type Layout,
} from '../src/sim';

const LAYOUTS: Layout[] = ['cross', 'ring'];
const each = (f: (layout: Layout, arm: number, turn: number) => void) => {
  for (const layout of LAYOUTS)
    for (let arm = 0; arm < 4; arm++) for (let turn = 0; turn < 3; turn++) f(layout, arm, turn);
};

describe('routes', () => {
  it('turn left, straight and right into the arms they should', () => {
    // From the south (arm 2), heading north: left is west, right is east.
    expect(exitOf(2, LEFT)).toBe(3);
    expect(exitOf(2, STRAIGHT)).toBe(0);
    expect(exitOf(2, RIGHT)).toBe(1);
  });

  it('start and end on the cordons in both layouts', () => {
    each((layout, arm, turn) => {
      const route = routeFor(layout, arm, turn);
      const a = poseOn(route, route.start);
      const b = poseOn(route, route.end);
      const along = (p: { x: number; y: number }) => Math.max(Math.abs(p.x), Math.abs(p.y));
      expect(along(a)).toBeCloseTo(CORDON_IN, 6);
      expect(along(b)).toBeCloseTo(CORDON_OUT, 6);
    });
  });

  it('are unbroken lines', () => {
    each((layout, arm, turn) => {
      const route = routeFor(layout, arm, turn);
      let last = poseOn(route, -20);
      for (let x = -19.9; x < route.inside + 20; x += 0.1) {
        const p = poseOn(route, x);
        expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(0.11);
        last = p;
      }
    });
  });

  it('keep to the right-hand side of the road', () => {
    // Northbound from the south: east of the centre line on the way in.
    for (const layout of LAYOUTS) {
      expect(poseOn(routeFor(layout, 2, STRAIGHT), -30).x).toBeGreaterThan(0);
      const out = routeFor(layout, 2, STRAIGHT);
      expect(poseOn(out, out.inside + 30).x).toBeGreaterThan(0);
      expect(poseOn(out, out.inside + 30).y).toBeGreaterThan(0);
    }
  });

  it('go round the roundabout anticlockwise, further for a left turn than for a right', () => {
    const right = routeFor('ring', 2, RIGHT);
    const left = routeFor('ring', 2, LEFT);
    expect(left.ringLength).toBeGreaterThan(2.5 * right.ringLength);
    const p = poseOn(right, right.inside / 2);
    // Halfway from the south entry to the east exit.
    expect(p.x).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(0);
  });

  it('turn the drawn car smoothly onto the circle', () => {
    const route = routeFor('ring', 0, STRAIGHT);
    let last = drawPose(route, -10).heading;
    for (let x = -10; x < route.inside + 10; x += 0.25) {
      const h = drawPose(route, x).heading;
      const turn = Math.atan2(Math.sin(h - last), Math.cos(h - last));
      expect(Math.abs(turn)).toBeLessThan(0.35);
      last = h;
    }
  });
});

describe('conflicts between movements', () => {
  it('lets opposing straight-on and right-turning streams pass each other', () => {
    expect(movementsCross(0, STRAIGHT, 2, STRAIGHT)).toBe(false);
    expect(movementsCross(0, RIGHT, 2, RIGHT)).toBe(false);
    expect(movementsCross(0, STRAIGHT, 2, RIGHT)).toBe(false);
  });

  it('makes crossing streams and left turns conflict', () => {
    expect(movementsCross(0, STRAIGHT, 1, STRAIGHT)).toBe(true);
    expect(movementsCross(0, LEFT, 2, STRAIGHT)).toBe(true);
    expect(movementsCross(0, LEFT, 2, RIGHT)).toBe(true);
    // A simplification: opposing left turns take turns, though real ones can pass.
    expect(movementsCross(0, LEFT, 2, LEFT)).toBe(true);
  });

  it('is symmetric', () => {
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 4; b++)
        for (let s = 0; s < 3; s++)
          for (let t = 0; t < 3; t++)
            expect(movementsCross(a, s, b, t)).toBe(movementsCross(b, t, a, s));
  });
});

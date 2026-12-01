import {
  CAR_LENGTH,
  CORDON_IN,
  CORDON_OUT,
  LANE_WIDTH,
  LEFT,
  RIGHT,
  RING_LINK,
  RING_OFFSET,
  RING_RADIUS,
  RING_SPEED,
  STRAIGHT,
  TURN_SPEED,
} from './types';

export type Layout = 'cross' | 'ring';

export interface Zone {
  /** Quadrant of the junction box, numbered by the arm that enters through it. */
  q: number;
  from: number;
  to: number;
}

/**
 * A route is one line from cordon to cordon. x is the position of the front bumper along it:
 * negative on the approach, 0 at the stop or give-way line, `inside` where the exit lane starts.
 */
export interface Route {
  layout: Layout;
  arm: number;
  turn: number;
  exit: number;
  start: number;
  inside: number;
  end: number;
  limits: Array<{ from: number; to: number; v: number }>;
  zones: Zone[];
  /** Roundabout only: where on the circle the route joins it, and for how many metres. */
  ringAt: number;
  ringLength: number;
}

const AXIS = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

export const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_SKEW = Math.asin(RING_OFFSET / RING_RADIUS);
const RING_REACH = Math.sqrt(RING_RADIUS ** 2 - RING_OFFSET ** 2);
/** Distance of the give-way line from the centre. */
export const RING_LINE = RING_REACH + RING_LINK;

const LEFT_RADIUS = 1.5 * LANE_WIDTH;
const RIGHT_RADIUS = 0.5 * LANE_WIDTH;

export const exitOf = (arm: number, turn: number) => (arm + turn + 1) % 4;

const armAngle = (arm: number) => Math.PI / 2 - (arm * Math.PI) / 2;

const wrap = (s: number) => ((s % RING_CIRCUMFERENCE) + RING_CIRCUMFERENCE) % RING_CIRCUMFERENCE;

function crossRoute(arm: number, turn: number): Route {
  const length =
    turn === STRAIGHT
      ? 2 * LANE_WIDTH
      : (Math.PI / 2) * (turn === LEFT ? LEFT_RADIUS : RIGHT_RADIUS);
  const q = (k: number) => (arm - k + 4) % 4;
  // A left turn sweeps three quadrants. The middle one is only clipped, and the overlaps
  // allow for the width of the car.
  const zones: Zone[] =
    turn === RIGHT
      ? [{ q: q(0), from: 0, to: length }]
      : turn === STRAIGHT
        ? [
            { q: q(0), from: 0, to: LANE_WIDTH },
            { q: q(1), from: LANE_WIDTH, to: length },
          ]
        : [
            { q: q(0), from: 0, to: 4.2 },
            { q: q(1), from: 3.4, to: 4.85 },
            { q: q(2), from: 4, to: length },
          ];
  return {
    layout: 'cross',
    arm,
    turn,
    exit: exitOf(arm, turn),
    start: -(CORDON_IN - LANE_WIDTH),
    inside: length,
    end: length + CORDON_OUT - LANE_WIDTH,
    limits: turn === STRAIGHT ? [] : [{ from: 0, to: length, v: TURN_SPEED[turn] }],
    zones,
    ringAt: 0,
    ringLength: 0,
  };
}

function ringRoute(arm: number, turn: number): Route {
  const sweep = turn === RIGHT ? Math.PI / 2 : turn === STRAIGHT ? Math.PI : (3 * Math.PI) / 2;
  const ringLength = RING_RADIUS * (sweep - 2 * RING_SKEW);
  const inside = 2 * RING_LINK + ringLength;
  return {
    layout: 'ring',
    arm,
    turn,
    exit: exitOf(arm, turn),
    start: -(CORDON_IN - RING_LINE),
    inside,
    end: inside + CORDON_OUT - RING_LINE,
    limits: [{ from: -2, to: inside + 2, v: RING_SPEED }],
    zones: [],
    ringAt: wrap(RING_RADIUS * (armAngle(arm) + RING_SKEW)),
    ringLength,
  };
}

const cache = new Map<string, Route>();

export function routeFor(layout: Layout, arm: number, turn: number): Route {
  const key = `${layout}${arm}${turn}`;
  let route = cache.get(key);
  if (!route) {
    route = layout === 'cross' ? crossRoute(arm, turn) : ringRoute(arm, turn);
    cache.set(key, route);
  }
  return route;
}

/** True if two movements through the junction box touch a common quadrant. */
export function movementsCross(armA: number, turnA: number, armB: number, turnB: number) {
  const a = routeFor('cross', armA, turnA).zones;
  const b = routeFor('cross', armB, turnB).zones;
  return a.some((za) => b.some((zb) => za.q === zb.q));
}

export interface Pose {
  x: number;
  y: number;
  /** Heading in radians, anticlockwise from east. */
  heading: number;
}

function crossPose(route: Route, x: number): Pose {
  const [ux, uy] = AXIS[route.arm];
  const hx = -ux;
  const hy = -uy;
  const heading = Math.atan2(hy, hx);
  const half = LANE_WIDTH / 2;
  // The lane is on the right of the direction of travel.
  const startX = ux * LANE_WIDTH + hy * half;
  const startY = uy * LANE_WIDTH - hx * half;
  if (x <= 0) return { x: startX + hx * x, y: startY + hy * x, heading };
  if (x >= route.inside) {
    const [ex, ey] = AXIS[route.exit];
    const d = LANE_WIDTH + x - route.inside;
    return { x: ex * d + ey * half, y: ey * d - ex * half, heading: Math.atan2(ey, ex) };
  }
  if (route.turn === STRAIGHT) return { x: startX + hx * x, y: startY + hy * x, heading };
  const left = route.turn === LEFT;
  const r = left ? LEFT_RADIUS : RIGHT_RADIUS;
  const side = left ? 1 : -1;
  const cx = startX - side * hy * r;
  const cy = startY + side * hx * r;
  const phi = (side * x) / r;
  const rx = startX - cx;
  const ry = startY - cy;
  return {
    x: cx + rx * Math.cos(phi) - ry * Math.sin(phi),
    y: cy + rx * Math.sin(phi) + ry * Math.cos(phi),
    heading: heading + phi,
  };
}

function ringPose(route: Route, x: number): Pose {
  const ringEnd = RING_LINK + route.ringLength;
  if (x <= RING_LINK) {
    const [ux, uy] = AXIS[route.arm];
    const d = RING_LINE - x;
    return {
      x: ux * d - uy * RING_OFFSET,
      y: uy * d + ux * RING_OFFSET,
      heading: Math.atan2(-uy, -ux),
    };
  }
  if (x >= ringEnd) {
    const [ex, ey] = AXIS[route.exit];
    const d = RING_REACH + x - ringEnd;
    return {
      x: ex * d + ey * RING_OFFSET,
      y: ey * d - ex * RING_OFFSET,
      heading: Math.atan2(ey, ex),
    };
  }
  const angle = armAngle(route.arm) + RING_SKEW + (x - RING_LINK) / RING_RADIUS;
  return {
    x: RING_RADIUS * Math.cos(angle),
    y: RING_RADIUS * Math.sin(angle),
    heading: angle + Math.PI / 2,
  };
}

export function poseOn(route: Route, x: number): Pose {
  return route.layout === 'cross' ? crossPose(route, x) : ringPose(route, x);
}

/**
 * Pose for drawing. On the roundabout the route has a corner where the entry and exit lanes
 * meet the circle; the heading is eased across it so that a car does not snap round.
 */
export function drawPose(route: Route, x: number): Pose {
  const pose = poseOn(route, x);
  if (route.layout === 'cross') return pose;
  const ease = (corner: number) => {
    const span = 0.8 * CAR_LENGTH;
    const t = (x - corner + span) / (2 * span);
    if (t <= 0 || t >= 1) return;
    const a = poseOn(route, corner - span - 0.01).heading;
    const b = poseOn(route, corner + span + 0.01).heading;
    let turn = b - a;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    pose.heading = a + turn * t * t * (3 - 2 * t);
  };
  ease(RING_LINK);
  ease(RING_LINK + route.ringLength);
  return pose;
}

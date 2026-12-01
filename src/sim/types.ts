export type Control = 'fixed' | 'actuated' | 'roundabout' | 'allway' | 'priority';

/** Arms clockwise from the top. East and west are the main road, north and south the side street. */
export const ARMS = ['N', 'E', 'S', 'W'] as const;
export const LEFT = 0;
export const STRAIGHT = 1;
export const RIGHT = 2;

export interface Params {
  /** Arrivals per hour on each arm, in the order N, E, S, W. */
  rates: [number, number, number, number];
  /** Share of drivers turning left and right; the rest go straight on. */
  left: number;
  right: number;
  /** Signal cycle in seconds, and the main road's share of the green time. */
  cycle: number;
  split: number;
  /** Gap acceptance: the smallest lag a driver takes, and the headway of the ones who follow. */
  criticalGap: number;
  followUp: number;
  /** Seconds before a standing driver moves off, and acceleration in m/s². */
  reaction: number;
  accel: number;
  pedestrians: boolean;
  /** Length of the demand window in seconds. Cars already inside are run out afterwards. */
  duration: number;
  seed: number;
}

export interface Arrival {
  id: number;
  t: number;
  arm: number;
  turn: number;
}

export const DEFAULT_PARAMS: Params = {
  rates: [300, 300, 300, 300],
  left: 0.2,
  right: 0.2,
  cycle: 60,
  split: 0.5,
  criticalGap: 4.5,
  followUp: 2.6,
  reaction: 1,
  accel: 2,
  pedestrians: false,
  duration: 600,
  seed: 1958,
};

/** Seconds between simulation steps. */
export const DT = 0.25;
/** Free speed on the links, 50 km/h. */
export const V0 = 13.9;
export const CAR_LENGTH = 4.5;
/** Bumper-to-bumper distance in a standing queue. */
export const STAND_GAP = 2;
/** Braking a follower counts on, for itself and for the car ahead. */
export const BRAKE = 3;
/** Braking used ahead of a slower stretch such as a turn. */
export const EASE = 2;
export const LANE_WIDTH = 3.5;
/** Trips are timed between two cordons, measured from the centre of the junction. */
export const CORDON_IN = 200;
export const CORDON_OUT = 100;

export const AMBER = 3;
export const ALL_RED = 2;
export const MIN_GREEN = 5;
/** Reach of the detectors of the actuated signal, upstream of the stop line. */
export const DETECTOR = 40;

export const RING_RADIUS = 12;
/** Sideways distance of the roundabout's entry and exit lanes from the axis of the arm. */
export const RING_OFFSET = 3;
/** From the give-way line to the middle of the circulating lane. */
export const RING_LINK = 2.6;
export const RING_SPEED = 7;
export const TURN_SPEED = [6, V0, 4.5];

/** Zebra crossings sit one car length back from the junction, on the way in and on the way out. */
export const ZEBRA_STOP = 6.5;
export const ZEBRA_FROM = 7;
export const ZEBRA_TO = 10;
export const WALK_TIME = 6;
export const WALK_PAUSE = 4;
export const PEDESTRIANS_PER_HOUR = 120;

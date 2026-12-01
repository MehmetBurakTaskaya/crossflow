import { RING_CIRCUMFERENCE, movementsCross, routeFor, type Layout, type Route } from './geometry';
import {
  ALL_RED,
  AMBER,
  BRAKE,
  CAR_LENGTH,
  DETECTOR,
  DT,
  EASE,
  LEFT,
  MIN_GREEN,
  RING_LINK,
  STAND_GAP,
  V0,
  WALK_PAUSE,
  WALK_TIME,
  ZEBRA_FROM,
  ZEBRA_STOP,
  ZEBRA_TO,
  type Arrival,
  type Control,
  type Params,
} from './types';

/** 'free' is the junction with nobody else in it; it sets the travel time delays are measured from. */
export type Rule = Control | 'free';

export type Light = 'green' | 'amber' | 'red';

export interface Car {
  id: number;
  arm: number;
  turn: number;
  exit: number;
  route: Route;
  /** When the car reached the cordon, whether or not there was room for it on the road. */
  arrived: number;
  exited: number;
  x: number;
  v: number;
  /** Has been given the junction and no longer stops at the line. */
  committed: boolean;
  halted: boolean;
  goAt: number;
  /** When it came to a stand at the line; -1 until then. */
  stoodAt: number;
  rolling: boolean;
  stops: number;
  released: number;
  ahead: Car | null;
  done: boolean;
}

export interface Crossing {
  waiting: number;
  walking: number;
  from: number;
  until: number;
  notBefore: number;
  next: number;
}

export interface Audit {
  /** Steps on which two cars from different arms were inside one quadrant of the box. */
  shared: number;
  /** Steps on which two cars overlapped on a lane or on the circle. */
  overlaps: number;
  hardestBrake: number;
}

const MAIN = [false, true, false, true];
/** How far from a give-way line a driver starts to judge the gaps. */
const LOOK = CAR_LENGTH + STAND_GAP + 1;
const LOST = AMBER + ALL_RED;

/** Speed from which a car can still stop in d metres, without overshooting in one step. */
function stopSpeed(d: number): number {
  if (d <= 0) return 0;
  // The half step keeps the braking at BRAKE when speed only changes once per step.
  const h = (BRAKE * DT) / 2;
  return Math.min(Math.sqrt(h * h + 2 * BRAKE * d) - h, d / DT);
}

/**
 * Gipps's safe speed: the fastest a follower may go and still stop behind its leader if the
 * leader brakes as hard as it can. The follower reacts after `reaction` seconds, and Gipps
 * adds half as much again as a margin, which is what sets the headway in a moving queue.
 */
function safeSpeed(leaderSpeed: number, gap: number, reaction: number): number {
  if (gap <= 0) return 0;
  const br = BRAKE * 1.5 * reaction;
  return -br + Math.sqrt(br * br + leaderSpeed * leaderSpeed + 2 * BRAKE * gap);
}

/** True if braking from now on still brings the car to a stand within d metres. */
const canStopIn = (car: { v: number }, d: number) => car.v <= stopSpeed(d) + BRAKE * DT;

const ringWrap = (s: number) =>
  ((s % RING_CIRCUMFERENCE) + RING_CIRCUMFERENCE) % RING_CIRCUMFERENCE;

export function greenTimes(params: Params): [main: number, side: number] {
  const total = Math.max(params.cycle - 2 * LOST, 2 * MIN_GREEN);
  const main = Math.min(Math.max(params.split * total, MIN_GREEN), total - MIN_GREEN);
  return [main, total - main];
}

export class Junction {
  readonly rule: Rule;
  readonly layout: Layout;
  readonly params: Params;
  time = 0;
  /** Cars on each approach that have not been given the junction yet, front one first. */
  readonly lanes: Car[][] = [[], [], [], []];
  /** Cars that have: in the junction or on the way out. */
  readonly inside: Car[] = [];
  /** Cars that have arrived but found the approach full back to the cordon. */
  readonly outside: Arrival[][] = [[], [], [], []];
  /** Every car so far, by id. */
  readonly cars: Car[] = [];
  readonly crossings: Crossing[];
  readonly audit: Audit = { shared: 0, overlaps: 0, hardestBrake: 0 };
  finished = 0;
  /** Phase 0 is green for the main road, phase 1 for the side street. */
  phase = 0;
  stage: Light = 'green';
  private stageSince = 0;
  private readonly arrivals: Arrival[];
  private readonly walkers: number[][];
  private cursor = 0;
  private readonly last: Array<Car | null> = [null, null, null, null];
  private readonly lastEntry = [-1e9, -1e9, -1e9, -1e9];
  /** How many committed cars from each arm hold each quadrant. */
  private readonly holds = new Int16Array(16);
  private readonly greens: [number, number];
  private readonly checking: boolean;
  private stepCount = 0;

  constructor(
    rule: Rule,
    params: Params,
    arrivals: Arrival[],
    walkers: number[][],
    options: { audit?: boolean } = {},
  ) {
    this.rule = rule;
    this.layout = rule === 'roundabout' ? 'ring' : 'cross';
    this.params = params;
    this.arrivals = arrivals;
    this.walkers = walkers;
    this.greens = greenTimes(params);
    this.checking = options.audit ?? false;
    this.crossings = walkers.map(() => ({
      waiting: 0,
      walking: 0,
      from: 0,
      until: -1,
      notBefore: 0,
      next: 0,
    }));
  }

  get signalled(): boolean {
    return this.rule === 'fixed' || this.rule === 'actuated';
  }

  /** True once every car of the demand window has left. */
  get empty(): boolean {
    return this.cursor >= this.arrivals.length && this.finished === this.cars.length;
  }

  light(arm: number): Light {
    const own = MAIN[arm] ? 0 : 1;
    return own === this.phase ? this.stage : 'red';
  }

  /** Cars standing or crawling on an approach, plus those still outside the cordon. */
  queue(arm: number): number {
    let n = this.outside[arm].length;
    for (const car of this.lanes[arm]) if (car.v < 2) n++;
    return n;
  }

  step(): void {
    this.admit();
    if (this.signalled) this.runSignal();
    if (this.params.pedestrians) this.runCrossings();
    this.grant();
    this.move();
    if (this.checking) this.check();
    this.time += DT;
    this.stepCount++;
  }

  private admit(): void {
    const t = this.time;
    while (this.cursor < this.arrivals.length && this.arrivals[this.cursor].t <= t) {
      const a = this.arrivals[this.cursor++];
      this.outside[a.arm].push(a);
    }
    for (let arm = 0; arm < 4; arm++) {
      const waiting = this.outside[arm];
      if (waiting.length === 0) continue;
      const a = waiting[0];
      const route = routeFor(this.layout, arm, a.turn);
      const lane = this.lanes[arm];
      const tail = lane.length > 0 ? lane[lane.length - 1] : null;
      let v = V0;
      if (tail) {
        const gap = tail.x - CAR_LENGTH - route.start - STAND_GAP;
        if (gap < 1) continue;
        v = Math.min(V0, safeSpeed(tail.v, gap, this.params.reaction));
      }
      waiting.shift();
      const car: Car = {
        id: a.id,
        arm,
        turn: a.turn,
        exit: route.exit,
        route,
        arrived: a.t,
        exited: -1,
        x: route.start,
        v,
        committed: false,
        halted: false,
        goAt: -1,
        stoodAt: -1,
        rolling: true,
        stops: 0,
        released: 0,
        ahead: this.last[arm],
        done: false,
      };
      this.last[arm] = car;
      lane.push(car);
      this.cars[a.id] = car;
    }
  }

  // Signals

  /** Seconds until the fixed-time signal next changes, with the stage it is in. */
  private fixedPlan(t: number): { phase: number; stage: Light; remaining: number } {
    const [main, side] = this.greens;
    const cycle = main + side + 2 * LOST;
    let u = t % cycle;
    const parts: Array<[number, Light, number]> = [
      [0, 'green', main],
      [0, 'amber', AMBER],
      [0, 'red', ALL_RED],
      [1, 'green', side],
      [1, 'amber', AMBER],
      [1, 'red', ALL_RED],
    ];
    for (const [phase, stage, length] of parts) {
      if (u < length) return { phase, stage, remaining: length - u };
      u -= length;
    }
    return { phase: 0, stage: 'green', remaining: main };
  }

  private runSignal(): void {
    const t = this.time;
    if (this.rule === 'fixed') {
      const plan = this.fixedPlan(t);
      this.phase = plan.phase;
      this.stage = plan.stage;
      return;
    }
    const elapsed = t - this.stageSince;
    if (this.stage === 'amber') {
      if (elapsed >= AMBER) this.setStage('red');
    } else if (this.stage === 'red') {
      if (elapsed >= ALL_RED) {
        this.phase = 1 - this.phase;
        this.setStage('green');
      }
    } else if (elapsed >= MIN_GREEN) {
      let served = false;
      let called = false;
      for (let arm = 0; arm < 4; arm++) {
        const own = (MAIN[arm] ? 0 : 1) === this.phase;
        const head = this.lanes[arm][0];
        const present = head !== undefined && head.x > -DETECTOR;
        if (own) {
          served ||= present;
          // Someone waiting to cross this arm needs it to go red.
          called ||= this.crossings[arm].waiting > 0;
        } else {
          called ||= present;
        }
      }
      if (called && (!served || elapsed >= this.greens[this.phase])) this.setStage('amber');
    }
  }

  private setStage(stage: Light): void {
    this.stage = stage;
    this.stageSince = this.time;
  }

  // Pedestrians

  zebraBlocked(arm: number): boolean {
    return this.crossings[arm].until > this.time;
  }

  private runCrossings(): void {
    const t = this.time;
    for (let arm = 0; arm < 4; arm++) {
      const c = this.crossings[arm];
      const due = this.walkers[arm];
      while (c.next < due.length && due[c.next] <= t) {
        c.next++;
        c.waiting++;
      }
      if (c.until <= t) c.walking = 0;
      if (c.waiting === 0 || t < c.notBefore || c.until > t) continue;
      if (!this.mayWalk(arm)) continue;
      c.walking = c.waiting;
      c.waiting = 0;
      c.from = t;
      c.until = t + WALK_TIME;
      c.notBefore = c.until + WALK_PAUSE;
    }
  }

  /** People step out only when the arm is theirs and every car heading for the zebra can stop. */
  private mayWalk(arm: number): boolean {
    if (this.signalled) {
      if (this.light(arm) !== 'red' || this.stage !== 'green') return false;
      if (this.rule === 'fixed') {
        if (this.fixedPlan(this.time).remaining + LOST < WALK_TIME + 1) return false;
      }
    }
    const canStop = (car: Car, stopAt: number, clearAt: number) => {
      if (car.x - CAR_LENGTH >= clearAt) return true;
      if (car.x > stopAt) return false;
      return canStopIn(car, stopAt - car.x);
    };
    for (const car of this.lanes[arm]) {
      if (!canStop(car, -ZEBRA_TO - 0.5, -ZEBRA_FROM)) return false;
    }
    for (const car of this.inside) {
      if (car.arm === arm && !canStop(car, -ZEBRA_TO - 0.5, -ZEBRA_FROM)) return false;
      if (car.exit === arm) {
        const at = car.route.inside;
        if (!canStop(car, at + ZEBRA_STOP, at + ZEBRA_TO)) return false;
      }
    }
    return true;
  }

  /** A driver does not pull onto the zebra unless there is room to get off it again. */
  private roomPastZebra(car: Car): boolean {
    const a = car.ahead;
    if (!a || a.done) return true;
    if (a.x - CAR_LENGTH >= -0.5) return true;
    return a.committed && a.v > 2;
  }

  // Right of way

  private zonesFree(car: Car): boolean {
    for (const zone of car.route.zones) {
      for (let arm = 0; arm < 4; arm++) {
        if (arm !== car.arm && this.holds[zone.q * 4 + arm] > 0) return false;
      }
    }
    return true;
  }

  /** Where a car has to decide: any later and it could not stop at the line any more. */
  private decisionDistance(car: Car): number {
    return (car.v * car.v) / (2 * BRAKE) + car.v * DT + 1.5;
  }

  /**
   * Gap acceptance in the junction box. True if a car on another arm that has priority over
   * this movement, and crosses it, could reach its line within the critical gap.
   */
  private threatened(car: Car, outranks: (other: Car) => boolean): boolean {
    const reach = this.params.criticalGap * V0;
    for (let arm = 0; arm < 4; arm++) {
      if (arm === car.arm) continue;
      for (const other of this.lanes[arm]) {
        if (-other.x > reach) break;
        if (
          outranks(other) &&
          movementsCross(car.arm, car.turn, other.arm, other.turn) &&
          -other.x / Math.max(other.v, 2) < this.params.criticalGap
        ) {
          return true;
        }
        // Nobody gets past a car that is standing at its line. Without this, two opposing
        // left-turners would each wait for the cars queued behind the other, for ever.
        if (other.halted) break;
      }
    }
    return false;
  }

  private rank(car: Car): number {
    return (MAIN[car.arm] ? 1 : 3) + (car.turn === LEFT ? 1 : 0);
  }

  private mayEnterBox(car: Car): boolean {
    const d = -car.x;
    if (this.rule === 'free') return d <= this.decisionDistance(car);
    if (this.params.pedestrians && this.zebraBlocked(car.exit)) return false;
    if (!this.zonesFree(car)) return false;
    switch (this.rule) {
      case 'fixed':
      case 'actuated': {
        const light = this.light(car.arm);
        if (light === 'red') return false;
        const cannotStop = !canStopIn(car, d);
        if (light === 'green') {
          if (d > this.decisionDistance(car)) return false;
          if (car.turn !== LEFT) return true;
          return !this.threatened(car, (o) => o.arm === (car.arm + 2) % 4 && o.turn !== LEFT);
        }
        if (car.turn !== LEFT) return cannotStop;
        // A left-turner that sat out the green goes on amber, once the oncoming cars that
        // cannot stop any more have gone through.
        if (!cannotStop && car.stoodAt < 0) return false;
        for (const o of this.lanes[(car.arm + 2) % 4]) {
          if (o.turn !== LEFT && !canStopIn(o, -o.x)) return false;
        }
        return true;
      }
      case 'allway': {
        if (car.stoodAt < 0) return false;
        for (let arm = 0; arm < 4; arm++) {
          const other = this.lanes[arm][0];
          if (arm === car.arm || !other || other.stoodAt < 0) continue;
          const first =
            other.stoodAt < car.stoodAt || (other.stoodAt === car.stoodAt && arm < car.arm);
          if (first && movementsCross(car.arm, car.turn, arm, other.turn)) return false;
        }
        return true;
      }
      default: {
        const rank = this.rank(car);
        if (rank === 1) return d <= this.decisionDistance(car);
        if (d > LOOK) return false;
        return !this.threatened(car, (o) => this.rank(o) < rank);
      }
    }
  }

  /** Position of the front bumper on the circle, also for a car still on its way onto it. */
  private ringFront(car: Car): number {
    return car.route.ringAt + car.x - RING_LINK;
  }

  /**
   * Where the back of a car is, as the circle sees it. A car that has been let in but is not
   * round the corner yet already closes the entry, from a little upstream of it.
   */
  private ringRear(car: Car): number {
    const back = car.x - CAR_LENGTH - RING_LINK;
    return car.route.ringAt + (back >= 0 ? back : Math.max(back, -2));
  }

  private onRing(car: Car): boolean {
    return car.x - CAR_LENGTH < RING_LINK + car.route.ringLength;
  }

  private mayEnterRing(car: Car): boolean {
    // Close enough for the second driver of a standing queue to judge the gap as well.
    if (-car.x > LOOK) return false;
    if (this.time - this.lastEntry[car.arm] < this.params.followUp) return false;
    const entry = car.route.ringAt;
    for (const other of this.inside) {
      if (!this.onRing(other)) continue;
      const front = this.ringFront(other);
      const toEntry = ringWrap(entry - front);
      const remaining = RING_LINK + other.route.ringLength - other.x;
      if (toEntry <= remaining) {
        // It will pass in front of this entry.
        if (toEntry / Math.max(other.v, 3) < this.params.criticalGap) return false;
        const gap = toEntry - 2 - STAND_GAP;
        if (other.v > safeSpeed(car.v, gap, this.params.reaction)) return false;
      } else {
        // It has passed. A standing driver may take the gap behind it at once, because the
        // tail is gone by the time the driver has reacted; a rolling one waits for the tail.
        const head = car.halted ? other.v * this.params.reaction * 0.8 : 0;
        if (ringWrap(front - entry) < CAR_LENGTH + 0.5 - head) return false;
      }
    }
    return true;
  }

  private grant(): void {
    const order = [0, 1, 2, 3].map((k) => (k + this.stepCount) % 4);
    if (this.rule === 'allway') {
      order.sort((a, b) => (this.lanes[a][0]?.stoodAt ?? 0) - (this.lanes[b][0]?.stoodAt ?? 0));
    } else if (this.rule !== 'roundabout') {
      // Straight-on and right-turning cars choose before the left-turners that give way to them.
      order.sort(
        (a, b) => Number(this.lanes[a][0]?.turn === LEFT) - Number(this.lanes[b][0]?.turn === LEFT),
      );
    }
    for (const arm of order) {
      const car = this.lanes[arm][0];
      if (!car) continue;
      const ok = this.layout === 'ring' ? this.mayEnterRing(car) : this.mayEnterBox(car);
      if (!ok) continue;
      car.committed = true;
      // Not into the back of a slow car beyond the junction: if going now would mean
      // braking harder than a driver is assumed to, the car keeps slowing for the line.
      if (this.rule !== 'free' && car.v - this.speedCap(car) > BRAKE * DT) {
        car.committed = false;
        continue;
      }
      this.lanes[arm].shift();
      this.inside.push(car);
      this.lastEntry[arm] = this.time;
      if (this.rule !== 'free') {
        for (const zone of car.route.zones) this.holds[zone.q * 4 + arm]++;
      }
    }
  }

  // Movement

  /** The fastest the car may go this step, before its own acceleration is considered. */
  private speedCap(car: Car): number {
    const { params } = this;
    const route = car.route;
    let v = V0;
    for (const limit of route.limits) {
      if (car.x >= limit.to) continue;
      if (car.x >= limit.from) v = Math.min(v, limit.v);
      else v = Math.min(v, Math.sqrt(limit.v * limit.v + 2 * EASE * (limit.from - car.x)));
    }
    if (!car.committed) v = Math.min(v, stopSpeed(-car.x));
    if (params.pedestrians && this.rule !== 'free') {
      const before = -ZEBRA_TO - 0.5;
      if (car.x <= before) {
        // Keeping the zebra clear is a courtesy, dropped when it would take an emergency stop.
        const courtesy = !this.roomPastZebra(car) && canStopIn(car, before - car.x);
        if (this.zebraBlocked(car.arm) || courtesy) v = Math.min(v, stopSpeed(before - car.x));
      }
      const after = route.inside + ZEBRA_STOP;
      if (car.committed && car.x <= after && this.zebraBlocked(car.exit)) {
        v = Math.min(v, stopSpeed(after - car.x));
      }
    }
    if (this.rule === 'free') return v;

    const a = car.ahead;
    if (a && !a.done && (a.exit === car.exit || a.x - CAR_LENGTH < a.route.inside)) {
      v = Math.min(v, safeSpeed(a.v, a.x - CAR_LENGTH - car.x - STAND_GAP, params.reaction));
    }
    if (!car.committed) return v;

    const d = car.x - route.inside;
    const ring = this.layout === 'ring' && car.x < RING_LINK + route.ringLength;
    const front = ring ? this.ringFront(car) : 0;
    const remaining = RING_LINK + route.ringLength - car.x;
    const toEntry = RING_LINK - car.x;
    for (const other of this.inside) {
      if (other === car) continue;
      // On the circle the car ahead is found along the circle; the exit lane takes over
      // once that car has turned off it.
      const offRing = other.x >= RING_LINK + other.route.ringLength;
      if (other.exit === car.exit && (this.layout === 'cross' || offRing)) {
        const od = other.x - other.route.inside;
        if (od > d) {
          v = Math.min(v, safeSpeed(other.v, od - CAR_LENGTH - d - STAND_GAP, params.reaction));
        }
      }
      if (ring && this.onRing(other)) {
        const gap = ringWrap(this.ringRear(other) - front);
        if (gap >= remaining) continue;
        // Before the corner, a car still upstream of this entry is not the one to follow.
        if (toEntry > 0 && ringWrap(this.ringFront(other) - front) < toEntry) continue;
        v = Math.min(v, safeSpeed(other.v, gap - STAND_GAP, params.reaction));
      }
    }
    return v;
  }

  private move(): void {
    const t = this.time;
    const everyone: Car[] = [];
    for (const lane of this.lanes) for (const car of lane) everyone.push(car);
    for (const car of this.inside) everyone.push(car);
    const speeds = everyone.map((car) => {
      // Most of a long queue is standing bumper to bumper behind a standing car, and
      // has nothing to work out.
      const a = car.ahead;
      if (car.halted && !car.committed && a && a.v === 0 && !a.done) {
        if (a.x - CAR_LENGTH - car.x - STAND_GAP < 0.75) {
          car.goAt = -1;
          return 0;
        }
      }
      const cap = this.speedCap(car);
      const target = Math.min(cap, car.v + this.params.accel * DT);
      if (car.halted) {
        if (cap <= 0.5) {
          car.goAt = -1;
          return 0;
        }
        // A standing driver takes a moment to notice that the way is clear.
        if (car.goAt < 0) car.goAt = t + this.params.reaction;
        if (t + DT < car.goAt) return 0;
        return Math.min(target, this.params.accel * DT);
      }
      return target < 0.2 ? 0 : target;
    });
    for (let i = 0; i < everyone.length; i++) {
      const car = everyone[i];
      const v = speeds[i];
      this.audit.hardestBrake = Math.max(this.audit.hardestBrake, (car.v - v) / DT);
      car.v = v;
      car.x += v * DT;
      if (v === 0) {
        if (!car.halted) {
          car.halted = true;
          car.goAt = -1;
          if (car.rolling) {
            car.rolling = false;
            car.stops++;
          }
        }
        if (!car.committed && car.stoodAt < 0 && car.x > -1) car.stoodAt = t;
      } else {
        car.halted = false;
        if (v > 2) car.rolling = true;
      }
      if (car.committed) {
        const zones = car.route.zones;
        while (car.released < zones.length && car.x - CAR_LENGTH >= zones[car.released].to) {
          if (this.rule !== 'free') this.holds[zones[car.released].q * 4 + car.arm]--;
          car.released++;
        }
        if (car.x >= car.route.end) {
          car.done = true;
          car.exited = t + DT;
          this.finished++;
        }
      }
    }
    for (let i = this.inside.length - 1; i >= 0; i--) {
      if (this.inside[i].done) this.inside.splice(i, 1);
    }
  }

  // Checks used by the tests

  private check(): void {
    if (this.layout === 'cross') {
      const owner = [-1, -1, -1, -1];
      for (const car of this.inside) {
        for (const zone of car.route.zones) {
          if (car.x > zone.from && car.x - CAR_LENGTH < zone.to) {
            if (owner[zone.q] >= 0 && owner[zone.q] !== car.arm) this.audit.shared++;
            owner[zone.q] = car.arm;
          }
        }
      }
    } else {
      const spans: Array<[number, number]> = [];
      for (const car of this.inside) {
        const end = RING_LINK + car.route.ringLength;
        const from = Math.max(car.x - CAR_LENGTH, RING_LINK);
        const to = Math.min(car.x, end);
        if (to > from) spans.push([car.route.ringAt + from - RING_LINK, to - from]);
      }
      for (let i = 0; i < spans.length; i++) {
        for (let j = 0; j < spans.length; j++) {
          if (i !== j && ringWrap(spans[j][0] - spans[i][0]) < spans[i][1] - 1e-6) {
            this.audit.overlaps++;
          }
        }
      }
    }
    for (const lane of this.lanes) {
      for (let i = 1; i < lane.length; i++) {
        if (lane[i - 1].x - CAR_LENGTH < lane[i].x - 1e-6) this.audit.overlaps++;
      }
      const head = lane[0];
      const a = head?.ahead;
      if (head && a && !a.done && a.x - CAR_LENGTH < Math.min(a.route.inside, 0)) {
        if (a.x - CAR_LENGTH < head.x - 1e-6) this.audit.overlaps++;
      }
    }
    for (const car of this.inside) {
      const d = car.x - car.route.inside;
      if (d - CAR_LENGTH < 0) continue;
      for (const other of this.inside) {
        if (other === car || other.exit !== car.exit) continue;
        const od = other.x - other.route.inside;
        if (od <= d && od > d - CAR_LENGTH + 1e-6 && od - CAR_LENGTH >= 0) this.audit.overlaps++;
      }
    }
  }
}

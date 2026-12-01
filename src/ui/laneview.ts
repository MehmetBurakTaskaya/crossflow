import {
  CAR_LENGTH,
  LANE_WIDTH,
  RING_LINE,
  RING_OFFSET,
  RING_RADIUS,
  WALK_TIME,
  ZEBRA_FROM,
  ZEBRA_TO,
  delayOf,
  drawPose,
  freeTimes,
  type Car,
  type Control,
  type Junction,
  type Summary,
} from '../sim';
import { int, seconds } from './format';
import { CONTROLS, CONTROL_NAME } from './state';
import { fitCanvas, mix, withAlpha, type Palette } from './theme';

/** Metres from the centre of the junction to the edge of the picture. */
const REACH = 42;
const ARM_NAMES = ['north', 'east', 'south', 'west'];
const AXIS = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

export interface LaneCallbacks {
  onControl: (lane: number, control: Control) => void;
  onPick: (lane: number, car: number) => void;
}

export class LaneView {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly select: HTMLSelectElement;
  private readonly values: Record<string, HTMLElement> = {};
  private readonly note: HTMLElement;
  private readonly swatch: HTMLElement;
  private size = 0;
  private sim: Junction | null = null;

  constructor(index: number, callbacks: LaneCallbacks) {
    this.root = document.createElement('article');
    this.root.className = 'lane';
    this.root.innerHTML = `
      <header class="lane-head">
        <span class="lane-swatch" aria-hidden="true"></span>
        <label class="visually-hidden" for="lane-control-${index}">Junction ${index + 1}</label>
        <select id="lane-control-${index}" class="lane-control"></select>
      </header>
      <canvas role="img"></canvas>
      <dl class="lane-stats">
        <div><dt>Mean delay</dt><dd data-key="mean"></dd></div>
        <div><dt>95th percentile</dt><dd data-key="p95"></dd></div>
        <div><dt>Through</dt><dd data-key="through"></dd></div>
        <div><dt>Stops per car</dt><dd data-key="stops"></dd></div>
      </dl>
      <p class="lane-note"></p>`;
    this.canvas = this.root.querySelector('canvas')!;
    this.select = this.root.querySelector('select')!;
    this.note = this.root.querySelector('.lane-note')!;
    this.swatch = this.root.querySelector('.lane-swatch')!;
    for (const control of CONTROLS) {
      const option = document.createElement('option');
      option.value = control;
      option.textContent = CONTROL_NAME[control];
      this.select.append(option);
    }
    this.root.querySelectorAll<HTMLElement>('dd').forEach((dd) => {
      this.values[dd.dataset.key!] = dd;
    });
    this.select.addEventListener('change', () => {
      callbacks.onControl(index, this.select.value as Control);
    });
    this.canvas.addEventListener('click', (event) => {
      const car = this.carAt(event);
      if (car) callbacks.onPick(index, car.id);
    });
  }

  setControl(control: Control): void {
    this.select.value = control;
    this.root.dataset.control = control;
  }

  private carAt(event: MouseEvent): Car | null {
    if (!this.sim || this.size === 0) return null;
    const box = this.canvas.getBoundingClientRect();
    const scale = this.size / (2 * REACH);
    const wx = (event.clientX - box.left) / scale - REACH;
    const wy = REACH - (event.clientY - box.top) / scale;
    let best: Car | null = null;
    let bestDistance = 6;
    const consider = (car: Car) => {
      const pose = drawPose(car.route, car.x - CAR_LENGTH / 2);
      const d = Math.hypot(pose.x - wx, pose.y - wy);
      if (d < bestDistance) {
        bestDistance = d;
        best = car;
      }
    };
    this.sim.lanes.forEach((lane) => lane.forEach(consider));
    this.sim.inside.forEach(consider);
    return best;
  }

  showStats(summary: Summary, done: boolean): void {
    const none = summary.cars === 0;
    this.values.mean.textContent = none ? '–' : seconds(summary.meanDelay);
    this.values.p95.textContent = none ? '–' : seconds(summary.p95Delay);
    this.values.through.textContent = `${int(summary.throughput)}/h`;
    this.values.stops.textContent = none ? '–' : summary.stopsPerCar.toFixed(2);
    const queued = summary.queues.reduce((n, q) => n + q, 0);
    if (done && summary.waiting > 0) {
      this.note.textContent = `${int(summary.waiting)} cars never got through. Their delay counts up to the end of the run.`;
    } else if (summary.waiting > 0) {
      this.note.textContent = `${int(summary.through)} through, ${int(queued)} queueing.`;
    } else {
      this.note.textContent = `All ${int(summary.through)} cars are through.`;
    }
  }

  draw(sim: Junction, palette: Palette, follow: number): void {
    this.sim = sim;
    const width = Math.floor(this.canvas.clientWidth);
    if (width === 0) return;
    this.size = width;
    const ctx = fitCanvas(this.canvas, width, width);
    const scale = width / (2 * REACH);
    this.swatch.style.background = palette.control[sim.rule as Control];

    ctx.fillStyle = palette.verge;
    ctx.fillRect(0, 0, width, width);
    ctx.save();
    ctx.translate(width / 2, width / 2);
    ctx.scale(scale, -scale);
    if (sim.layout === 'ring') this.drawRing(ctx, sim, palette);
    else this.drawCross(ctx, sim, palette);
    if (sim.params.pedestrians) this.drawWalkers(ctx, sim, palette);
    this.drawCars(ctx, sim, palette, follow);
    ctx.restore();
    this.drawQueues(ctx, sim, palette, width, scale);

    const queues = [0, 1, 2, 3].map((arm) => `${sim.queue(arm)} ${ARM_NAMES[arm]}`).join(', ');
    this.canvas.setAttribute(
      'aria-label',
      `${CONTROL_NAME[sim.rule as Control]} seen from above. Cars queueing: ${queues}.`,
    );
  }

  /** Runs a drawing with the arm pointing up the y axis, the junction at the origin. */
  private perArm(ctx: CanvasRenderingContext2D, f: (arm: number) => void): void {
    for (let arm = 0; arm < 4; arm++) {
      ctx.save();
      ctx.rotate((-arm * Math.PI) / 2);
      f(arm);
      ctx.restore();
    }
  }

  private dashes(ctx: CanvasRenderingContext2D, from: number, palette: Palette): void {
    ctx.strokeStyle = withAlpha(palette.mark, 0.75);
    ctx.lineWidth = 0.22;
    ctx.setLineDash([3, 4.5]);
    ctx.beginPath();
    ctx.moveTo(0, from);
    ctx.lineTo(0, REACH + 4);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private zebra(ctx: CanvasRenderingContext2D, line: number, half: number, palette: Palette) {
    ctx.fillStyle = withAlpha(palette.mark, 0.9);
    for (let x = -half + 0.35; x < half - 0.3; x += 1.1) {
      ctx.fillRect(x, line + ZEBRA_FROM, 0.55, ZEBRA_TO - ZEBRA_FROM);
    }
  }

  private drawCross(ctx: CanvasRenderingContext2D, sim: Junction, palette: Palette): void {
    const w = LANE_WIDTH;
    ctx.fillStyle = palette.road;
    ctx.fillRect(-w, -REACH - 4, 2 * w, 2 * REACH + 8);
    ctx.fillRect(-REACH - 4, -w, 2 * REACH + 8, 2 * w);
    this.perArm(ctx, (arm) => {
      this.dashes(ctx, w + 1, palette);
      // The approach lane of this arm is on the left of the picture when the arm points up.
      const stop = sim.rule !== 'priority' || arm % 2 === 0;
      ctx.fillStyle = palette.mark;
      if (stop) ctx.fillRect(-w, w, w, 0.45);
      if (sim.params.pedestrians) this.zebra(ctx, w, w, palette);
      const post = { x: -w - 1.9, y: w + 1.6 };
      if (sim.signalled) {
        const light = sim.light(arm);
        ctx.fillStyle = palette.ink;
        ctx.beginPath();
        ctx.arc(post.x, post.y, 1.55, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle =
          light === 'green' ? palette.green : light === 'amber' ? palette.amber : palette.red;
        ctx.beginPath();
        ctx.arc(post.x, post.y, 1.05, 0, 2 * Math.PI);
        ctx.fill();
      } else if (sim.rule === 'allway') {
        this.octagon(ctx, post.x, post.y, 1.5, palette);
      } else if (arm % 2 === 0) {
        this.triangle(ctx, post.x, post.y, 1.6, palette);
      }
    });
  }

  private octagon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, p: Palette) {
    ctx.fillStyle = p.red;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
  }

  private triangle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, p: Palette) {
    ctx.fillStyle = p.surface;
    ctx.strokeStyle = p.red;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    // Point towards the driver, who is coming down the arm.
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y + 0.7 * r);
    ctx.lineTo(x - r, y + 0.7 * r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private drawRing(ctx: CanvasRenderingContext2D, sim: Junction, palette: Palette): void {
    const half = RING_OFFSET + LANE_WIDTH / 2;
    const outer = RING_RADIUS + LANE_WIDTH / 2 + 0.4;
    const inner = RING_RADIUS - LANE_WIDTH / 2 - 0.4;
    ctx.fillStyle = palette.road;
    ctx.fillRect(-half, -REACH - 4, 2 * half, 2 * REACH + 8);
    ctx.fillRect(-REACH - 4, -half, 2 * REACH + 8, 2 * half);
    ctx.beginPath();
    ctx.arc(0, 0, outer, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = palette.island;
    ctx.beginPath();
    ctx.arc(0, 0, inner, 0, 2 * Math.PI);
    ctx.fill();
    this.perArm(ctx, () => {
      // Splitter island between the way in and the way out.
      ctx.fillStyle = palette.island;
      ctx.beginPath();
      ctx.moveTo(0, outer + 0.6);
      ctx.lineTo(0.9, outer + 9);
      ctx.lineTo(0.9, REACH + 4);
      ctx.lineTo(-0.9, REACH + 4);
      ctx.lineTo(-0.9, outer + 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = palette.mark;
      ctx.lineWidth = 0.4;
      ctx.setLineDash([0.9, 0.7]);
      ctx.beginPath();
      ctx.moveTo(-half, RING_LINE + 0.2);
      ctx.lineTo(-1, RING_LINE + 0.2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (sim.params.pedestrians) this.zebra(ctx, RING_LINE, half, palette);
      this.triangle(ctx, -half - 1.9, RING_LINE + 1.6, 1.6, palette);
    });
  }

  private drawWalkers(ctx: CanvasRenderingContext2D, sim: Junction, palette: Palette): void {
    const line = sim.layout === 'ring' ? RING_LINE : LANE_WIDTH;
    const half = sim.layout === 'ring' ? RING_OFFSET + LANE_WIDTH / 2 : LANE_WIDTH;
    const y = line + (ZEBRA_FROM + ZEBRA_TO) / 2;
    this.perArm(ctx, (arm) => {
      const crossing = sim.crossings[arm];
      ctx.fillStyle = palette.walker;
      const dot = (x: number, dy: number) => {
        ctx.beginPath();
        ctx.arc(x, y + dy, 0.75, 0, 2 * Math.PI);
        ctx.fill();
      };
      for (let i = 0; i < Math.min(crossing.waiting, 4); i++) dot(-half - 1.4 - i * 1.7, 0);
      if (crossing.walking > 0 && crossing.until > sim.time) {
        const t = Math.min(1, (sim.time - crossing.from) / (WALK_TIME - 0.5));
        const x = -half - 0.8 + t * (2 * half + 1.6);
        for (let i = 0; i < Math.min(crossing.walking, 4); i++) {
          dot(x - (i % 2) * 1.1, (i - 1) * 0.9);
        }
      }
    });
  }

  private drawCars(
    ctx: CanvasRenderingContext2D,
    sim: Junction,
    palette: Palette,
    follow: number,
  ): void {
    const free = freeTimes(sim.params);
    const paint = (car: Car) => {
      const pose = drawPose(car.route, car.x - CAR_LENGTH / 2);
      if (Math.abs(pose.x) > REACH + 6 || Math.abs(pose.y) > REACH + 6) return;
      const delay = delayOf(car, free, sim.time);
      // Pale while on time, amber by half a minute late, red by a minute and a half.
      const colour =
        delay < 30
          ? mix(palette.car, palette.warm, delay / 30)
          : mix(palette.warm, palette.hot, Math.min(1, (delay - 30) / 60));
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.heading);
      if (car.id === follow) {
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(0, 0, 5.2, 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.roundRect(-CAR_LENGTH / 2, -0.95, CAR_LENGTH, 1.9, 0.55);
      ctx.fill();
      // A darker windscreen end shows which way the car is facing.
      ctx.fillStyle = withAlpha(palette.road, 0.55);
      ctx.fillRect(CAR_LENGTH / 2 - 1.7, -0.7, 0.8, 1.4);
      ctx.restore();
    };
    sim.lanes.forEach((lane) => lane.forEach(paint));
    sim.inside.forEach(paint);
  }

  private drawQueues(
    ctx: CanvasRenderingContext2D,
    sim: Junction,
    palette: Palette,
    width: number,
    scale: number,
  ): void {
    ctx.font = `600 12px ${palette.fontSans}`;
    ctx.textBaseline = 'middle';
    const offset = (sim.layout === 'ring' ? RING_OFFSET + LANE_WIDTH / 2 : LANE_WIDTH) + 2.2;
    for (let arm = 0; arm < 4; arm++) {
      const n = sim.queue(arm);
      const [ux, uy] = AXIS[arm];
      // Beside the approach lane, near the edge of the picture.
      const wx = ux * (REACH - 9) - uy * offset * (arm % 2 === 0 ? 1 : -1);
      const wy = uy * (REACH - 9) + ux * offset * (arm % 2 === 0 ? -1 : 1);
      const px = width / 2 + wx * scale;
      const py = width / 2 - wy * scale;
      const text = `${ARM_NAMES[arm][0].toUpperCase()} ${n}`;
      const w = ctx.measureText(text).width + 10;
      // North and south labels sit beside a vertical road, east and west above or below.
      const left = arm === 0 ? px - w : arm === 2 ? px : px - w / 2;
      const top = arm === 1 ? py - 20 : arm === 3 ? py : py - 10;
      ctx.fillStyle = withAlpha(palette.surface, 0.88);
      ctx.beginPath();
      ctx.roundRect(left, top, w, 20, 5);
      ctx.fill();
      ctx.fillStyle = n > 0 ? palette.ink : palette.muted;
      ctx.textAlign = 'center';
      ctx.fillText(text, left + w / 2, top + 10.5);
    }
  }
}

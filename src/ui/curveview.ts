import {
  crossovers,
  winners,
  type Control,
  type Crossover,
  type SweepKind,
  type SweepPoint,
} from '../sim';
import { capital, int, list, percent } from './format';
import { CONTROL_NOUN } from './state';
import { fitCanvas, withAlpha, type Palette } from './theme';

/** Delays above this run off the top of the chart: by then the junction has stopped coping. */
const CEILING = 90;
const SERVED = 0.95;

export class CurveView {
  private xs: number[] = [];
  private controls: Control[] = [];
  private points: Array<Array<SweepPoint | undefined>> = [];
  private current = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly summary: HTMLElement,
    private readonly kind: SweepKind,
  ) {}

  reset(xs: number[], controls: Control[], current: number): void {
    this.xs = xs;
    this.controls = controls;
    this.current = current;
    this.points = controls.map(() => new Array<SweepPoint | undefined>(xs.length).fill(undefined));
    this.summary.textContent = '';
  }

  add(step: number, lane: number, point: SweepPoint): void {
    this.points[lane][step] = point;
  }

  private label(x: number): string {
    return this.kind === 'demand' ? int(x) : percent(x);
  }

  /** A crossover is read off between two steps, so it is given to the nearest ten. */
  private about(x: number): string {
    return this.kind === 'demand' ? int(Math.round(x / 10) * 10) : percent(x);
  }

  private delays(): Array<Array<number | undefined>> {
    return this.points.map((lane) => lane.map((p) => p?.meanDelay));
  }

  private swaps(): Crossover[] {
    // Lanes showing the same control lie on top of each other and never really cross.
    return crossovers(this.xs, this.delays(), CEILING).filter(
      (c) => this.controls[c.from] !== this.controls[c.to],
    );
  }

  draw(palette: Palette): void {
    const width = Math.floor(this.canvas.clientWidth);
    if (width === 0 || this.xs.length === 0) return;
    const height = width < 520 ? 280 : 340;
    const ctx = fitCanvas(this.canvas, width, height);
    const m = { left: 46, right: 14, top: 26, bottom: 58 };
    const plotW = width - m.left - m.right;
    const plotH = height - m.top - m.bottom;
    const x0 = this.xs[0];
    const x1 = this.xs[this.xs.length - 1];
    const px = (x: number) => m.left + ((x - x0) / (x1 - x0)) * plotW;
    const py = (y: number) => m.top + plotH - (Math.min(y, CEILING) / CEILING) * plotH;

    ctx.clearRect(0, 0, width, height);
    ctx.font = `12px ${palette.fontSans}`;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (let y = 0; y <= CEILING; y += 15) {
      ctx.strokeStyle = y === 0 ? palette.muted : palette.line;
      ctx.beginPath();
      ctx.moveTo(m.left, Math.round(py(y)) + 0.5);
      ctx.lineTo(width - m.right, Math.round(py(y)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'right';
      ctx.fillText(y === CEILING ? `${y} s+` : `${y} s`, m.left - 8, py(y));
    }
    ctx.textAlign = 'center';
    const every = Math.ceil(this.xs.length / (width < 520 ? 5 : 10));
    this.xs.forEach((x, i) => {
      if (i % every !== 0) return;
      ctx.fillStyle = palette.muted;
      ctx.fillText(this.label(x), px(x), height - m.bottom + 30);
    });
    ctx.fillText(
      this.kind === 'demand'
        ? 'cars per hour arriving, all four arms together'
        : 'share of the cars that arrive on the main road',
      m.left + plotW / 2,
      height - 10,
    );

    // The strip under the plot shows which control is ahead at each step.
    const best = winners(this.delays());
    const half = plotW / (this.xs.length - 1) / 2;
    best.forEach((k, i) => {
      if (k < 0) return;
      const from = Math.max(m.left, px(this.xs[i]) - half);
      const to = Math.min(width - m.right, px(this.xs[i]) + half);
      ctx.fillStyle = palette.control[this.controls[k]];
      ctx.fillRect(from, height - m.bottom + 8, to - from, 7);
    });

    if (this.current >= x0 && this.current <= x1) {
      const x = Math.round(px(this.current)) + 0.5;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, m.top - 6);
      ctx.lineTo(x, height - m.bottom + 15);
      ctx.stroke();
      ctx.fillStyle = palette.accent;
      ctx.font = `600 12px ${palette.fontSans}`;
      ctx.textAlign = x > width - 70 ? 'right' : x < m.left + 40 ? 'left' : 'center';
      ctx.fillText('set above', x, m.top - 14);
      ctx.font = `12px ${palette.fontSans}`;
    }

    this.points.forEach((lane, k) => {
      const colour = palette.control[this.controls[k]];
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2.25;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let pen = false;
      lane.forEach((p, i) => {
        if (!p) {
          pen = false;
          return;
        }
        if (pen) ctx.lineTo(px(this.xs[i]), py(p.meanDelay));
        else ctx.moveTo(px(this.xs[i]), py(p.meanDelay));
        pen = true;
      });
      ctx.stroke();
      lane.forEach((p, i) => {
        if (!p || p.meanDelay > CEILING) return;
        ctx.beginPath();
        ctx.arc(px(this.xs[i]), py(p.meanDelay), 3.2, 0, 2 * Math.PI);
        // Hollow where more than one car in twenty was still queueing when the rush ended.
        ctx.fillStyle = p.served < SERVED ? palette.paper : colour;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    });

    for (const swap of this.swaps()) {
      const x = px(swap.x);
      const y = py(swap.y);
      ctx.strokeStyle = withAlpha(palette.ink, 0.55);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, y + 7);
      ctx.lineTo(Math.round(x) + 0.5, height - m.bottom + 4);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = palette.paper;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = swap.lead ? 2.25 : 1.25;
      ctx.beginPath();
      ctx.moveTo(x, y - 6.5);
      ctx.lineTo(x + 6.5, y);
      ctx.lineTo(x, y + 6.5);
      ctx.lineTo(x - 6.5, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = palette.ink;
      ctx.font = `600 11px ${palette.fontSans}`;
      ctx.textAlign = x > width - 40 ? 'right' : 'center';
      ctx.fillText(this.about(swap.x), x, y - 15);
      ctx.font = `12px ${palette.fontSans}`;
    }
  }

  /** The chart in words, once every point is in. */
  describe(): void {
    const best = winners(this.delays());
    if (best.includes(-1)) return;
    const name = (k: number) => CONTROL_NOUN[this.controls[k]];
    const unit = this.kind === 'demand' ? ' cars an hour' : ' of the traffic on the main road';
    const swaps = this.swaps();
    const lead = swaps.filter((s) => s.lead);
    const parts: string[] = [];
    const first = this.label(this.xs[0]);
    const last = this.label(this.xs[this.xs.length - 1]);

    if (lead.length === 0) {
      parts.push(
        `${capital(name(best[0]))} has the lowest mean delay at every step from ${first} to ${last}${unit}: no crossover for first place.`,
      );
    } else {
      const legs = [`${name(best[0])} up to about ${this.about(lead[0].x)}`];
      lead.forEach((s, i) => {
        const next = lead[i + 1];
        legs.push(
          next ? `${name(s.to)} up to about ${this.about(next.x)}` : `${name(s.to)} beyond`,
        );
      });
      parts.push(`Lowest mean delay: ${list(legs)} (in${unit}).`);
    }
    const behind = swaps.filter((s) => !s.lead);
    if (behind.length > 0) {
      const lines = behind.map(
        (s) => `${name(s.from)} falls behind ${name(s.to)} at about ${this.about(s.x)}`,
      );
      parts.push(`Behind the leader, ${list(lines)}.`);
    }
    const gaveUp = this.controls
      .map((_, k) => {
        const i = this.points[k].findIndex((p) => p !== undefined && p.served < SERVED);
        return i < 0 ? null : `${name(k)} from ${this.label(this.xs[i])}`;
      })
      .filter((x): x is string => x !== null);
    if (gaveUp.length > 0) {
      parts.push(
        `Hollow points are where more than one car in twenty was still queueing a minute after the rush: ${list([...new Set(gaveUp)])}. There the delay depends on how long the rush lasts, and the curve only says "too much".`,
      );
    }
    this.summary.textContent = parts.join(' ');
  }
}

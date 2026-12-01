import { delayOf, freeTimes, type Car, type Control, type Junction } from '../sim';
import { seconds } from './format';
import { CONTROL_NAME } from './state';
import { fitCanvas, type Palette } from './theme';

const TURN_NAME = ['turning left', 'going straight on', 'turning right'];
const ARM_NAME = ['north', 'east', 'south', 'west'];

interface Trace {
  t: number[];
  x: number[];
}

/** The same driver in all three junctions: a few numbers and a time-distance diagram. */
export class FollowView {
  private traces: Trace[] = [];
  private car = -1;

  constructor(
    private readonly root: HTMLElement,
    private readonly title: HTMLElement,
    private readonly rows: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
  ) {}

  start(car: number): void {
    this.car = car;
    this.traces = [0, 1, 2].map(() => ({ t: [], x: [] }));
    this.root.hidden = car < 0;
  }

  /** Called after every simulation step. */
  record(sims: Junction[]): void {
    if (this.car < 0) return;
    sims.forEach((sim, k) => {
      const car = sim.cars[this.car];
      if (!car) return;
      const trace = this.traces[k];
      if (car.done && trace.x.length > 0 && trace.x[trace.x.length - 1] >= car.route.end) return;
      trace.t.push(sim.time - car.arrived);
      // Measured from the stop line, so the three junctions line up where the waiting happens.
      trace.x.push(car.done ? car.route.end : car.x);
    });
  }

  private status(car: Car | undefined): string {
    if (!car) return 'not on the road yet';
    if (car.done) return `through after ${seconds(car.exited - car.arrived)}`;
    if (!car.committed) return car.v < 2 ? 'queueing' : 'on the approach';
    return car.x < car.route.inside ? 'in the junction' : 'driving away';
  }

  render(sims: Junction[], palette: Palette): void {
    if (this.car < 0) return;
    const any = sims.map((s) => s.cars[this.car]).find((c) => c !== undefined);
    this.title.textContent = any
      ? `Car ${this.car}, from the ${ARM_NAME[any.arm]}, ${TURN_NAME[any.turn]}`
      : `Car ${this.car}, still on its way to the junction`;
    this.rows.replaceChildren(
      ...sims.map((sim) => {
        const car = sim.cars[this.car];
        const row = document.createElement('tr');
        const delay = car ? seconds(delayOf(car, freeTimes(sim.params), sim.time)) : '–';
        const cells = [
          CONTROL_NAME[sim.rule as Control],
          this.status(car),
          car ? `${delay}${car.done ? '' : ' so far'}` : '–',
          car ? String(car.stops) : '–',
        ];
        cells.forEach((text, i) => {
          const cell = document.createElement(i === 0 ? 'th' : 'td');
          if (i === 0) {
            cell.scope = 'row';
            const dot = document.createElement('span');
            dot.className = 'dot';
            dot.style.background = palette.control[sim.rule as Control];
            cell.append(dot);
          }
          cell.append(text);
          row.append(cell);
        });
        return row;
      }),
    );
    this.drawChart(sims, palette);
  }

  private drawChart(sims: Junction[], palette: Palette): void {
    const width = Math.floor(this.canvas.clientWidth);
    if (width === 0) return;
    const height = 190;
    const ctx = fitCanvas(this.canvas, width, height);
    ctx.clearRect(0, 0, width, height);
    const m = { left: 54, right: 12, top: 10, bottom: 30 };
    const tMax = Math.max(40, ...this.traces.map((tr) => tr.t[tr.t.length - 1] ?? 0));
    const xMin = -200;
    const xMax = 120;
    const px = (t: number) => m.left + (t / tMax) * (width - m.left - m.right);
    const py = (x: number) =>
      m.top +
      (1 - (Math.max(xMin, Math.min(xMax, x)) - xMin) / (xMax - xMin)) *
        (height - m.top - m.bottom);

    ctx.font = `12px ${palette.fontSans}`;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (const [x, text] of [
      [-200, '−200 m'],
      [-100, '−100 m'],
      [0, 'line'],
      [100, '+100 m'],
    ] as Array<[number, string]>) {
      ctx.strokeStyle = x === 0 ? palette.muted : palette.line;
      ctx.beginPath();
      ctx.moveTo(m.left, Math.round(py(x)) + 0.5);
      ctx.lineTo(width - m.right, Math.round(py(x)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'right';
      ctx.fillText(text, m.left - 6, py(x));
    }
    ctx.textAlign = 'center';
    const tick = tMax > 240 ? 60 : tMax > 90 ? 30 : 10;
    for (let t = 0; t <= tMax; t += tick) {
      ctx.fillStyle = palette.muted;
      ctx.fillText(`${t} s`, px(t), height - 12);
    }
    this.traces.forEach((trace, k) => {
      if (trace.t.length < 2) return;
      ctx.strokeStyle = palette.control[sims[k].rule as Control];
      ctx.lineWidth = 2.25;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      // Thinned out: a long wait is thousands of identical points.
      const stride = Math.max(1, Math.floor(trace.t.length / 600));
      for (let i = 0; i < trace.t.length; i += stride) {
        if (i === 0) ctx.moveTo(px(trace.t[i]), py(trace.x[i]));
        else ctx.lineTo(px(trace.t[i]), py(trace.x[i]));
      }
      const last = trace.t.length - 1;
      ctx.lineTo(px(trace.t[last]), py(trace.x[last]));
      ctx.stroke();
    });
  }
}

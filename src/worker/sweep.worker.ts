import {
  sweepPoint,
  withMainShare,
  withTotal,
  type Control,
  type Params,
  type SweepKind,
  type SweepPoint,
} from '../sim';

export interface SweepJob {
  id: number;
  kind: SweepKind;
  params: Params;
  controls: Control[];
  steps: number[];
  repeats: number;
}

export interface SweepProgress {
  id: number;
  kind: SweepKind;
  step: number;
  lane: number;
  point: SweepPoint;
  finished: boolean;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<SweepJob>) => void) | null;
  postMessage(message: SweepProgress): void;
};

scope.onmessage = (event) => {
  const { id, kind, params, controls, steps, repeats } = event.data;
  // Two lanes with the same control share one set of runs.
  const done = new Map<string, SweepPoint>();
  steps.forEach((x, step) => {
    const at = kind === 'demand' ? withTotal(params, x) : withMainShare(params, x);
    controls.forEach((control, lane) => {
      const key = `${control}:${step}`;
      let point = done.get(key);
      if (!point) {
        point = sweepPoint(control, at, repeats);
        done.set(key, point);
      }
      const finished = step === steps.length - 1 && lane === controls.length - 1;
      scope.postMessage({ id, kind, step, lane, point, finished });
    });
  });
};

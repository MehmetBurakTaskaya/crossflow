import { greenTimes, totalDemand } from '../sim';
import { int, percent } from './format';
import { DURATIONS, LIMITS, type AppState } from './state';

interface FieldBase {
  id: string;
  label: string;
  hint?: (state: AppState) => string;
}

interface RangeField extends FieldBase {
  type: 'range';
  min: number;
  max: number;
  step: number;
  get: (state: AppState) => number;
  set: (state: AppState, value: number) => void;
  format: (value: number) => string;
}

interface ToggleField extends FieldBase {
  type: 'toggle';
  get: (state: AppState) => boolean;
  set: (state: AppState, value: boolean) => void;
}

interface SelectField extends FieldBase {
  type: 'select';
  options: Array<[value: string, label: string]>;
  get: (state: AppState) => string;
  set: (state: AppState, value: string) => void;
}

type Field = RangeField | ToggleField | SelectField;

interface Group {
  legend: string;
  note?: (state: AppState) => string;
  fields: Field[];
}

const rate = (arm: number, label: string): RangeField => ({
  type: 'range',
  id: `rate-${arm}`,
  label,
  min: LIMITS.rate[0],
  max: LIMITS.rate[1],
  step: 20,
  get: (s) => s.params.rates[arm],
  set: (s, v) => (s.params.rates[arm] = v),
  format: (v) => `${int(v)}/h`,
});

const GROUPS: Group[] = [
  {
    legend: 'Cars arriving',
    note: (s) => `${int(totalDemand(s.params))} cars an hour in all`,
    fields: [
      rate(0, 'From the north (side street)'),
      rate(2, 'From the south (side street)'),
      rate(1, 'From the east (main road)'),
      rate(3, 'From the west (main road)'),
    ],
  },
  {
    legend: 'Turns',
    note: (s) => `${percent(1 - s.params.left - s.params.right)} go straight on`,
    fields: [
      {
        type: 'range',
        id: 'left',
        label: 'Turning left',
        min: LIMITS.turn[0],
        max: LIMITS.turn[1],
        step: 0.05,
        get: (s) => s.params.left,
        set: (s, v) => (s.params.left = v),
        format: percent,
      },
      {
        type: 'range',
        id: 'right',
        label: 'Turning right',
        min: LIMITS.turn[0],
        max: LIMITS.turn[1],
        step: 0.05,
        get: (s) => s.params.right,
        set: (s, v) => (s.params.right = v),
        format: percent,
      },
    ],
  },
  {
    legend: 'Lights',
    note: (s) => {
      const [main, side] = greenTimes(s.params);
      return `Green ${main.toFixed(0)} s for the main road, ${side.toFixed(0)} s for the side street; 10 s of every cycle is amber and all-red`;
    },
    fields: [
      {
        type: 'range',
        id: 'cycle',
        label: 'Cycle length',
        min: LIMITS.cycle[0],
        max: LIMITS.cycle[1],
        step: 5,
        get: (s) => s.params.cycle,
        set: (s, v) => (s.params.cycle = v),
        format: (v) => `${v} s`,
      },
      {
        type: 'range',
        id: 'split',
        label: 'Main road’s share of the green',
        min: LIMITS.split[0],
        max: LIMITS.split[1],
        step: 0.05,
        get: (s) => s.params.split,
        set: (s, v) => (s.params.split = v),
        format: percent,
      },
    ],
  },
  {
    legend: 'Drivers',
    fields: [
      {
        type: 'range',
        id: 'gap',
        label: 'Critical gap',
        min: LIMITS.criticalGap[0],
        max: LIMITS.criticalGap[1],
        step: 0.25,
        get: (s) => s.params.criticalGap,
        set: (s, v) => (s.params.criticalGap = v),
        format: (v) => `${v.toFixed(2)} s`,
        hint: () => 'The smallest gap in traffic a waiting driver will take',
      },
      {
        type: 'range',
        id: 'followup',
        label: 'Follow-up time',
        min: LIMITS.followUp[0],
        max: LIMITS.followUp[1],
        step: 0.1,
        get: (s) => s.params.followUp,
        set: (s, v) => (s.params.followUp = v),
        format: (v) => `${v.toFixed(1)} s`,
        hint: () => 'Between two drivers entering the roundabout through one gap',
      },
      {
        type: 'range',
        id: 'reaction',
        label: 'Reaction time',
        min: LIMITS.reaction[0],
        max: LIMITS.reaction[1],
        step: 0.1,
        get: (s) => s.params.reaction,
        set: (s, v) => (s.params.reaction = v),
        format: (v) => `${v.toFixed(1)} s`,
      },
      {
        type: 'range',
        id: 'accel',
        label: 'Acceleration',
        min: LIMITS.accel[0],
        max: LIMITS.accel[1],
        step: 0.1,
        get: (s) => s.params.accel,
        set: (s, v) => (s.params.accel = v),
        format: (v) => `${v.toFixed(1)} m/s²`,
      },
    ],
  },
  {
    legend: 'The rush',
    fields: [
      {
        type: 'toggle',
        id: 'pedestrians',
        label: 'Pedestrians crossing every arm',
        get: (s) => s.params.pedestrians,
        set: (s, v) => (s.params.pedestrians = v),
      },
      {
        type: 'select',
        id: 'duration',
        label: 'Cars keep arriving for',
        options: DURATIONS.map((d) => [String(d), `${d / 60} minutes`]),
        get: (s) => String(s.params.duration),
        set: (s, v) => (s.params.duration = Number(v)),
      },
    ],
  },
];

/** Builds the settings form. Returns a function that copies the state back into the inputs. */
export function buildSettings(
  form: HTMLFormElement,
  state: () => AppState,
  onChange: () => void,
): () => void {
  const syncs: Array<() => void> = [];
  for (const group of GROUPS) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = group.legend;
    fieldset.append(legend);
    for (const field of group.fields) {
      const wrap = document.createElement('div');
      const id = `field-${field.id}`;
      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = field.label;
      if (field.type === 'toggle') {
        wrap.className = 'field field-toggle';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = id;
        input.addEventListener('change', () => {
          field.set(state(), input.checked);
          onChange();
        });
        wrap.append(input, label);
        syncs.push(() => (input.checked = field.get(state())));
      } else if (field.type === 'select') {
        wrap.className = 'field';
        const select = document.createElement('select');
        select.id = id;
        for (const [value, text] of field.options) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = text;
          select.append(option);
        }
        select.addEventListener('change', () => {
          field.set(state(), select.value);
          onChange();
        });
        wrap.append(label, select);
        syncs.push(() => (select.value = field.get(state())));
      } else {
        wrap.className = 'field';
        const output = document.createElement('output');
        output.htmlFor = id;
        const input = document.createElement('input');
        input.type = 'range';
        input.id = id;
        input.min = String(field.min);
        input.max = String(field.max);
        input.step = String(field.step);
        input.addEventListener('input', () => {
          // Sliders step in decimals that floats cannot hold exactly.
          field.set(state(), Number(Number(input.value).toFixed(4)));
          onChange();
        });
        wrap.append(label, output, input);
        syncs.push(() => {
          const value = field.get(state());
          input.value = String(value);
          output.textContent = field.format(value);
        });
      }
      if (field.hint) {
        const hint = document.createElement('p');
        hint.className = 'hint';
        const text = field.hint;
        syncs.push(() => (hint.textContent = text(state())));
        wrap.append(hint);
      }
      fieldset.append(wrap);
    }
    if (group.note) {
      const note = document.createElement('p');
      note.className = 'group-note';
      const text = group.note;
      syncs.push(() => (note.textContent = text(state())));
      fieldset.append(note);
    }
    form.append(fieldset);
  }
  const sync = () => syncs.forEach((f) => f());
  sync();
  return sync;
}

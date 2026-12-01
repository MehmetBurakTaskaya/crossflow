import type { Control } from '../sim';

export interface Palette {
  paper: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  verge: string;
  road: string;
  mark: string;
  island: string;
  car: string;
  warm: string;
  hot: string;
  red: string;
  amber: string;
  green: string;
  walker: string;
  control: Record<Control, string>;
  fontSans: string;
}

export function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    paper: read('--paper'),
    surface: read('--surface'),
    ink: read('--ink'),
    muted: read('--muted'),
    line: read('--line'),
    accent: read('--accent'),
    verge: read('--verge'),
    road: read('--road'),
    mark: read('--road-mark'),
    island: read('--island'),
    car: read('--car'),
    warm: read('--car-warm'),
    hot: read('--car-hot'),
    red: read('--signal-red'),
    amber: read('--signal-amber'),
    green: read('--signal-green'),
    walker: read('--walker'),
    control: {
      fixed: read('--c-fixed'),
      actuated: read('--c-actuated'),
      roundabout: read('--c-roundabout'),
      allway: read('--c-allway'),
      priority: read('--c-priority'),
    },
    fontSans: read('--font-sans'),
  };
}

const STORAGE_KEY = 'theme';

export function initTheme(onChange: () => void): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Without storage the system setting decides.
  }
  const apply = (theme: string) => {
    document.documentElement.dataset.theme = theme;
    onChange();
  };
  apply(stored ?? (media.matches ? 'dark' : 'light'));
  media.addEventListener('change', (event) => {
    if (!stored) apply(event.matches ? 'dark' : 'light');
  });
  return () => {
    stored = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(STORAGE_KEY, stored);
    } catch {
      // The choice then lasts for this visit only.
    }
    apply(stored);
  };
}

/** Sizes a canvas for the screen's pixel density and returns a context in CSS pixels. */
export function fitCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D {
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.height = `${height}px`;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const value = parseInt(full, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Blend of two hex colours, t = 0 giving the first. */
export function mix(from: string, to: string, t: number): string {
  const a = rgb(from);
  const b = rgb(to);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

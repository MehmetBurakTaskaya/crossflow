/** 2000 -> "2,000". */
export function int(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** A delay: "7 s", "1 min 20 s", and one decimal below ten seconds. */
export function seconds(value: number): string {
  if (!Number.isFinite(value)) return '–';
  if (value < 9.95) return `${value.toFixed(1)} s`;
  if (value < 99.5) return `${Math.round(value)} s`;
  const whole = Math.round(value);
  const rest = whole % 60;
  return rest === 0 ? `${whole / 60} min` : `${Math.floor(whole / 60)} min ${rest} s`;
}

/** Simulated time as m:ss. */
export function clock(value: number): string {
  const whole = Math.floor(value);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** "a, b and c". */
export function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

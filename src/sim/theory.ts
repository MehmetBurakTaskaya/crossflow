/**
 * Siegloch's gap-acceptance capacity of an entry that gives way to one stream with
 * exponential headways, in vehicles per hour. `conflicting` is that stream's flow per hour.
 */
export function sieglochCapacity(conflicting: number, criticalGap: number, followUp: number) {
  const zeroGap = criticalGap - followUp / 2;
  return (3600 / followUp) * Math.exp((-conflicting * zeroGap) / 3600);
}

/** The single-lane roundabout entry model of the 2010 Highway Capacity Manual. */
export function hcm2010Capacity(conflicting: number) {
  return 1130 * Math.exp(-0.001 * conflicting);
}

/**
 * Mean wait at a fixed-time signal when arrivals are spread evenly and the queue clears in
 * every cycle: the first term of Webster's delay formula. Flows per hour, times in seconds.
 */
export function uniformDelay(cycle: number, green: number, flow: number, saturation: number) {
  const red = cycle - green;
  const y = Math.min(flow / saturation, 0.999);
  return (red * red) / (2 * cycle * (1 - y));
}

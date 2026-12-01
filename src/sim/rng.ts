export interface Rng {
  /** Uniform on [0, 1). */
  next(): number;
}

function scramble(x: number): number {
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return (x ^ (x >>> 15)) >>> 0;
}

/**
 * xoshiro128**. Every (seed, stream) pair has a sequence of its own, so each arm draws its
 * arrivals independently: changing the demand on one arm leaves the cars on the others alone.
 */
export function createRng(seed: number, stream = 0): Rng {
  const s = new Uint32Array(4);
  let h = scramble((seed >>> 0) ^ 0x9e3779b9) ^ scramble(((stream + 1) * 0x85ebca6b) >>> 0);
  for (let i = 0; i < 4; i++) {
    h = scramble(h + 0x6d2b79f5);
    s[i] = h;
  }
  if ((s[0] | s[1] | s[2] | s[3]) === 0) s[0] = 1;
  const next32 = () => {
    const r = Math.imul(s[1], 5);
    const result = Math.imul((r << 7) | (r >>> 25), 9) >>> 0;
    const t = s[1] << 9;
    s[2] ^= s[0];
    s[3] ^= s[1];
    s[1] ^= s[2];
    s[0] ^= s[3];
    s[2] ^= t;
    s[3] = (s[3] << 11) | (s[3] >>> 21);
    return result;
  };
  for (let i = 0; i < 8; i++) next32();
  return {
    next: () => (next32() * 2097152 + (next32() >>> 11)) / 9007199254740992,
  };
}

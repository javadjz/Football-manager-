import type { RngProvider, RngSalt } from './interfaces';

const UINT32_RANGE = 0x1_0000_0000;
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a over type-tagged, length-prefixed UTF-16 code units. */
export function hashString(...parts: readonly RngSalt[]): number {
  let hash = FNV_OFFSET;
  for (const part of parts) {
    const value = typeof part === 'number' ? 'n:' + String(part) : 's:' + part;
    const frame = value.length + ':' + value;
    for (let i = 0; i < frame.length; i++) {
      const code = frame.charCodeAt(i);
      hash = Math.imul(hash ^ (code & 0xff), FNV_PRIME);
      hash = Math.imul(hash ^ (code >>> 8), FNV_PRIME);
    }
  }
  return hash >>> 0;
}

export function matchSeed(
  careerSeed: number,
  season: number,
  slot: RngSalt,
  fixtureId: string,
): number {
  return hashString(careerSeed, season, slot, fixtureId);
}

export function advisorySeed(seed: number): number {
  return hashString(seed, 'staff_advice');
}

/** Mulberry32 with an independent, reproducible fork namespace. */
export class SeededRng implements RngProvider {
  private readonly seed: number;
  private state: number;

  constructor(seed: number) {
    if (!Number.isSafeInteger(seed)) throw new RangeError('Seed must be a safe integer');
    this.seed = seed >>> 0;
    this.state = this.seed;
  }

  private nextUint32(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (value ^ (value >>> 14)) >>> 0;
  }

  next(): number {
    return this.nextUint32() / UINT32_RANGE;
  }

  int(min: number, max: number): number {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
      throw new RangeError('Integer bounds must be ordered safe integers');
    }
    const span = max - min + 1;
    if (span > UINT32_RANGE) throw new RangeError('Integer range exceeds 32 bits');
    // Reject the incomplete final interval to avoid modulo bias.
    const limit = UINT32_RANGE - (UINT32_RANGE % span);
    let sample: number;
    do {
      sample = this.nextUint32();
    } while (sample >= limit);
    return min + (sample % span);
  }

  float(min: number, max: number): number {
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
      throw new RangeError('Float bounds must be ordered finite numbers');
    }
    if (min === max) return min;
    const u = this.next();
    const span = max - min;
    const result = Number.isFinite(span) ? min + span * u : min * (1 - u) + max * u;
    // Rounding at adjacent floating-point bounds can produce exactly max.
    return result < max ? Math.max(min, result) : min;
  }

  chance(p: number): boolean {
    if (!Number.isFinite(p) || p < 0 || p > 1) {
      throw new RangeError('Probability must lie in [0, 1]');
    }
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (!items.length) throw new RangeError('Cannot pick from an empty array');
    const index = this.int(0, items.length - 1);
    if (!(index in items)) throw new RangeError('Cannot pick from a sparse array');
    return items[index] as T;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const a = copy[i] as T;
      copy[i] = copy[j] as T;
      copy[j] = a;
    }
    return copy;
  }

  fork(salt: RngSalt): SeededRng {
    return new SeededRng(hashString(this.seed, salt));
  }
}

export function createRng(seed: number): SeededRng {
  return new SeededRng(seed);
}

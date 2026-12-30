import { describe, expect, it } from 'vitest';
import { advisorySeed, createRng, hashString, matchSeed } from '@/engine/rng';
import type { RngProvider } from '@/engine/interfaces';

const sequence = (rng: RngProvider, count = 64): number[] =>
  Array.from({ length: count }, () => rng.next());

describe('seeded RNG', () => {
  it('produces identical sequences for equal seeds, including zero and uint32 max', () => {
    for (const seed of [0, 1, 123456789, 0xffffffff]) {
      expect(sequence(createRng(seed))).toEqual(sequence(createRng(seed)));
    }
  });

  it('produces different streams for different seeds and stays in [0, 1)', () => {
    const first = sequence(createRng(123), 1024);
    expect(first).not.toEqual(sequence(createRng(124), 1024));
    expect(first.every(value => value >= 0 && value < 1)).toBe(true);
  });

  it('handles inclusive integer bounds without returning fractional values', () => {
    const rng = createRng(42);
    const draws = Array.from({ length: 1024 }, () => rng.int(-3, 5));
    expect(draws.every(value => Number.isInteger(value) && value >= -3 && value <= 5)).toBe(true);
    expect(new Set(draws)).toEqual(new Set([-3, -2, -1, 0, 1, 2, 3, 4, 5]));
    expect(rng.int(7, 7)).toBe(7);
    expect(rng.int(0, 0xffffffff)).toBeGreaterThanOrEqual(0);
    expect(() => rng.int(3, 2)).toThrow(RangeError);
    expect(() => rng.int(0, 0x100000000)).toThrow(RangeError);
    expect(() => rng.int(0.5, 2)).toThrow(RangeError);
  });

  it('handles float bounds and probability endpoints', () => {
    const rng = createRng(9);
    const draws = Array.from({ length: 512 }, () => rng.float(-2.5, 3.5));
    expect(draws.every(value => value >= -2.5 && value < 3.5)).toBe(true);
    expect(rng.float(3, 3)).toBe(3);
    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
    expect(() => rng.chance(-0.1)).toThrow(RangeError);
    expect(() => rng.chance(1.1)).toThrow(RangeError);
  });

  it('picks only members and rejects empty lists', () => {
    const rng = createRng(7);
    const values = ['GK', 'CB', 'ST'] as const;
    expect(Array.from({ length: 256 }, () => rng.pick(values)).every(value => values.includes(value))).toBe(true);
    expect(rng.pick(['only'])).toBe('only');
    expect(() => rng.pick([])).toThrow(RangeError);
  });

  it('shuffles deterministically without mutating or losing items', () => {
    const original = Object.freeze([1, 2, 2, 3, 4, 5, 6, 7, 8, 9]);
    const shuffled = createRng(77).shuffle(original);
    expect(shuffled).not.toBe(original);
    expect(shuffled).toEqual(createRng(77).shuffle(original));
    expect([...shuffled].sort((a, b) => a - b)).toEqual(original);
    expect(original).toEqual([1, 2, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(createRng(77).shuffle([])).toEqual([]);
  });

  it('does not consume parent state when forking or drawing from children', () => {
    const parent = createRng(2026);
    const control = createRng(2026);
    const child = parent.fork('advice');
    const before = sequence(child);
    sequence(parent.fork('other'), 500);
    expect(sequence(parent)).toEqual(sequence(control));
    expect(sequence(parent.fork('advice'))).toEqual(before);
    expect(sequence(parent.fork('other'))).not.toEqual(before);
  });

  it('keeps reversed consumption order of independently forked streams isolated', () => {
    const first = createRng(5);
    const a = sequence(first.fork('a'));
    const b = sequence(first.fork('b'));
    const second = createRng(5);
    expect(sequence(second.fork('b'))).toEqual(b);
    expect(sequence(second.fork('a'))).toEqual(a);
  });
});

describe('deterministic seed derivation', () => {
  it('frames parts and distinguishes numbers and strings', () => {
    expect(hashString('ab', 'c')).not.toBe(hashString('a', 'bc'));
    expect(hashString(1)).not.toBe(hashString('1'));
    expect(hashString('ایران', 12)).toBe(hashString('ایران', 12));
  });

  it('derives match and advisory seeds reproducibly from independent inputs', () => {
    const seed = matchSeed(2026, 3, 'A', 'fixture-12');
    expect(seed).toBe(hashString(2026, 3, 'A', 'fixture-12'));
    expect(seed).toBe(matchSeed(2026, 3, 'A', 'fixture-12'));
    expect(seed).not.toBe(matchSeed(2026, 3, 'B', 'fixture-12'));
    expect(seed).not.toBe(matchSeed(2026, 4, 'A', 'fixture-12'));
    expect(seed).not.toBe(matchSeed(2027, 3, 'A', 'fixture-12'));
    expect(seed).not.toBe(matchSeed(2026, 3, 'A', 'fixture-13'));
    expect(advisorySeed(seed)).toBe(hashString(seed, 'staff_advice'));
    expect(advisorySeed(seed)).not.toBe(seed);
  });

  it('advisory consumption cannot change the match stream, or vice versa', () => {
    const seed = matchSeed(88, 2, 'B', 'fixture-1');
    const match = createRng(seed);
    const advice = createRng(advisorySeed(seed));
    const firstMatch = sequence(match);
    sequence(advice, 500);
    const secondMatch = sequence(match);
    const control = createRng(seed);
    expect(firstMatch).toEqual(sequence(control));
    expect(secondMatch).toEqual(sequence(control));
    const adviceControl = createRng(advisorySeed(seed));
    sequence(adviceControl, 500);
    expect(sequence(advice)).toEqual(sequence(adviceControl));
  });
});

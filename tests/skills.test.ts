import { describe, expect, it } from 'vitest';
import {
  SKILL_KEYS, SKILL_CATEGORIES, SKILLS_BY_CATEGORY, computeDerivedHiddenTraits,
  computeSectionAverages, getWeakFootPenalty, getScoutedAmbitionTier,
  getInjuryAgeMultiplier, type DerivedTraitsPlayer,
} from '@/engine/math/skills';
import type { PlayerSkills } from '@/engine/types/player';

function uniform(value: number): PlayerSkills {
  return Object.fromEntries(SKILL_KEYS.map(key => [key, value])) as PlayerSkills;
}
const player: DerivedTraitsPlayer = {
  skills: { ...uniform(50), composure: 80, vision: 70, concentration: 60, decisions: 90,
    leadership: 40, naturalFitness: 80, reactions: 30, aggression: 20,
    balance: 70, strength: 60, stamina: 90, workRate: 75, gkKicking: 20, shortPassing: 80 },
  age: 27, primaryPosition: 'CM', potential: 85, clubId: 'origin', originClubId: 'origin',
};

describe('skills and hidden traits', () => {
  it('has exactly 8 categories of 6 unique skills', () => {
    expect(SKILL_CATEGORIES).toHaveLength(8);
    expect(SKILL_KEYS).toHaveLength(48);
    expect(new Set(SKILL_KEYS).size).toBe(48);
    for (const key of SKILL_CATEGORIES) expect(SKILLS_BY_CATEGORY[key]).toHaveLength(6);
    expect(computeSectionAverages(uniform(72))).toEqual(Object.fromEntries(SKILL_CATEGORIES.map(c => [c, 72])));
    expect(computeSectionAverages(uniform(-5)).pace).toBe(1);
    expect(computeSectionAverages(uniform(120)).goalkeeping).toBe(99);
  });

  it('uses the exact five weak foot penalties', () => {
    expect([getWeakFootPenalty(1), getWeakFootPenalty(2), getWeakFootPenalty(3),
      getWeakFootPenalty(4), getWeakFootPenalty(5)]).toEqual([-0.25, -0.18, -0.12, -0.06, 0]);
  });

  it('calculates all eight formulas using a non-uniform vector', () => {
    const traits = computeDerivedHiddenTraits(player, { bigMatchExperience: 3, fullSeasons: 3 });
    expect(traits.bigMatches).toBeCloseTo(74.5);
    expect(traits.consistency).toBeCloseTo(70.5);
    expect(traits.discipline).toBeCloseTo(79);
    expect(traits.injuryProneness).toBeCloseTo(29);
    expect(traits.teamwork).toBeCloseTo(75);
    expect(traits.ambition).toBeCloseTo(71.25);
    expect(traits.loyalty).toBeCloseTo(77);
    expect(traits.adaptability).toBeCloseTo(79.5);
  });

  it('switches teamwork passing key for goalkeepers and lowers collision risk', () => {
    const gk = computeDerivedHiddenTraits({ ...player, primaryPosition: 'GK' }, { gkCollisionMultiplier: 0.8 });
    expect(gk.teamwork).toBeCloseTo(66);
    expect(gk.injuryProneness).toBeCloseTo(29 * 0.8);
    expect(computeDerivedHiddenTraits(player).teamwork).toBeCloseTo(75);
  });

  it.each([[27, 1], [28, 1.08], [30, 1.08], [31, 1.18], [33, 1.18], [34, 1.30]])(
    'applies age %i injury multiplier %f', (age, multiplier) => {
      expect(getInjuryAgeMultiplier(age)).toBe(multiplier);
      expect(computeDerivedHiddenTraits({ ...player, age }).injuryProneness).toBeCloseTo(29 * multiplier);
    },
  );

  it('clamps adjusted traits and bonus terms', () => {
    const upper = computeDerivedHiddenTraits({ ...player, skills: uniform(99), potential: 99,
      hiddenModifiers: { bigMatches: 10, ambition: 10, loyalty: 10 } }, { bigMatchExperience: 50, fullSeasons: 50 });
    expect(upper.bigMatches).toBe(99);
    expect(upper.ambition).toBe(99);
    expect(upper.loyalty).toBe(99);
    const lower = computeDerivedHiddenTraits({ ...player, skills: uniform(1), potential: 1,
      hiddenModifiers: { consistency: -10, adaptability: -10, ambition: -10 } });
    expect(lower.consistency).toBe(1);
    expect(lower.adaptability).toBe(1);
    expect(lower.ambition).toBe(1);
    expect([...Object.values(upper), ...Object.values(lower)].every(x => x >= 1 && x <= 99)).toBe(true);
    expect(computeDerivedHiddenTraits(player, { bigMatchExperience: 25 }).bigMatches).toBeCloseTo(76.5);
  });

  it('returns only the four scouted ambition bands', () => {
    expect([20, 40, 60, 80].map(x => getScoutedAmbitionTier(x, x, x))).toEqual(['low', 'medium', 'high', 'very_high']);
    expect(getScoutedAmbitionTier(99, 1, 1)).toBe('medium');
  });
});

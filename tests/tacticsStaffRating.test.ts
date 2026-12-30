import { describe, expect, it } from 'vitest';
import { TACTICAL_COUNTER_MATRIX, TACTICAL_STYLE_IDS } from '@/engine/config/tactics';
import { calculateEffectiveStaminaDrain, shouldTriggerGkPenaltyPerk, calculateTacticalFit, clampEffectiveSkill, calculatePerkScale } from '@/engine/math/tactics';
import { calculateFinalInjuryDays, calculatePenaltyScore, calculateMatchRating, pickMotM, type RatingLine } from '@/engine/math/rating';
import { SKILL_KEYS, type DerivedTraitsPlayer } from '@/engine/math/skills';
import type { PlayerSkills } from '@/engine/types/player';

const skills = Object.fromEntries(SKILL_KEYS.map(key => [key, 75])) as PlayerSkills;
const player: DerivedTraitsPlayer = { skills, primaryPosition: 'CM', age: 24, potential: 80, clubId: 'a', originClubId: 'a' };
const line: RatingLine = { playerId: 'a', goals: 0, assists: 0, saves: 0, tackles: 0, yellowCards: 0, redCard: false };

describe('tactics, staff and match ratings', () => {
  it('counter table is zero-sum for every style pairing', () => {
    for (const a of TACTICAL_STYLE_IDS) for (const b of TACTICAL_STYLE_IDS) {
      expect(TACTICAL_COUNTER_MATRIX[a][b] + TACTICAL_COUNTER_MATRIX[b][a]).toBe(0);
    }
  });
  it('floors only the stamina multiplier chain, never the stamina term', () => {
    expect(calculateEffectiveStaminaDrain(10, 0.8, 0.2, 0.9, 0.9, 100)).toBeCloseTo(10 * 0.72 * 0.6);
    expect(calculateEffectiveStaminaDrain(10, 1, 0, 1, 1, 90)).toBeCloseTo(6.4);
  });
  it('enforces the GK perk goal difference and minute boundaries', () => {
    expect(shouldTriggerGkPenaltyPerk(-1, 80)).toBe(false);
    expect(shouldTriggerGkPenaltyPerk(0, 74)).toBe(false);
    expect(shouldTriggerGkPenaltyPerk(0, 75)).toBe(true);
    expect(shouldTriggerGkPenaltyPerk(1, 105)).toBe(true);
    expect(shouldTriggerGkPenaltyPerk(2, 90)).toBe(false);
  });
  it('clamps fit, temporary skill deltas and leadership scale', () => {
    expect(calculateTacticalFit(player, 'gegenpress', 'default', 1, 0).fit).toBeCloseTo(75);
    expect(calculateTacticalFit(player, 'gegenpress', 'box_to_box', 1, 100).fitSkillDelta).toBe(-6);
    expect(clampEffectiveSkill(75, 20)).toBe(83);
    expect(clampEffectiveSkill(5, -20)).toBe(1);
    expect(calculatePerkScale(75)).toBe(1);
    expect(calculatePerkScale(1)).toBe(0.75);
    expect(calculatePerkScale(100)).toBe(1.25);
  });
  it('caps combined medical duration reduction at 30 percent', () => {
    expect(calculateFinalInjuryDays(100, 0.25, 0.15)).toBe(70);
    expect(calculateFinalInjuryDays(10, 0.10, 0.10)).toBe(8);
    expect(calculateFinalInjuryDays(1, 0.3, 0)).toBe(1);
  });
  it('penalty stamina score differs by exactly 5.5 at L3-5', () => {
    for (const level of [3, 4, 5] as const) {
      expect(calculatePenaltyScore(player, 90, level) - calculatePenaltyScore(player, 35, level)).toBeCloseTo(5.5);
    }
    expect(calculatePenaltyScore(player, 90, 1)).toBe(calculatePenaltyScore(player, 35, 1));
  });
  it('clamps rating and applies winner bias to MotM', () => {
    expect(calculateMatchRating(line)).toBe(6);
    expect(calculateMatchRating({ ...line, goals: 8 })).toBe(10);
    expect(calculateMatchRating({ ...line, errorsToGoal: 10, redCard: true })).toBe(3.5);
    expect(calculateMatchRating({ ...line, goals: 1, winningKnockoutGoals: 1, assists: 1 })).toBe(7.85);
    expect(pickMotM([{ ...line, side: 'away' }, { ...line, playerId: 'b', side: 'home' }], 'home')).toBe('b');
  });
});

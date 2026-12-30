import {
  SKILLS_BY_CATEGORY,
  type DerivedHiddenTraits,
  type Player,
  type PlayerSkills,
  type SkillCategory,
  type SkillId,
  type WeakFootStars,
} from '../types/player';

export { SKILLS_BY_CATEGORY };
export type { SkillId, SkillCategory, PlayerSkills };

export const SKILL_CATEGORIES = [
  'pace', 'physical', 'shooting', 'passing', 'dribbling', 'defending', 'mental', 'goalkeeping',
] as const satisfies readonly SkillCategory[];
export const SKILL_KEYS: readonly SkillId[] = SKILL_CATEGORIES.flatMap(category => SKILLS_BY_CATEGORY[category]);

export function clampSkill(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Skill values must be finite');
  return Math.min(99, Math.max(1, value));
}

const WEAK_FOOT_PENALTIES: Readonly<Record<WeakFootStars, number>> = {
  1: -0.25, 2: -0.18, 3: -0.12, 4: -0.06, 5: 0,
};

export function getWeakFootPenalty(stars: WeakFootStars): number {
  return WEAK_FOOT_PENALTIES[stars];
}

export type SectionAverages = Record<SkillCategory, number>;

export function computeSectionAverages(skills: PlayerSkills): SectionAverages {
  const average = (category: SkillCategory): number =>
    SKILLS_BY_CATEGORY[category].reduce((sum, skill) => sum + clampSkill(skills[skill]), 0) / 6;
  return {
    pace: average('pace'), physical: average('physical'), shooting: average('shooting'),
    passing: average('passing'), dribbling: average('dribbling'), defending: average('defending'),
    mental: average('mental'), goalkeeping: average('goalkeeping'),
  };
}

export interface DerivedTraitsContext {
  bigMatchExperience?: number;
  fullSeasons?: number;
  inOrigin?: boolean;
  /** Goalkeeper collision exposure multiplier, in (0, 1). Default 0.75. */
  gkCollisionMultiplier?: number;
}

export type DerivedTraitsPlayer = Pick<Player,
  'skills' | 'age' | 'primaryPosition' | 'potential' | 'clubId' | 'originClubId'
> & Partial<Pick<Player, 'hiddenModifiers'>>;

export function getInjuryAgeMultiplier(age: number): number {
  if (!Number.isFinite(age)) throw new RangeError('Age must be finite');
  return age <= 27 ? 1 : age <= 30 ? 1.08 : age <= 33 ? 1.18 : 1.30;
}

function clampRange(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Value must be finite');
  return Math.min(max, Math.max(min, value));
}

/** Compute transient traits; do not persist the results in player state. */
export function computeDerivedHiddenTraits(player: DerivedTraitsPlayer, ctx: DerivedTraitsContext = {}): DerivedHiddenTraits {
  const s = (id: SkillId): number => clampSkill(player.skills[id]);
  const trait = (key: keyof DerivedHiddenTraits, base: number): number =>
    clampSkill(base + clampRange(player.hiddenModifiers?.[key] ?? 0, -10, 10));
  const isGk = player.primaryPosition === 'GK';
  const gkMultiplier = ctx.gkCollisionMultiplier ?? 0.75;
  if (!Number.isFinite(gkMultiplier) || gkMultiplier <= 0 || gkMultiplier >= 1) {
    throw new RangeError('Goalkeeper collision multiplier must be in (0, 1)');
  }
  const bigMatches = trait('bigMatches', 0.35*s('composure') + 0.20*s('vision') +
    0.20*s('concentration') + 0.15*s('decisions') + 0.10*s('leadership') +
    clampRange(ctx.bigMatchExperience ?? 0, 0, 5));
  const consistency = trait('consistency', 0.35*s('concentration') + 0.25*s('decisions') +
    0.20*s('composure') + 0.10*s('naturalFitness') + 0.10*s('reactions'));
  const discipline = trait('discipline', 0.30*s('decisions') + 0.30*s('composure') +
    0.20*s('concentration') + 0.20*(100-s('aggression')));
  const injuryProneness = trait('injuryProneness', (0.40*(100-s('naturalFitness')) +
    0.20*(100-s('balance')) + 0.15*(100-s('strength')) + 0.15*(100-s('stamina')) +
    0.10*s('workRate')) * (isGk ? gkMultiplier : 1) * getInjuryAgeMultiplier(player.age));
  const teamwork = trait('teamwork', 0.30*s('workRate') + 0.25*s('decisions') +
    0.20*s('vision') + 0.15*s(isGk ? 'gkKicking' : 'shortPassing') + 0.10*s('leadership'));
  const ambition = trait('ambition', 0.50*clampSkill(player.potential) +
    0.25*s('leadership') + 0.25*s('workRate'));
  const inOrigin = ctx.inOrigin ?? (player.clubId === player.originClubId);
  const seasonsBonus = clampRange((ctx.fullSeasons ?? 0) * 2, 0, 14);
  const loyalty = trait('loyalty', 0.60*teamwork + 0.40*s('leadership') +
    (inOrigin ? 10 : 0) + seasonsBonus);
  const adaptability = trait('adaptability', 0.35*s('decisions') + 0.30*s('vision') +
    0.20*s('workRate') + 0.15*s('composure'));
  return { bigMatches, consistency, discipline, injuryProneness, teamwork, ambition, loyalty, adaptability };
}

export type ScoutedAmbitionTier = 'low' | 'medium' | 'high' | 'very_high';

/** Uses estimates exclusively, and exposes only the resulting band. */
export function getScoutedAmbitionTier(
  scoutedPotEstimate: number, leadership: number, workRate: number,
): ScoutedAmbitionTier {
  const score = 0.50*clampSkill(scoutedPotEstimate) + 0.25*clampSkill(leadership) + 0.25*clampSkill(workRate);
  return score < 40 ? 'low' : score < 60 ? 'medium' : score < 80 ? 'high' : 'very_high';
}

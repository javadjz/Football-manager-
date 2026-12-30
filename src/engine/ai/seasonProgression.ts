import {
  getAnnualSkillDeltaRange,
  INDIVIDUAL_FOCUS_XP_BONUS,
  TRAINING_MODE_CONFIG,
} from '../config/ageCurve';
import { ACADEMY_LEVELS, FITNESS_LEVELS } from '../config/staff';
import { LINE_PERKS, canUnlockRegenPerk } from '../config/perks';
import { POSITION_LINE } from '../config/ovrWeights';
import { calculateOVR } from '../math/ovr';
import { SKILL_CATEGORIES, SKILLS_BY_CATEGORY, clampSkill } from '../math/skills';
import { guardOvrDrift, annualReputation } from '../rules/rolloverRegenAwards';
import type { Player, Club, WorldState, LinePerkId } from '../types';
import type { RngProvider } from '../interfaces';
export { annualReputation, guardOvrDrift };
export interface SeasonPerformance {
  minutes: number;
  naturalApps: number;
  averageRating: number;
  inheritedPerk?: LinePerkId;
}
export function progressPlayer(p: Player, c: Club, performance: SeasonPerformance, rng: RngProvider) {
  const ovr = calculateOVR(p.skills, p.primaryPosition),
    skills = { ...p.skills };
  const [lo, hi] = TRAINING_MODE_CONFIG[c.trainingMode].xpMultiplier;
  const academy = ACADEMY_LEVELS[c.staffLevels.academy];
  const xp =
    Math.min(1, Math.max(0, performance.minutes) / 2700) * rng.float(lo, hi) * (1 + academy.matchXpBonus);
  for (const category of SKILL_CATEGORIES) {
    const [a, b] = getAnnualSkillDeltaRange(p.age, category, ovr, p.primaryPosition === 'GK');
    const focus = c.individualFocusMap[p.id] === category ? 1 + INDIVIDUAL_FOCUS_XP_BONUS : 1;
    for (const k of SKILLS_BY_CATEGORY[category]) {
      const delta = rng.float(a, b);
      const change =
        delta < 0
          ? delta * (p.age >= 30 ? 1 + FITNESS_LEVELS[c.staffLevels.fitness].declineSlow30Plus : 1)
          : Math.min(
              Math.max(0, p.potential - ovr),
              delta * (0.5 + xp * 0.5) * focus * (p.age <= 21 ? 1 + academy.annualGrowthBonus : 1),
            );
      skills[k] = clampSkill(Math.round(skills[k] + change));
    }
  }
  const next = { ...p, skills };
  const id = performance.inheritedPerk;
  if (p.generation > 0 && !p.linePerkId && id && POSITION_LINE[p.primaryPosition] === LINE_PERKS[id].line) {
    const [x, y] = LINE_PERKS[id].keySkills;
    if (
      canUnlockRegenPerk({
        age: p.age,
        ovr: calculateOVR(skills, p.primaryPosition),
        naturalLineAppearances: performance.naturalApps,
        averageRating: performance.averageRating,
        leadership: skills.leadership,
        keySkillValues: [skills[x], skills[y]],
      })
    )
      next.linePerkId = id;
  }
  return next;
}
export function progressSeason(
  s: WorldState,
  rng: RngProvider,
  stats: Record<string, SeasonPerformance>,
  repChanges: Record<string, number> = {},
) {
  const next = {
    ...s,
    players: { ...s.players },
    clubs: { ...s.clubs },
    ovrDriftBaseline: { ...s.ovrDriftBaseline },
  };
  for (const c of Object.values(s.clubs)) {
    next.clubs[c.id] = { ...c, reputation: annualReputation(c.reputation, repChanges[c.id] ?? 0) };
    for (const id of [...c.squadIds, ...c.academyIds])
      next.players[id] = progressPlayer(
        s.players[id]!,
        c,
        stats[id] ?? { minutes: 0, naturalApps: 0, averageRating: 0 },
        rng.fork(id),
      );
  }
  guardOvrDrift(next);
  return next;
}

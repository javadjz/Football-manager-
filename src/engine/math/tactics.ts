import { TACTICAL_STYLES, type StyleFit } from '../config/tactics';
import { POSITION_ROLES } from '../config/roles';
import { LINE_PERKS } from '../config/perks';
import { POSITION_LINE } from '../config/ovrWeights';
import { ANALYST_LEVELS } from '../config/staff';
import type { StaffLevel } from '../types/club';
import type { Position, PositionLine } from '../types/enums';
import type { LinePerkId, PositionRoleId, TacticalStyleId } from '../types/match';
import type { Player, SkillId } from '../types/player';
import { clampSkill, computeSectionAverages } from './skills';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Expected finite number');
  return Math.min(max, Math.max(min, value));
}
export type TacticalFitPlayer = Pick<Player, 'skills' | 'primaryPosition'>;
export interface TacticalFitResult { fit: number; teamStyleFit: number; roleFit: number; fitSkillDelta: number }

function styleScore(player: TacticalFitPlayer, weights: StyleFit): number {
  if (player.primaryPosition === 'GK') {
    return (Object.entries(weights.goalkeeper) as [SkillId, number][]).reduce(
      (sum, [skill, weight]) => sum + clampSkill(player.skills[skill]) * weight / 100, 0,
    );
  }
  const averages = computeSectionAverages(player.skills);
  return Object.entries(weights.outfield).reduce(
    (sum, [category, weight]) => sum + averages[category as keyof typeof averages] * weight / 100, 0,
  );
}

export function calculateTacticalFit(
  player: TacticalFitPlayer, style: TacticalStyleId, roleId: PositionRoleId, analystLvl: StaffLevel, adaptPenalty: number,
): TacticalFitResult {
  const teamStyleFit = styleScore(player, TACTICAL_STYLES[style].teamStyleFit);
  const skills = POSITION_ROLES[roleId].roleFitSkills;
  const roleFit = skills.length ? skills.reduce((sum, skill) => sum + clampSkill(player.skills[skill]), 0) / skills.length : teamStyleFit;
  const blended = roleId === 'default' ? teamStyleFit : 0.65 * teamStyleFit + 0.35 * roleFit;
  const fit = clamp(blended + ANALYST_LEVELS[analystLvl].tacticalFitBonus - Math.max(0, adaptPenalty), 40, 100);
  return { fit, teamStyleFit, roleFit, fitSkillDelta: Math.round((fit - 75) * 0.16) };
}

export function clampEffectiveSkill(base: number, tempDelta: number): number {
  return clampSkill(base + clamp(tempDelta, -8, 8));
}

export function calculatePerkScale(leadership: number): number {
  return clamp(0.75 + (leadership - 50) / 100, 0.75, 1.25);
}

export interface LineLeaderCandidate {
  playerId: string;
  primaryPosition: Position;
  slotPosition: Position;
  ovr: number;
  leadership: number;
  apps: number;
  linePerkId: LinePerkId | null;
}

function better(a: LineLeaderCandidate, b: LineLeaderCandidate): boolean {
  return a.ovr > b.ovr || (a.ovr === b.ovr &&
    (a.leadership > b.leadership || (a.leadership === b.leadership &&
      (a.apps > b.apps || (a.apps === b.apps && a.playerId < b.playerId)))));
}

/** One eligible equipped perk leader per natural line, without mutating XI. */
export function resolveActiveLineLeaders(xiPlayers: readonly LineLeaderCandidate[]): Partial<Record<PositionLine, LineLeaderCandidate>> {
  const leaders: Partial<Record<PositionLine, LineLeaderCandidate>> = {};
  for (const candidate of xiPlayers) {
    const line = POSITION_LINE[candidate.primaryPosition];
    if (line !== POSITION_LINE[candidate.slotPosition] || candidate.linePerkId === null || LINE_PERKS[candidate.linePerkId].line !== line) continue;
    const current = leaders[line];
    if (!current || better(candidate, current)) leaders[line] = candidate;
  }
  return leaders;
}

export function shouldTriggerGkPenaltyPerk(diff: number, minute: number): boolean {
  return diff >= 0 && diff <= 1 && minute >= 75;
}

/** fitnessCut is a positive reduction fraction (negate the configured drainCut). */
export function calculateEffectiveStaminaDrain(base: number, tempoMult: number, fitnessCut: number, perkMult: number, roleMult: number, stamina: number): number {
  return base * Math.max(0.72, tempoMult * (1 - fitnessCut) * perkMult * roleMult) * (1 - stamina / 250);
}

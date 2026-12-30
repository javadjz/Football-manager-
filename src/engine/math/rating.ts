import type { StaffLevel } from '../types/club';
import type { Player } from '../types/player';
import type { PlayerMatchLine } from '../types/match';
import { calculateOVR } from './ovr';
import { clampSkill, computeDerivedHiddenTraits, getWeakFootPenalty, type DerivedTraitsPlayer } from './skills';

export type MatchSide = 'home' | 'away';
export type RatingLine = Pick<PlayerMatchLine, 'playerId' | 'goals' | 'assists' | 'saves' | 'tackles' | 'yellowCards' | 'redCard'> & {
  side?: MatchSide;
  winningKnockoutGoals?: number;
  keyPasses?: number;
  cleanSheet?: boolean;
  interceptions?: number;
  errorsToGoal?: number;
  missedPenalties?: number;
  ownGoals?: number;
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Expected finite number');
  return Math.min(max, Math.max(min, value));
}
export function calculateMatchRating(line: RatingLine): number {
  const rating = 6 + line.goals + 0.20 * Math.min(line.goals, line.winningKnockoutGoals ?? 0)
    + 0.65 * line.assists + 0.18 * (line.keyPasses ?? 0) + 0.22 * line.saves
    + (line.cleanSheet ? 0.45 : 0) + 0.08 * (line.tackles + (line.interceptions ?? 0))
    - 0.85 * (line.errorsToGoal ?? 0) - 0.75 * (line.missedPenalties ?? 0)
    - 0.25 * line.yellowCards - (line.redCard ? 1.20 : 0) - 0.90 * (line.ownGoals ?? 0);
  return Math.round(clamp(rating, 3.5, 10) * 100) / 100;
}

export function pickMotM(lines: readonly RatingLine[], winnerSide: MatchSide | null): string | null {
  let best: { id: string; score: number } | null = null;
  for (const line of lines) {
    const score = calculateMatchRating(line) + (winnerSide !== null && line.side === winnerSide ? 0.3 : 0);
    if (!best || score > best.score || (score === best.score && line.playerId < best.id)) best = { id: line.playerId, score };
  }
  return best?.id ?? null;
}

export function calculatePenaltyScore(player: DerivedTraitsPlayer, staminaNow: number, analystLvl: StaffLevel): number {
  const s = player.skills;
  if (analystLvl === 1) return clampSkill(s.penalties);
  if (analystLvl === 2) return 0.50 * clampSkill(s.penalties) + 0.50 * clampSkill(s.composure);
  const bigMatches = computeDerivedHiddenTraits(player).bigMatches;
  return 0.40 * clampSkill(s.penalties) + 0.25 * clampSkill(s.composure) + 0.15 * bigMatches
    + 0.10 * clampSkill(s.decisions) + 0.10 * clamp(staminaNow, 30, 100);
}

/** Medical and natural fitness cuts are positive fractions. */
export function calculateFinalInjuryDays(baseDays: number, medCut: number, natFitBonus: number): number {
  if (![baseDays, medCut, natFitBonus].every(Number.isFinite) || baseDays < 0 || medCut < 0 || natFitBonus < 0) {
    throw new RangeError('Injury duration and reductions must be finite and nonnegative');
  }
  return Math.max(1, Math.round(baseDays * (1 - Math.min(0.30, medCut + natFitBonus))));
}

type PickerPlayer = Pick<Player, 'id' | 'skills' | 'primaryPosition' | 'preferredFoot' | 'weakFootStars'>;
function pick(players: readonly PickerPlayer[], score: (p: PickerPlayer) => number): string | null {
  let best: PickerPlayer | undefined;
  let bestScore = -Infinity;
  for (const p of players) {
    const next = score(p);
    if (next > bestScore || (next === bestScore && best && p.id < best.id)) { best = p; bestScore = next; }
  }
  return best?.id ?? null;
}
export function pickCaptain(players: readonly PickerPlayer[]): string | null {
  return pick(players, p => clampSkill(p.skills.leadership) * 100 + calculateOVR(p.skills, p.primaryPosition));
}
export function pickFreeKickTaker(players: readonly PickerPlayer[]): string | null {
  return pick(players, p => 0.55 * clampSkill(p.skills.freeKickAccuracy) + 0.30 * clampSkill(p.skills.curve) + 0.15 * clampSkill(p.skills.shotPower));
}
export function pickCornerTaker(players: readonly PickerPlayer[], side: 'left' | 'right'): string | null {
  const preferredFoot = side === 'left' ? 'right' : 'left'; // inswinging deliveries
  return pick(players, p => (0.55 * clampSkill(p.skills.crossing) + 0.30 * clampSkill(p.skills.curve) + 0.15 * clampSkill(p.skills.vision)) *
    (p.preferredFoot === preferredFoot ? 1 : 1 + getWeakFootPenalty(p.weakFootStars)));
}
export const pickCornerLeftTaker = (players: readonly PickerPlayer[]): string | null => pickCornerTaker(players, 'left');
export const pickCornerRightTaker = (players: readonly PickerPlayer[]): string | null => pickCornerTaker(players, 'right');

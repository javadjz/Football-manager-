import { advisorySeed } from '../rng';
import { POSITION_LINE } from '../config/ovrWeights';
import { ACADEMY_LEVELS } from '../config/staff';
import { LINE_PERKS } from '../config/perks';
import { calculateOVR } from '../math/ovr';
import {
  calculateTacticalFit,
  calculatePerkScale,
  clampEffectiveSkill,
  resolveActiveLineLeaders,
} from '../math/tactics';
import { SKILL_KEYS } from '../math/skills';
import { validatePreKickoff, type SelectedPlayer } from '../rules/squadGuards';
import type {
  Club,
  MatchFixture,
  Player,
  PositionRoleId,
  TacticalStyleId,
  Position,
  PlayerSkills,
} from '../types';
export type Side = 'home' | 'away';
export interface Selection {
  club: Club;
  xi: readonly SelectedPlayer[];
  bench: readonly Player[];
  styleId: TacticalStyleId;
  roles?: Record<string, PositionRoleId>;
  apps?: Record<string, number>;
  adaptPenalty?: number;
}
export interface Athlete {
  player: Player;
  position: Position;
  role: PositionRoleId;
  skills: PlayerSkills;
  stamina: number;
}
export interface MatchTeamContext {
  club: Club;
  style: TacticalStyleId;
  xi: Athlete[];
  bench: Player[];
  leaders: ReturnType<typeof resolveActiveLineLeaders>;
  apps: Record<string, number>;
  adaptPenalty: number;
}
export interface MatchContext {
  fixture: MatchFixture;
  home: MatchTeamContext;
  away: MatchTeamContext;
  matchSeed: number;
  advisorySeed: number;
  knockout?: boolean;
  aggregateDiff?: number;
}
export function refreshTeam(t: MatchTeamContext) {
  t.leaders = resolveActiveLineLeaders(
    t.xi.map(({ player: p, position }) => ({
      playerId: p.id,
      primaryPosition: p.primaryPosition,
      slotPosition: position,
      ovr: calculateOVR(p.skills, p.primaryPosition),
      leadership: p.skills.leadership,
      apps: t.apps[p.id] ?? 0,
      linePerkId: p.linePerkId,
    })),
  );
  for (const a of t.xi) {
    const p = a.player,
      leader = t.leaders[POSITION_LINE[a.position]];
    const fit = calculateTacticalFit(p, t.style, a.role, t.club.staffLevels.analyst, t.adaptPenalty);
    const nerves = p.age <= 20 ? 3 * (1 + ACADEMY_LEVELS[t.club.staffLevels.academy].youthNervesShield) : 0;
    const base = fit.fitSkillDelta + ((p.morale ?? 50) - 50) / 20 - (100 - a.stamina) / 15 - nerves;
    for (const k of SKILL_KEYS) {
      const bonus =
        leader?.linePerkId &&
        leader.linePerkId !== 'gk_penalty_specialist' &&
        LINE_PERKS[leader.linePerkId].keySkills.includes(k)
          ? 2 * calculatePerkScale(leader.leadership)
          : 0;
      a.skills[k] = clampEffectiveSkill(p.skills[k], base + bonus);
    }
  }
}
export function athlete(player: Player, position: Position, role: PositionRoleId = 'default'): Athlete {
  return { player, position, role, skills: { ...player.skills }, stamina: player.staminaNow ?? 100 };
}
export function buildMatchTeamContext(selection: Selection, fixture: MatchFixture): MatchTeamContext {
  const { club, xi, bench } = selection;
  const check = validatePreKickoff(club, xi, bench, fixture);
  if (!check.valid) throw Error(check.issues.map((x) => x.code).join(','));
  const team: MatchTeamContext = {
    club,
    style: selection.styleId,
    bench: [...bench],
    leaders: {},
    apps: selection.apps ?? {},
    adaptPenalty: selection.adaptPenalty ?? 0,
    xi: xi.map((x) => athlete(x.player, x.slotPosition, selection.roles?.[x.player.id])),
  };
  refreshTeam(team);
  return team;
}
export function createMatchContext(
  fixture: MatchFixture,
  home: Selection,
  away: Selection,
  matchSeed: number,
): MatchContext {
  if (home.club.id !== fixture.homeClubId || away.club.id !== fixture.awayClubId)
    throw Error('Incorrect fixture sides');
  return {
    fixture,
    home: buildMatchTeamContext(home, fixture),
    away: buildMatchTeamContext(away, fixture),
    matchSeed,
    advisorySeed: advisorySeed(matchSeed),
    knockout: fixture.competitionType === 'cup' || !!fixture.isNeutralFinal,
  };
}

import { getClubStars, calculateMonthlyClubOpEx } from '../math/opex';
import { NPC_STADIUM_SURPLUS_SPEND } from '../config/competitions';
import { CLUB_OPEX_CONFIG } from '../config/opex';
import { applyDebtModeGuards, orderStadiumUpgrade } from '../rules/stadiumFinance';
import { calculateOVR } from '../math/ovr';
import { recentlySignedLock } from '../rules/squadGuards';
import type { Club, Player, StadiumLevel } from '../types';

export function npcFinanceStaff(
  input: Club,
  players: Record<string, Player>,
  annualSurplus: number,
  dayIndex: number,
  absoluteDay = dayIndex,
) {
  if (input.isPlayerClub) throw Error('NPC policy requires AI club');
  const level = getClubStars(input.reputation);
  const guards = applyDebtModeGuards({
    ...input,
    staffLevels: { analyst: level, fitness: level, medical: level, academy: level, scouting: level },
  });
  let club = guards.club;
  const budget = Math.max(0, annualSurplus) * NPC_STADIUM_SURPLUS_SPEND;
  if (
    !guards.debtMode &&
    club.stadiumLevel < 11 &&
    CLUB_OPEX_CONFIG[(club.stadiumLevel + 1) as StadiumLevel].upgradeCost <= budget
  )
    club = orderStadiumUpgrade(club, dayIndex).club;
  const squad = club.squadIds.map((id) => players[id]!);
  let keepers = squad.filter((p) => p.primaryPosition === 'GK').length;
  const surplus: string[] = [];
  if (guards.debtMode)
    for (const p of squad.sort((a, b) => b.contract.wage - a.contract.wage)) {
      if (squad.length - surplus.length <= 18) break;
      if (
        p.contract.loan ||
        p.contract.hasPendingTransfer ||
        recentlySignedLock(p, absoluteDay) ||
        calculateOVR(p.skills, p.primaryPosition) >= 95
      )
        continue;
      if (p.primaryPosition === 'GK') {
        if (keepers <= 3) continue;
        keepers--;
      }
      surplus.push(p.id);
    }
  return {
    ...guards,
    club,
    missionsLocked: guards.debtMode,
    surplus,
    monthly: calculateMonthlyClubOpEx(club, players),
  };
}

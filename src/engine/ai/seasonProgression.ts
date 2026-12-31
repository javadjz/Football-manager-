import { guardOvrDrift, annualReputation } from '../rules/rolloverRegenAwards';
import { progressClubPlayers, type SeasonPerformance } from './playerProgression';
import type { WorldState } from '../types';
import type { RngProvider } from '../interfaces';
export { annualReputation, guardOvrDrift };
export { progressPlayer, type SeasonPerformance } from './playerProgression';
export function progressSeason(
  s: WorldState,
  rng: RngProvider,
  stats: Record<string, SeasonPerformance>,
  repChanges: Record<string, number> = {},
) {
  const next = {
    ...s,
    players: progressClubPlayers(s, rng, stats),
    clubs: { ...s.clubs },
    ovrDriftBaseline: { ...s.ovrDriftBaseline },
  };
  for (const c of Object.values(s.clubs)) {
    next.clubs[c.id] = { ...c, reputation: annualReputation(c.reputation, repChanges[c.id] ?? 0) };
  }
  guardOvrDrift(next);
  return next;
}

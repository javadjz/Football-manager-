import { COMMERCIAL_CONFIG as C } from '../config/commercial';
import type { Club } from '../types';
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export function getFanCount(club: Pick<Club, 'reputation' | 'fanCount'>): number {
  return Math.round(clamp(Number.isFinite(club.fanCount) ? club.fanCount! : C.maxFans * (club.reputation / 100) ** C.initialFanExponent, 1, C.maxFans));
}
export function rankMerit(rank: number, teams: number): number {
  return 1 - (clamp(rank, 1, Math.max(2, teams)) - 1) / (Math.max(2, teams) - 1);
}
export function annualCommercialRevenue(club: Club, leagueSize: number) {
  const fans = getFanCount(club);
  const merit = rankMerit(club.previousLeagueRank ?? Math.ceil(leagueSize / 2), leagueSize);
  const broadcast = (C.broadcastBase + C.broadcastPerMillionFans * fans / 1e6)
    * (C.rankFloor + C.rankPremium * merit) * C.marketMultiplier[club.leagueId as keyof typeof C.marketMultiplier];
  const shirts = Math.floor(fans * C.annualShirtConversion * (0.75 + 0.5 * merit));
  return { fans, merit, broadcast, shirts, merchandise: shirts * C.netEurosPerShirt / 1e6 };
}
export function updateFansAfterSeason(club: Club, rank: number, leagueSize: number): void {
  const merit = rankMerit(rank, leagueSize);
  const expected = getFanCount({ reputation: club.reputation });
  const fans = getFanCount(club);
  const growth = clamp((merit - 0.5) * 0.14 + (expected / Math.max(1, fans) - 1) * 0.04, C.fanGrowthMin, C.fanGrowthMax);
  club.fanCount = Math.round(clamp(fans * (1 + growth), 1, C.maxFans));
  club.previousLeagueRank = rank;
}

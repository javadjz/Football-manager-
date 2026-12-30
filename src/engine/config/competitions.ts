import type { LeagueId } from '../types/enums';
import type { ClubStars } from './opex';

export interface LeagueCompetitionConfig {
  id: LeagueId;
  clubCount: 16 | 18 | 20;
  cupPrizePool: number;
  uclBerths: number;
}

export const LEAGUE_CONFIG = [
  { id: 'ENG_1', clubCount: 20, cupPrizePool: 37.5, uclBerths: 5 },
  { id: 'ESP_1', clubCount: 20, cupPrizePool: 37.5, uclBerths: 5 },
  { id: 'ITA_1', clubCount: 20, cupPrizePool: 37.5, uclBerths: 5 },
  { id: 'FRA_1', clubCount: 20, cupPrizePool: 37.5, uclBerths: 4 },
  { id: 'GER_1', clubCount: 18, cupPrizePool: 36.5, uclBerths: 4 },
  { id: 'POR_1', clubCount: 18, cupPrizePool: 36.5, uclBerths: 4 },
  { id: 'NED_1', clubCount: 18, cupPrizePool: 36.5, uclBerths: 3 },
  { id: 'IRN_1', clubCount: 16, cupPrizePool: 35.5, uclBerths: 2 },
] as const satisfies readonly LeagueCompetitionConfig[];

export const LEAGUE_CLUB_COUNT = LEAGUE_CONFIG.reduce((sum, row) => sum + row.clubCount, 0);
export const LEAGUE_MATCH_COUNT = LEAGUE_CONFIG.reduce((sum, row) => sum + row.clubCount * (row.clubCount - 1), 0);
export const DOMESTIC_CUP_MATCH_COUNT = LEAGUE_CONFIG.reduce((sum, row) => sum + row.clubCount - 1, 0);
export const CUP_PRIZE_POOL = LEAGUE_CONFIG.reduce((sum, row) => sum + row.cupPrizePool, 0);

export const UCL_BERTH_ALLOCATION = LEAGUE_CONFIG.map(row => row.uclBerths);
export const UCL_TEAM_COUNT = 32;
export const UCL_GROUP_COUNT = 8;
export const UCL_GROUP_MATCH_COUNT = 96;
export const UCL_KNOCKOUT_MATCH_COUNT = 29;
export const UCL_MATCH_COUNT = UCL_GROUP_MATCH_COUNT + UCL_KNOCKOUT_MATCH_COUNT;
export const SEASON_MATCH_COUNT = LEAGUE_MATCH_COUNT + DOMESTIC_CUP_MATCH_COUNT + UCL_MATCH_COUNT;

/** Amounts in €M. A draw pays 1.25 per team, so every group match distributes 2.5. */
export const UCL_PRIZES = {
  participation: 15, groupWin: 2.5, groupDrawPerClub: 1.25,
  roundOf16: 8, quarterFinal: 10, semiFinal: 15, final: 15, winner: 16,
} as const;
export const UCL_PRIZE_POOL =
  UCL_TEAM_COUNT * UCL_PRIZES.participation +
  UCL_GROUP_MATCH_COUNT * UCL_PRIZES.groupWin +
  16 * UCL_PRIZES.roundOf16 + 8 * UCL_PRIZES.quarterFinal +
  4 * UCL_PRIZES.semiFinal + 2 * UCL_PRIZES.final + UCL_PRIZES.winner;
export const UCL_PRIZE_POOL_CAP = 1034;

export const REPUTATION_STAR_BANDS: Readonly<Record<ClubStars, readonly [number, number]>> = {
  1: [1, 29], 2: [30, 49], 3: [50, 69], 4: [70, 84], 5: [85, 100],
};
export const REPUTATION_ANNUAL_CHANGE_CAP = 6;
export const REPUTATION_CHANGES = {
  leagueTitle: [3, 4], cupWinner: 2, uclWinner: 6, uclKnockout: [1, 2], leagueLast: -3, persistentDebt: -2,
} as const;

export const FIVE_STAR_SPONSOR_BAND = [65, 85] as const;
export const SPONSOR_INSTALLMENTS = { 7: 0.50, 11: 0.25, 3: 0.25 } as const;
export const LAST_PLACE_SPONSOR_DROP = 0.35;
export const NPC_STADIUM_SURPLUS_SPEND = 0.35;
export const SEASON_ONE_SCOUTING_BUDGET = 1.2;

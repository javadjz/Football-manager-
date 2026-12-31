import type { LogEntry, SaveSlotId } from '../interfaces';
import type { Club } from './club';
import type { LeagueId, RegionBucket, SlotType } from './enums';
import type { AppliedMatchCommand, MatchFixture, MatchResult, PenaltyShootoutResult } from './match';
import type { Player } from './player';

export interface StandingsRow {
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export interface League {
  id: LeagueId;
  name: string;
  season: number;
  clubIds: string[];
  standings: StandingsRow[];
  fixtures: MatchFixture[];
  results: Record<string, MatchResult>;
}

export type FixtureParticipant =
  | { kind: 'club'; clubId: string }
  | { kind: 'winner'; tieId: string }
  | { kind: 'group'; groupId: string; rank: 1 | 2 };

export interface KnockoutFixturePlan {
  id: string;
  tieId: string;
  competitionId: string;
  competitionType: 'cup' | 'ucl';
  leagueId?: LeagueId;
  season: number;
  slot: SlotType;
  dayIndex: number;
  home: FixtureParticipant;
  away: FixtureParticipant;
  neutralFinal: boolean;
}

export interface KnockoutRound {
  id: string;
  fixtureIds: string[];
  qualifiedClubIds: string[];
}

export interface CupState {
  id: string;
  leagueId: LeagueId;
  season: number;
  clubIds: string[];
  fixtures: MatchFixture[];
  results: Record<string, MatchResult>;
  knockoutRounds: KnockoutRound[];
  knockoutPlans: KnockoutFixturePlan[];
  winnerClubId: string | null;
}

export interface UclGroup {
  id: string;
  clubIds: string[];
  standings: StandingsRow[];
  fixtureIds: string[];
}

export type UclPots = readonly [readonly string[], readonly string[], readonly string[], readonly string[]];

export interface UclState {
  season: number;
  pots: UclPots;
  groups: UclGroup[];
  knockoutRounds: KnockoutRound[];
  knockoutPlans: KnockoutFixturePlan[];
  fixtures: MatchFixture[];
  results: Record<string, MatchResult>;
  winnerClubId: string | null;
}

export interface CompetitionState {
  leagues: Record<LeagueId, League>;
  cups: Record<string, CupState>;
  ucl: UclState | null;
}

/** Compact completed-season history. No raw event logs, media or per-minute snapshots. */
export interface ArchivedMatchScore {
  fixtureId: string;
  competitionId: string;
  homeClubId: string;
  awayClubId: string;
  dayIndex: number;
  homeScore: number;
  awayScore: number;
  matchSeed: number;
  penalties?: PenaltyShootoutResult;
  appliedCommands: AppliedMatchCommand[];
}
export interface ArchivedPlayerSeason {
  appearances: number;
  minutes: number;
  goals: number;
  assists: number;
  averageRating: number;
}
export interface ArchivedSeason {
  season: number;
  standings: Record<LeagueId, StandingsRow[]>;
  cupWinners: Record<string, string | null>;
  uclWinner: string | null;
  scores: ArchivedMatchScore[];
  playerStats: Record<string, ArchivedPlayerSeason>;
}

export type TransferOfferStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'expired';

export interface TransferOffer {
  id: string;
  playerId: string;
  fromClubId: string | null;
  toClubId: string;
  kind: 'transfer' | 'loan' | 'free_agent' | 'scout_pool' | 'bosman';
  /** Monetary values are millions of euros; wage is annual. */
  fee: number;
  wage: number;
  signingBonus: number;
  expiresJuneYear: number;
  createdDayIndex: number;
  expiresDayIndex: number;
  status: TransferOfferStatus;
  /** Explicit approval for a transfer out of the player-controlled club. */
  sellerApproved?: boolean;
  loanReturn?: { season: number; slot: SlotType };
}

export interface ScoutCountryState {
  countryId: string;
  regionBucket: RegionBucket;
  scoutedPlayerIds: string[];
  lastScoutedDayIndex: number | null;
  /** Monotonic serial for on-demand discoveries; missing in legacy saves. */
  generatedTalentCount?: number;
}

export interface FreeAgentEntry {
  playerId: string;
  releasedDayIndex: number;
  releasedSeason: number;
}

export interface AwardRecord {
  id: string;
  season: number;
  award: 'golden_boot' | 'ballon_dor';
  playerId: string;
  clubId: string | null;
  competitionId?: string;
}

export interface RolloverState {
  phase: 'idle' | 'in_progress' | 'completed';
  season: number;
  completedSteps: string[];
  idempotencyKey: string;
}

type Enumerate<N extends number, A extends number[] = []> = A['length'] extends N
  ? A[number]
  : Enumerate<N, [...A, A['length']]>;

export type CalendarWeek = Exclude<Enumerate<44>, 0>;

export interface CalendarState {
  season: number;
  dayIndex: number;
  utcYear: number;
  isLeapYear: boolean;
  currentCW: CalendarWeek;
}

type UpTo<T, N extends number, A extends readonly T[] = readonly []> = A['length'] extends N
  ? A
  : A | UpTo<T, N, readonly [...A, T]>;

export type ErrorsLog = UpTo<LogEntry, 20>;

export interface CareerInboxAlert {
  id: string;
  message: string;
  read: boolean;
}

export interface WorldState {
  saveVersion: number;
  dataSeason: number;
  careerSeed: number;
  playerClubId: string;
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  scoutPoolIds: string[];
  scoutCountries: Record<string, ScoutCountryState>;
  freeAgentIds: string[];
  freeAgents: Record<string, FreeAgentEntry>;
  offers: Record<string, TransferOffer>;
  lastOffersResolvedDay?: string;
  preparedDay?: string;
  awards: AwardRecord[];
  competitions: CompetitionState;
  seasonHistory?: ArchivedSeason[];
  calendar: CalendarState;
  rolloverState: RolloverState;
  /** Baseline OVR by player ID for seasonal drift monitoring. */
  ovrDriftBaseline: Record<string, number>;
  lastMatchSeed: number | null;
  errorsLog: ErrorsLog;
  inbox?: CareerInboxAlert[];
  january?: { season: number; steps: string[]; bosmanOpen: boolean; windowOpen: boolean };
  mandatorySquadQueue?: string[];
  academyQueue?: string[];
  settlement?: {
    season: number;
    grossPrizes?: Record<string, number>;
    reputation?: Record<string, number>;
    retiringIds?: string[];
    minutes18Months?: Record<string, { played: number; possible: number }>;
  };
}

export interface SaveSlotMeta {
  slotId: SaveSlotId;
  saveVersion: number;
  dataSeason: number;
  playerClubId: string;
  clubName: string;
  season: number;
  dayIndex: number;
  createdUtcMs: number;
  updatedUtcMs: number;
}

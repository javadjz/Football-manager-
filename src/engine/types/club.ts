import type { AutoTriageMode, CampTier, LeagueId, RegionBucket, TrainingMode, TravelTier } from './enums';
import type { ClubTactics, FormationId, TacticalStyleId } from './match';
import type { SkillCategory } from './player';

type Enumerate<N extends number, A extends number[] = []> = A['length'] extends N
  ? A[number]
  : Enumerate<N, [...A, A['length']]>;

export type ClubReputation = Exclude<Enumerate<101>, 0>;
export type StadiumLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
export type StaffLevel = 1 | 2 | 3 | 4 | 5;
export type StaffDepartment = 'analyst' | 'fitness' | 'medical' | 'academy' | 'scouting';

export interface ClubColors {
  primary: string;
  secondary: string;
}

export interface StadiumVisualSelection {
  modelId: string;
  pitchId: string;
}

export interface StadiumUpgradePending {
  visual?: StadiumVisualSelection;
  targetLevel: StadiumLevel;
  /** Deposit already paid, in millions of euros. */
  depositPaid: number;
  orderedDayIndex: number;
}

export type StaffLevels = Record<StaffDepartment, StaffLevel>;

export interface StaffSettings {
  autoTriageMode: AutoTriageMode;
  adviceEnabled: Record<StaffDepartment, boolean>;
}

export interface ScoutMission {
  id: string;
  regionBucket: RegionBucket;
  countryCode: string;
  lockedSlot: boolean;
  slotIndex: number;
  startedDayIndex: number;
  completionDayIndex: number;
  /** Committed scouting cost in millions of euros. */
  cost: number;
  restrictedPaid: number;
  cashPaid: number;
}

export interface OpexPolicies {
  preSeasonCampTier: CampTier;
  travelTier: TravelTier;
}

/** All ledger amounts are in millions of euros; costs are nonnegative. */
export interface FinancialAccrual {
  income: number;
  /** Breakdown of income; optional on legacy saves. */
  broadcastIncome?: number;
  merchandiseIncome?: number;
  wages: number;
  signingBonuses: number;
  transferExpenses: number;
  scoutingExpenses: number;
  staffExpenses: number;
  stadiumExpenses: number;
  campExpenses: number;
  travelExpenses: number;
  otherExpenses: number;
}

export interface MonthlyLedgerEntry extends FinancialAccrual {
  year: number;
  month: number;
  closingCash: number;
}

type UpTo<T, N extends number, A extends readonly T[] = readonly []> = A['length'] extends N
  ? A
  : A | UpTo<T, N, readonly [...A, T]>;

/** At most the latest twelve closed months, ordered oldest to newest. */
export type MonthlyLedger = UpTo<MonthlyLedgerEntry, 12>;

export interface SeasonalLedgerSummary extends FinancialAccrual {
  season: number;
  openingCash: number;
  closingCash: number;
}

export interface TeamRoles {
  captain: string | null;
  viceCaptain: string | null;
  penaltyTaker: string | null;
  freeKickTaker: string | null;
  cornerLeftTaker: string | null;
  cornerRightTaker: string | null;
}

/** Player IDs map to individually selected training categories. */
export type IndividualFocusMap = Partial<Record<string, SkillCategory>>;

export interface Club {
  id: string;
  name: string;
  shortName: string;
  leagueId: LeagueId;
  isPlayerClub: boolean;
  reputation: ClubReputation;
  colors: ClubColors;
  stadiumLevel: StadiumLevel;
  stadiumVisual?: StadiumVisualSelection;
  stadiumUpgradePending?: StadiumUpgradePending;
  /** All financial fields are in millions of euros. */
  cash: number;
  restrictedScoutingBudget: number;
  sponsorAnnual: number;
  /** Persistent social-media followers and prior domestic finishing position. */
  fanCount?: number;
  previousLeagueRank?: number;
  /** Long-term recruitment target, measured from the initial squad. */
  npcStrengthTarget?: number;
  npcFormationId?: FormationId;
  npcStyleId?: TacticalStyleId;
  debtSeasons: number;
  squadIds: string[];
  academyIds: string[];
  staffLevels: StaffLevels;
  staffSettings: StaffSettings;
  activeScoutMissions: ScoutMission[];
  opexPolicies: OpexPolicies;
  currentMonthAccrued: FinancialAccrual;
  monthlyLedger: MonthlyLedger;
  seasonalLedgerSummary: SeasonalLedgerSummary;
  teamRoles: TeamRoles;
  tactics?: ClubTactics;
  trainingMode: TrainingMode;
  individualFocusMap: IndividualFocusMap;
}

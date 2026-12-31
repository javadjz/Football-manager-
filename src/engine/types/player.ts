import type { CompetitionType, InjurySeverity, Position, RegionBucket, SlotType } from './enums';
import type { LinePerkId } from './match';

/** Exactly 8 skill categories, each with 6 unique skills. */
export const SKILLS_BY_CATEGORY = {
  pace: ['acceleration', 'sprintSpeed', 'speedWithBall', 'agility', 'balance', 'reactions'],
  physical: ['stamina', 'strength', 'jumping', 'aggression', 'naturalFitness', 'workRate'],
  shooting: ['finishing', 'shotPower', 'longShots', 'volleys', 'heading', 'penalties'],
  passing: ['shortPassing', 'longPassing', 'throughBalls', 'crossing', 'freeKickAccuracy', 'curve'],
  dribbling: ['firstTouch', 'dribbling', 'closeControl', 'ballRetention', 'flair', 'bodyFeints'],
  defending: [
    'standingTackle',
    'slidingTackle',
    'interceptions',
    'marking',
    'defensivePositioning',
    'shotBlocking',
  ],
  mental: ['vision', 'composure', 'attackPositioning', 'decisions', 'concentration', 'leadership'],
  goalkeeping: ['gkDiving', 'gkHandling', 'gkReflexes', 'gkPositioning', 'gkKicking', 'gkCommand'],
} as const;

export type SkillCategory = keyof typeof SKILLS_BY_CATEGORY;
export type SkillId = (typeof SKILLS_BY_CATEGORY)[SkillCategory][number];
export type PlayerSkills = Record<SkillId, number>;

export interface DerivedHiddenTraits {
  bigMatches: number;
  consistency: number;
  discipline: number;
  injuryProneness: number;
  teamwork: number;
  ambition: number;
  loyalty: number;
  adaptability: number;
}

export type PreferredFoot = 'left' | 'right';
export type WeakFootStars = 1 | 2 | 3 | 4 | 5;

export interface LoanContract {
  fromClubId: string;
  toClubId: string;
  returnSeason: number;
  returnSlot: SlotType;
}

export interface Contract {
  /** Wage in millions of euros per year. */
  wage: number;
  expiresJuneYear: number;
  /** Signing bonus in millions of euros. */
  signingBonus: number;
  isOnFarewellContract: boolean;
  farewellEndSeason?: number;
  hasPendingTransfer: boolean;
  loan?: LoanContract;
}

export interface PortraitRef {
  portraitType: 'real' | 'fictional';
  portraitCatalogId?: string;
  variantGroupId?: string;
  isPortraitRevealed: boolean;
  regionBucket: RegionBucket;
}

export interface RegenFields {
  rootPlayerId: string;
  generation: number;
  originClubId: string;
}

export interface PlayerFlags {
  hasGoldenBootBoost: boolean;
  hasBallonDorBoost: boolean;
  recentlySignedUntilDay?: number;
  isTemporaryMatchPlayer: boolean;
}

export type PlayerTraitId = string;
export type PlayerTraits =
  | readonly []
  | readonly [PlayerTraitId]
  | readonly [PlayerTraitId, PlayerTraitId]
  | readonly [PlayerTraitId, PlayerTraitId, PlayerTraitId];

export type HiddenModifier =
  -10 | -9 | -8 | -7 | -6 | -5 | -4 | -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type HiddenModifiers = Partial<Record<keyof DerivedHiddenTraits, HiddenModifier>>;

export interface PlayerInjury {
  severity: InjurySeverity;
  /** Season-relative day recovery becomes effective. */
  recoveryDayIndex: number;
}

export interface CompetitionDiscipline {
  cumulativeYellows: number;
  seasonYellows: number;
  seasonReds: number;
  suspensionMatches: number;
  resetYellowsOnServe: boolean;
}

export interface Player extends RegenFields, PlayerFlags {
  id: string;
  name: string;
  clubId: string | null;
  nationality: string;
  age: number;
  /** Optional verified height in centimetres; unknown heights are not fabricated. */
  heightCm?: number;
  primaryPosition: Position;
  secondaryPositions: Position[];
  skills: PlayerSkills;
  /** True potential is private to the engine; derived traits are calculated live. */
  potential: number;
  preferredFoot: PreferredFoot;
  weakFootStars: WeakFootStars;
  contract: Contract;
  portrait: PortraitRef;
  /** Identifier into the line-perk catalogue, not an embedded object. */
  linePerkId: LinePerkId | null;
  playerTraits: PlayerTraits;
  hiddenModifiers: HiddenModifiers;
  injury?: PlayerInjury;
  staminaNow?: number;
  morale?: number;
  matchXp?: number;
  trainingXp?: number;
  discipline?: Partial<Record<CompetitionType, CompetitionDiscipline>>;
}

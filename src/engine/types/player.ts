import type { Position, RegionBucket, SlotType } from './enums';

/** Exactly 8 skill categories, each with 6 unique skills. */
export const SKILLS_BY_CATEGORY = {
  technical: ['ballControl', 'dribbling', 'firstTouch', 'technique', 'crossing', 'longShots'],
  finishing: ['finishing', 'shotPower', 'heading', 'volleys', 'penalties', 'freeKicks'],
  passing: ['shortPassing', 'longPassing', 'vision', 'throughBalls', 'passingAccuracy', 'creativity'],
  defending: ['standingTackle', 'slidingTackle', 'marking', 'interceptions', 'blocking', 'defensivePositioning'],
  physical: ['acceleration', 'pace', 'strength', 'stamina', 'agility', 'balance'],
  mental: ['composure', 'decisions', 'concentration', 'anticipation', 'workRate', 'teamwork'],
  movement: ['offTheBall', 'positioning', 'reactions', 'jumpingReach', 'attackingAwareness', 'pressing'],
  goalkeeping: ['reflexes', 'handling', 'diving', 'kicking', 'oneOnOnes', 'commandOfArea'],
} as const;

export type SkillCategory = keyof typeof SKILLS_BY_CATEGORY;
export type SkillId = (typeof SKILLS_BY_CATEGORY)[SkillCategory][number];
export type PlayerSkills = Record<SkillId, number>;

export interface DerivedHiddenTraits {
  professionalism: number;
  ambition: number;
  adaptability: number;
  consistency: number;
  pressureHandling: number;
  injuryProneness: number;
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

export type HiddenModifier = -10 | -9 | -8 | -7 | -6 | -5 | -4 | -3 | -2 | -1 |
  0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type HiddenModifiers = Partial<Record<keyof DerivedHiddenTraits, HiddenModifier>>;

export interface Player extends RegenFields, PlayerFlags {
  id: string;
  name: string;
  clubId: string | null;
  nationality: string;
  age: number;
  primaryPosition: Position;
  secondaryPositions: Position[];
  skills: PlayerSkills;
  derivedHiddenTraits: DerivedHiddenTraits;
  preferredFoot: PreferredFoot;
  weakFootStars: WeakFootStars;
  contract: Contract;
  portrait: PortraitRef;
  /** Identifier into the line-perk catalogue, not an embedded object. */
  linePerkId: string | null;
  playerTraits: PlayerTraits;
  hiddenModifiers: HiddenModifiers;
}

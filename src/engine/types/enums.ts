export const POSITIONS = [
  'GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'CDM', 'CM',
  'CAM', 'LM', 'RM', 'LW', 'RW', 'CF', 'ST',
] as const;
export type Position = (typeof POSITIONS)[number];

export const OVR_POSITION_GROUPS = [
  'GK', 'CB', 'FB', 'WB', 'DM', 'CM', 'AM', 'WM', 'W', 'CF', 'ST',
] as const;
export type OvrPositionGroup = (typeof OVR_POSITION_GROUPS)[number];

export const POSITION_LINES = ['GK', 'DEF', 'MID', 'ATK'] as const;
export type PositionLine = (typeof POSITION_LINES)[number];
export type PositionGroup = OvrPositionGroup | PositionLine;

/** Stable identifier supplied by the league data catalogue. */
export type LeagueId = string;

export const COMPETITION_TYPES = ['league', 'cup', 'ucl'] as const;
export type CompetitionType = (typeof COMPETITION_TYPES)[number];

export const SLOT_TYPES = ['A', 'B'] as const;
export type SlotType = (typeof SLOT_TYPES)[number];

export const REGION_BUCKETS = [
  'IRN_WEST_ASIA',
  'NORTH_AFRICA',
  'WEST_AFRICA',
  'CENTRAL_SOUTH_AFRICA',
  'MEDITERRANEAN_EUR',
  'WESTERN_CENTRAL_EUR',
  'NORDIC_NORTH_EUR',
  'EASTERN_EUR_BALKANS',
  'SOUTHERN_CONE_LATAM',
  'BRA_AFRO_MIXED_LATAM',
  'ANDEAN_MESO_AM',
  'EAST_ASIA',
] as const;
export type RegionBucket = (typeof REGION_BUCKETS)[number];

export const INJURY_SEVERITIES = ['LIGHT_KNOCK', 'MINOR', 'MODERATE', 'SEVERE'] as const;
export type InjurySeverity = (typeof INJURY_SEVERITIES)[number];

export const TRAINING_MODES = ['RECOVERY', 'LIGHT', 'BALANCED', 'INTENSIVE'] as const;
export type TrainingMode = (typeof TRAINING_MODES)[number];

export const CAMP_TIERS = ['NONE', 'BASIC', 'STANDARD', 'PREMIUM'] as const;
export type CampTier = (typeof CAMP_TIERS)[number];

export const TRAVEL_TIERS = ['ECONOMY', 'STANDARD', 'PREMIUM'] as const;
export type TravelTier = (typeof TRAVEL_TIERS)[number];

export const AUTO_TRIAGE_MODES = ['MANUAL', 'CONSERVATIVE', 'BALANCED', 'AGGRESSIVE'] as const;
export type AutoTriageMode = (typeof AUTO_TRIAGE_MODES)[number];

export const ALERT_PRIORITIES = ['CRITICAL', 'TACTICAL', 'INFO'] as const;
export type AlertPriority = (typeof ALERT_PRIORITIES)[number];

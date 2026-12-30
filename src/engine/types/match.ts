import type {
  AlertPriority,
  AutoTriageMode,
  CompetitionType,
  LeagueId,
  Position,
  PositionLine,
  SlotType,
  TrainingMode,
} from './enums';
import type { StaffDepartment } from './club';

export const TACTICAL_STYLE_IDS = [
  'possession_control',
  'gegenpress',
  'low_block_counter',
  'wing_play',
  'direct_route',
  'balanced_midblock',
] as const;
export type TacticalStyleId = (typeof TACTICAL_STYLE_IDS)[number];

export const POSITION_ROLE_IDS = [
  'default',
  'sweeper_keeper',
  'traditional_shot_stopper',
  'ball_playing_cb',
  'stopper_cb',
  'cover_cb',
  'attacking_overlap',
  'inverted_fb',
  'stay_back_fb',
  'anchor_man',
  'deep_lying_playmaker',
  'ball_winning_mid',
  'box_to_box',
  'mezzala_runner',
  'holding_controller',
  'classic_no10',
  'shadow_striker',
  'inside_forward',
  'traditional_winger',
  'tracking_wide_mid',
  'poacher',
  'target_man',
  'false_nine',
] as const;
export type PositionRoleId = (typeof POSITION_ROLE_IDS)[number];

export const LINE_PERK_IDS = [
  'gk_wall_reflex',
  'gk_air_command',
  'gk_sweeper_libero',
  'gk_penalty_specialist',
  'def_iron_wall',
  'def_offside_trap',
  'def_aerial_fortress',
  'def_ball_playing',
  'mid_maestro',
  'mid_press_engine',
  'mid_shield_breaker',
  'mid_visionary',
  'atk_clinical_killer',
  'atk_counter_spear',
  'atk_target_beacon',
  'atk_chaos_creator',
] as const;
export type LinePerkId = (typeof LINE_PERK_IDS)[number];

export const FORMATION_IDS = [
  '4-3-3-holding',
  '4-3-3-attack',
  '4-2-3-1',
  '4-4-2-flat',
  '4-4-2-diamond',
  '4-4-1-1',
  '4-1-4-1',
  '4-3-1-2',
  '3-5-2',
  '3-4-3',
  '5-3-2',
] as const;
export type FormationId = (typeof FORMATION_IDS)[number];

export interface LineupSlot {
  playerId: string;
  position: Position;
  roleId: PositionRoleId;
}

export interface ClubTactics {
  formationId: FormationId;
  styleId: TacticalStyleId;
  startingXI: LineupSlot[];
  benchIds: string[];
  linePerks: Partial<Record<PositionLine, LinePerkId>>;
}

export type MatchCommandType = 'sub' | 'style' | 'role' | 'triage' | 'training';

export interface MatchCommandPayloads {
  sub: { clubId: string; outPlayerId: string; inPlayerId: string };
  style: { clubId: string; styleId: TacticalStyleId };
  role: { clubId: string; playerId: string; roleId: PositionRoleId };
  triage: { clubId: string; mode: AutoTriageMode; playerId?: string };
  training: { clubId: string; mode: TrainingMode };
}

export type AppliedMatchCommand = {
  [K in MatchCommandType]: {
    minute: number;
    type: K;
    payload: MatchCommandPayloads[K];
  };
}[MatchCommandType];

/** JSON-compatible payload values only; no binary or platform objects. */
export type MatchPayloadValue =
  | string
  | number
  | boolean
  | null
  | readonly MatchPayloadValue[]
  | { readonly [key: string]: MatchPayloadValue };

export type MatchPayload = Readonly<Record<string, MatchPayloadValue>>;

export interface StaffAdviceEvent {
  id: string;
  dept: StaffDepartment;
  priority: AlertPriority;
  minute: number;
  payload: MatchPayload;
  dismissLockMinutes: number;
}

export interface MatchFixture {
  id: string;
  competitionId: string;
  competitionType: CompetitionType;
  leagueId?: LeagueId;
  season: number;
  slot: SlotType;
  dayIndex: number;
  homeClubId: string;
  awayClubId: string;
  isNeutralFinal?: boolean;
}

export type MatchEventType =
  | 'cross'
  | 'offside'
  | 'corner'
  | 'foul'
  | 'shootout'
  | 'second_yellow'
  | 'kickoff'
  | 'goal'
  | 'own_goal'
  | 'shot'
  | 'save'
  | 'yellow_card'
  | 'red_card'
  | 'injury'
  | 'substitution'
  | 'half_time'
  | 'extra_time'
  | 'penalty'
  | 'full_time';

export interface MatchEvent {
  id: string;
  minute: number;
  type: MatchEventType;
  clubId?: string;
  playerId?: string;
  relatedPlayerId?: string;
  payload?: MatchPayload;
}

export interface TeamMatchStats {
  goals: number;
  xG: number;
  shots: number;
  shotsOnTarget: number;
  possession: number;
  passes: number;
  passesCompleted: number;
  corners: number;
  fouls: number;
  yellowCards: number;
  redCards: number;
  saves: number;
}

export interface MatchStats {
  home: TeamMatchStats;
  away: TeamMatchStats;
}

export interface PlayerMatchLine {
  playerId: string;
  clubId: string;
  position: Position;
  minutesPlayed: number;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  xG: number;
  passes: number;
  passesCompleted: number;
  tackles: number;
  saves: number;
  yellowCards: number;
  redCard: boolean;
  rating: number;
}

export interface PenaltyShootoutResult {
  home: number;
  away: number;
}

export interface MatchResult {
  fixtureId: string;
  homeScore: number;
  awayScore: number;
  homeXg: number;
  awayXg: number;
  stats: MatchStats;
  events: MatchEvent[];
  playerLines: PlayerMatchLine[];
  ratings: Record<string, number>;
  motmPlayerId: string | null;
  finalStamina?: Record<string, number>;
  scoutingNotes?: string[];
  /** Match revenue in millions of euros. */
  revenue: number;
  matchSeed: number;
  appliedCommands: AppliedMatchCommand[];
  staffNotes: StaffAdviceEvent[];
  isExtraTime: boolean;
  penalties?: PenaltyShootoutResult;
}

import type { SkillCategory, SkillId } from '../types/player';
import { TACTICAL_STYLE_IDS, type TacticalStyleId } from '../types/match';

export type MotorModifiers = Readonly<{
  attack: number; midfield: number; defense: number; goalkeeping: number; pressing: number; staminaDrain: number;
}>;
export const NEUTRAL_MOTOR: MotorModifiers = {
  attack: 1, midfield: 1, defense: 1, goalkeeping: 1, pressing: 1, staminaDrain: 1,
};
export interface StyleFit {
  outfield: Readonly<Record<Exclude<SkillCategory, 'goalkeeping'>, number>>;
  goalkeeper: Readonly<Partial<Record<SkillId, number>>>;
  goalkeeperShare: number;
}
export interface TacticalStyleConfig {
  teamStyleFit: StyleFit;
  tempoMult: number;
  motor: MotorModifiers;
}
const motor = (overrides: Partial<MotorModifiers>): MotorModifiers => ({ ...NEUTRAL_MOTOR, ...overrides });

export const TACTICAL_STYLES = {
  possession_control: {
    teamStyleFit: { outfield: { pace: 8, physical: 8, shooting: 8, passing: 30, dribbling: 20, defending: 8, mental: 18 },
      goalkeeper: { gkKicking: 40, gkHandling: 15, gkPositioning: 20, gkCommand: 15, gkReflexes: 10 }, goalkeeperShare: 0.10 },
    tempoMult: 0.95, motor: motor({ midfield: 1.05, staminaDrain: 0.96 }),
  },
  gegenpress: {
    teamStyleFit: { outfield: { pace: 18, physical: 25, shooting: 9, passing: 12, dribbling: 8, defending: 15, mental: 13 },
      goalkeeper: { gkPositioning: 25, gkReflexes: 25, gkKicking: 25, gkCommand: 15, gkDiving: 10 }, goalkeeperShare: 0.10 },
    tempoMult: 1.18, motor: motor({ attack: 1.04, pressing: 1.10, staminaDrain: 1.16 }),
  },
  low_block_counter: {
    teamStyleFit: { outfield: { pace: 16, physical: 12, shooting: 13, passing: 12, dribbling: 7, defending: 27, mental: 13 },
      goalkeeper: { gkReflexes: 30, gkDiving: 25, gkHandling: 20, gkPositioning: 20, gkCommand: 5 }, goalkeeperShare: 0.12 },
    tempoMult: 0.92, motor: motor({ defense: 1.07, midfield: 0.96, staminaDrain: 0.93 }),
  },
  wing_play: {
    teamStyleFit: { outfield: { pace: 25, physical: 10, shooting: 14, passing: 22, dribbling: 17, defending: 5, mental: 7 },
      goalkeeper: { gkKicking: 30, gkCommand: 20, gkHandling: 20, gkPositioning: 15, gkReflexes: 15 }, goalkeeperShare: 0.08 },
    tempoMult: 1.04, motor: motor({ attack: 1.04, staminaDrain: 1.04 }),
  },
  direct_route: {
    teamStyleFit: { outfield: { pace: 13, physical: 26, shooting: 18, passing: 20, dribbling: 5, defending: 10, mental: 8 },
      goalkeeper: { gkKicking: 45, gkCommand: 20, gkHandling: 15, gkReflexes: 10, gkPositioning: 10 }, goalkeeperShare: 0.10 },
    tempoMult: 1.02, motor: motor({ attack: 1.03, midfield: 0.97 }),
  },
  balanced_midblock: {
    teamStyleFit: { outfield: { pace: 14, physical: 14, shooting: 14, passing: 16, dribbling: 12, defending: 15, mental: 15 },
      goalkeeper: { gkDiving: 17, gkHandling: 17, gkReflexes: 18, gkPositioning: 18, gkKicking: 15, gkCommand: 15 }, goalkeeperShare: 0.09 },
    tempoMult: 1, motor: NEUTRAL_MOTOR,
  },
} as const satisfies Readonly<Record<TacticalStyleId, TacticalStyleConfig>>;

/** Row advantage over column, measured in tactical-fit points. Antisymmetric by construction. */
/** Calibrated influence on midfield control and chance creation; matrix remains zero-sum. */
export const TACTICAL_COUNTER_MULTIPLIER = 1.88;

type CounterValue = -3 | -2 | 0 | 2 | 3;
type CounterMatrix = Readonly<Record<TacticalStyleId, Readonly<Record<TacticalStyleId, CounterValue>>>>;
export const TACTICAL_COUNTER_MATRIX: CounterMatrix = {
  possession_control: { possession_control: 0, gegenpress: -3, low_block_counter: 2, wing_play: 0, direct_route: -2, balanced_midblock: 3 },
  gegenpress: { possession_control: 3, gegenpress: 0, low_block_counter: -3, wing_play: -2, direct_route: 2, balanced_midblock: 0 },
  low_block_counter: { possession_control: -2, gegenpress: 3, low_block_counter: 0, wing_play: -3, direct_route: 0, balanced_midblock: 2 },
  wing_play: { possession_control: 0, gegenpress: 2, low_block_counter: 3, wing_play: 0, direct_route: -3, balanced_midblock: -2 },
  direct_route: { possession_control: 2, gegenpress: -2, low_block_counter: 0, wing_play: 3, direct_route: 0, balanced_midblock: -3 },
  balanced_midblock: { possession_control: -3, gegenpress: 0, low_block_counter: -2, wing_play: 2, direct_route: 3, balanced_midblock: 0 },
};

export const GEGENPRESS_LATE_GAME = { fromMinute: 75, fullBonusAboveStamina: 50, fatiguedBonusScale: 0.5 } as const;

export function getGegenpressBonusScale(minute: number, averagePressingStamina: number): number {
  return minute < GEGENPRESS_LATE_GAME.fromMinute || averagePressingStamina > GEGENPRESS_LATE_GAME.fullBonusAboveStamina
    ? 1 : GEGENPRESS_LATE_GAME.fatiguedBonusScale;
}

export { TACTICAL_STYLE_IDS };

import { POSITIONS, type Position } from '../types/enums';
import type { SkillId } from '../types/player';
import { POSITION_ROLE_IDS, type PositionRoleId } from '../types/match';
import { NEUTRAL_MOTOR, type MotorModifiers } from './tactics';

export interface PositionRoleConfig {
  positions: readonly Position[];
  roleFitSkills: readonly SkillId[];
  /** Additional stamina percentage points drained over 90 minutes. */
  staminaDelta: number;
  motor: MotorModifiers;
}

function role(
  positions: readonly Position[], roleFitSkills: readonly SkillId[], staminaDelta: number,
  effects: Partial<MotorModifiers> = {},
): PositionRoleConfig {
  return { positions, roleFitSkills, staminaDelta, motor: { ...NEUTRAL_MOTOR, ...effects } };
}

const fb = ['LB', 'RB', 'LWB', 'RWB'] as const;
const wide = ['LM', 'RM', 'LW', 'RW'] as const;
const forward = ['CF', 'ST'] as const;

export const POSITION_ROLES = {
  default: role(POSITIONS, [], 0),
  sweeper_keeper: role(['GK'], ['gkKicking', 'gkPositioning', 'reactions', 'decisions'], 1, { defense: 1.02, midfield: 1.02 }),
  traditional_shot_stopper: role(['GK'], ['gkReflexes', 'gkHandling', 'gkDiving', 'concentration'], 0, { goalkeeping: 1.05 }),
  ball_playing_cb: role(['CB'], ['longPassing', 'composure', 'vision', 'defensivePositioning'], 1, { midfield: 1.04 }),
  stopper_cb: role(['CB'], ['standingTackle', 'strength', 'aggression', 'marking'], 2, { defense: 1.05, pressing: 1.02 }),
  cover_cb: role(['CB'], ['sprintSpeed', 'reactions', 'interceptions', 'defensivePositioning'], 1, { defense: 1.04 }),
  attacking_overlap: role(fb, ['sprintSpeed', 'stamina', 'crossing', 'workRate'], 6, { attack: 1.05, defense: 0.97 }),
  inverted_fb: role(fb, ['shortPassing', 'vision', 'decisions', 'interceptions'], 3, { midfield: 1.05, defense: 0.99 }),
  stay_back_fb: role(fb, ['marking', 'standingTackle', 'defensivePositioning', 'concentration'], -2, { defense: 1.05, attack: 0.97 }),
  anchor_man: role(['CDM'], ['interceptions', 'strength', 'defensivePositioning', 'decisions'], -1, { defense: 1.05, midfield: 1.02 }),
  deep_lying_playmaker: role(['CDM'], ['longPassing', 'shortPassing', 'vision', 'composure'], 0, { midfield: 1.06 }),
  ball_winning_mid: role(['CDM'], ['standingTackle', 'aggression', 'stamina', 'workRate'], 5, { pressing: 1.08, defense: 1.03 }),
  box_to_box: role(['CM'], ['stamina', 'workRate', 'shortPassing', 'attackPositioning'], 6, { attack: 1.03, defense: 1.03, pressing: 1.03 }),
  mezzala_runner: role(['CM'], ['agility', 'dribbling', 'shortPassing', 'attackPositioning'], 4, { attack: 1.04, midfield: 1.03 }),
  holding_controller: role(['CM'], ['composure', 'shortPassing', 'decisions', 'ballRetention'], -1, { midfield: 1.06, defense: 1.02 }),
  classic_no10: role(['CAM'], ['vision', 'throughBalls', 'flair', 'firstTouch'], 0, { midfield: 1.04, attack: 1.04, pressing: 0.97 }),
  shadow_striker: role(['CAM'], ['finishing', 'acceleration', 'attackPositioning', 'composure'], 4, { attack: 1.06, pressing: 1.02 }),
  inside_forward: role(wide, ['dribbling', 'finishing', 'acceleration', 'attackPositioning'], 3, { attack: 1.05 }),
  traditional_winger: role(wide, ['sprintSpeed', 'crossing', 'speedWithBall', 'curve'], 3, { attack: 1.04, midfield: 1.02 }),
  tracking_wide_mid: role(wide, ['workRate', 'stamina', 'marking', 'crossing'], 5, { defense: 1.04, pressing: 1.04 }),
  poacher: role(forward, ['finishing', 'attackPositioning', 'reactions', 'composure'], -1, { attack: 1.06, pressing: 0.96 }),
  target_man: role(forward, ['strength', 'heading', 'jumping', 'ballRetention'], 1, { attack: 1.04, midfield: 1.02 }),
  false_nine: role(forward, ['firstTouch', 'shortPassing', 'vision', 'dribbling'], 3, { midfield: 1.05, attack: 1.03 }),
} as const satisfies Readonly<Record<PositionRoleId, PositionRoleConfig>>;

export { POSITION_ROLE_IDS };

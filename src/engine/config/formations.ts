import { POSITION_LINE } from './ovrWeights';
import type { Position, PositionLine } from '../types/enums';
import type { FormationId } from '../types/match';

export interface FormationSlot {
  slotId: string;
  position: Position;
  line: PositionLine;
  /** Normalized pitch width, left = 0 and right = 1. */
  x: number;
  /** Normalized pitch length, own goal = 0 and opponent goal = 1. */
  y: number;
}

type Eleven<T> = readonly [T, T, T, T, T, T, T, T, T, T, T];
export interface Formation {
  id: FormationId;
  name: string;
  slots: Eleven<FormationSlot>;
}

type Coordinates = readonly [Position, number, number];
const keeper = ['GK', 0.5, 0.08] as const satisfies Coordinates;
const backFour = [
  ['LB', 0.15, 0.27], ['CB', 0.38, 0.24], ['CB', 0.62, 0.24], ['RB', 0.85, 0.27],
] as const satisfies readonly Coordinates[];
const backThree = [
  ['CB', 0.25, 0.24], ['CB', 0.5, 0.22], ['CB', 0.75, 0.24],
] as const satisfies readonly Coordinates[];
const frontThree = [
  ['LW', 0.15, 0.79], ['ST', 0.5, 0.88], ['RW', 0.85, 0.79],
] as const satisfies readonly Coordinates[];
const frontTwo = [
  ['ST', 0.40, 0.86], ['ST', 0.60, 0.86],
] as const satisfies readonly Coordinates[];

function makeFormation(id: FormationId, name: string, coords: Eleven<Coordinates>): Formation {
  const slots = coords.map(([position, x, y], index): FormationSlot => {
    if (x < 0 || x > 1 || y < 0 || y > 1) throw new RangeError('Formation coordinates must lie in [0, 1]');
    return { slotId: id + ':' + (index + 1), position, line: POSITION_LINE[position], x, y };
  }) as unknown as Eleven<FormationSlot>;
  return { id, name, slots };
}

export const FORMATIONS = {
  '4-3-3-holding': makeFormation('4-3-3-holding', '4-3-3 Holding', [
    keeper, ...backFour, ['CDM', 0.5, 0.43], ['CM', 0.32, 0.59], ['CM', 0.68, 0.59], ...frontThree,
  ]),
  '4-3-3-attack': makeFormation('4-3-3-attack', '4-3-3 Attack', [
    keeper, ...backFour, ['CM', 0.33, 0.48], ['CM', 0.67, 0.48], ['CAM', 0.5, 0.68], ...frontThree,
  ]),
  '4-2-3-1': makeFormation('4-2-3-1', '4-2-3-1', [
    keeper, ...backFour, ['CDM', 0.35, 0.45], ['CDM', 0.65, 0.45],
    ['LM', 0.17, 0.66], ['CAM', 0.5, 0.68], ['RM', 0.83, 0.66], ['ST', 0.5, 0.88],
  ]),
  '4-4-2-flat': makeFormation('4-4-2-flat', '4-4-2 Flat', [
    keeper, ...backFour, ['LM', 0.13, 0.54], ['CM', 0.37, 0.54], ['CM', 0.63, 0.54], ['RM', 0.87, 0.54], ...frontTwo,
  ]),
  '4-4-2-diamond': makeFormation('4-4-2-diamond', '4-4-2 Diamond', [
    keeper, ...backFour, ['CDM', 0.5, 0.39], ['CM', 0.28, 0.55], ['CM', 0.72, 0.55], ['CAM', 0.5, 0.70], ...frontTwo,
  ]),
  '4-4-1-1': makeFormation('4-4-1-1', '4-4-1-1', [
    keeper, ...backFour, ['LM', 0.13, 0.53], ['CM', 0.37, 0.53], ['CM', 0.63, 0.53], ['RM', 0.87, 0.53],
    ['CF', 0.5, 0.70], ['ST', 0.5, 0.89],
  ]),
  '4-1-4-1': makeFormation('4-1-4-1', '4-1-4-1', [
    keeper, ...backFour, ['CDM', 0.5, 0.40], ['LM', 0.13, 0.62], ['CM', 0.37, 0.60],
    ['CM', 0.63, 0.60], ['RM', 0.87, 0.62], ['ST', 0.5, 0.88],
  ]),
  '4-3-1-2': makeFormation('4-3-1-2', '4-3-1-2', [
    keeper, ...backFour, ['CM', 0.28, 0.49], ['CM', 0.5, 0.48], ['CM', 0.72, 0.49], ['CAM', 0.5, 0.68], ...frontTwo,
  ]),
  '3-5-2': makeFormation('3-5-2', '3-5-2', [
    keeper, ...backThree, ['LM', 0.13, 0.55], ['CM', 0.32, 0.55], ['CDM', 0.5, 0.44],
    ['CM', 0.68, 0.55], ['RM', 0.87, 0.55], ...frontTwo,
  ]),
  '3-4-3': makeFormation('3-4-3', '3-4-3', [
    keeper, ...backThree, ['LM', 0.13, 0.53], ['CM', 0.37, 0.53], ['CM', 0.63, 0.53], ['RM', 0.87, 0.53], ...frontThree,
  ]),
  '5-3-2': makeFormation('5-3-2', '5-3-2', [
    keeper, ...backThree, ['LWB', 0.10, 0.36], ['RWB', 0.90, 0.36],
    ['CM', 0.28, 0.57], ['CDM', 0.5, 0.48], ['CM', 0.72, 0.57], ...frontTwo,
  ]),
} as const satisfies Readonly<Record<FormationId, Formation>>;

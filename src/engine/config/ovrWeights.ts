import type { OvrPositionGroup, Position, PositionLine } from '../types/enums';
import { SKILL_CATEGORIES } from '../math/skills';

export const OVR_SECTION_ORDER = SKILL_CATEGORIES;
export type OvrWeights = readonly [number, number, number, number, number, number, number, number];

export const OVR_WEIGHTS = {
  GK: [4, 6, 0, 0, 0, 0, 10, 80],
  CB: [8, 20, 0, 8, 4, 44, 16, 0],
  FB: [18, 14, 2, 14, 10, 28, 14, 0],
  WB: [20, 14, 4, 16, 14, 20, 12, 0],
  DM: [8, 16, 4, 16, 8, 28, 20, 0],
  CM: [10, 12, 8, 24, 16, 12, 18, 0],
  AM: [10, 6, 16, 24, 24, 0, 20, 0],
  WM: [20, 8, 10, 20, 22, 6, 14, 0],
  W: [22, 6, 18, 14, 26, 0, 14, 0],
  CF: [14, 8, 26, 16, 20, 0, 16, 0],
  ST: [16, 14, 36, 6, 12, 0, 16, 0],
} as const satisfies Record<OvrPositionGroup, OvrWeights>;

export const POSITION_OVR_GROUP: Readonly<Record<Position, OvrPositionGroup>> = {
  GK: 'GK', CB: 'CB', LB: 'FB', RB: 'FB', LWB: 'WB', RWB: 'WB',
  CDM: 'DM', CM: 'CM', CAM: 'AM', LM: 'WM', RM: 'WM',
  LW: 'W', RW: 'W', CF: 'CF', ST: 'ST',
};

export const POSITION_LINE: Readonly<Record<Position, PositionLine>> = {
  GK: 'GK', CB: 'DEF', LB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF',
  CDM: 'MID', CM: 'MID', CAM: 'MID', LM: 'MID', RM: 'MID',
  LW: 'ATK', RW: 'ATK', CF: 'ATK', ST: 'ATK',
};

export const OOP_PENALTIES = {
  primary: 0,
  secondaryMin: 0.02,
  secondaryDefault: 0.03,
  secondaryMax: 0.05,
  adjacentSameLine: 0.08,
  differentLine: { 1: 0.15, 2: 0.20, 3: 0.25 },
  outfieldInGk: 0.25,
} as const;

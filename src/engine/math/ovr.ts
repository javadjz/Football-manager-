import { OOP_PENALTIES, OVR_SECTION_ORDER, OVR_WEIGHTS, POSITION_LINE, POSITION_OVR_GROUP } from '../config/ovrWeights';
import { POSITIONS, POSITION_LINES, type Position } from '../types/enums';
import type { Player, PlayerSkills } from '../types/player';
import { clampSkill, computeSectionAverages } from './skills';

function rawOVR(skills: PlayerSkills, position: Position): number {
  const averages = computeSectionAverages(skills);
  const weights = OVR_WEIGHTS[POSITION_OVR_GROUP[position]];
  return OVR_SECTION_ORDER.reduce((sum, section, index) => sum + averages[section] * (weights[index] ?? 0) / 100, 0);
}

const rounded = (value: number): number => Math.round(clampSkill(value));

export function calculateOVR(skills: PlayerSkills, position: Position): number {
  return rounded(rawOVR(skills, position));
}

export interface EffectiveOVR {
  ovr: number;
  linePerkEligible: boolean;
  penalty: number;
}

export type OvrPlayer = Pick<Player, 'skills' | 'primaryPosition' | 'secondaryPositions'>;

export function calculateEffectiveOVR(player: OvrPlayer, slotPosition: Position): EffectiveOVR {
  const naturalLine = POSITION_LINE[player.primaryPosition];
  const targetLine = POSITION_LINE[slotPosition];
  const linePerkEligible = naturalLine === targetLine;
  if (slotPosition === 'GK' && player.primaryPosition !== 'GK') {
    const penalty = OOP_PENALTIES.outfieldInGk;
    return { ovr: rounded(computeSectionAverages(player.skills).goalkeeping * (1 - penalty)), linePerkEligible: false, penalty };
  }
  let penalty: number;
  if (player.primaryPosition === slotPosition) penalty = OOP_PENALTIES.primary;
  else if (player.secondaryPositions.includes(slotPosition)) penalty = OOP_PENALTIES.secondaryDefault;
  else if (linePerkEligible) penalty = OOP_PENALTIES.adjacentSameLine;
  else {
    const distance = Math.abs(POSITION_LINES.indexOf(naturalLine) - POSITION_LINES.indexOf(targetLine));
    penalty = distance === 1 ? OOP_PENALTIES.differentLine[1] :
      distance === 2 ? OOP_PENALTIES.differentLine[2] : OOP_PENALTIES.differentLine[3];
  }
  return { ovr: rounded(rawOVR(player.skills, slotPosition) * (1 - penalty)), linePerkEligible, penalty };
}

export function findBestPosition(skills: PlayerSkills): { position: Position; score: number } {
  let position: Position = POSITIONS[0];
  let best = rawOVR(skills, position);
  for (const candidate of POSITIONS.slice(1)) {
    const score = rawOVR(skills, candidate);
    if (score > best) { position = candidate; best = score; }
  }
  return { position, score: rounded(best) };
}

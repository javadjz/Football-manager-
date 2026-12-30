import type { PositionLine } from '../types/enums';
import type { SkillId } from '../types/player';
import { LINE_PERK_IDS, type LinePerkId } from '../types/match';

export type PerkMetric = 'shotQuality' | 'chanceCreation' | 'opponentShotQuality' | 'aerial' |
  'buildUp' | 'pressing' | 'staminaDrain' | 'penaltySaveChance';
export interface LinePerkConfig {
  keySkills: readonly [SkillId, SkillId];
  line: PositionLine;
  /** Multiplicative changes at full perk scale; penalty save chance is additive. */
  effects: Readonly<Partial<Record<PerkMetric, number>>>;
}

const perk = (line: PositionLine, keySkills: readonly [SkillId, SkillId], effects: LinePerkConfig['effects']): LinePerkConfig =>
  ({ line, keySkills, effects });

export const LINE_PERKS = {
  gk_wall_reflex: perk('GK', ['gkReflexes', 'gkDiving'], { opponentShotQuality: 0.96 }),
  gk_air_command: perk('GK', ['gkCommand', 'gkHandling'], { aerial: 1.06 }),
  gk_sweeper_libero: perk('GK', ['gkPositioning', 'gkKicking'], { buildUp: 1.04 }),
  gk_penalty_specialist: perk('GK', ['gkReflexes', 'composure'], { penaltySaveChance: 0.06 }),
  def_iron_wall: perk('DEF', ['marking', 'standingTackle'], { opponentShotQuality: 0.96 }),
  def_offside_trap: perk('DEF', ['defensivePositioning', 'concentration'], { opponentShotQuality: 0.95 }),
  def_aerial_fortress: perk('DEF', ['jumping', 'heading'], { aerial: 1.06 }),
  def_ball_playing: perk('DEF', ['longPassing', 'composure'], { buildUp: 1.04 }),
  mid_maestro: perk('MID', ['shortPassing', 'firstTouch'], { buildUp: 1.05 }),
  mid_press_engine: perk('MID', ['stamina', 'workRate'], { pressing: 1.06, staminaDrain: 0.98 }),
  mid_shield_breaker: perk('MID', ['throughBalls', 'dribbling'], { chanceCreation: 1.05 }),
  mid_visionary: perk('MID', ['vision', 'decisions'], { chanceCreation: 1.04 }),
  atk_clinical_killer: perk('ATK', ['finishing', 'composure'], { shotQuality: 1.06 }),
  atk_counter_spear: perk('ATK', ['acceleration', 'attackPositioning'], { chanceCreation: 1.04, shotQuality: 1.02 }),
  atk_target_beacon: perk('ATK', ['strength', 'heading'], { aerial: 1.06 }),
  atk_chaos_creator: perk('ATK', ['flair', 'dribbling'], { chanceCreation: 1.05 }),
} as const satisfies Readonly<Record<LinePerkId, LinePerkConfig>>;

export const PERK_BASELINE_LEADERSHIP = 75;
export const REGEN_PERK_UNLOCK = {
  minimumAge: 22, acceleratedAgeMin: 20, acceleratedAgeMax: 21, acceleratedOvr: 84,
  naturalLineAppearances: 18, averageRating: 6.8, minimumOvr: 74,
  leadership: 60, keySkillMinimum: 74,
} as const;

export interface PerkUnlockContext {
  age: number; ovr: number; naturalLineAppearances: number; averageRating: number;
  leadership: number; keySkillValues: readonly [number, number];
}
export function canUnlockRegenPerk(ctx: PerkUnlockContext): boolean {
  const r = REGEN_PERK_UNLOCK;
  return (ctx.age >= r.minimumAge || (ctx.age >= r.acceleratedAgeMin && ctx.age <= r.acceleratedAgeMax && ctx.ovr >= r.acceleratedOvr)) &&
    ctx.naturalLineAppearances >= r.naturalLineAppearances && ctx.averageRating >= r.averageRating &&
    ctx.ovr >= r.minimumOvr && ctx.leadership >= r.leadership && ctx.keySkillValues.every(value => value >= r.keySkillMinimum);
}

export interface PerkLiveContext {
  minute: number; isExtraTime: boolean; ourGoals: number; oppGoals: number; averageDefConcentration: number;
}
export function getLinePerkEffectScale(perkId: LinePerkId, ctx: PerkLiveContext): number {
  if (perkId === 'gk_penalty_specialist') {
    const diff = ctx.ourGoals - ctx.oppGoals;
    return (ctx.minute >= 75 || ctx.isExtraTime) && diff >= 0 && diff <= 1 ? 1 : 0;
  }
  if (perkId === 'def_offside_trap' && ctx.averageDefConcentration < 65) return 0.5;
  return 1;
}

export { LINE_PERK_IDS };

import { POSITION_ROLES } from '../config/roles';
import { FITNESS_LEVELS } from '../config/staff';
import { TACTICAL_STYLES } from '../config/tactics';
import { calculateEffectiveStaminaDrain } from '../math/tactics';
import { recordSubstitution, startExtraTime } from '../rules/disciplineSubs';
import { athlete, refreshTeam, type Side } from './context';
import { emit, sides, type Engine } from './tier1Engine';
import type { Position, AppliedMatchCommand } from '../types';
const loss: Record<Position, number> = {
  GK: 9,
  CB: 25,
  LB: 43,
  RB: 43,
  LWB: 43,
  RWB: 43,
  CDM: 46,
  CM: 46,
  LM: 48,
  RM: 48,
  CAM: 48,
  LW: 48,
  RW: 48,
  CF: 35,
  ST: 35,
};
export function recover(e: Engine, extra: boolean) {
  for (const s of sides) {
    const team = e.ctx[s],
      fitness = FITNESS_LEVELS[team.club.staffLevels.fitness];
    if (extra) e.trackers[s] = startExtraTime(e.trackers[s]);
    for (const a of team.xi)
      a.stamina = Math.min(
        100,
        a.stamina + 100 * (extra ? fitness.extraTimeRecoveryBonus : fitness.halfTimeRecoveryBonus),
      );
  }
}
export function drain(e: Engine) {
  for (const s of sides) {
    const t = e.ctx[s];
    for (const a of t.xi) {
      const role = POSITION_ROLES[a.role];
      const cost = calculateEffectiveStaminaDrain(
        (loss[a.position] + role.staminaDelta) / (90 * 0.72),
        TACTICAL_STYLES[t.style].tempoMult,
        -FITNESS_LEVELS[t.club.staffLevels.fitness].drainCut,
        t.leaders.MID?.linePerkId === 'mid_press_engine' ? 0.98 : 1,
        role.motor.staminaDrain,
        a.skills.stamina,
      );
      a.stamina = Math.max(0, a.stamina - cost);
      e.stamina.set(a.player.id, a.stamina);
    }
  }
}
export function applyCommand(e: Engine, cmd: AppliedMatchCommand) {
  const s = sides.find((x) => e.ctx[x].club.id === cmd.payload.clubId);
  if (!s || cmd.minute !== e.minute) return false;
  const t = e.ctx[s];
  switch (cmd.type) {
    case 'sub': {
      const { outPlayerId: out, inPlayerId: id } = cmd.payload;
      const old = t.xi.find((a) => a.player.id === out),
        p = t.bench.find((b) => b.id === id);
      if (!old || !p) return false;
      const sub = recordSubstitution(e.trackers[s], out, id, e.minute);
      if (!sub.ok) return false;
      e.trackers[s] = sub.tracker;
      t.bench = t.bench.filter((b) => b !== p);
      const a = athlete(p, old.position);
      t.xi[t.xi.indexOf(old)] = a;
      emit(e, s, 'substitution', a, undefined, out);
      e.knocks.delete(out);
      break;
    }
    case 'style':
      t.style = cmd.payload.styleId;
      break;
    case 'role': {
      const { playerId, roleId } = cmd.payload,
        a = t.xi.find((x) => x.player.id === playerId);
      if (!a || !POSITION_ROLES[roleId].positions.includes(a.position)) return false;
      a.role = roleId;
      break;
    }
    case 'triage':
      if (cmd.payload.playerId) e.triageOverrides.set(cmd.payload.playerId, cmd.payload.mode);
      else e.triage[s] = cmd.payload.mode;
      break;
    case 'training':
      t.club = { ...t.club, trainingMode: cmd.payload.mode };
      break;
  }
  e.result.appliedCommands.push(cmd);
  refreshTeam(t);
  return true;
}
export function applyCommands(e: Engine, commands: readonly AppliedMatchCommand[]) {
  for (const cmd of [...commands].sort((a, b) => a.minute - b.minute))
    if (cmd.minute === e.minute) applyCommand(e, cmd);
}
export function enforceKeeper(e: Engine, s: Side) {
  const t = e.ctx[s];
  if (t.xi.some((a) => a.position === 'GK')) return;
  const reserve = t.bench.find((p) => p.primaryPosition === 'GK');
  const weakest = [...t.xi].sort((a, b) => a.stamina - b.stamina)[0];
  if (!weakest) throw Error('No eligible players');
  if (
    reserve &&
    applyCommand(e, {
      type: 'sub',
      minute: e.minute,
      payload: { clubId: t.club.id, outPlayerId: weakest.player.id, inPlayerId: reserve.id },
    })
  ) {
    t.xi.find((a) => a.player === reserve)!.position = 'GK';
  } else [...t.xi].sort((a, b) => b.skills.gkReflexes - a.skills.gkReflexes)[0]!.position = 'GK';
  refreshTeam(t);
}

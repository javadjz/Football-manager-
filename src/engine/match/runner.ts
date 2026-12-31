import { advisorySeed } from '../rng';
import { createEngine, emit, playMinute, sides } from './tier1Engine';
import { finishResult, resolveAvailability } from './tier2Engine';
import { shootout } from './extraTimePens';
import { resolveEvents } from './eventsMath';
import { applyCommand, applyCommands, drain, recover, enforceKeeper } from './staminaCommands';
import { createAdvisor } from './staffAdvisor';
import type { MatchContext, Side } from './context';
import type { AppliedMatchCommand, MatchResult } from '../types';

export function createLiveMatchSession(
  matchSeed: number,
  ctx: MatchContext,
  options: { advisor?: boolean; side?: Side } = {},
) {
  const context = {
    ...ctx,
    matchSeed,
    advisorySeed: matchSeed === ctx.matchSeed ? ctx.advisorySeed : advisorySeed(matchSeed),
  };
  const e = createEngine(context);
  const advisor = createAdvisor(context, options.side ?? 'home');
  let result: MatchResult | undefined;
  const queue: AppliedMatchCommand[] = [];
  function enqueue(cmd: AppliedMatchCommand) {
    if (result || !Number.isInteger(cmd.minute) || cmd.minute < e.minute || cmd.minute > 120)
      throw Error('Invalid command minute');
    if (cmd.minute === e.minute) {
      if (e.minute !== 45 || !applyCommand(e, cmd)) throw Error('Invalid halftime command');
      return;
    }
    queue.push(cmd);
  }
  function after(auto: boolean) {
    resolveAvailability(e, auto);
    if (options.advisor !== false) e.result.staffNotes.push(...advisor.tick(e));
  }
  function needsExtraTime() {
    return !!ctx.knockout && e.result.homeScore - e.result.awayScore + (ctx.aggregateDiff ?? 0) === 0;
  }
  function step(auto = false) {
    if (result || e.minute === 120 || (e.minute === 90 && !needsExtraTime())) return;
    if (e.minute === 90) {
      recover(e, true);
      e.result.isExtraTime = true;
      emit(e, 'home', 'extra_time');
    }
    const extra = e.minute >= 90;
    playMinute(e, resolveEvents, extra ? (0.34 * 90) / 30 : undefined);
    drain(e);
    if (e.minute === 45) recover(e, false);
    if (e.minute !== 45) applyCommands(e, queue);
    after(auto);
    if (e.minute === 45) applyCommands(e, queue);
    if (extra) for (const s of sides) enforceKeeper(e, s);
  }
  function advanceTo(m: number) {
    if (!Number.isInteger(m) || m < e.minute || m > 120) throw RangeError('Invalid live minute');
    while (e.minute < m) {
      const before = e.minute;
      step();
      if (e.minute === before) break;
    }
    return e.result;
  }
  function finish(skip = true) {
    if (result) return result;
    while (e.minute < 90 || (e.minute < 120 && (e.result.isExtraTime || needsExtraTime()))) step(skip);
    if (e.result.isExtraTime && needsExtraTime()) shootout(e);
    result = finishResult(e);
    return result;
  }
  return {
    engine: e,
    advisor,
    enqueue,
    pendingCommands: () => queue.filter(cmd => cmd.minute > e.minute),
    advanceTo,
    tick: (speed: 1 | 2 | 4 = 1) => advanceTo(Math.min(120, e.minute + speed)),
    canAdvance: () => !result && (e.minute < 90 || (e.minute < 120 && (e.result.isExtraTime || needsExtraTime()))),
    skip: () => finish(true),
    finish: () => finish(false),
  };
}
export interface SimulateOptions {
  ctx: MatchContext;
  skipAt?: number;
  advisor?: boolean;
  side?: Side;
}
export function simulateMatch(
  matchSeed: number,
  appliedCommands: readonly AppliedMatchCommand[],
  opts: SimulateOptions,
) {
  const session = createLiveMatchSession(matchSeed, opts.ctx, opts);
  for (const cmd of appliedCommands) session.enqueue(cmd);
  session.advanceTo(opts.skipAt ?? 0);
  return session.skip();
}

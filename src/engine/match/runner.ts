import { advisorySeed } from '../rng';
import { createEngine, playMinute } from './tier1Engine';
import { finishResult, resolveAvailability } from './tier2Engine';
import { playExtraTime } from './extraTimePens';
import { resolveEvents } from './eventsMath';
import { applyCommands, drain, recover } from './staminaCommands';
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
    if (result || !Number.isInteger(cmd.minute) || cmd.minute <= e.minute || cmd.minute > 120)
      throw Error('Invalid command minute');
    queue.push(cmd);
  }
  function after(auto: boolean) {
    resolveAvailability(e, auto);
    if (options.advisor !== false) e.result.staffNotes.push(...advisor.tick(e));
  }
  function step(auto = false) {
    if (result || e.minute >= 90) return;
    playMinute(e, resolveEvents);
    drain(e);
    if (e.minute === 45) recover(e, false);
    applyCommands(e, queue);
    after(auto);
  }
  function advanceTo(m: number) {
    if (!Number.isInteger(m) || m < e.minute || m > 90) throw RangeError('Invalid live minute');
    while (e.minute < m) step();
    return e.result;
  }
  function finish(skip = true) {
    if (result) return result;
    while (e.minute < 90) step(skip);
    if (ctx.knockout && e.result.homeScore - e.result.awayScore + (ctx.aggregateDiff ?? 0) === 0)
      playExtraTime(e, queue, () => after(skip));
    result = finishResult(e);
    return result;
  }
  return {
    engine: e,
    advisor,
    enqueue,
    advanceTo,
    tick: (speed: 1 | 2 | 4 = 1) => advanceTo(Math.min(90, e.minute + speed)),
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

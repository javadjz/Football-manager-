import { calculatePenaltyScore } from '../math/rating';
import { recover, drain, applyCommands, enforceKeeper } from './staminaCommands';
import { resolveEvents } from './eventsMath';
import { bounded, emit, opposite, playMinute, sides, type Engine } from './tier1Engine';
import type { AppliedMatchCommand } from '../types';
export function shootout(e: Engine) {
  const order = sides.map((s) => {
    const t = e.ctx[s],
      score = (a: (typeof t.xi)[number]) =>
        calculatePenaltyScore(a.player, a.stamina, t.club.staffLevels.analyst);
    return [...t.xi].sort((a, b) => score(b) - score(a) || (a.player.id < b.player.id ? -1 : 1));
  });
  const scores = { home: 0, away: 0 };
  for (let i = 0; ; i++) {
    for (const [j, s] of sides.entries()) {
      const t = e.ctx[s],
        other = opposite(s),
        player = order[j]![i % order[j]!.length]!;
      const score = calculatePenaltyScore(player.player, player.stamina, t.club.staffLevels.analyst);
      const specialist = e.ctx[other].leaders.GK?.linePerkId === 'gk_penalty_specialist';
      const scored = e.rng.chance(bounded(0.77 + (score - 70) * 0.003 - (specialist ? 0.06 : 0), 0.35, 0.95));
      if (scored) scores[s]++;
      emit(e, s, 'shootout', player, { round: i + 1, scored, suddenDeath: i >= 5 });
      if (i < 5 && (scores[s] > scores[other] + 5 - i - j || scores[other] > scores[s] + 4 - i))
        return (e.result.penalties = scores);
    }
    if (i >= 4 && scores.home !== scores.away) return (e.result.penalties = scores);
  }
}
export function playExtraTime(
  e: Engine,
  commands: readonly AppliedMatchCommand[] = [],
  afterMinute?: (e: Engine) => void,
) {
  if (e.minute !== 90) throw Error('Extra time starts after 90 minutes');
  recover(e, true);
  e.result.isExtraTime = true;
  emit(e, 'home', 'extra_time');
  while (e.minute < 120) {
    playMinute(e, resolveEvents, (0.34 * 90) / 30);
    drain(e);
    applyCommands(e, commands);
    afterMinute?.(e);
    for (const s of sides) enforceKeeper(e, s);
  }
  if (e.result.homeScore - e.result.awayScore + (e.ctx.aggregateDiff ?? 0) === 0) shootout(e);
}

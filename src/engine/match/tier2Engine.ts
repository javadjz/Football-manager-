import { createEngine, emit, playMinute, sides, type Engine } from './tier1Engine';
import { resolveEvents } from './eventsMath';
import { drain, recover, enforceKeeper, applyCommand } from './staminaCommands';
import { playExtraTime } from './extraTimePens';
import { autoTriage } from './staffAdvisor';
import { calculateMatchRating, pickMotM } from '../math/rating';
import { refreshTeam, type MatchContext } from './context';

export function resolveAvailability(e: Engine, auto: boolean) {
  for (const s of sides) {
    const team = e.ctx[s];
    for (const a of [...team.xi]) {
      const risk = e.knocks.get(a.player.id);
      if (!risk || !(risk > 1 || (auto && autoTriage(e.triageOverrides.get(a.player.id) ?? e.triage[s], risk)))) continue;
      const replacement =
        team.bench.find((p) => p.primaryPosition === a.position) ??
        team.bench.find((p) => p.primaryPosition !== 'GK');
      const subbed =
        replacement &&
        applyCommand(e, {
          type: 'sub',
          minute: e.minute,
          payload: { clubId: team.club.id, outPlayerId: a.player.id, inPlayerId: replacement.id },
        });
      if (!subbed && risk > 1) {
        team.xi = team.xi.filter((x) => x !== a);
        refreshTeam(team);
      }
    }
    enforceKeeper(e, s);
  }
}
export function finishResult(e: Engine) {
  const r = e.result;
  r.finalStamina = Object.fromEntries(e.stamina);
  const rated = r.playerLines.map((l) => {
    const side = l.clubId === e.ctx.home.club.id ? ('home' as const) : ('away' as const);
    const row = {
      ...l,
      side,
      cleanSheet:
        l.minutesPlayed >= 60 &&
        (side === 'home' ? r.awayScore : r.homeScore) === 0 &&
        ['GK', 'LB', 'CB', 'RB', 'LWB', 'RWB'].includes(l.position),
      ownGoals: r.events.filter((x) => x.type === 'own_goal' && x.playerId === l.playerId).length,
      missedPenalties: r.events.filter(
        (x) => x.type === 'penalty' && x.playerId === l.playerId && !x.payload?.goal,
      ).length,
    };
    r.ratings[l.playerId] = l.rating = calculateMatchRating(row);
    return row;
  });
  r.motmPlayerId = pickMotM(
    rated,
    r.homeScore === r.awayScore ? null : r.homeScore > r.awayScore ? 'home' : 'away',
  );
  emit(e, 'home', 'full_time');
  return r;
}
/** Share the statistical draws while omitting live advice and transient event allocation. */
export function simulateTier2(ctx: MatchContext) {
  const e = createEngine(ctx);
  e.compact = true;
  while (e.minute < 90) {
    playMinute(e, resolveEvents);
    drain(e);
    if (e.minute === 45) recover(e, false);
    if (e.knocks.size || e.result.stats.home.redCards || e.result.stats.away.redCards)
      resolveAvailability(e, true);
  }
  if (ctx.knockout && e.result.homeScore - e.result.awayScore + (ctx.aggregateDiff ?? 0) === 0)
    playExtraTime(e, [], (x) => resolveAvailability(x, true));
  return finishResult(e);
}

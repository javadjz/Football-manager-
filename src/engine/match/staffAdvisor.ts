import { createRng, hashString } from '../rng';
import { TACTICAL_COUNTER_MATRIX } from '../config/tactics';
import {
  ANALYST_LEVELS,
  MEDICAL_LEVELS,
  SCOUTING_LEVELS,
  AUTO_TRIAGE_THRESHOLDS,
  STAFF_ANTI_SPAM,
} from '../config/staff';
import { calculatePenaltyScore, calculateMatchRating } from '../math/rating';
import type { StaffAdviceEvent, AutoTriageMode, StaffLevel, MatchPayload } from '../types';
import { opposite, type Engine } from './tier1Engine';
import type { Side, MatchContext } from './context';
export function autoTriage(mode: AutoTriageMode, risk: number) {
  return mode !== 'MANUAL' && risk > AUTO_TRIAGE_THRESHOLDS[mode];
}
export function preMatchReport(ctx: MatchContext, s: Side) {
  const t = ctx[s],
    opp = ctx[opposite(s)];
  const lvl = Math.min(
    5,
    t.club.staffLevels.scouting +
      Number(
        t.club.activeScoutMissions.some((m) => opp.xi.some((a) => a.player.nationality === m.countryCode)),
      ),
  ) as StaffLevel;
  return {
    counter: TACTICAL_COUNTER_MATRIX[t.style][opp.style],
    scoutLevel: lvl,
    traits: SCOUTING_LEVELS[lvl].liveOpponentTraitsRevealed,
    accuracy: ANALYST_LEVELS[t.club.staffLevels.analyst].accuracy,
  };
}
export function createAdvisor(ctx: MatchContext, side: Side) {
  const locks = new Map<string, number>(),
    seen = new Set<string>();
  let next = 0;
  const report = preMatchReport(ctx, side);
  function dismiss(id: string, minute: number) {
    locks.set(id, minute + STAFF_ANTI_SPAM.dismissLockMinutes);
  }
  function eligible(id: string, minute: number) {
    return minute >= (locks.get(id) ?? 0) && minute >= next;
  }
  function tick(e: Engine) {
    const t = e.ctx[side],
      opp = e.ctx[opposite(side)],
      m = e.minute;
    const batch: StaffAdviceEvent[] = [];
    const rng = createRng(hashString(ctx.advisorySeed, side, m));
    function add(
      dept: StaffAdviceEvent['dept'],
      kind: string,
      payload: MatchPayload = {},
      priority: StaffAdviceEvent['priority'] = 'INFO',
    ) {
      const id = side + ':' + kind + ':' + String(payload.playerId ?? '');
      if (!t.club.staffSettings.adviceEnabled[dept] || m < (locks.get(id) ?? 0)) return;
      if (priority === 'CRITICAL') {
        if (seen.has(id)) return;
        seen.add(id);
      } else if (m !== 45 && !eligible(id, m)) return;
      else next = m + rng.int(8, 10);
      batch.push({ id, dept, minute: m, priority, payload: { kind, ...payload }, dismissLockMinutes: 20 });
    }
    const diff = e.result.stats[side].goals - e.result.stats[opposite(side)].goals;
    for (const a of t.xi) {
      const playerId = a.player.id,
        l = e.lines.get(playerId),
        risk = e.knocks.get(playerId);
      if (risk !== undefined) {
        const error = MEDICAL_LEVELS[t.club.staffLevels.medical].estimateErrorDays * 0.04;
        add(
          'medical',
          'YELLOW_KNOCK',
          {
            playerId,
            actions: ['keep', 'sub'],
            minRisk: Math.max(0, risk - error),
            maxRisk: Math.min(1, risk + error),
          },
          'CRITICAL',
        );
      }
      if (a.stamina <= 40) add('fitness', 'exhausted', { playerId }, 'CRITICAL');
      else if (a.stamina <= 55) add('fitness', 'fatigue', { playerId }, 'TACTICAL');
      if (l?.yellowCards) add('analyst', 'second_yellow_risk', { playerId }, 'TACTICAL');
      if (l && a.player.age <= 21 && calculateMatchRating(l) < 5.8) add('academy', 'shield', { playerId });
    }
    if (m === 45 || m === 90)
      add('analyst', 'penalty_rank', {
        ids: [...t.xi]
          .sort(
            (a, b) =>
              calculatePenaltyScore(b.player, b.stamina, t.club.staffLevels.analyst) -
              calculatePenaltyScore(a.player, a.stamina, t.club.staffLevels.analyst),
          )
          .map((a) => a.player.id),
      });
    if (m >= 65 && diff >= 2) add('academy', 'golden_minutes');
    if (m >= 90) add('fitness', 'extra_time_tempo');
    if (m >= 60) {
      const ranked = opp.xi
        .map((a) => ({
          playerId: a.player.id,
          rating: e.lines.has(a.player.id) ? calculateMatchRating(e.lines.get(a.player.id)!) : 6,
        }))
        .sort((a, b) => b.rating - a.rating);
      if (ranked[0] && ranked[0].rating >= 7.8) add('scouting', 'standout', ranked[0]);
      if (ranked.length) add('scouting', 'weak_link', ranked.at(-1)!);
    }
    if (Object.values(ctx[side].leaders).some((x) => !t.xi.some((a) => a.player.id === x.playerId)))
      add('analyst', 'lost_perk');
    if (TACTICAL_COUNTER_MATRIX[t.style][opp.style] < 0 && rng.chance(report.accuracy))
      add('analyst', 'style_mismatch', {}, 'TACTICAL');
    return batch;
  }
  return { report, tick, dismiss, eligible };
}

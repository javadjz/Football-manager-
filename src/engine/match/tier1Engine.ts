import { createRng } from '../rng';
import { TACTICAL_COUNTER_MATRIX, TACTICAL_COUNTER_MULTIPLIER, TACTICAL_STYLES, getGegenpressBonusScale } from '../config/tactics';
import { createSubTracker } from '../rules/disciplineSubs';
import { POSITION_LINE } from '../config/ovrWeights';
import type { MatchContext, Side, Athlete, MatchTeamContext } from './context';
import type { MatchResult, TeamMatchStats, MatchEventType, MatchPayload, PlayerMatchLine } from '../types';
import type { RngProvider } from '../interfaces';
export const sides = ['home', 'away'] as const;
export const opposite = (side: Side): Side => (side === 'home' ? 'away' : 'home');
export const bounded = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x));
export function average(t: MatchTeamContext, fn: (a: Athlete) => number) {
  return t.xi.reduce((n, a) => n + fn(a), 0) / Math.max(1, t.xi.length);
}
function stats(): TeamMatchStats {
  return {
    goals: 0,
    xG: 0,
    shots: 0,
    shotsOnTarget: 0,
    possession: 0,
    passes: 0,
    passesCompleted: 0,
    corners: 0,
    fouls: 0,
    yellowCards: 0,
    redCards: 0,
    saves: 0,
  };
}
export function createEngine(ctx: MatchContext) {
  const clone = (t: MatchTeamContext) => ({
    ...t,
    xi: t.xi.map((a) => ({ ...a, skills: { ...a.skills } })),
    bench: [...t.bench],
    leaders: { ...t.leaders },
  });
  const result: MatchResult = {
    fixtureId: ctx.fixture.id,
    matchSeed: ctx.matchSeed,
    homeScore: 0,
    awayScore: 0,
    homeXg: 0,
    awayXg: 0,
    stats: { home: stats(), away: stats() },
    events: [],
    ratings: {},
    playerLines: [],
    motmPlayerId: null,
    revenue: 0,
    appliedCommands: [],
    staffNotes: [],
    isExtraTime: false,
  };
  const tracker = (s: Side) => createSubTracker(ctx[s].bench.map((p) => p.id));
  return {
    ctx: { ...ctx, home: clone(ctx.home), away: clone(ctx.away) },
    result,
    compact: false,
    minute: 0,
    rng: createRng(ctx.matchSeed),
    possession: 0,
    trackers: { home: tracker('home'), away: tracker('away') },
    lines: new Map<string, PlayerMatchLine>(),
    knocks: new Map<string, number>(),
    stamina: new Map<string, number>(),
    triageOverrides: new Map<string, import('../types').AutoTriageMode>(),
    triage: {
      home: ctx.home.club.staffSettings.autoTriageMode,
      away: ctx.away.club.staffSettings.autoTriageMode,
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;
export function line(e: Engine, s: Side, a: Athlete) {
  const playerId = a.player.id;
  let l = e.lines.get(playerId);
  if (!l) {
    l = {
      playerId,
      clubId: e.ctx[s].club.id,
      position: a.position,
      minutesPlayed: 0,
      goals: 0,
      assists: 0,
      shots: 0,
      shotsOnTarget: 0,
      xG: 0,
      passes: 0,
      passesCompleted: 0,
      tackles: 0,
      saves: 0,
      yellowCards: 0,
      redCard: false,
      rating: 6,
    };
    e.lines.set(playerId, l);
    e.result.playerLines.push(l);
  }
  return l;
}
export function emit(
  e: Engine,
  s: Side,
  type: MatchEventType,
  a?: Athlete,
  payload?: MatchPayload,
  relatedPlayerId?: string,
) {
  if (
    e.compact &&
    ['shot', 'cross', 'corner', 'offside', 'foul', 'save', 'kickoff', 'half_time'].includes(type)
  )
    return;
  e.result.events.push({
    id: e.result.fixtureId + ':' + e.result.events.length,
    clubId: e.ctx[s].club.id,
    minute: e.minute,
    type,
    playerId: a?.player.id,
    payload,
    relatedPlayerId,
  });
}
export interface AttackPhase {
  side: Side;
  wing: boolean;
  advantage: number;
  rate: number;
  rng: RngProvider;
}
function control(team: MatchTeamContext) {
  return (
    average(
      team,
      ({ skills: k }) =>
        (k.shortPassing + k.ballRetention + k.decisions + k.firstTouch + k.workRate + k.interceptions) / 6,
    ) * TACTICAL_STYLES[team.style].motor.midfield
  );
}
export function playMinute(e: Engine, resolve: (e: Engine, phase: AttackPhase) => void, rate = 1) {
  const minute = ++e.minute,
    { home, away, fixture } = e.ctx,
    rng = e.rng;
  if (minute === 1) emit(e, 'home', 'kickoff');
  const scale = (t: MatchTeamContext) =>
    t.style === 'gegenpress'
      ? getGegenpressBonusScale(
          minute,
          average(t, (a) => a.stamina),
        )
      : 1;
  const counter = TACTICAL_COUNTER_MATRIX[home.style][away.style];
  const diff =
    control(home) -
    control(away) +
    counter * TACTICAL_COUNTER_MULTIPLIER * scale(counter > 0 ? home : away) +
    (fixture.isNeutralFinal ? 0 : 5);
  const share = bounded(0.5 + diff * 0.006, 0.25, 0.75);
  e.possession += share;
  const side = rng.chance(share) ? 'home' : 'away';
  const team = e.ctx[side],
    def = e.ctx[opposite(side)];
  for (const s of sides) {
    const t = e.ctx[s],
      st = e.result.stats[s];
    for (const a of t.xi) line(e, s, a).minutesPlayed++;
    const passes = Math.round((s === 'home' ? share : 1 - share) * 10.11 + rng.float(-1, 1));
    const passer = rng.pick(t.xi),
      l = line(e, s, passer);
    const complete = Math.round(
      passes * bounded(0.62 + passer.skills.shortPassing * 0.003, 0.55, 0.97) + rng.float(-0.5, 0.5),
    );
    st.passes += passes;
    l.passes += passes;
    st.passesCompleted += complete;
    l.passesCompleted += complete;
  }
  const carrier = rng.pick(team.xi),
    marker = rng.pick(def.xi);
  const k = carrier.skills,
    d = marker.skills;
  const wing = rng.chance(team.style === 'wing_play' ? 0.65 : 0.38);
  const duel =
    ((wing ? k.speedWithBall + k.crossing : k.throughBalls + k.vision) +
      k.dribbling +
      k.agility -
      d.marking -
      d.standingTackle -
      d.defensivePositioning -
      d.reactions) /
    4;
  const won = rng.chance(bounded(0.5 + duel * 0.006, 0.2, 0.8));
  if (!won) line(e, opposite(side), marker).tackles++;
  if (wing) emit(e, side, 'cross', carrier);
  const tempo = TACTICAL_STYLES[team.style].tempoMult;
  const advantage =
    (side === 'home' ? diff : -diff) +
    duel * 0.3 +
    (won ? 4 : -4) +
    (team.style === 'gegenpress' ? 3 * scale(team) : 0);
  resolve(e, { side, wing, advantage, rate: rate * tempo, rng });
  const { stats } = e.result;
  stats.home.possession = (100 * e.possession) / minute;
  stats.away.possession = 100 - stats.home.possession;
  e.result.homeScore = stats.home.goals;
  e.result.awayScore = stats.away.goals;
  e.result.homeXg = stats.home.xG;
  e.result.awayXg = stats.away.xG;
  if (minute === 45) emit(e, 'home', 'half_time');
}
export function selectShooter(t: MatchTeamContext, rng: RngProvider) {
  const weights = t.xi.map(
    (a) => ({ GK: 0, DEF: 1, MID: 3, ATK: 7 })[POSITION_LINE[a.position]] * (a.skills.attackPositioning + 30),
  );
  let roll = rng.next() * weights.reduce((a, b) => a + b, 0);
  return t.xi.find((_, i) => (roll -= weights[i]!) < 0) ?? t.xi[0]!;
}

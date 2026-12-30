import { bounded, emit, line, opposite, selectShooter, type AttackPhase, type Engine } from './tier1Engine';
import { MEDICAL_LEVELS } from '../config/staff';
import { getWeakFootPenalty } from '../math/skills';
import { calculateFinalInjuryDays } from '../math/rating';
import { shouldTriggerGkPenaltyPerk } from '../math/tactics';
export function resolveEvents(e: Engine, { side: s, wing, advantage, rate, rng }: AttackPhase) {
  const other = opposite(s),
    team = e.ctx[s],
    opp = e.ctx[other],
    stats = e.result.stats[s],
    against = e.result.stats[other];
  const chance = (n: number) => rng.chance(bounded((n * rate) / 90));
  const shooter = selectShooter(team, rng),
    keeper = opp.xi.find((a) => a.position === 'GK') ?? opp.xi[0]!;
  const k = shooter.skills,
    g = keeper.skills;
  if (chance(10)) {
    stats.corners++;
    emit(e, s, 'corner', shooter);
  }
  const trap = opp.leaders.DEF?.linePerkId === 'def_offside_trap';
  if (chance(3.4 * (trap ? 1.25 : 1))) emit(e, s, 'offside', shooter);
  const foul = chance(23.5);
  if (foul) {
    against.fouls++;
    const offender = rng.pick(opp.xi),
      l = line(e, other, offender);
    emit(e, other, 'foul', offender);
    if (rng.chance(0.07 / 23.5)) {
      l.redCard = true;
      emit(e, other, 'red_card', offender);
    } else if (rng.chance(4 / 23.5)) {
      l.yellowCards++;
      against.yellowCards++;
      l.redCard = l.yellowCards === 2;
      emit(e, other, l.redCard ? 'second_yellow' : 'yellow_card', offender);
    }
    if (l.redCard) {
      against.redCards++;
      opp.xi = opp.xi.filter((a) => a !== offender);
    }
  }
  const med = MEDICAL_LEVELS[team.club.staffLevels.medical];
  if (chance(0.11 * (1 + med.liveInjuryCut))) {
    const victim = rng.pick(team.xi),
      u = rng.next();
    const severity = u < 0.55 ? 'LIGHT_KNOCK' : u < 0.82 ? 'MINOR' : u < 0.95 ? 'MODERATE' : 'SEVERE';
    const days = calculateFinalInjuryDays(
      { LIGHT_KNOCK: 1, MINOR: 7, MODERATE: 28, SEVERE: 100 }[severity],
      -med.durationCut,
      victim.skills.naturalFitness / 1000,
    );
    e.knocks.set(victim.player.id, severity === 'LIGHT_KNOCK' ? rng.float(0.25, 1) : 1.01);
    emit(e, s, 'injury', victim, { severity, days });
  }
  if (chance(0.07)) {
    stats.goals++;
    emit(e, other, 'own_goal', rng.pick(opp.xi));
  }
  const pen = foul && rng.chance(0.26 / 23.5);
  if (!pen && !chance(24.81 * bounded(1 + advantage * 0.01, 0.42, 1.8))) return;
  const header = wing && !pen && rng.chance(0.5),
    big = !pen && rng.chance(0.15);
  const weak = !header && !pen && rng.chance(0.22);
  const skill = pen ? k.penalties : header ? k.heading : k.finishing;
  const quality = (skill + k.composure + k.shotPower - g.gkReflexes - g.gkPositioning - g.gkDiving) / 3;
  const onTarget = pen
    ? 0.94
    : bounded((big ? 0.56 : 0.322) + quality * 0.0015, 0.15, 0.78) *
      (weak ? 1 + getWeakFootPenalty(shooter.player.weakFootStars) : 1);
  const specialist =
    opp.leaders.GK?.linePerkId === 'gk_penalty_specialist' &&
    shouldTriggerGkPenaltyPerk(against.goals - stats.goals, e.minute);
  const conversion = pen
    ? (0.77 - (specialist ? 0.06 : 0)) / 0.94
    : bounded((big ? 0.49 : 0.222) + quality * 0.002, 0.07, 0.8);
  const xG = onTarget * conversion,
    l = line(e, s, shooter);
  stats.xG += xG;
  l.xG += xG;
  stats.shots++;
  l.shots++;
  const hit = rng.chance(onTarget),
    goal = hit && rng.chance(conversion);
  emit(e, s, pen ? 'penalty' : 'shot', shooter, { xG, hit, goal, big: big || pen, header, weak });
  if (!hit) return;
  stats.shotsOnTarget++;
  l.shotsOnTarget++;
  if (goal) {
    stats.goals++;
    l.goals++;
    const assist = !pen && rng.chance(0.75) ? rng.pick(team.xi.filter((a) => a !== shooter)) : undefined;
    if (assist) line(e, s, assist).assists++;
    emit(e, s, 'goal', shooter, { penalty: pen }, assist?.player.id);
  } else {
    against.saves++;
    line(e, other, keeper).saves++;
    emit(e, other, 'save', keeper);
  }
}

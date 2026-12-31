import { JAN1_PHASES, JULY1_ROLLOVER_PHASES, getSeasonLength, isLeapYear } from '../calendar';
import type { StateStore, RngProvider } from '../interfaces';
import type { WorldState, Player, Club, ClubReputation } from '../types';
import { calculateOVR } from '../math/ovr';
import { SKILL_KEYS, clampSkill } from '../math/skills';
import { calculatePrizeWithBonus } from '../math/opex';
import { completeStadiumUpgradesOnJuly1 } from './stadiumFinance';
import { validateSquad } from './squadGuards';
import { getAcademyPromotionQueue } from './scoutingAcademy';
import { createFictionalPlayer } from './worldInit';
import { archiveSeason, nextSeasonCompetitions } from './seasonSchedule';
import { POSITION_LINE } from '../config/ovrWeights';
import { completeBosmanTransfers } from './transfersLoans';
import { updateFansAfterSeason } from '../math/commercial';
import { collectSeasonPerformance, progressClubPlayers } from '../ai/playerProgression';
import { LEAGUE_CONFIG, UCL_PRIZES, REPUTATION_ANNUAL_CHANGE_CAP } from '../config/competitions';

const copy = (s: WorldState): WorldState => JSON.parse(JSON.stringify(s));
const rating = (p: Player) => calculateOVR(p.skills, p.primaryPosition);
const clubs = (s: WorldState) => Object.values(s.clubs);
function shift(p: Player, delta: number) {
  for (const k of SKILL_KEYS) p.skills[k] = clampSkill(p.skills[k] + delta);
}
export function annualReputation(rep: number, change: number): ClubReputation {
  const limit = REPUTATION_ANNUAL_CHANGE_CAP;
  return Math.min(
    100,
    Math.max(1, rep + Math.round(Math.max(-limit, Math.min(limit, change)))),
  ) as ClubReputation;
}
// The input is a private working snapshot. Compare only active players with their own original baselines.
export function guardOvrDrift(s: WorldState) {
  const active = clubs(s)
    .flatMap((c) => c.squadIds.map((id) => s.players[id]!))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!active.length) return;
  const baseline = active.reduce((sum, p) => sum + (s.ovrDriftBaseline[p.id] ??= rating(p)), 0);
  let gap = active.reduce((sum, p) => sum + rating(p), 0) - baseline;
  const limit = active.length * 1.5;
  for (let pass = 0; pass < 98 && Math.abs(gap) > limit; pass++) {
    for (const p of active) {
      if (Math.abs(gap) <= limit) break;
      const before = rating(p),
        direction = Math.sign(gap);
      if ((before - s.ovrDriftBaseline[p.id]!) * direction <= 0) continue;
      shift(p, -direction);
      gap += rating(p) - before;
    }
  }
  if (Math.abs(gap) > limit) throw Error('Invalid OVR baseline');
}
function returnLoans(s: WorldState, slot: 'A' | 'B', season: number) {
  for (const p of Object.values(s.players)) {
    const loan = p.contract.loan;
    if (!loan || loan.returnSeason !== season || loan.returnSlot !== slot) continue;
    const from = s.clubs[loan.fromClubId]!,
      to = s.clubs[loan.toClubId]!;
    to.squadIds = to.squadIds.filter((id) => id !== p.id);
    if (!from.squadIds.includes(p.id)) from.squadIds.push(p.id);
    p.clubId = from.id;
    delete p.contract.loan;
  }
}
function regen(s: WorldState, p: Player, rng: RngProvider, free: boolean) {
  const generation = p.generation + 1,
    id = 'regen:' + p.rootPlayerId + ':' + generation;
  if (s.players[id]) throw Error('Duplicate regen ' + id);
  const stream = rng.fork(id);
  const replacement = createFictionalPlayer(
    {
      id,
      clubId: p.clubId ?? p.originClubId,
      nationality: p.nationality,
      regionBucket: p.portrait.regionBucket,
      position: p.primaryPosition,
      age: 16,
      rating: stream.int(55, 69),
      startYear: s.calendar.utcYear,
    },
    stream,
  );
  Object.assign(replacement, {
    generation,
    rootPlayerId: p.rootPlayerId,
    originClubId: p.originClubId,
    potential: p.potential,
    clubId: free ? null : p.clubId,
  });
  replacement.portrait.variantGroupId = 'youth_16_20';
  if (free) {
    delete s.freeAgents[p.id];
    s.freeAgentIds = s.freeAgentIds.filter((x) => x !== p.id);
    delete replacement.portrait.portraitCatalogId;
    replacement.portrait.isPortraitRevealed = false;
    s.scoutPoolIds.push(id);
  } else {
    const c = s.clubs[p.clubId!]!;
    c.squadIds = c.squadIds.map((x) => (x === p.id ? id : x));
    for (const role of Object.keys(c.teamRoles) as (keyof Club['teamRoles'])[])
      if (c.teamRoles[role] === p.id) c.teamRoles[role] = null;
    delete c.individualFocusMap[p.id];
  }
  s.players[id] = replacement;
  delete s.players[p.id];
  s.ovrDriftBaseline[id] = rating(replacement);
  delete s.ovrDriftBaseline[p.id];
  for (const o of Object.values(s.offers))
    if (o.playerId === p.id && o.status === 'pending') o.status = 'withdrawn';
}
function recycle(s: WorldState, rng: RngProvider, day: number) {
  for (const e of Object.values(s.freeAgents)) {
    let elapsed = day - e.releasedDayIndex;
    for (let i = e.releasedSeason; i < s.calendar.season; i++)
      elapsed += getSeasonLength(s.calendar.utcYear + i - s.calendar.season);
    if (elapsed >= 180) regen(s, s.players[e.playerId]!, rng, true);
  }
}
function check(s: WorldState) {
  s.mandatorySquadQueue = clubs(s)
    .filter((c) => !validateSquad(c, s.players).valid)
    .map((c) => c.id)
    .sort();
}
export function runJan1Transition(state: WorldState, rng: RngProvider): WorldState {
  const season = state.calendar.season;
  if (state.january?.season === season && state.january.windowOpen) return state;
  const s = copy(state);
  const jan = (s.january = {
    season,
    steps: [] as string[],
    bosmanOpen: false as boolean,
    windowOpen: false as boolean,
  });
  for (const phase of JAN1_PHASES) {
    switch (phase) {
      case 'winter_loan_returns':
        returnLoans(s, 'B', season);
        break;
      case 'free_agent_regen_check':
        recycle(s, rng, 184);
        break;
      case 'bosman_opens':
        jan.bosmanOpen = true;
        break;
      case 'mandatory_squad_queue':
        check(s);
        break;
      case 'winter_window_opens':
        jan.windowOpen = true;
        break;
    }
    jan.steps.push(phase);
  }
  return s;
}
export function farewellEndSeason(season: number, month: number) {
  return season + Number(month <= 6);
}
function settle(s: WorldState) {
  const season = s.calendar.season;
  const inputs = s.settlement?.season === season ? s.settlement : undefined;
  const rep: Record<string, number> = {},
    cash: Record<string, number> = {};
  function add(id: string, amount: number, change = 0) {
    cash[id] = (cash[id] ?? 0) + amount;
    rep[id] = (rep[id] ?? 0) + change;
  }
  for (const l of Object.values(s.competitions.leagues)) {
    if (
      l.season !== season ||
      !l.standings.length ||
      !l.standings.every((r) => r.played === 2 * (l.clubIds.length - 1))
    )
      continue;
    l.standings.forEach((row,index)=>updateFansAfterSeason(s.clubs[row.clubId]!,index+1,l.clubIds.length));
    add(l.standings[0]!.clubId, 0, l.clubIds.length === 20 ? 4 : 3);
    add(l.standings.at(-1)!.clubId, 0, -3);
  }
  for (const cup of Object.values(s.competitions.cups))
    if (cup.season === season && cup.winnerClubId) {
      const pool = LEAGUE_CONFIG.find((l) => l.id === cup.leagueId)?.cupPrizePool ?? 0;
      add(cup.winnerClubId, pool, 2);
    }
  const u = s.competitions.ucl;
  if (u?.season === season && u.winnerClubId) {
    for (const id of u.pots.flat()) add(id, UCL_PRIZES.participation);
    const groups = new Set(u.groups.flatMap((g) => g.fixtureIds));
    for (const f of u.fixtures) {
      const r = u.results[f.id];
      if (!r || !groups.has(f.id)) continue;
      if (r.homeScore === r.awayScore) {
        add(f.homeClubId, UCL_PRIZES.groupDrawPerClub);
        add(f.awayClubId, UCL_PRIZES.groupDrawPerClub);
      } else add(r.homeScore > r.awayScore ? f.homeClubId : f.awayClubId, UCL_PRIZES.groupWin);
    }
    const amounts = [UCL_PRIZES.roundOf16, UCL_PRIZES.quarterFinal, UCL_PRIZES.semiFinal, UCL_PRIZES.final];
    u.knockoutRounds.forEach((round, i) => {
      const ids = new Set(
        u.fixtures
          .filter((f) => round.fixtureIds.includes(f.id))
          .flatMap((f) => [f.homeClubId, f.awayClubId]),
      );
      for (const id of ids) add(id, amounts[i]!, i < 2 ? 1 : 0);
    });
    add(u.winnerClubId, UCL_PRIZES.winner, 6);
  }
  for (const c of clubs(s)) {
    const net = calculatePrizeWithBonus(inputs?.grossPrizes?.[c.id] ?? cash[c.id] ?? 0).net;
    c.cash += net;
    c.currentMonthAccrued.income += net;
    c.reputation = annualReputation(
      c.reputation,
      inputs?.reputation?.[c.id] ?? (rep[c.id] ?? 0) - (c.debtSeasons >= 2 ? 2 : 0),
    );
  }
}
function awards(s: WorldState) {
  const season = s.calendar.season;
  const comps = [
    ...Object.values(s.competitions.leagues),
    ...Object.values(s.competitions.cups),
    s.competitions.ucl,
  ];
  const stats = new Map<string, { goals: number; sum: number; apps: number }>();
  for (const comp of comps)
    if (comp?.season === season)
      for (const r of Object.values(comp.results))
        for (const l of r.playerLines) {
          if (!s.players[l.playerId] || l.minutesPlayed <= 0) continue;
          const row = stats.get(l.playerId) ?? { goals: 0, sum: 0, apps: 0 };
          row.apps++;
          row.sum += l.rating;
          row.goals += l.goals;
          stats.set(l.playerId, row);
        }
  for (const award of ['golden_boot', 'ballon_dor'] as const) {
    const existing = s.awards.filter((a) => a.season === season && a.award === award);
    if (!existing.length) {
      const score = (r: { goals: number; sum: number; apps: number }) =>
        award === 'golden_boot' ? r.goals : r.sum / r.apps;
      const top = [...stats].sort(
        ([a, x], [b, y]) => score(y) - score(x) || y.apps - x.apps || (a < b ? -1 : 1),
      )[0];
      if (!top || score(top[1]) <= 0) continue;
      const record = {
        id: season + ':' + award,
        season,
        award,
        playerId: top[0],
        clubId: s.players[top[0]]!.clubId,
      };
      existing.push(record);
      s.awards.push(record);
    }
    for (const a of existing) {
      const p = s.players[a.playerId],
        flag = award === 'golden_boot' ? 'hasGoldenBootBoost' : 'hasBallonDorBoost';
      if (!p || p[flag] || p.contract.isOnFarewellContract) continue;
      shift(p, 3);
      p[flag] = true;
    }
  }
}
/** The slot must be scoped to one career. Save phase output and marker atomically. */
export async function runJuly1Rollover(
  state: WorldState,
  rng: RngProvider,
  store: StateStore<WorldState>,
  slot = 'rollover:' + state.careerSeed + ':' + state.playerClubId,
): Promise<WorldState> {
  const { season, utcYear } = state.calendar;
  if (
    state.rolloverState.phase === 'completed' &&
    state.calendar.dayIndex === 0 &&
    state.rolloverState.season === season - 1
  )
    return state;
  const key = [state.careerSeed, state.playerClubId, season, 'july'].join(':');
  const saved = await store.load(slot);
  const base = saved?.rolloverState.idempotencyKey === key ? saved : state;
  if (base.rolloverState.idempotencyKey === key && base.rolloverState.phase === 'completed') return base;
  const s = copy(base);
  if (s.rolloverState.idempotencyKey !== key)
    s.rolloverState = { season, phase: 'in_progress', completedSteps: [], idempotencyKey: key };
  const steps = s.rolloverState.completedSteps;
  if (steps.some((step, i) => JULY1_ROLLOVER_PHASES[i] !== step)) throw Error('Invalid checkpoint order');
  const inputs = s.settlement?.season === season ? s.settlement : undefined;
  const active = () => clubs(s).flatMap((c) => c.squadIds.map((id) => s.players[id]!));
  for (const phase of JULY1_ROLLOVER_PHASES.slice(steps.length)) {
    switch (phase) {
      case 'prizes_rep':
        settle(s);
        break;
      case 'increment_age': {
        // Develop using the completed season's age, club, and actual match XP.
        // Persist development and age together so recovery never applies growth twice.
        const developed = progressClubPlayers(s, rng.fork('annual_player_progression'), collectSeasonPerformance(s));
        // Legitimate age decline is not a calibration error. Never let the global drift guard restore veteran skills.
        for (const p of active()) if (p.age >= 28) {
          const after = rating(developed[p.id]!);
          const before = rating(p);
          if(after < before) s.ovrDriftBaseline[p.id] = Math.max(1, Math.min(after, (s.ovrDriftBaseline[p.id] ?? before) + after - before));
        }
        s.players = developed;
        returnLoans(s, 'A', season + 1);
        completeBosmanTransfers(s);
        const frozen = new Set(s.scoutPoolIds);
        for (const p of Object.values(s.players)) if (!frozen.has(p.id)) p.age++;
        break;
      }
      case 'academy_21yo_queue':
        s.academyQueue = clubs(s).flatMap((c) => getAcademyPromotionQueue(c, s.players));
        break;
      case 'retirements':
        for (const p of active())
          if (
            inputs?.retiringIds?.includes(p.id) ||
            p.age >= (p.primaryPosition === 'GK' ? 40 : 37) ||
            (p.contract.farewellEndSeason ?? Infinity) <= season
          )
            regen(s, p, rng, false);
        break;
      case 'free_agent_regen_check':
        recycle(s, rng, getSeasonLength(utcYear));
        break;
      case 'farewell':
        for (const p of active())
          if (p.contract.isOnFarewellContract)
            p.contract.farewellEndSeason ??= farewellEndSeason(season + 1, 7);
        break;
      case 'veterans':
        for (const p of active()) {
          const m = inputs?.minutes18Months?.[p.id];
          if (
            p.age >= 35 &&
            POSITION_LINE[p.primaryPosition] === 'ATK' &&
            rating(p) >= 95 &&
            m &&
            m.possible > 0 &&
            m.played / m.possible < 0.4
          )
            regen(s, p, rng, false);
        }
        break;
      case 'awards':
        awards(s);
        break;
      case 'budget_expiry':
        if (season === 1) for (const c of clubs(s)) c.restrictedScoutingBudget = 0;
        break;
      case 'stadium':
        for (const c of clubs(s)) s.clubs[c.id] = completeStadiumUpgradesOnJuly1(c);
        break;
      case 'drift_guard':
        guardOvrDrift(s);
        break;
      case 'final_squad_check':
        check(s);
        // Calendar, compact archive and new competitions are saved together with the final checkpoint.
        const nextCompetitions = nextSeasonCompetitions(s, season + 1);
        s.seasonHistory = [
          ...(s.seasonHistory ?? []).filter((entry) => entry.season !== season),
          archiveSeason(s.competitions, season),
        ];
        s.competitions = nextCompetitions;
        for (const c of clubs(s)) {
          c.debtSeasons = c.cash < 0 ? c.debtSeasons + 1 : 0;
          c.seasonalLedgerSummary = {...c.seasonalLedgerSummary,season:season+1,openingCash:c.cash,closingCash:c.cash,broadcastIncome:0,merchandiseIncome:0};
        }
        // A June injury that extends into July must carry only its remaining duration.
        for (const p of Object.values(s.players)) {
          if (p.injury) {
            const remaining = p.injury.recoveryDayIndex - getSeasonLength(utcYear);
            if (remaining <= 0) delete p.injury;
            else p.injury.recoveryDayIndex = remaining;
          }
        }
        s.calendar = {
          season: season + 1,
          utcYear: utcYear + 1,
          dayIndex: 0,
          currentCW: 1,
          isLeapYear: isLeapYear(utcYear + 2),
        };
        s.rolloverState.phase = 'completed';
        break;
    }
    steps.push(phase);
    await store.save(slot, copy(s));
  }
  return s;
}

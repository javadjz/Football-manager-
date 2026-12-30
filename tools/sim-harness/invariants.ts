import { COMPETITION_CALENDAR } from '../../src/engine/calendar';
import { SKILL_KEYS } from '../../src/engine/math/skills';
import type { WorldState, MatchFixture } from '../../src/engine/types';

export interface InvariantViolation {
  code: string;
  detail: string;
}
export function checkInvariants(state: WorldState, previous?: WorldState): InvariantViolation[] {
  const out: InvariantViolation[] = [];
  const fail = (code: string, detail: string) => out.push({ code, detail });
  const unique = (ids: readonly string[], label: string) => {
    if (new Set(ids).size !== ids.length) fail('duplicate_id', label);
  };
  const clubs = Object.values(state.clubs),
    players = Object.values(state.players);
  unique(
    clubs.map((c) => c.id),
    'clubs',
  );
  unique(
    players.map((p) => p.id),
    'players',
  );
  const locations = new Map<string, string>();
  function locate(id: string, place: string, clubId: string | null) {
    if (locations.has(id)) fail('duplicate_membership', id + ' in ' + locations.get(id) + ' and ' + place);
    locations.set(id, place);
    const p = state.players[id];
    if (!p) fail('orphan_player', id + ' in ' + place);
    else if (p.clubId !== clubId) fail('club_membership', id + ' expected ' + clubId + ' got ' + p.clubId);
  }
  for (const [key, c] of Object.entries(state.clubs)) {
    if (key !== c.id) fail('id_key', key + ' != ' + c.id);
    if (c.squadIds.length < 18 || c.squadIds.length > 28) fail('squad_size', c.id + ': ' + c.squadIds.length);
    if (c.squadIds.filter((id) => state.players[id]?.primaryPosition === 'GK').length < 3)
      fail('minimum_gk', c.id);
    for (const id of c.squadIds) locate(id, c.id + ' squad', c.id);
    for (const id of c.academyIds) locate(id, c.id + ' academy', c.id);
  }
  for (const id of state.scoutPoolIds) {
    locate(id, 'scout pool', null);
    const p = state.players[id];
    if (p && p.age !== 16) fail('scout_age', id + ': ' + p.age);
  }
  for (const id of state.freeAgentIds) locate(id, 'free agents', null);
  for (const [key, p] of Object.entries(state.players)) {
    if (key !== p.id) fail('id_key', key + ' != ' + p.id);
    if (!state.clubs[p.originClubId]) fail('orphan_origin', p.id + ' ' + p.originClubId);
    if (!locations.has(p.id)) fail('unassigned_player', p.id);
    if (p.isTemporaryMatchPlayer) fail('temporary_player', p.id);
    if (Object.keys(p.skills).length !== SKILL_KEYS.length) fail('skill_count', p.id);
    for (const skill of SKILL_KEYS) {
      const value = p.skills[skill];
      if (!Number.isFinite(value) || value < 1 || value > 99)
        fail('skill_range', p.id + ' ' + skill + '=' + value);
    }
    if (!Number.isFinite(p.potential) || p.potential < 1 || p.potential > 99) fail('potential_range', p.id);
    if (!Number.isInteger(p.weakFootStars) || p.weakFootStars < 1 || p.weakFootStars > 5)
      fail('weak_foot', p.id);
    const old = previous?.players[p.id];
    if (
      old &&
      old.generation === p.generation &&
      ((old.hasGoldenBootBoost && !p.hasGoldenBootBoost) || (old.hasBallonDorBoost && !p.hasBallonDorBoost))
    )
      fail('award_flag_reset', p.id);
  }
  // Finalized fixtures and unresolved plans share IDs; only resolved fixtures enter occupancy checks.
  const comps = [
    ...Object.values(state.competitions.leagues),
    ...Object.values(state.competitions.cups),
    ...(state.competitions.ucl ? [state.competitions.ucl] : []),
  ];
  for (const c of comps) {
    if (c.season !== state.calendar.season) fail('competition_season', String(c.season));
    if (c.fixtures.some((f) => f.season !== c.season)) fail('fixture_season', String(c.season));
  }
  const history = state.seasonHistory ?? [];
  unique(
    history.map((entry) => String(entry.season)),
    'archived season',
  );
  if (history.some((entry) => entry.season >= state.calendar.season))
    fail('archive_season', 'Archive must precede current season');
  const fixtures = comps.flatMap((c) => c.fixtures);
  unique(
    fixtures.map((f) => f.id),
    'fixtures',
  );
  const occupied = new Map<string, string>();
  const checkFixture = (f: MatchFixture) => {
    const week = COMPETITION_CALENDAR.find((c) => f.dayIndex >= c.startDay && f.dayIndex <= c.endDay);
    if (!week || week.week === null || f.dayIndex !== week.startDay + (f.slot === 'A' ? 1 : 5))
      fail('slot_calendar', f.id);
    for (const club of [f.homeClubId, f.awayClubId]) {
      if (!state.clubs[club]) fail('fixture_club', f.id + ' ' + club);
      const key = [f.season, f.dayIndex, club].join(':');
      if (occupied.has(key))
        fail('slot_overlap', f.id + ' conflicts with ' + occupied.get(key) + ' for ' + club);
      occupied.set(key, f.id);
    }
  };
  fixtures.forEach(checkFixture);
  unique(
    state.awards.map((a) => a.id),
    'awards',
  );
  unique(
    state.awards.map((a) => a.season + ':' + a.award),
    'award season/type',
  );
  const seen = new WeakSet<object>();
  function finite(value: unknown, path: string) {
    if (typeof value === 'number' && !Number.isFinite(value)) fail('non_finite', path + '=' + value);
    else if (value && typeof value === 'object' && !seen.has(value)) {
      seen.add(value);
      for (const [k, v] of Object.entries(value)) finite(v, path + '.' + k);
    }
  }
  finite(state, 'state');
  return out;
}
export function assertInvariants(state: WorldState, previous?: WorldState): void {
  const violations = checkInvariants(state, previous);
  if (violations.length)
    throw Error(
      violations.length +
        ' invariant violations:\n' +
        violations
          .slice(0, 30)
          .map((v) => v.code + ': ' + v.detail)
          .join('\n'),
    );
}

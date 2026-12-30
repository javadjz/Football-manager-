import { it, expect } from 'vitest';
import { syntheticWorld } from './syntheticWorld';
import { pickNpcLineup } from '@/engine/ai/npcLineupTactics';
import { createMatchContext } from '@/engine/match/context';
import { createLiveMatchSession, simulateMatch } from '@/engine/match/runner';
import { createEngine } from '@/engine/match/tier1Engine';
import { simulateTier2 } from '@/engine/match/tier2Engine';
import { autoTriage, createAdvisor } from '@/engine/match/staffAdvisor';
import { shootout } from '@/engine/match/extraTimePens';
import { createSubTracker, startExtraTime, recordSubstitution } from '@/engine/rules/disciplineSubs';
import { SKILL_KEYS } from '@/engine/math/skills';

const w = syntheticWorld(),
  f = Object.values(w.competitions.leagues)[0]!.fixtures[0]!;
function select(id: string) {
  const club = w.clubs[id]!;
  return { club, ...pickNpcLineup(club, w.players, f, { style: 'balanced_midblock' }) };
}
const ctx = createMatchContext(f, select(f.homeClubId), select(f.awayClubId), 123);
it('replays identical seeds and preserves the first hour across playback speeds and skip', () => {
  const full = simulateMatch(123, [], { ctx, skipAt: 60 });
  expect(simulateMatch(123, [], { ctx, skipAt: 60 })).toEqual(full);
  for (const speed of [1, 2, 4] as const) {
    const session = createLiveMatchSession(123, ctx);
    for (let m = 0; m < 60; m += speed) session.tick(speed);
    const prefix = structuredClone(session.engine.result.events);
    expect(prefix.length).toBeGreaterThan(0);
    expect(session.skip()).toEqual(full);
    expect(full.events.filter((x) => x.minute <= 60)).toEqual(prefix);
  }
});
it('keeps advice separate from simulation', () => {
  const a = simulateMatch(123, [], { ctx }),
    b = simulateMatch(123, [], { ctx: { ...ctx, advisorySeed: 1 } }),
    c = simulateMatch(123, [], { ctx, advisor: false });
  expect(a.staffNotes.length).toBeGreaterThan(0);
  for (const r of [a, b]) expect({ ...r, staffNotes: [] }).toEqual(c);
});
it('limits chips and locks dismissals for twenty minutes', () => {
  const e = createEngine(ctx),
    a = createAdvisor(ctx, 'home');
  e.minute = 30;
  e.ctx.home.xi.forEach((x) => (x.stamina = 50));
  const batch = a.tick(e);
  expect(batch).toHaveLength(1);
  expect(a.eligible('other', 37)).toBe(false);
  expect(a.eligible('other', 40)).toBe(true);
  a.dismiss(batch[0]!.id, 30);
  expect(a.eligible(batch[0]!.id, 49)).toBe(false);
  expect(a.eligible(batch[0]!.id, 50)).toBe(true);
});
it('only auto-subs above the selected risk threshold', () => {
  for (const [mode, limit] of [
    ['CONSERVATIVE', 0.5],
    ['BALANCED', 0.7],
    ['RISKY', 1],
  ] as const) {
    expect(autoTriage(mode, limit)).toBe(false);
    if (limit < 1) expect(autoTriage(mode, limit + 0.01)).toBe(true);
  }
});
it('allows a free ET interval and resolves shootouts deterministically', () => {
  const t = startExtraTime(createSubTracker(['in']));
  expect(recordSubstitution(t, 'out', 'in', 91)).toMatchObject({
    ok: true,
    tracker: { substitutions: 1, windows: 0 },
  });
  const e = createEngine(ctx);
  e.minute = 120;
  const scores = shootout(e);
  expect(scores.home).not.toBe(scores.away);
  expect(scores).toEqual(shootout(createEngine(ctx)));
  expect(e.result.events.filter((x) => x.type === 'shootout').length).toBeGreaterThanOrEqual(6);
});
it.each([0, 5, 10, 15])('matches compact statistics at OVR gap %i', (gap) => {
  const c = structuredClone(ctx);
  for (const side of ['home', 'away'] as const)
    for (const a of c[side].xi)
      for (const key of SKILL_KEYS) a.skills[key] = 70 + (side === 'home' ? gap : 0);
  for (let seed = 1; seed <= 64; seed++) {
    const live = simulateMatch(seed, [], { ctx: c, advisor: false });
    expect(simulateTier2({ ...c, matchSeed: seed }).stats).toEqual(live.stats);
  }
});

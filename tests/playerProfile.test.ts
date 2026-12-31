import { expect, it } from 'vitest';
import { syntheticWorld } from './syntheticWorld';
import { applyProfileAction, profileBids, profileReleaseFee, profileRenewalQuote, profileTraits } from '@/engine/rules/playerProfileActions';
import { resolveEndOfDayOffers } from '@/engine/rules/transfersLoans';
import { createRng } from '@/engine/rng';
import { SKILL_KEYS } from '@/engine/math/skills';

function setup() {
  const state = syntheticWorld(), club = state.clubs.user!;
  const player = club.squadIds.map(id => state.players[id]!).find(p => p.primaryPosition !== 'GK')!;
  return { state, club, player };
}

it('exposes an ambition tier, never actual numeric ambition or potential', () => {
  const { state, player } = setup();
  const traits = profileTraits(state, player);
  expect(Object.keys(traits)).toHaveLength(8);
  expect(['low', 'medium', 'high', 'very_high']).toContain(traits.ambition);
  expect(traits).not.toHaveProperty('potential');
  expect(profileTraits(state, player)).toEqual(traits);
});

it('renews with the quoted signing bonus, saves focus and respects farewell', () => {
  const { state, club, player } = setup();
  const cash = club.cash, quote = profileRenewalQuote(state, player);
  applyProfileAction(state, player.id, { kind: 'renew' });
  expect(player.contract.expiresJuneYear).toBe(quote.expiresJuneYear);
  expect(club.cash).toBeCloseTo(cash - quote.bonus);
  applyProfileAction(state, player.id, { kind: 'focus', category: 'pace' });
  expect(club.individualFocusMap[player.id]).toBe('pace');
  applyProfileAction(state, player.id, { kind: 'farewell' });
  expect(player.contract.farewellEndSeason).toBe(1);
  expect(() => applyProfileAction(state, player.id, { kind: 'renew' })).toThrow('Farewell');
});

it('charges severance, removes assignments, and blocks breaking 3-GK rule', () => {
  const { state, club, player } = setup();
  const keeper = club.squadIds.map(id => state.players[id]!).find(p => p.primaryPosition === 'GK')!;
  expect(() => applyProfileAction(state, keeper.id, { kind: 'release' })).toThrow('3 goalkeepers');
  club.teamRoles.captain = player.id;
  club.individualFocusMap[player.id] = 'pace';
  const cash = club.cash, fee = profileReleaseFee(state, player);
  applyProfileAction(state, player.id, { kind: 'release' });
  const updated = state.clubs.user!;
  expect(updated.cash).toBeCloseTo(cash - fee);
  expect(updated.teamRoles.captain).toBeNull();
  expect(updated.individualFocusMap[player.id]).toBeUndefined();
  expect(updated.squadIds).not.toContain(player.id);
  expect(state.players[player.id]!.clubId).toBeNull();
  expect(state.freeAgentIds).toContain(player.id);
});

it.each(['transfer', 'loan'] as const)('queues a valid NPC %s for end-of-day settlement', kind => {
  const { state, club, player } = setup();
  for (const k of SKILL_KEYS) player.skills[k] = 65;
  player.age = 24;
  player.potential = 75;
  player.contract.expiresJuneYear = 2030;
  club.teamRoles.captain = player.id;
  const bid = profileBids(state, player, kind)[0]!;
  expect(bid).toBeDefined();
  const cash = club.cash;
  applyProfileAction(state, player.id, { kind, buyerId: bid.toClubId });
  expect(state.offers[bid.id]!.status).toBe('pending');
  expect(club.cash).toBe(cash);
  const settled = resolveEndOfDayOffers(state, createRng(7));
  expect(settled.offers[bid.id]!.status).toBe('accepted');
  expect(settled.players[player.id]!.clubId).toBe(bid.toClubId);
  expect(settled.clubs.user!.teamRoles.captain).toBeNull();
  if (kind === 'loan') expect(settled.players[player.id]!.contract.loan?.fromClubId).toBe(club.id);
});

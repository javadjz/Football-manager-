import { dayIndexToUtcDate, getSeasonLength } from '../calendar';
import { SCOUTING_LEVELS } from '../config/staff';
import { calculateOVR } from '../math/ovr';
import { clampSkill, computeDerivedHiddenTraits, getScoutedAmbitionTier } from '../math/skills';
import { estimateAnnualWage, severanceFee, signingBonus } from '../math/valuation';
import { createRng, hashString } from '../rng';
import { npcBid } from '../ai/npcTransfers';
import { farewellEndSeason } from './rolloverRegenAwards';
import { countSquadGoalkeepers, MIN_GOALKEEPERS, recentlySignedLock, removeSquadPlayer, SQUAD_MIN } from './squadGuards';
import { canSubmitTransferOffer, getCareerAbsoluteDay } from './transfersLoans';
import type { Club, Player, SkillCategory, TransferOffer, WorldState } from '../types';

export function profileTraits(state: WorldState, player: Player) {
  const level = state.clubs[state.playerClubId]!.staffLevels.scouting;
  const error = SCOUTING_LEVELS[level].potentialError;
  const rng = createRng(hashString(state.careerSeed, player.id, 'profile_scout_estimate'));
  const estimate = clampSkill(player.potential + rng.int(-error, error));
  const { ambition: _privateAmbition, ...traits } = computeDerivedHiddenTraits(player);
  return { ...traits, ambition: getScoutedAmbitionTier(estimate, player.skills.leadership, player.skills.workRate) };
}

export function remainingContractYears(state: WorldState, player: Player): number {
  const { utcYear, dayIndex } = state.calendar;
  return Math.max(0, player.contract.expiresJuneYear - utcYear - dayIndex / getSeasonLength(utcYear));
}

export function profileRenewalQuote(state: WorldState, player: Player) {
  const wage = Math.max(player.contract.wage, estimateAnnualWage(calculateOVR(player.skills, player.primaryPosition)));
  const expiresJuneYear = Math.max(player.contract.expiresJuneYear, state.calendar.utcYear + 1) + 1;
  return { wage, expiresJuneYear, bonus: signingBonus(wage, 'renewal') };
}

export function profileReleaseFee(state: WorldState, player: Player) {
  return severanceFee(player.contract.wage * remainingContractYears(state, player));
}

function pending(state: WorldState, player: Player) {
  return player.contract.hasPendingTransfer || Object.values(state.offers).some(o => o.playerId === player.id && o.status === 'pending');
}
function controlled(state: WorldState, playerId: string): { club: Club; player: Player } {
  const club = state.clubs[state.playerClubId]!, player = state.players[playerId];
  if (!player || player.clubId !== club.id || ![...club.squadIds, ...club.academyIds].includes(playerId)) throw Error('Player is not controlled by the club');
  return { club, player };
}

export function profileDepartureBlock(state: WorldState, club: Club, player: Player): string | null {
  if (!club.squadIds.includes(player.id)) return 'First-team player required';
  if (player.contract.loan || pending(state, player)) return 'Outstanding loan or transfer';
  if (recentlySignedLock(player, getCareerAbsoluteDay(state), { severeDebt: club.cash < 0 && club.debtSeasons > 0 })) return 'Recently signed lock';
  if (club.squadIds.length <= SQUAD_MIN) return 'Minimum 18 players';
  if (player.primaryPosition === 'GK' && countSquadGoalkeepers(club, state.players) <= MIN_GOALKEEPERS) return 'Minimum 3 goalkeepers';
  return null;
}

/** Find actual eligible NPC bids; no imaginary buyer or immediate money is credited. */
export function profileBids(state: WorldState, player: Player, kind: 'transfer' | 'loan'): TransferOffer[] {
  const seller = player.clubId ? state.clubs[player.clubId] : undefined;
  if (!seller || profileDepartureBlock(state, seller, player)) return [];
  const archiveApps = (state.seasonHistory ?? []).reduce((n, entry) => n + (entry.playerStats[player.id]?.appearances ?? 0), 0);
  const currentApps = [...Object.values(state.competitions.leagues), ...Object.values(state.competitions.cups), state.competitions.ucl]
    .reduce((n, c) => n + (c ? Object.values(c.results).filter(r => r.playerLines.some(l => l.playerId === player.id && l.minutesPlayed > 0)).length : 0), 0);
  return Object.values(state.clubs)
    .flatMap(club => { const bid = npcBid(state, club, player, kind, currentApps + archiveApps); return bid ? [bid] : []; })
    .sort((a, b) => b.fee - a.fee || b.wage - a.wage || a.toClubId.localeCompare(b.toClubId));
}

export type ProfileAction =
  | { kind: 'renew' | 'farewell' | 'release' }
  | { kind: 'focus'; category: SkillCategory | null }
  | { kind: 'transfer' | 'loan'; buyerId: string };

/** Applies one validated action to the game store's private working snapshot. */
export function applyProfileAction(state: WorldState, playerId: string, action: ProfileAction): WorldState {
  const { club, player } = controlled(state, playerId);
  if (action.kind === 'focus') {
    if (action.category) club.individualFocusMap[playerId] = action.category;
    else delete club.individualFocusMap[playerId];
    return state;
  }
  if (action.kind === 'transfer' || action.kind === 'loan') {
    const offer = profileBids(state, player, action.kind).find(bid => bid.toClubId === action.buyerId);
    if (!offer || !canSubmitTransferOffer(state, offer)) throw Error('Bid is no longer available');
    state.offers[offer.id] = { ...offer, sellerApproved: true };
    return state;
  }
  if (player.contract.loan || pending(state, player)) throw Error('Outstanding loan or transfer');
  if (action.kind === 'renew') {
    if (player.contract.isOnFarewellContract) throw Error('Farewell contract cannot be renewed');
    const quote = profileRenewalQuote(state, player);
    if (quote.expiresJuneYear > state.calendar.utcYear + 5 || club.cash < quote.bonus) throw Error('Renewal unavailable');
    club.cash -= quote.bonus;
    club.currentMonthAccrued.signingBonuses += quote.bonus;
    player.contract = { ...player.contract, wage: quote.wage, expiresJuneYear: quote.expiresJuneYear, signingBonus: quote.bonus };
    return state;
  }
  if (action.kind === 'farewell') {
    if (player.contract.isOnFarewellContract) throw Error('Farewell is already scheduled');
    const end = farewellEndSeason(state.calendar.season, dayIndexToUtcDate(state.calendar.utcYear, state.calendar.dayIndex).month);
    player.contract = { ...player.contract, isOnFarewellContract: true, farewellEndSeason: end, expiresJuneYear: state.calendar.utcYear + end - state.calendar.season + 1 };
    return state;
  }
  if (action.kind === 'release') {
    const reason = profileDepartureBlock(state, club, player), fee = profileReleaseFee(state, player);
    if (reason) throw Error(reason);
    if (club.cash < fee) throw Error('Insufficient cash for severance');
    const next = removeSquadPlayer(club, playerId);
    next.cash -= fee;
    next.currentMonthAccrued = { ...next.currentMonthAccrued, otherExpenses: next.currentMonthAccrued.otherExpenses + fee };
    state.clubs[club.id] = next;
    state.players[playerId] = { ...player, clubId: null, contract: { ...player.contract, wage: 0, expiresJuneYear: state.calendar.utcYear + 1, signingBonus: 0, isOnFarewellContract: false } };
    delete state.players[playerId]!.contract.farewellEndSeason;
    state.freeAgentIds.push(playerId);
    state.freeAgents[playerId] = { playerId, releasedDayIndex: state.calendar.dayIndex, releasedSeason: state.calendar.season };
    return state;
  }
  return state;
}

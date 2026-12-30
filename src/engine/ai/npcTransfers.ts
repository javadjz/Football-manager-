import { getClubStars } from '../math/opex';
import { calculateOVR } from '../math/ovr';
import { calculateMarketValue, estimateAnnualWage, signingBonus } from '../math/valuation';
import { dayIndexToUtcDate } from '../calendar';
import { canSubmitTransferOffer, getCareerAbsoluteDay } from '../rules/transfersLoans';
import { recentlySignedLock, countSquadGoalkeepers } from '../rules/squadGuards';
import type { Club, Player, TransferOffer, WorldState } from '../types';

export function targetOvrBand(c: Club): readonly [number, number] {
  const stars = getClubStars(c.reputation);
  return [48 + stars * 5, Math.min(99, 67 + stars * 6)];
}
export function npcCanSell(s: WorldState, c: Club, p: Player) {
  const ovr = calculateOVR(p.skills, p.primaryPosition);
  return (
    !c.isPlayerClub &&
    c.squadIds.includes(p.id) &&
    !p.contract.loan &&
    !p.contract.hasPendingTransfer &&
    c.squadIds.length > 18 &&
    (p.primaryPosition !== 'GK' || countSquadGoalkeepers(c, s.players) > 3) &&
    !recentlySignedLock(p, getCareerAbsoluteDay(s)) &&
    ovr < 95 &&
    (c.cash < 0 ||
      c.debtSeasons > 0 ||
      ovr < targetOvrBand(c)[0] ||
      c.squadIds.length > 23 ||
      p.contract.expiresJuneYear === s.calendar.utcYear + 1)
  );
}
export function npcBid(
  s: WorldState,
  buyer: Club,
  p: Player,
  kind: 'transfer' | 'loan' | 'bosman' | 'free_agent',
  apps: number,
): TransferOffer | null {
  if (
    buyer.isPlayerClub ||
    buyer.cash < 0 ||
    buyer.debtSeasons > 0 ||
    p.contract.hasPendingTransfer ||
    p.contract.loan ||
    p.contract.isOnFarewellContract
  )
    return null;
  const { dayIndex, utcYear, season } = s.calendar;
  const ovr = calculateOVR(p.skills, p.primaryPosition),
    [low, high] = targetOvrBand(buyer);
  if (ovr < low || ovr > high) return null;
  const seller = p.clubId ? s.clubs[p.clubId] : undefined;
  if (
    kind !== 'free_agent' &&
    (!seller ||
      (!seller.isPlayerClub && !npcCanSell(s, seller, p)) ||
      recentlySignedLock(p, getCareerAbsoluteDay(s)))
  )
    return null;
  const month = dayIndexToUtcDate(utcYear, dayIndex).month;
  const years = p.contract.expiresJuneYear - utcYear - (month === 1 ? 0.5 : 0);
  if (kind === 'transfer' && years <= 0) return null;
  const value = calculateMarketValue({
    age: p.age,
    ovr,
    potential: p.potential,
    position: p.primaryPosition,
    contractYearsRemaining: years,
  });
  const wage = kind === 'loan' ? p.contract.wage : Math.max(p.contract.wage, estimateAnnualWage(ovr));
  const offer: TransferOffer = {
    id: [season, dayIndex, buyer.id, p.id, kind].join(':'),
    playerId: p.id,
    fromClubId: p.clubId,
    toClubId: buyer.id,
    kind,
    fee: kind === 'transfer' ? value * (p.age <= 21 && apps < 10 ? 0.825 : 1) : 0,
    wage,
    signingBonus: kind === 'loan' ? 0 : signingBonus(wage, kind === 'bosman' ? 'bosman' : 'transfer'),
    expiresJuneYear: kind === 'loan' ? p.contract.expiresJuneYear : utcYear + 3,
    createdDayIndex: dayIndex,
    expiresDayIndex: dayIndex,
    status: 'pending',
  };
  return offer.fee + offer.signingBonus + wage / 4 <= buyer.cash && canSubmitTransferOffer(s, offer)
    ? offer
    : null;
}

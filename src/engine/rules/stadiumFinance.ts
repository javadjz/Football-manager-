import { CLUB_OPEX_CONFIG } from '../config/opex';
import type { Club, StaffDepartment, StadiumLevel, StadiumVisualSelection } from '../types/club';

import { isStadiumVisualSelection } from './visualCatalog';

export const STADIUM_CANCEL_CUTOFF_DAY = 184;
export const STADIUM_CANCEL_REFUND_RATE = 0.85;

export type StadiumFinanceFailure = 'debt' | 'pending_upgrade' | 'max_level' |
  'insufficient_cash' | 'no_pending_upgrade' | 'cancellation_closed' | 'invalid_day' | 'invalid_visual';

export type StadiumFinanceResult =
  | { ok: true; club: Club; amount: number }
  | { ok: false; club: Club; reason: StadiumFinanceFailure };

function inDebt(club: Club): boolean {
  return club.cash < 0 || club.debtSeasons > 0;
}

function validDay(dayIndex: number): boolean {
  return Number.isSafeInteger(dayIndex) && dayIndex >= 0;
}

export function orderStadiumUpgrade(club: Club, dayIndex: number, visual?: StadiumVisualSelection): StadiumFinanceResult {
  if (!validDay(dayIndex)) return { ok: false, club, reason: 'invalid_day' };
  if (inDebt(club)) return { ok: false, club, reason: 'debt' };
  if (club.stadiumUpgradePending) return { ok: false, club, reason: 'pending_upgrade' };
  if (club.stadiumLevel === 11) return { ok: false, club, reason: 'max_level' };
  const targetLevel = (club.stadiumLevel + 1) as StadiumLevel;
  if (visual && !isStadiumVisualSelection(targetLevel,visual)) return {ok:false,club,reason:'invalid_visual'};
  const depositPaid = CLUB_OPEX_CONFIG[targetLevel].upgradeCost;
  if (club.cash < depositPaid) return { ok: false, club, reason: 'insufficient_cash' };
  return { ok: true, amount: depositPaid, club: {
    ...club, cash: club.cash - depositPaid,
    stadiumUpgradePending: { targetLevel, depositPaid, orderedDayIndex: dayIndex, ...(visual?{visual:{...visual}}:{}) },
  } };
}

export function cancelStadiumUpgrade(club: Club, dayIndex: number): StadiumFinanceResult {
  if (!validDay(dayIndex)) return { ok: false, club, reason: 'invalid_day' };
  const pending = club.stadiumUpgradePending;
  if (!pending) return { ok: false, club, reason: 'no_pending_upgrade' };
  if (dayIndex >= STADIUM_CANCEL_CUTOFF_DAY || dayIndex < pending.orderedDayIndex) {
    return { ok: false, club, reason: 'cancellation_closed' };
  }
  const refund = pending.depositPaid * STADIUM_CANCEL_REFUND_RATE;
  const { stadiumUpgradePending: _pending, ...rest } = club;
  return { ok: true, amount: refund, club: { ...rest, cash: club.cash + refund } };
}

/** Call exactly on July 1. Repeated calls after completion are no-ops. */
export function completeStadiumUpgradesOnJuly1(club: Club): Club {
  const pending = club.stadiumUpgradePending;
  if (!pending) return club;
  if (pending.targetLevel !== club.stadiumLevel + 1) throw new Error('Invalid pending stadium target');
  const { stadiumUpgradePending: _pending, stadiumVisual: _old, ...rest } = club;
  return { ...rest, stadiumLevel: pending.targetLevel, ...(pending.visual&&isStadiumVisualSelection(pending.targetLevel,pending.visual)?{stadiumVisual:{...pending.visual}}:{}) };
}

export interface DebtModeGuards {
  club: Club;
  debtMode: boolean;
  purchasesLocked: boolean;
  upgradesLocked: boolean;
  manualStaffDowngradeAvailable: StaffDepartment[];
}

export function applyDebtModeGuards(club: Club): DebtModeGuards {
  const debtMode = inDebt(club);
  const departments = ['analyst', 'fitness', 'medical', 'academy', 'scouting'] as const;
  return {
    club: debtMode ? { ...club, opexPolicies: { preSeasonCampTier: 'BASIC', travelTier: 'ECONOMY' } } : club,
    debtMode, purchasesLocked: debtMode, upgradesLocked: debtMode,
    manualStaffDowngradeAvailable: departments.filter(dept => club.staffLevels[dept] > 1),
  };
}

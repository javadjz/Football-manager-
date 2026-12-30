import type { SlotType } from './types/enums';
import type { CalendarWeek } from './types/world';

const DAY_MS = 86_400_000;
export const FIRST_COMPETITION_DAY = 40;
export const JAN1_DAY_INDEX = 184;

export const JAN1_PHASES = [
  'winter_loan_returns',
  'free_agent_regen_check',
  'bosman_opens',
  'mandatory_squad_queue',
  'winter_window_opens',
] as const;
export type Jan1Phase = (typeof JAN1_PHASES)[number];
export const JULY1_ROLLOVER_PHASES = [
  'prizes_rep',
  'increment_age',
  'academy_21yo_queue',
  'retirements',
  'free_agent_regen_check',
  'farewell',
  'veterans',
  'awards',
  'budget_expiry',
  'stadium',
  'drift_guard',
  'final_squad_check',
] as const;
export type July1RolloverPhase = (typeof JULY1_ROLLOVER_PHASES)[number];

export interface CalendarWeekEntry {
  cw: CalendarWeek;
  startDay: number;
  endDay: number;
  kind: 'competitive' | 'winter_break' | 'rest';
  week: number | null;
}

function playingWeek(cw: number): number | null {
  if (cw <= 20) return cw;
  if (cw <= 22) return null;
  if (cw <= 26) return cw - 2;
  if (cw === 27) return null;
  if (cw <= 31) return cw - 3;
  if (cw === 32) return null;
  return cw - 4;
}

export const COMPETITION_CALENDAR: readonly CalendarWeekEntry[] = Array.from({ length: 43 }, (_, index) => {
  const cw = (index + 1) as CalendarWeek;
  const startDay = FIRST_COMPETITION_DAY + index * 7;
  const week = playingWeek(cw);
  return {
    cw,
    startDay,
    endDay: startDay + 6,
    week,
    kind: week !== null ? 'competitive' : cw <= 22 ? 'winter_break' : 'rest',
  };
});

export function getCalendarWeek(dayIndex: number): CalendarWeek {
  if (!Number.isSafeInteger(dayIndex) || dayIndex < 0) throw new RangeError('Invalid day index');
  return Math.min(43, Math.max(1, Math.floor((dayIndex - FIRST_COMPETITION_DAY) / 7) + 1)) as CalendarWeek;
}

export function getSlotDayIndex(week: number, slot: SlotType): number {
  const entry = COMPETITION_CALENDAR.find((row) => row.week === week);
  if (!entry) throw new RangeError('Competition week must be 1..39');
  return entry.startDay + (slot === 'A' ? 1 : 5);
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}
export function getSeasonLength(startYear: number): 365 | 366 {
  return isLeapYear(startYear + 1) ? 366 : 365;
}
export interface UtcCalendarDate {
  year: number;
  month: number;
  day: number;
}

function seasonStart(startYear: number): number {
  if (!Number.isSafeInteger(startYear) || startYear < 100 || startYear > 9998)
    throw new RangeError('Invalid calendar year');
  return Date.UTC(startYear, 6, 1);
}
export function dayIndexToUtcDate(startYear: number, dayIndex: number): UtcCalendarDate {
  if (!Number.isSafeInteger(dayIndex) || dayIndex < 0 || dayIndex >= getSeasonLength(startYear))
    throw new RangeError('Day outside season');
  const date = new Date(seasonStart(startYear) + dayIndex * DAY_MS);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}
export function getDayIndex(startYear: number, month: number, day: number): number {
  const start = seasonStart(startYear);
  const year = month >= 7 ? startYear : startYear + 1;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day)
    throw new RangeError('Invalid UTC date');
  const index = (date.getTime() - start) / DAY_MS;
  if (index < 0 || index >= getSeasonLength(startYear)) throw new RangeError('Date outside season');
  return index;
}
export function isTransferWindowOpen(startYear: number, dayIndex: number): boolean {
  const { month } = dayIndexToUtcDate(startYear, dayIndex);
  return month === 7 || month === 8 || month === 1;
}
export function isSponsorMonth(month: number): boolean {
  return month === 7 || month === 11 || month === 3;
}

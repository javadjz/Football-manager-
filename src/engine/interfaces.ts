/** All timestamps are Unix milliseconds in UTC; a day is 86,400,000 ms. */
export interface Clock {
  nowUtcMs(): number;
  utcDayIndex(utcMs: number): number;
  utcDayKey(utcMs: number): string;
}

export type RngSalt = string | number;

export interface RngProvider {
  /** Uniform draw in [0, 1). */
  next(): number;
  /** Integer draw with both bounds inclusive. */
  int(min: number, max: number): number;
  /** Draw in [min, max), or min when min equals max. */
  float(min: number, max: number): number;
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** Return a shuffled copy; never mutate the supplied array. */
  shuffle<T>(items: readonly T[]): T[];
  /** A repeatable, isolated child stream that does not consume parent draws. */
  fork(salt: RngSalt): RngProvider;
}

export type SaveSlotId = string;

/** Implementations must serialize writes and atomically replace or clear each slot. */
export interface StateStore<State> {
  load(slot: SaveSlotId): Promise<State | null>;
  save(slot: SaveSlotId, state: State): Promise<void>;
  clear(slot: SaveSlotId): Promise<void>;
}

export const REWARDED_AD_TIMEOUT_MS = 8_000;
export const MAX_REWARDED_ADS_PER_DAY = 3;

export interface RewardedAdRequest {
  readonly placementId: string;
  /** UTC day index, for enforcing the daily limit across placements. */
  readonly utcDayIndex: number;
}

export type RewardedAdResult =
  | { readonly status: 'rewarded' }
  | { readonly status: 'dismissed' | 'unavailable' | 'timeout' | 'daily_limit' | 'failed' };

/**
 * An adapter must resolve within 8 seconds and never award more than
 * three rewarded ads per UTC day. Unavailable ads must not award anything.
 */
export interface AdAdapter {
  showRewarded(request: RewardedAdRequest): Promise<RewardedAdResult>;
}

export interface AudioAdapter {
  /** Resolve the supplied string ID outside the engine. */
  playSfx(soundId: string): void;
  /** Volume in the inclusive range [0, 1]. */
  setVolume(volume: number): void;
  pauseAll(): void;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  readonly utcMs: number;
  readonly level: LogLevel;
  readonly message: string;
}

export const MAX_RECENT_LOG_ENTRIES = 20;

export interface Logger {
  /** Retain at most the 20 most recent entries. */
  push(entry: LogEntry): void;
  /** Oldest to newest; return a read-only snapshot of at most 20 entries. */
  getRecent(): readonly LogEntry[];
}

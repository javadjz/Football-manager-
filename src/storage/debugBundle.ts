import { MAX_RECENT_LOG_ENTRIES, type Logger, type LogEntry } from '../engine/interfaces';
import type { WorldState, MatchResult } from '../engine/types';
import { assertNoMedia } from './indexedDbStore';

function safeEntry(entry: LogEntry): LogEntry {
  const result = { utcMs: entry.utcMs, level: entry.level, message: entry.message.slice(0, 1000) };
  try {
    assertNoMedia(entry);
  } catch {
    result.message = 'Log entry omitted: invalid or embedded media payload';
  }
  if (!Number.isFinite(result.utcMs)) result.utcMs = 0;
  return result;
}
export class RingBufferLogger implements Logger {
  private readonly entries: LogEntry[] = [];
  push(entry: LogEntry): void {
    if (entry.level !== 'warn' && entry.level !== 'error') return;
    this.entries.push(safeEntry(entry));
    if (this.entries.length > MAX_RECENT_LOG_ENTRIES) this.entries.shift();
  }
  getRecent(): readonly LogEntry[] {
    return this.entries.map((e) => ({ ...e }));
  }
}
function lastMatch(state: WorldState): Pick<MatchResult, 'appliedCommands'> | undefined {
  const competitions = [
    ...Object.values(state.competitions.leagues),
    ...Object.values(state.competitions.cups),
    ...(state.competitions.ucl ? [state.competitions.ucl] : []),
  ];
  if (state.lastMatchSeed === null) return undefined;
  return (
    competitions.flatMap((c) => Object.values(c.results)).find((r) => r.matchSeed === state.lastMatchSeed) ??
    state.seasonHistory?.at(-1)?.scores.find((r) => r.matchSeed === state.lastMatchSeed)
  );
}
export function buildDebugBundle(state: WorldState, logger: Logger): string {
  const logs = [...state.errorsLog, ...logger.getRecent()]
    .filter((e) => e.level === 'warn' || e.level === 'error')
    .map(safeEntry);
  const recent = [...new Map(logs.map((e) => [JSON.stringify(e), e])).values()]
    .sort((a, b) => a.utcMs - b.utcMs)
    .slice(-MAX_RECENT_LOG_ENTRIES);
  const club = state.clubs[state.playerClubId];
  const bundle = {
    saveVersion: state.saveVersion,
    dataSeason: state.dataSeason,
    careerSeed: state.careerSeed,
    dayIndex: state.calendar.dayIndex,
    utcYear: state.calendar.utcYear,
    lastMatchSeed: state.lastMatchSeed,
    appliedCommands: lastMatch(state)?.appliedCommands ?? [],
    errorsLog: recent,
    monthlyLedger: club?.monthlyLedger.slice(-12) ?? [],
    seasonalLedgerSummary: club?.seasonalLedgerSummary ?? null,
  };
  assertNoMedia(bundle);
  return JSON.stringify(bundle, null, 2);
}
/** Share through the mobile OS when supported, otherwise download in the WebView. */
export async function downloadOrShareDebugBundle(
  json: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  assertNoMedia(JSON.parse(json));
  const filename = 'football-manager-debug.json';
  const file = new File([json], filename, { type: 'application/json' });
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Football Manager debug bundle' });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  try {
    document.body.appendChild(anchor);
    anchor.click();
    return 'downloaded';
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

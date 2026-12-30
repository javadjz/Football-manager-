import type { StateStore } from '../../src/engine/interfaces';
export type CrashPhase = 'before_commit' | 'after_commit';
export interface SaveAttempt {
  slot: string;
  attempt: number;
  phase: CrashPhase;
}
export class SimulatedCrash extends Error {
  constructor(readonly attempt: SaveAttempt) {
    super('Simulated crash ' + attempt.phase + ' at save ' + attempt.attempt);
    this.name = 'SimulatedCrash';
  }
}
/** Structured snapshots mimic atomic slot replacement; failure after commit keeps the new snapshot. */
export class InMemoryStore<T> implements StateStore<T> {
  private readonly slots = new Map<string, T>();
  private attempts = 0;
  private crash?: (attempt: SaveAttempt) => boolean;
  setCrashHook(hook?: (attempt: SaveAttempt) => boolean) {
    this.crash = hook;
  }
  get saveAttempts() {
    return this.attempts;
  }
  async load(slot: string): Promise<T | null> {
    const value = this.slots.get(slot);
    return value === undefined ? null : structuredClone(value);
  }
  async save(slot: string, state: T): Promise<void> {
    const value = structuredClone(state),
      attempt = ++this.attempts;
    const check = (phase: CrashPhase) => {
      const event = { slot, attempt, phase };
      if (this.crash?.(event)) throw new SimulatedCrash(event);
    };
    check('before_commit');
    this.slots.set(slot, value);
    check('after_commit');
  }
  async clear(slot: string): Promise<void> {
    this.slots.delete(slot);
  }
}

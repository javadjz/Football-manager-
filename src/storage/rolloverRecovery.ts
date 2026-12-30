import type { StateStore } from '../engine/interfaces';
import type { WorldState } from '../engine/types';
import { createRng, hashString } from '../engine/rng';
import { runJuly1Rollover } from '../engine/rules/rolloverRegenAwards';
import { ActionMutex, careerActionMutex } from './actionMutex';

export class RolloverRecovery {
  private blocked = false;
  private listeners = new Set<(blocked: boolean) => void>();
  constructor(
    private readonly store: StateStore<WorldState>,
    private readonly mutex: ActionMutex = careerActionMutex,
  ) {}
  get isNavigationBlocked(): boolean {
    return this.blocked;
  }
  assertCanNavigateBack(): void {
    if (this.blocked) throw Error('Season rollover is in progress');
  }
  subscribe(listener: (blocked: boolean) => void): () => void {
    this.listeners.add(listener);
    listener(this.blocked);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private setBlocked(value: boolean) {
    if (this.blocked === value) return;
    this.blocked = value;
    for (const listener of this.listeners) {
      try {
        listener(value);
      } catch {
        /* Observers cannot interrupt recovery. */
      }
    }
  }
  /** Call before displaying a loaded career. Failed recovery stays blocked until retried. */
  recover(slot: string): Promise<WorldState | null> {
    this.setBlocked(true);
    return this.mutex.run('rollover-recovery:' + slot, async () => {
      const state = await this.store.load(slot);
      if (!state || state.rolloverState.phase !== 'in_progress') {
        this.setBlocked(false);
        return state;
      }
      const rng = createRng(hashString(state.careerSeed, state.rolloverState.season, 'rollover'));
      const recovered = await runJuly1Rollover(state, rng, this.store, slot);
      if (recovered.rolloverState.phase !== 'completed') throw Error('Rollover recovery incomplete');
      this.setBlocked(false);
      return recovered;
    });
  }
}

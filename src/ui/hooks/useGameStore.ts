import { useSyncExternalStore } from 'react';
import { IndexedDbStore, type CareerSlot } from '@/storage/indexedDbStore';
import { ActionMutex, careerActionMutex } from '@/storage/actionMutex';
import { RolloverRecovery } from '@/storage/rolloverRecovery';
import { RingBufferLogger, buildDebugBundle, downloadOrShareDebugBundle } from '@/storage/debugBundle';
import { advanceSeasonDay, type AdvanceOptions } from '@/engine/simulationLoop';
import { getSeasonLength } from '@/engine/calendar';
import { createRng, hashString } from '@/engine/rng';
import type { WorldState, MatchFixture } from '@/engine/types';

export interface GameSnapshot {
  world: WorldState | null;
  slot: CareerSlot | null;
  deferred: MatchFixture | null;
  busy: boolean;
  navigationBlocked: boolean;
  paused: boolean;
  error: string | null;
}
type WorldUpdate = (state: WorldState) => WorldState | Promise<WorldState>;

export class GameStore {
  private snapshot: GameSnapshot = {
    world: null,
    slot: null,
    deferred: null,
    busy: false,
    navigationBlocked: false,
    paused: false,
    error: null,
  };
  private listeners = new Set<() => void>();
  private pending = 0;
  readonly logger = new RingBufferLogger();
  readonly recovery: RolloverRecovery;
  constructor(
    readonly storage = new IndexedDbStore(),
    private readonly mutex = new ActionMutex(),
  ) {
    // Recovery is called inside the outer action queue, so use a separate recovery mutex.
    this.recovery = new RolloverRecovery(storage, new ActionMutex());
    this.recovery.subscribe((blocked) => this.patch({ navigationBlocked: blocked }));
  }
  getSnapshot = () => this.snapshot;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private patch(update: Partial<GameSnapshot>) {
    this.snapshot = { ...this.snapshot, ...update };
    for (const fn of this.listeners) fn();
  }
  private execute<T>(key: string, task: () => Promise<T>): Promise<T> {
    if (this.mutex.isPending(key)) return this.mutex.run(key, task);
    this.pending++;
    this.patch({ busy: true, error: null });
    return this.mutex.run(key, async () => {
      try {
        return await task();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.push({ utcMs: Date.now(), level: 'error', message });
        this.patch({ error: message });
        throw error;
      } finally {
        this.pending--;
        this.patch({ busy: this.pending > 0 });
      }
    });
  }
  private requireCareer() {
    const { world, slot, navigationBlocked } = this.snapshot;
    if (!world || !slot) throw Error('No active career');
    if (navigationBlocked || world.rolloverState.phase === 'in_progress') throw Error('Rollover in progress');
    return { world, slot };
  }
  clearError = () => this.patch({ error: null });
  setPaused = (paused: boolean) => this.patch({ paused });
  listSlots = () => this.storage.listSlots();
  openSlot = (slot: CareerSlot) =>
    this.execute('open:' + slot, async () => {
      this.patch({ slot, navigationBlocked: true });
      const world = await this.recovery.recover(slot);
      this.patch({ world, slot: world ? slot : null, deferred: null, navigationBlocked: false });
      return world;
    });
  writeSlot = (slot: CareerSlot, world: WorldState, replace = false) =>
    this.execute('write:' + slot, async () => {
      if (this.snapshot.navigationBlocked) throw Error('Rollover in progress');
      if (!replace && (await this.storage.load(slot))) throw Error('Save slot already occupied');
      const copy = structuredClone(world);
      await this.storage.save(slot, copy);
      this.patch({ world: copy, slot, deferred: null });
      return copy;
    });
  deleteSlot = (slot: CareerSlot) =>
    this.execute('delete:' + slot, async () => {
      if (this.snapshot.navigationBlocked) throw Error('Rollover in progress');
      await this.storage.clear(slot);
      if (this.snapshot.slot === slot) this.patch({ world: null, slot: null, deferred: null });
    });
  closeCareer = () =>
    this.execute('close-career', async () => {
      this.requireCareer();
      this.patch({ world: null, slot: null, deferred: null });
    });
  update = (key: string, fn: WorldUpdate) =>
    this.execute('update:' + key, async () => {
      const { world, slot } = this.requireCareer();
      const next = await fn(structuredClone(world));
      if (next.careerSeed !== world.careerSeed || next.playerClubId !== world.playerClubId)
        throw Error('Career identity changed');
      await this.storage.save(slot, next);
      this.patch({ world: next });
      return next;
    });
  advance = (options: Pick<AdvanceOptions, 'autoSkip' | 'liveResult'> = {}) =>
    this.execute('advance', async () => {
      const { world, slot } = this.requireCareer();
      if (this.snapshot.paused) throw Error('Game is paused');
      const ending = world.calendar.dayIndex + 1 === getSeasonLength(world.calendar.utcYear);
      if (ending) this.patch({ navigationBlocked: true });
      try {
        const rng = createRng(
          hashString(world.careerSeed, world.calendar.season, world.calendar.dayIndex, 'career-day'),
        );
        const result = await advanceSeasonDay(structuredClone(world), rng, {
          ...options,
          store: this.storage,
          slot,
        });
        await this.storage.save(slot, result.state);
        this.patch({ world: result.state, deferred: result.deferred, navigationBlocked: false });
        return result;
      } catch (error) {
        // A failure after a checkpoint must be recovered before allowing navigation.
        if (ending) {
          const checkpoint = await this.storage.load(slot).catch(() => null);
          this.patch({ navigationBlocked: true, ...(checkpoint ? { world: checkpoint } : {}) });
        }
        throw error;
      }
    });
  quickBackup = (slot: CareerSlot) => this.storage.exportQuickBackup(slot);
  debugBundle = () => buildDebugBundle(this.requireCareer().world, this.logger);
  shareDebug = () => downloadOrShareDebugBundle(this.debugBundle());
}
export const gameStore = new GameStore(new IndexedDbStore(), careerActionMutex);
export function useGameStore(store = gameStore) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { ...snapshot, actions: store };
}

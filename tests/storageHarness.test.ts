import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { IndexedDbStore, assertNoMedia, exportQuickBackup, SAVE_SLOTS } from '@/storage/indexedDbStore';
import { ActionMutex } from '@/storage/actionMutex';
import { buildDebugBundle, RingBufferLogger } from '@/storage/debugBundle';
import { InMemoryStore, SimulatedCrash } from '../tools/sim-harness/inMemoryStore';
import { parseArgs } from '../tools/sim-harness/run';
import { writeReport, hasFailures } from '../tools/sim-harness/reportWriter';
import { syntheticWorld } from './syntheticWorld';
import { pickNpcLineup } from '@/engine/ai/npcLineupTactics';
import { createMatchContext } from '@/engine/match/context';
import { archiveSeason, nextSeasonCompetitions } from '@/engine/rules/seasonSchedule';
import { simulateMatch } from '@/engine/match/runner';
import type { WorldState } from '@/engine/types';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let world: WorldState;
beforeAll(() => {
  world = syntheticWorld();
  const league = Object.values(world.competitions.leagues)[0]!;
  const fixture = league.fixtures[0]!;
  const team = (id: string) => {
    const club = world.clubs[id]!;
    return { club, ...pickNpcLineup(club, world.players, fixture) };
  };
  const ctx = createMatchContext(fixture, team(fixture.homeClubId), team(fixture.awayClubId), 123);
  const result = simulateMatch(123, [], { ctx });
  result.appliedCommands = [
    { minute: 60, type: 'style', payload: { clubId: fixture.homeClubId, styleId: 'balanced_midblock' } },
  ];
  league.results[fixture.id] = result;
  world.lastMatchSeed = result.matchSeed;
});

describe('storage boundaries', () => {
  it('isolates exactly three slots and preserves old snapshot on failed pointer swap', async () => {
    const store = new IndexedDbStore('atomicity-test');
    for (const [i, slot] of SAVE_SLOTS.entries()) {
      await store.save(slot, { ...world, careerSeed: i + 1 });
    }
    const original = IDBObjectStore.prototype.put;
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value,
      key,
    ) {
      if (this.name === 'pointers') throw Error('simulated pointer failure');
      return original.call(this, value, key);
    });
    try {
      await expect(store.save('slot-1', { ...world, careerSeed: 99 })).rejects.toThrow(
        'simulated pointer failure',
      );
    } finally {
      spy.mockRestore();
    }
    const reopened = new IndexedDbStore('atomicity-test');
    expect((await reopened.listSlots()).map((m) => m.slotId)).toEqual(SAVE_SLOTS);
    for (const [i, slot] of SAVE_SLOTS.entries()) {
      expect((await reopened.load(slot))?.careerSeed).toBe(i + 1);
    }
    await reopened.save('slot-1', { ...world, careerSeed: 99 });
    expect((await store.load('slot-1'))?.careerSeed).toBe(99);
    await reopened.clear('slot-2');
    expect(await store.load('slot-2')).toBeNull();
    expect((await store.load('slot-3'))?.careerSeed).toBe(3);
    await expect(store.save('slot-4', world)).rejects.toThrow('Unknown save slot');
  }, 30_000);

  it('rejects binary and encoded media before save or export', async () => {
    const invalid = [
      new Uint8Array([0, 1]),
      new ArrayBuffer(4),
      new Blob(['media']),
      'data:image/webp;base64,AAAA',
      'T2dnUwAA',
      'UklGRgAA',
      'A'.repeat(80),
      'shirt.webp',
      'music.ogg',
      { base64: 'AAAA' },
    ];
    for (const payload of invalid) expect(() => assertNoMedia({ payload })).toThrow();
    expect(() => assertNoMedia({ portraitCatalogId: 'portrait_135', audioId: 'crowd-01' })).not.toThrow();
    const bad = { ...world, payload: invalid[0] };
    const store = new IndexedDbStore('media-test');
    await expect(store.save('slot-1', bad)).rejects.toThrow();
    expect(await store.load('slot-1')).toBeNull();
    expect(() => exportQuickBackup(bad)).toThrow();
  });

  it('prunes event logs without mutating match results, commands or player stats', () => {
    const entry = Object.values(world.competitions.leagues)[0]!;
    const original = Object.values(entry.results)[0]!;
    const backup = JSON.parse(exportQuickBackup(world)) as WorldState;
    const saved = backup.competitions.leagues[entry.id]!.results[original.fixtureId]!;
    expect(original.events.length).toBeGreaterThan(0);
    expect(saved).toEqual({ ...original, events: [], staffNotes: [] });
    expect(backup.players).toEqual(world.players);
    expect(() => assertNoMedia(backup)).not.toThrow();
  });

  it('keeps final scores, player season stats and debug commands across rollover', () => {
    const archived = archiveSeason(world.competitions, 1);
    expect(archived.scores).toHaveLength(1);
    expect(Object.keys(archived.playerStats).length).toBeGreaterThan(0);
    expect(archived.scores[0]).not.toHaveProperty('events');
    const next = { ...world, competitions: nextSeasonCompetitions(world, 2), seasonHistory: [archived] };
    const backup = JSON.parse(exportQuickBackup(next)) as WorldState;
    expect(backup.seasonHistory).toEqual([archived]);
    expect(JSON.parse(buildDebugBundle(next, new RingBufferLogger())).appliedCommands).toEqual(
      archived.scores[0]!.appliedCommands,
    );
  });

  it('coalesces double taps and serializes actions even after rejection', async () => {
    const mutex = new ActionMutex();
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = mutex.run('buy', async () => {
      order.push('buy');
      await gate;
      return 42;
    });
    const duplicate = mutex.run('buy', () => {
      throw Error('duplicate ran');
    });
    const second = mutex.run('sell', () => {
      order.push('sell');
      throw Error('sale failed');
    });
    const third = mutex.run('advance', () => order.push('advance'));
    expect(first).toBe(duplicate);
    expect(mutex.busy).toBe(true);
    await Promise.resolve();
    expect(order).toEqual(['buy']);
    release();
    await expect(first).resolves.toBe(42);
    await expect(second).rejects.toThrow('sale failed');
    await third;
    await mutex.drain();
    expect(order).toEqual(['buy', 'sell', 'advance']);
    expect(mutex.busy).toBe(false);
  });

  it('exports exactly the debug schema with 20 recent sanitized entries', () => {
    const logger = new RingBufferLogger();
    for (let i = 0; i < 25; i++) logger.push({ utcMs: i, level: 'warn', message: 'warning ' + i });
    logger.push({ utcMs: 25, level: 'error', message: 'data:audio/ogg;base64,AAAA' });
    const bundle = JSON.parse(buildDebugBundle(world, logger));
    expect(Object.keys(bundle).sort()).toEqual(
      [
        'saveVersion',
        'dataSeason',
        'careerSeed',
        'dayIndex',
        'utcYear',
        'lastMatchSeed',
        'appliedCommands',
        'errorsLog',
        'monthlyLedger',
        'seasonalLedgerSummary',
      ].sort(),
    );
    expect(bundle).toMatchObject({
      saveVersion: world.saveVersion,
      dataSeason: world.dataSeason,
      careerSeed: world.careerSeed,
      dayIndex: world.calendar.dayIndex,
      utcYear: world.calendar.utcYear,
      lastMatchSeed: 123,
      appliedCommands: [{ minute: 60, type: 'style' }],
    });
    expect(bundle.errorsLog).toHaveLength(20);
    expect(bundle.errorsLog[0].utcMs).toBe(6);
    expect(bundle.errorsLog[19].message).toContain('omitted');
    expect(() => assertNoMedia(bundle)).not.toThrow();
  });
});

describe('harness reporting', () => {
  it('models failed writes before and after the atomic commit', async () => {
    const store = new InMemoryStore<{ sequence: number }>();
    await store.save('slot', { sequence: 1 });
    store.setCrashHook((e) => e.phase === 'before_commit');
    await expect(store.save('slot', { sequence: 2 })).rejects.toBeInstanceOf(SimulatedCrash);
    expect(await store.load('slot')).toEqual({ sequence: 1 });
    store.setCrashHook((e) => e.phase === 'after_commit');
    await expect(store.save('slot', { sequence: 3 })).rejects.toBeInstanceOf(SimulatedCrash);
    expect(await store.load('slot')).toEqual({ sequence: 3 });
  });

  it('validates CLI and writes reports on scenario failure', async () => {
    expect(parseArgs([])).toEqual({ mode: 'all', seasons: 20, runs: 10, seed: 2026 });
    const options = parseArgs(['--mode=stress', '--runs=1', '--seasons=1', '--seed=0']);
    expect(options).toEqual({ mode: 'stress', runs: 1, seasons: 1, seed: 0 });
    for (const arg of ['--mode=unknown', '--runs=0', '--seasons=1.5', '--seed=-1', '--bogus=1'])
      expect(() => parseArgs([arg])).toThrow();
    const dir = await mkdtemp(join(tmpdir(), 'fm-report-'));
    try {
      const report = {
        schemaVersion: 1 as const,
        options,
        stress: [{ name: 'crash', passed: false, detail: 'failed' }],
        errors: [],
      };
      expect(hasFailures(report)).toBe(true);
      await writeReport(report, dir);
      expect(JSON.parse(await readFile(join(dir, 'summary.json'), 'utf8'))).toMatchObject({
        passed: false,
        options,
      });
      expect((await readFile(join(dir, 'seasons.csv'), 'utf8')).split('\n')[0]).toContain(
        'seed,season,matches',
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

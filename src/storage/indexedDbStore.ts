import type { StateStore } from '../engine/interfaces';
import type { WorldState, SaveSlotMeta, MonthlyLedger } from '../engine/types';

export const SAVE_SLOTS = ['slot-1', 'slot-2', 'slot-3'] as const;
export type CareerSlot = (typeof SAVE_SLOTS)[number];

/** Reject media and non-JSON object types at the persistence boundary. */
export function assertNoMedia(value: unknown): void {
  const active = new WeakSet<object>();
  function visit(v: unknown, path: string) {
    if (typeof v === 'string') {
      const compact = v.trim().replace(/\r?\n/g, '');
      if (
        /^(?:data:|blob:|RIFF.{4}WEBP|OggS|UklGR|T2dnUw|iVBORw0KGgo|\/9j\/)|;base64,|\.(?:webp|ogg)(?:$|[?#])/i.test(
          compact,
        ) ||
        /^[A-Za-z0-9+/_-]{64,}={0,2}$/.test(compact) ||
        /^[A-Za-z0-9+/_-]{2,}={1,2}$/.test(compact)
      )
        throw Error('Embedded media at ' + path);
      return;
    }
    if (v === null || v === undefined || typeof v === 'boolean') return;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw Error('Non-finite number at ' + path);
      return;
    }
    if (typeof v !== 'object') throw Error('Non-JSON value at ' + path);
    if (
      !Array.isArray(v) &&
      Object.getPrototypeOf(v) !== Object.prototype &&
      Object.getPrototypeOf(v) !== null
    )
      throw Error('Binary or non-JSON object at ' + path);
    if (active.has(v)) throw Error('Cyclic state at ' + path);
    active.add(v);
    for (const [key, item] of Object.entries(v)) {
      if (/base64|^(?:binary|__proto__)$/i.test(key)) throw Error('Invalid field at ' + path + '.' + key);
      visit(item, path + '.' + key);
    }
    active.delete(v);
  }
  visit(value, 'state');
}
function snapshot(state: WorldState): WorldState {
  assertNoMedia(state);
  const copy = structuredClone(state);
  for (const club of Object.values(copy.clubs))
    club.monthlyLedger = club.monthlyLedger.slice(-12) as unknown as MonthlyLedger;
  return copy;
}
/** Replays remain identifiable while minute-by-minute events and advice logs are removed. */
export function exportQuickBackup(state: WorldState): string {
  const copy = snapshot(state);
  const competitions = [
    ...Object.values(copy.competitions.leagues),
    ...Object.values(copy.competitions.cups),
    ...(copy.competitions.ucl ? [copy.competitions.ucl] : []),
  ];
  for (const comp of competitions)
    for (const match of Object.values(comp.results)) {
      match.events = [];
      match.staffNotes = [];
    }
  assertNoMedia(copy);
  return JSON.stringify(copy);
}
interface Pointer {
  buffer: 0 | 1;
  meta: SaveSlotMeta;
}
function validateSlot(slot: string): asserts slot is CareerSlot {
  if (!(SAVE_SLOTS as readonly string[]).includes(slot)) throw Error('Unknown save slot: ' + slot);
}
function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? Error('IndexedDB request failed'));
  });
}
function completion(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error('IndexedDB transaction aborted'));
    tx.onerror = () => reject(tx.error ?? Error('IndexedDB transaction failed'));
  });
}
export class IndexedDbStore implements StateStore<WorldState> {
  private dbPromise?: Promise<IDBDatabase>;
  private persistence?: Promise<boolean>;
  constructor(private readonly databaseName = 'football-manager-careers') {}
  requestPersistence(): Promise<boolean> {
    return (this.persistence ??= Promise.resolve()
      .then(() =>
        typeof navigator !== 'undefined' && navigator.storage?.persist ? navigator.storage.persist() : false,
      )
      .catch(() => false));
  }
  private database(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.databaseName, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('records');
        req.result.createObjectStore('pointers');
      };
      req.onerror = () => reject(req.error ?? Error('Cannot open save database'));
      req.onblocked = () => reject(Error('Save database upgrade blocked'));
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          this.dbPromise = undefined;
        };
        resolve(db);
      };
    }).catch((error) => {
      this.dbPromise = undefined;
      throw error;
    });
    return this.dbPromise;
  }
  async load(slot: string): Promise<WorldState | null> {
    validateSlot(slot);
    const db = await this.database(),
      tx = db.transaction(['pointers', 'records'], 'readonly'),
      done = completion(tx);
    const data = (async () => {
      const pointer = await request<Pointer | undefined>(tx.objectStore('pointers').get(slot));
      if (!pointer) return null;
      const state = await request<WorldState | undefined>(
        tx.objectStore('records').get(slot + ':' + pointer.buffer),
      );
      if (!state) throw Error('Missing active save buffer');
      assertNoMedia(state);
      return state;
    })();
    const [state] = await Promise.all([data, done]);
    return state;
  }
  async save(slot: string, state: WorldState): Promise<void> {
    validateSlot(slot);
    const copy = snapshot(state);
    await this.requestPersistence();
    const db = await this.database(),
      tx = db.transaction(['pointers', 'records'], 'readwrite'),
      done = completion(tx);
    const write = (async () => {
      const pointers = tx.objectStore('pointers'),
        records = tx.objectStore('records');
      const old = await request<Pointer | undefined>(pointers.get(slot)),
        buffer = old?.buffer === 0 ? 1 : 0,
        now = Date.now();
      const meta: SaveSlotMeta = {
        slotId: slot,
        saveVersion: copy.saveVersion,
        dataSeason: copy.dataSeason,
        playerClubId: copy.playerClubId,
        clubName: copy.clubs[copy.playerClubId]!.name,
        season: copy.calendar.season,
        dayIndex: copy.calendar.dayIndex,
        createdUtcMs: old?.meta.createdUtcMs ?? now,
        updatedUtcMs: now,
      };
      await request(records.put(copy, slot + ':' + buffer));
      await request(pointers.put({ buffer, meta }, slot));
      if (old) await request(records.delete(slot + ':' + old.buffer));
    })().catch((error) => {
      try {
        tx.abort();
      } catch {}
      throw error;
    });
    await Promise.all([write, done]);
  }
  async clear(slot: string): Promise<void> {
    validateSlot(slot);
    const db = await this.database(),
      tx = db.transaction(['pointers', 'records'], 'readwrite'),
      done = completion(tx);
    await Promise.all([
      request(tx.objectStore('records').delete(slot + ':0')),
      request(tx.objectStore('records').delete(slot + ':1')),
      request(tx.objectStore('pointers').delete(slot)),
      done,
    ]);
  }
  async listSlots(): Promise<SaveSlotMeta[]> {
    const db = await this.database(),
      tx = db.transaction('pointers', 'readonly');
    const [rows] = await Promise.all([
      request<Pointer[]>(tx.objectStore('pointers').getAll()),
      completion(tx),
    ]);
    return rows.map((p) => p.meta).sort((a, b) => a.slotId.localeCompare(b.slotId));
  }
  async exportQuickBackup(slot: string): Promise<string | null> {
    const state = await this.load(slot);
    return state ? exportQuickBackup(state) : null;
  }
}

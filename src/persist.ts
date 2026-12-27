import { dayOf } from './sim/clock';
import { hashState } from './sim/hash';
import type { LoggedAction } from './sim/actions';
import type { SimState } from './sim/types';

/** Local saves. The file has the shape the server will use (GDD §12): a full
 *  snapshot plus the action log, with a hash so damage is noticed instead of
 *  loaded. The times here are for display and never reach the simulation. */

/** 7: the Sump chapter. Saves from the prototype can't be carried over. */
export const SAVE_VERSION = 7;
export const SLOTS = ['tower-1', 'tower-2', 'tower-3'];

export interface SaveFile {
  version: number;
  savedAtIso: string; // wall clock, display only — never fed into the sim
  stateHash: number;
  state: SimState;
  actionLog: LoggedAction[];
}

export function encodeSave(state: SimState, actionLog: LoggedAction[], savedAtIso: string): string {
  const file: SaveFile = {
    version: SAVE_VERSION,
    savedAtIso,
    stateHash: hashState(state),
    state,
    actionLog,
  };
  return JSON.stringify(file);
}

/** Parse and verify a save. Returns null (never throws) on anything wrong:
 *  bad JSON, version mismatch, or a state that doesn't match its hash. */
export function decodeSave(json: string): SaveFile | null {
  let file: SaveFile;
  try {
    file = JSON.parse(json) as SaveFile;
  } catch {
    return null;
  }
  if (!file || file.version !== SAVE_VERSION) return null;
  if (typeof file.state?.tick !== 'number' || !Array.isArray(file.state.agents)) return null;
  if (hashState(file.state) !== file.stateHash) return null; // corrupted or tampered
  return file;
}

// ---------- IndexedDB glue (browser only) ----------

const DB_NAME = 'cloudscraper';
const STORE = 'saves';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocal(slot: string, state: SimState, actionLog: LoggedAction[]): Promise<void> {
  const json = encodeSave(state, actionLog, new Date().toISOString());
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(json, slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadLocal(slot: string): Promise<SaveFile | null> {
  const db = await openDb();
  const json = await new Promise<string | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(slot);
    req.onsuccess = () => resolve(req.result as string | undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return json ? decodeSave(json) : null;
}

/** A line about each slot for the title menu. */
export interface SlotInfo { slot: string; day: number; people: number; savedAtIso: string; through: boolean }
export async function listSlots(): Promise<(SlotInfo | null)[]> {
  const files = await Promise.all(SLOTS.map(loadLocal));
  return files.map((f, i) => f && { slot: SLOTS[i], day: dayOf(f.state.tick) + 1, people: f.state.agents.filter((a) => !a.gone && !a.crate).length, savedAtIso: f.savedAtIso, through: f.state.charter.stage === 'through' });
}

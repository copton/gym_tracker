import { emptyProgram, FORMAT, programFromJson, VERSION } from './program';
import type { ProgramData } from './types';

const DB_NAME = 'gym_tracker';
/**
 * Bump to change the stored data format. There is no production data yet, so an upgrade simply
 * deletes all stores and starts empty. Write a real migration once data must be preserved.
 */
const DB_VERSION = 2;
const PROGRAM = 'program';
const PROGRAM_KEY = 'current';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of [...db.objectStoreNames]) db.deleteObjectStore(name);
      db.createObjectStore(PROGRAM);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** Run fn inside a transaction and resolve once the transaction has committed. */
async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

/**
 * The program is small, so it is stored as a single record. It is checked like an imported file,
 * so data in an outdated format shows up as an error instead of breaking the screens.
 */
export async function loadProgram(): Promise<ProgramData> {
  const raw = await tx(PROGRAM, 'readonly', (s) => s.get(PROGRAM_KEY));
  if (raw === undefined) return emptyProgram();
  try {
    return programFromJson(JSON.stringify({ format: FORMAT, version: VERSION, ...raw }));
  } catch (e) {
    throw new Error(`The stored program does not match this app version (${(e as Error).message})`);
  }
}

export async function storeProgram(data: ProgramData): Promise<void> {
  await tx(PROGRAM, 'readwrite', (s) => s.put(data, PROGRAM_KEY));
}

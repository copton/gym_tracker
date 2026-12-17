import { emptyProgram, FORMAT, programFromJson, VERSION } from './program';
import type { ProgramData, Workout } from './types';
import { checkWorkouts } from './workout';

const DB_NAME = 'gym_tracker';
/**
 * Bump to add a store. An upgrade creates the missing stores and keeps the others: records are checked when loaded,
 * so data in an outdated format shows up as an error (with a way to delete it) instead of breaking the screens.
 * Write a real migration once data must be preserved across a format change.
 */
const DB_VERSION = 4;
const PROGRAM = 'program';
const PROGRAM_KEY = 'current';
/** One record per workout, keyed by its id. */
const WORKOUTS = 'workouts';

/** Stored data that does not match this app version. */
export class StoredDataError extends Error {
  constructor(readonly what: 'program' | 'workouts', message: string) {
    super(`The stored ${what} does not match this app version (${message})`);
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROGRAM)) db.createObjectStore(PROGRAM);
      if (!db.objectStoreNames.contains(WORKOUTS)) db.createObjectStore(WORKOUTS, { keyPath: 'id' });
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
    throw new StoredDataError('program', (e as Error).message);
  }
}

export async function storeProgram(data: ProgramData): Promise<void> {
  await tx(PROGRAM, 'readwrite', (s) => s.put(data, PROGRAM_KEY));
}

export async function loadWorkouts(): Promise<Workout[]> {
  const raw = await tx(WORKOUTS, 'readonly', (s) => s.getAll());
  try {
    return checkWorkouts(raw);
  } catch (e) {
    throw new StoredDataError('workouts', (e as Error).message);
  }
}

export async function storeWorkout(w: Workout): Promise<void> {
  await tx(WORKOUTS, 'readwrite', (s) => s.put(w));
}

export async function deleteWorkout(id: string): Promise<void> {
  await tx(WORKOUTS, 'readwrite', (s) => s.delete(id));
}

/** Replace all workouts at once (import, delete all): either everything is written or nothing. */
export async function storeAllWorkouts(list: Workout[]): Promise<void> {
  await tx(WORKOUTS, 'readwrite', (s) => {
    s.clear();
    for (const w of list) s.put(w);
    return s.count();
  });
}

import { loadProgram, storeProgram } from './db';
import { emptyProgram } from './program';
import { flash } from './toast.svelte';
import type { ProgramData } from './types';

/** The program, loaded once at startup and kept in memory. */
export const store: { loaded: boolean; data: ProgramData } = $state({ loaded: false, data: emptyProgram() });

export async function initStore(): Promise<void> {
  store.data = await loadProgram();
  store.loaded = true;
}

/**
 * Apply a change to the program and save it. Returns false, after telling the user why,
 * when the change throws (e.g. a rule like "exercise still in use") or saving fails.
 * A change that throws must not have mutated anything yet.
 */
export async function commit(change: (data: ProgramData) => void): Promise<boolean> {
  try {
    change(store.data);
  } catch (e) {
    flash((e as Error).message, true);
    return false;
  }
  try {
    await storeProgram($state.snapshot(store.data));
    return true;
  } catch (e) {
    flash(`Could not save: ${(e as Error).message}`, true);
    return false;
  }
}


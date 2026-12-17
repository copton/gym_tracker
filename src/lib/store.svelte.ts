import { deleteWorkout, loadProgram, loadWorkouts, storeAllWorkouts, storeProgram, storeWorkout } from './db';
import { emptyProgram } from './program';
import { flash } from './toast.svelte';
import type { ProgramData, Workout } from './types';

/** The program and all workouts, loaded once at startup and kept in memory. */
export const store: { loaded: boolean; data: ProgramData; workouts: Workout[] } = $state({
  loaded: false,
  data: emptyProgram(),
  workouts: [],
});

export async function initStore(): Promise<void> {
  const [data, workouts] = await Promise.all([loadProgram(), loadWorkouts()]);
  store.data = data;
  store.workouts = workouts;
  store.loaded = true;
}

/** Run a change, then save; false, after telling the user why, if either throws. */
async function apply(change: () => void, save: () => Promise<void>): Promise<boolean> {
  try {
    change();
  } catch (e) {
    flash((e as Error).message, true);
    return false;
  }
  try {
    await save();
    return true;
  } catch (e) {
    flash(`Could not save: ${(e as Error).message}`, true);
    return false;
  }
}

/**
 * Apply a change to the program and save it. Returns false, after telling the user why,
 * when the change throws (e.g. a rule like "exercise still in use") or saving fails.
 * A change that throws must not have mutated anything yet.
 */
export function commit(change: (data: ProgramData) => void): Promise<boolean> {
  return apply(
    () => change(store.data),
    () => storeProgram($state.snapshot(store.data)),
  );
}

/** Change one workout and save it; same contract as commit. */
export function commitWorkout(id: string, change: (w: Workout) => void): Promise<boolean> {
  const w = store.workouts.find((x) => x.id === id);
  if (!w) {
    flash('This workout no longer exists.', true);
    return Promise.resolve(false);
  }
  return apply(
    () => change(w),
    () => storeWorkout($state.snapshot(w)),
  );
}

export function addWorkout(w: Workout): Promise<boolean> {
  return apply(
    () => store.workouts.push(w),
    () => storeWorkout($state.snapshot(w)),
  );
}

export function removeWorkout(id: string): Promise<boolean> {
  return apply(
    () => (store.workouts = store.workouts.filter((w) => w.id !== id)),
    () => deleteWorkout(id),
  );
}

/** Replace all workouts (import, or [] to delete all). */
export function replaceWorkouts(list: Workout[]): Promise<boolean> {
  return apply(
    () => (store.workouts = list),
    () => storeAllWorkouts($state.snapshot(list)),
  );
}

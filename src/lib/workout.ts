import { arr, obj, splitLetter, str, uid } from './program';
import type { ExerciseLog, ProgramData, Result, Workout, WorkoutStatus } from './types';

export const RESULTS: { value: Result; label: string; mark: string }[] = [
  { value: 'stay', label: 'Stay', mark: '=' },
  { value: 'add', label: 'Add', mark: '↑' },
  { value: 'reduce', label: 'Reduce', mark: '↓' },
];

export const resultLabel = (r: Result) => RESULTS.find((x) => x.value === r)!.label;

/** "60 kg · 10 × 3 · Add": reps × sets */
export function logSummary(log: Pick<ExerciseLog, 'weight' | 'reps' | 'sets' | 'result'>): string {
  return [log.weight, `${log.reps} × ${log.sets}`, resultLabel(log.result)].filter(Boolean).join(' · ');
}

// --- dates -----------------------------------------------------------------------
// A workout's date is a local calendar day, YYYY-MM-DD: what the user sees, independent of time zones.

const pad = (n: number) => String(n).padStart(2, '0');

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const today = (): string => isoDate(new Date());

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDate(s: string): boolean {
  const m = DATE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** Whole calendar days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const day = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86_400_000;
  return Math.round(day(to) - day(from));
}

export function daysAgo(n: number): string {
  if (n === 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 0) return n === -1 ? 'tomorrow' : `in ${-n} days`;
  return `${n} days ago`;
}

/** "Wed, 17 Dec 2026" in the user's locale. */
export function formatDate(s: string): string {
  const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

// --- queries ---------------------------------------------------------------------

/** Most recent first: by date, then by when it was started. */
export function byRecency(workouts: Workout[]): Workout[] {
  return [...workouts].sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
}

/** The workout in progress, if any. */
export function openWorkout(workouts: Workout[]): Workout | undefined {
  return workouts.find((w) => w.status === 'open');
}

/**
 * Index of the split to do next: the one after the latest workout's split (finished or skipped), wrapping around
 * to A. A if there is no workout yet or its split was deleted. null when the program has no splits.
 */
export function nextSplit(data: ProgramData, workouts: Workout[]): number | null {
  if (!data.splits.length) return null;
  const last = byRecency(workouts.filter((w) => w.status !== 'open'))[0];
  const i = last ? data.splits.findIndex((s) => s.id === last.splitId) : -1;
  return i < 0 ? 0 : (i + 1) % data.splits.length;
}

/** The finished workout that can be reopened: the latest one, as long as none is in progress. */
export function reopenableWorkout(workouts: Workout[]): Workout | undefined {
  if (openWorkout(workouts)) return undefined;
  return byRecency(workouts).find((w) => w.status === 'finished');
}

/** The most recent log of this exercise in a finished workout, from any split. */
export function lastLog(workouts: Workout[], exerciseId: string): { log: ExerciseLog; workout: Workout } | undefined {
  for (const workout of byRecency(workouts)) {
    if (workout.status !== 'finished') continue;
    const log = workout.logs.find((l) => l.exerciseId === exerciseId);
    if (log) return { log, workout };
  }
  return undefined;
}

export const logOf = (w: Workout, slotId: string) => w.logs.find((l) => l.slotId === slotId);
export const isSkipped = (w: Workout, slotId: string) => w.skippedSlots.includes(slotId);

/** Slot ids of the workout's split as the program has it now, in order; empty if the split was deleted. */
export function workoutSlotIds(data: ProgramData, w: Workout): string[] {
  const split = data.splits.find((s) => s.id === w.splitId);
  return split ? split.supersets.flatMap((ss) => ss.slots.map((p) => p.slotId)) : [];
}

// --- links to the program -------------------------------------------------------------
// Every slot and exercise a log refers to exists in the program, retired or not. Those with logs can only be
// retired; those without can be deleted. Skipped slots do not count: finishing marks every unlogged slot skipped.

/** Number of logs per exercise id and per slot id (the slot it was logged in), across all workouts. */
export function logCounts(workouts: Workout[]): { exercises: Map<string, number>; slots: Map<string, number> } {
  const exercises = new Map<string, number>();
  const slots = new Map<string, number>();
  for (const w of workouts) {
    for (const l of w.logs) {
      exercises.set(l.exerciseId, (exercises.get(l.exerciseId) ?? 0) + 1);
      slots.set(l.slotId, (slots.get(l.slotId) ?? 0) + 1);
    }
  }
  return { exercises, slots };
}

/** Logs that keep a slot from being deleted: logged in it, or of one of its exercises. */
export function slotLogCount(data: ProgramData, workouts: Workout[], slotId: string): number {
  const ids = new Set(data.slots.find((s) => s.id === slotId)?.exercises.map((e) => e.id));
  return workouts.reduce((n, w) => n + w.logs.filter((l) => l.slotId === slotId || ids.has(l.exerciseId)).length, 0);
}

/** What the workouts refer to but the program lacks, e.g. “Cable” (Row), for an error message. Empty when all is there. */
export function missingFromProgram(data: ProgramData, workouts: Workout[]): string[] {
  const slots = new Set(data.slots.map((s) => s.id));
  const exercises = new Set(data.slots.flatMap((s) => s.exercises.map((e) => e.id)));
  const missing = new Set<string>();
  for (const w of workouts) {
    for (const l of w.logs) {
      if (!slots.has(l.slotId)) missing.add(`slot “${l.slotName}”`);
      if (!exercises.has(l.exerciseId)) missing.add(`exercise “${l.exerciseName}” (${l.slotName})`);
    }
  }
  return [...missing];
}

/** "a, b, c and 4 more" */
export function listSome(items: string[], max = 3): string {
  const shown = items.slice(0, max).join(', ');
  return items.length > max ? `${shown} and ${items.length - max} more` : shown;
}

// --- changes -----------------------------------------------------------------------
// These mutate the workout in place and throw a user-facing Error before mutating anything when not allowed.

/** A new workout of split `index`: open to log into, or skipped (and done with). */
export function newWorkout(data: ProgramData, index: number, status: 'open' | 'skipped', date = today()): Workout {
  const split = data.splits[index];
  if (!split) throw new Error('This split no longer exists.');
  return {
    id: uid(),
    date,
    created: Date.now(),
    splitId: split.id,
    splitLetter: splitLetter(index),
    splitDescription: split.description,
    status,
    logs: [],
    skippedSlots: [],
  };
}

export function setDate(w: Workout, date: string): void {
  if (!isDate(date)) throw new Error('Pick a date.');
  w.date = date;
}

/**
 * Check a log's numbers; returns it cleaned up. Weight may be empty here: logs from before it was required
 * still load. New logs go through setLog, which requires it.
 */
export function checkLog(log: ExerciseLog): ExerciseLog {
  for (const [what, n] of [['Reps', log.reps], ['Sets', log.sets]] as const) {
    if (!Number.isInteger(n) || n < 1) throw new Error(`${what} must be a whole number of at least 1.`);
  }
  if (!RESULTS.some((r) => r.value === log.result)) throw new Error('Pick a result.');
  return { ...log, weight: log.weight.trim() };
}

/** Log the slot's exercise, replacing an earlier log of the same slot. A skipped slot counts as done now. */
export function setLog(w: Workout, log: ExerciseLog): void {
  if (!log.weight.trim()) throw new Error('Enter a weight.');
  const clean = checkLog(log);
  const i = w.logs.findIndex((l) => l.slotId === log.slotId);
  if (i >= 0) w.logs[i] = clean;
  else w.logs.push(clean);
  w.skippedSlots = w.skippedSlots.filter((id) => id !== log.slotId);
}

export function removeLog(w: Workout, slotId: string): void {
  w.logs = w.logs.filter((l) => l.slotId !== slotId);
}

/** Skip slots (a slot, or every slot of a superset), or take the skip back. Logged slots are left as they are. */
export function setSkipped(w: Workout, slotIds: string[], skip: boolean): void {
  if (skip) {
    for (const id of slotIds) if (!logOf(w, id) && !isSkipped(w, id)) w.skippedSlots.push(id);
  } else {
    w.skippedSlots = w.skippedSlots.filter((id) => !slotIds.includes(id));
  }
}

/** Finish the workout: every slot of `slotIds` that was neither logged nor skipped counts as skipped. */
export function finishWorkout(w: Workout, slotIds: string[]): void {
  const pending = slotIds.filter((id) => !logOf(w, id) && !isSkipped(w, id));
  setSkipped(w, pending, true);
  w.autoSkippedSlots = pending;
  w.status = 'finished';
}

/** Back to in progress, as it was before finishing: slots skipped only by finishing are to do again. */
export function reopenWorkout(w: Workout, workouts: Workout[]): void {
  if (w.status !== 'finished') throw new Error('Only a finished workout can be reopened.');
  if (openWorkout(workouts)) throw new Error('Another workout is in progress. Finish or discard it first.');
  setSkipped(w, w.autoSkippedSlots ?? [], false);
  delete w.autoSkippedSlots;
  w.status = 'open';
}

// --- import / export -------------------------------------------------------------

export const WORKOUTS_FORMAT = 'gym_tracker/workouts';
export const WORKOUTS_VERSION = 1;

export function workoutsToJson(workouts: Workout[]): string {
  return JSON.stringify({ format: WORKOUTS_FORMAT, version: WORKOUTS_VERSION, workouts: byRecency(workouts).reverse() }, null, 2) + '\n';
}

/** Parse and check exported workouts. Throws an Error describing the first problem found. */
export function workoutsFromJson(text: string): Workout[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const root = obj(raw, 'file');
  if (root.format !== WORKOUTS_FORMAT) throw new Error('This is not a gym tracker workouts file.');
  if (root.version !== WORKOUTS_VERSION) throw new Error(`Unsupported file version ${String(root.version)} (expected ${WORKOUTS_VERSION}).`);
  return checkWorkouts(arr(root.workouts, 'workouts'));
}

/** Check workouts as stored or read from a file. */
export function checkWorkouts(list: unknown[]): Workout[] {
  const ids = new Set<string>();
  const workouts = list.map((x, i) => {
    const o = obj(x, `workouts[${i}]`);
    const at = `workout ${typeof o.date === 'string' ? o.date : i + 1}`;
    const id = str(o.id, `${at} id`, true);
    if (ids.has(id)) throw new Error(`Duplicate workout id “${id}”.`);
    ids.add(id);
    const date = str(o.date, `${at} date`, true);
    if (!isDate(date)) throw new Error(`${at}: date must be YYYY-MM-DD.`);
    if (typeof o.created !== 'number') throw new Error(`${at}: created must be a number.`);
    const status = str(o.status, `${at} status`) as WorkoutStatus;
    if (!['open', 'finished', 'skipped'].includes(status)) throw new Error(`${at}: unknown status “${status}”.`);
    const slots = new Set<string>();
    const logs = arr(o.logs, `${at} logs`).map((y, j) => {
      const l = obj(y, `${at} log ${j + 1}`);
      const la = `${at} log ${j + 1}`;
      const log: ExerciseLog = {
        slotId: str(l.slotId, `${la} slotId`, true),
        slotName: str(l.slotName, `${la} slotName`, true),
        exerciseId: str(l.exerciseId, `${la} exerciseId`, true),
        exerciseName: str(l.exerciseName, `${la} exerciseName`, true),
        weight: str(l.weight ?? '', `${la} weight`),
        reps: l.reps as number,
        sets: l.sets as number,
        result: l.result as Result,
      };
      if (slots.has(log.slotId)) throw new Error(`${la}: slot “${log.slotName}” is logged twice.`);
      slots.add(log.slotId);
      try {
        return checkLog(log);
      } catch (e) {
        throw new Error(`${la}: ${(e as Error).message}`);
      }
    });
    const slotIds = (key: 'skippedSlots' | 'autoSkippedSlots') =>
      arr(o[key] ?? [], `${at} ${key}`).map((s, k) => str(s, `${at} ${key}[${k}]`, true));
    return {
      id,
      date,
      created: o.created,
      splitId: str(o.splitId, `${at} splitId`, true),
      splitLetter: str(o.splitLetter, `${at} splitLetter`, true),
      splitDescription: str(o.splitDescription ?? '', `${at} splitDescription`),
      status,
      logs,
      skippedSlots: slotIds('skippedSlots'),
      ...(o.autoSkippedSlots !== undefined && { autoSkippedSlots: slotIds('autoSkippedSlots') }),
    };
  });
  if (workouts.filter((w) => w.status === 'open').length > 1) throw new Error('More than one workout is in progress.');
  return workouts;
}

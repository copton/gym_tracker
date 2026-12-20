/**
 * A concrete exercise, e.g. "Hack squat". Belongs to exactly one slot, and its name is unique only within that slot
 * (both "Row" and "Fly" may have a "Cable"). Progressive overload is tracked per exercise.
 */
export interface Exercise {
  id: string;
  name: string;
  /** Free text: seat settings, machine number, cues, … */
  details: string;
  /**
   * No longer used, but kept because workouts may refer to it: it cannot be picked or preferred, and shows in the
   * Retired bucket, from where it can be restored. Its name stays taken within its slot.
   */
  retired?: boolean;
}

/**
 * An abstract exercise, e.g. "Squat / quads": what the program says to train.
 * On the day you do any one of its exercises: by default the first, unless the split prefers another
 * (see Placement).
 */
export interface Slot {
  id: string;
  name: string;
  exercises: Exercise[];
  /** Like a retired exercise; a retired slot is in no split. Its exercises keep their own flag. */
  retired?: boolean;
}

/**
 * A slot's place in a superset. A slot is at most once per split, so this is also "the slot in this split".
 * It carries what is specific to that split: which of the slot's exercises is preferred there.
 */
export interface Placement {
  slotId: string;
  /** One of the slot's exercises. Unset: the slot's first exercise. */
  exerciseId?: string;
}

/** Slots trained interleaved, in this order. Usually two, but any number is allowed. */
export interface Superset {
  id: string;
  slots: Placement[];
}

/**
 * A training day. Its letter (A, B, …) is its position in the program.
 * A slot may be in several splits, but only once per split; one in no split is shown in the "Unused" bucket.
 */
export interface Split {
  id: string;
  description: string;
  supersets: Superset[];
}

/** Everything that defines the program: all slots (with their exercises) and the splits. */
export interface ProgramData {
  slots: Slot[];
  splits: Split[];
}

/** What to do next time with this exercise. */
export type Result = 'stay' | 'add' | 'reduce';

/**
 * One exercise done in a workout: one entry for all its sets ("3 × 10 @ 60 kg"). At most one per slot and workout.
 * It keeps its own copy of the names, so history still reads right after the program changes.
 */
export interface ExerciseLog {
  slotId: string;
  slotName: string;
  /** One of the slot's exercises: the split's preferred one, or another picked on the day. */
  exerciseId: string;
  exerciseName: string;
  /** Free text: "60 kg", "stack 7", "2 × 20 kg + bar", or empty. */
  weight: string;
  reps: number;
  sets: number;
  result: Result;
}

/**
 * open: in progress (at most one at a time). finished: done, explicitly. skipped: the whole split was skipped; it
 * still advances the rotation.
 */
export type WorkoutStatus = 'open' | 'finished' | 'skipped';

/** One training day: a split done (or skipped) on a date. */
export interface Workout {
  id: string;
  /** Local calendar date, YYYY-MM-DD. Today by default, editable. */
  date: string;
  /** When it was started or skipped (ms since epoch): orders workouts on the same date. */
  created: number;
  splitId: string;
  /** Copies taken at the start: letters change when splits are reordered. */
  splitLetter: string;
  splitDescription: string;
  status: WorkoutStatus;
  logs: ExerciseLog[];
  /** Slots skipped in this workout. Finishing adds every slot that was neither logged nor skipped. */
  skippedSlots: string[];
  /** Those of skippedSlots that finishing added; reopening takes them back. Only in finished workouts. */
  autoSkippedSlots?: string[];
}

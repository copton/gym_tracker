/**
 * A concrete exercise, e.g. "Hack squat". Belongs to exactly one slot, and its name is unique only within that slot
 * (both "Row" and "Fly" may have a "Cable"). Progressive overload is tracked per exercise.
 */
export interface Exercise {
  id: string;
  name: string;
  /** Free text: seat settings, machine number, cues, … */
  details: string;
}

/**
 * An abstract exercise, e.g. "Squat / quads": what the program says to train.
 * On the day you do any one of its exercises.
 */
export interface Slot {
  id: string;
  name: string;
  exercises: Exercise[];
}

/** Slots trained interleaved, in this order. Usually two, but any number is allowed. */
export interface Superset {
  id: string;
  slotIds: string[];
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

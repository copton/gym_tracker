import type { Exercise, Placement, ProgramData, Slot, Split, Superset } from './types';

export function emptyProgram(): ProgramData {
  return { slots: [], splits: [] };
}

/** A random id. Works outside secure contexts too (e.g. the dev server opened over the LAN). */
export function uid(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 0 → A, 25 → Z, 26 → AA, … */
export function splitLetter(index: number): string {
  let s = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  }
  return s;
}

/** Position of a slot within a split: superset 1, second slot → "1b". */
export function positionLabel(superset: number, slot: number): string {
  return `${superset + 1}${String.fromCharCode(97 + slot)}`;
}

export function byName<T extends { name: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Is `name` already used by another item (case-insensitive, ignoring surrounding spaces)? */
export function nameTaken(items: { id: string; name: string }[], name: string, exceptId?: string): boolean {
  const n = name.trim().toLocaleLowerCase();
  return items.some((i) => i.id !== exceptId && i.name.trim().toLocaleLowerCase() === n);
}

/** Swap item i with its neighbour i+by (by = ±1). Out-of-range moves do nothing. */
export function moveItem<T>(items: T[], i: number, by: number): void {
  const j = i + by;
  if (i < 0 || j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
}

/**
 * Move a slot one step up (by = -1) or down (by = +1) within a split.
 * Past the edge of its superset it moves into the neighbouring superset.
 */
export function moveSlot(supersets: Superset[], ss: number, k: number, by: number): void {
  const places = supersets[ss].slots;
  if (k + by >= 0 && k + by < places.length) return moveItem(places, k, by);
  const target = supersets[ss + by];
  if (!target) return;
  const [p] = places.splice(k, 1);
  if (by < 0) target.slots.push(p);
  else target.slots.unshift(p);
}

/** Position of the slot in the superset, or -1. */
export function slotIndex(superset: Superset, slotId: string): number {
  return superset.slots.findIndex((p) => p.slotId === slotId);
}

export function hasSlot(superset: Superset, slotId: string): boolean {
  return slotIndex(superset, slotId) >= 0;
}

// --- lookups -------------------------------------------------------------------
// Ids come from the UI; a missing one means the item was deleted meanwhile.

function gone(what: string): Error {
  return new Error(`This ${what} no longer exists.`);
}

export function getSplit(data: ProgramData, id: string): { split: Split; index: number } {
  const index = data.splits.findIndex((s) => s.id === id);
  if (index < 0) throw gone('split');
  return { split: data.splits[index], index };
}

export function getSuperset(data: ProgramData, id: string): { split: Split; splitIndex: number; superset: Superset; index: number } {
  for (const [splitIndex, split] of data.splits.entries()) {
    const index = split.supersets.findIndex((ss) => ss.id === id);
    if (index >= 0) return { split, splitIndex, superset: split.supersets[index], index };
  }
  throw gone('superset');
}

export function getSlot(data: ProgramData, id: string): Slot {
  const slot = data.slots.find((s) => s.id === id);
  if (!slot) throw gone('slot');
  return slot;
}

export function getExercise(data: ProgramData, id: string): { exercise: Exercise; slot: Slot; index: number } {
  for (const slot of data.slots) {
    const index = slot.exercises.findIndex((e) => e.id === id);
    if (index >= 0) return { exercise: slot.exercises[index], slot, index };
  }
  throw gone('exercise');
}

export function allExercises(data: ProgramData): Exercise[] {
  return data.slots.flatMap((s) => s.exercises);
}

/** The exercises that can be done: not retired. */
export function activeExercises(slot: Slot): Exercise[] {
  return slot.exercises.filter((e) => !e.retired);
}

export function getPlacement(data: ProgramData, supersetId: string, slotId: string): Placement {
  const p = getSuperset(data, supersetId).superset.slots.find((p) => p.slotId === slotId);
  if (!p) throw gone('slot');
  return p;
}

/** The exercise to do for the slot at this place: the split's preference, else the slot's first active exercise. */
export function preferredExercise(slot: Slot, placement: Placement): Exercise | undefined {
  const active = activeExercises(slot);
  return active.find((e) => e.id === placement.exerciseId) ?? active[0];
}

// --- usage ---------------------------------------------------------------------

export interface SlotPlace {
  split: number;
  superset: number;
  slot: number;
  supersetId: string;
  placement: Placement;
}

/** Where the slot appears in the program, in split order. */
export function slotPlaces(data: ProgramData, slotId: string): SlotPlace[] {
  const places: SlotPlace[] = [];
  data.splits.forEach((split, i) =>
    split.supersets.forEach((ss, j) =>
      ss.slots.forEach((p, k) => {
        if (p.slotId === slotId) places.push({ split: i, superset: j, slot: k, supersetId: ss.id, placement: p });
      }),
    ),
  );
  return places;
}

/** Slots in no split, by name; retired ones are not unused but retired. */
export function unusedSlots(data: ProgramData): Slot[] {
  const used = new Set(data.splits.flatMap((s) => s.supersets.flatMap((ss) => ss.slots.map((p) => p.slotId))));
  return byName(data.slots.filter((s) => !used.has(s.id) && !s.retired));
}

/** The Retired bucket: retired slots, and retired exercises of active slots, by name. */
export function retiredItems(data: ProgramData): { slots: Slot[]; exercises: { exercise: Exercise; slot: Slot }[] } {
  const exercises = data.slots
    .filter((s) => !s.retired)
    .flatMap((slot) => slot.exercises.filter((e) => e.retired).map((exercise) => ({ exercise, slot })));
  exercises.sort((a, b) => a.exercise.name.localeCompare(b.exercise.name, undefined, { sensitivity: 'base' }));
  return { slots: byName(data.slots.filter((s) => s.retired)), exercises };
}

/** Indices of the splits where this exercise is the one to do (preferred, or the slot's default). */
export function preferredIn(data: ProgramData, exerciseId: string): number[] {
  const { slot } = getExercise(data, exerciseId);
  return slotPlaces(data, slot.id)
    .filter((p) => preferredExercise(slot, p.placement)?.id === exerciseId)
    .map((p) => p.split);
}

// --- changes -------------------------------------------------------------------
// These mutate `data` in place. When a change is not allowed they throw an Error with a
// user-facing message, before mutating anything.

// splits

export function addSplit(data: ProgramData): Split {
  const split: Split = { id: uid(), description: '', supersets: [{ id: uid(), slots: [] }] };
  data.splits.push(split);
  return split;
}

export function setDescription(data: ProgramData, splitId: string, description: string): void {
  getSplit(data, splitId).split.description = description.trim();
}

export function moveSplit(data: ProgramData, splitId: string, by: number): void {
  moveItem(data.splits, getSplit(data, splitId).index, by);
}

/** Its slots stay in the library (and show up as unused if they are in no other split). */
export function deleteSplit(data: ProgramData, splitId: string): void {
  data.splits.splice(getSplit(data, splitId).index, 1);
}

// supersets

export function addSuperset(data: ProgramData, splitId: string): Superset {
  const superset: Superset = { id: uid(), slots: [] };
  getSplit(data, splitId).split.supersets.push(superset);
  return superset;
}

export function moveSuperset(data: ProgramData, supersetId: string, by: number): void {
  const { split, index } = getSuperset(data, supersetId);
  moveItem(split.supersets, index, by);
}

/** Move a superset to the end of another split. */
export function moveSupersetTo(data: ProgramData, supersetId: string, splitId: string): void {
  const from = getSuperset(data, supersetId);
  const { split: to, index } = getSplit(data, splitId);
  if (from.split === to) return;
  const clash = from.superset.slots.find((p) => to.supersets.some((ss) => hasSlot(ss, p.slotId)));
  if (clash) throw new Error(`“${getSlot(data, clash.slotId).name}” is already in split ${splitLetter(index)}.`);
  from.split.supersets.splice(from.index, 1);
  to.supersets.push(from.superset);
}

/** Its slots stay in the library (and show up as unused if they are in no other split). */
export function deleteSuperset(data: ProgramData, supersetId: string): void {
  const { split, index } = getSuperset(data, supersetId);
  split.supersets.splice(index, 1);
}

// slots

export function createSlot(data: ProgramData, name: string): Slot {
  const slot: Slot = { id: uid(), name: checkName(data.slots, name, 'slot'), exercises: [] };
  data.slots.push(slot);
  return slot;
}

export function renameSlot(data: ProgramData, slotId: string, name: string): void {
  const slot = getSlot(data, slotId);
  slot.name = checkName(data.slots, name, 'slot', slotId);
}

/** Take the slot out of every split. */
function unplace(data: ProgramData, slotId: string): void {
  for (const split of data.splits) for (const ss of split.supersets) ss.slots = ss.slots.filter((p) => p.slotId !== slotId);
}

/**
 * Removes the slot everywhere, with its exercises. Only for slots without logs: the caller checks, since the
 * program does not know the workouts.
 */
export function deleteSlot(data: ProgramData, slotId: string): void {
  getSlot(data, slotId);
  unplace(data, slotId);
  data.slots = data.slots.filter((s) => s.id !== slotId);
}

/** Take the slot out of every split and into the Retired bucket, with its exercises. */
export function retireSlot(data: ProgramData, slotId: string): void {
  const slot = getSlot(data, slotId);
  unplace(data, slotId);
  slot.retired = true;
}

/** Back from retirement: into the Unused bucket, ready to be placed. */
export function restoreSlot(data: ProgramData, slotId: string): void {
  delete getSlot(data, slotId).retired;
}

/** One step up or down within its split, crossing into neighbouring supersets. */
export function stepSlot(data: ProgramData, supersetId: string, slotId: string, by: number): void {
  const { split, superset, index } = getSuperset(data, supersetId);
  const k = slotIndex(superset, slotId);
  if (k < 0) throw gone('slot');
  moveSlot(split.supersets, index, k, by);
}

/**
 * Move a slot from one superset to another, keeping its preferred exercise. `from` null adds the slot (e.g. from the
 * unused bucket or as an additional place); `to` null removes it from `from` (it then shows up as unused if it is in
 * no other split).
 */
export function placeSlot(data: ProgramData, slotId: string, from: string | null, to: string | null): void {
  const slot = getSlot(data, slotId);
  if (from === to) return;
  if (slot.retired) throw new Error(`“${slot.name}” is retired. Restore it first.`);
  const source = from === null ? null : getSuperset(data, from);
  const k = source ? slotIndex(source.superset, slotId) : -1;
  if (source && k < 0) throw gone('slot');
  if (to !== null) {
    const target = getSuperset(data, to);
    if (target.split.supersets.some((ss) => ss.id !== from && hasSlot(ss, slotId))) {
      throw new Error(`“${slot.name}” is already in split ${splitLetter(target.splitIndex)}.`);
    }
    target.superset.slots.push(source ? source.superset.slots[k] : { slotId });
  }
  if (source) source.superset.slots.splice(k, 1);
}

/** Prefer one of the slot's exercises at this place; null goes back to the slot's first exercise. */
export function setPreferred(data: ProgramData, supersetId: string, slotId: string, exerciseId: string | null): void {
  const placement = getPlacement(data, supersetId, slotId);
  if (exerciseId === null) {
    delete placement.exerciseId;
    return;
  }
  if (!activeExercises(getSlot(data, slotId)).some((e) => e.id === exerciseId)) throw gone('exercise');
  placement.exerciseId = exerciseId;
}

/** Drop preferences for an exercise that leaves its slot; those places fall back to the slot's first exercise. */
function forgetPreferred(data: ProgramData, exerciseId: string): void {
  for (const split of data.splits) {
    for (const ss of split.supersets) for (const p of ss.slots) if (p.exerciseId === exerciseId) delete p.exerciseId;
  }
}

// exercises

export function createExercise(data: ProgramData, slotId: string, name: string, details = ''): Exercise {
  const slot = getSlot(data, slotId);
  const ex: Exercise = { id: uid(), name: checkName(slot.exercises, name, 'exercise', undefined, slot.name), details: details.trim() };
  slot.exercises.push(ex);
  return ex;
}

export function updateExercise(data: ProgramData, exerciseId: string, name: string, details: string): void {
  const { exercise, slot } = getExercise(data, exerciseId);
  exercise.name = checkName(slot.exercises, name, 'exercise', exerciseId, slot.name);
  exercise.details = details.trim();
}

/** Only for exercises without logs: the caller checks, since the program does not know the workouts. */
export function deleteExercise(data: ProgramData, exerciseId: string): void {
  const { slot, index } = getExercise(data, exerciseId);
  slot.exercises.splice(index, 1);
  forgetPreferred(data, exerciseId);
}

/** Into the Retired bucket. Splits that preferred it fall back to the slot's first active exercise. */
export function retireExercise(data: ProgramData, exerciseId: string): void {
  getExercise(data, exerciseId).exercise.retired = true;
  forgetPreferred(data, exerciseId);
}

/** Back into its slot, at its old place in the list. */
export function restoreExercise(data: ProgramData, exerciseId: string): void {
  delete getExercise(data, exerciseId).exercise.retired;
}

export function stepExercise(data: ProgramData, exerciseId: string, by: number): void {
  const { slot, index } = getExercise(data, exerciseId);
  moveItem(slot.exercises, index, by);
}

/** Move an exercise to the end of another slot, e.g. to correct a mistake. */
export function moveExercise(data: ProgramData, exerciseId: string, slotId: string): void {
  const from = getExercise(data, exerciseId);
  const to = getSlot(data, slotId);
  if (from.slot === to) return;
  if (nameTaken(to.exercises, from.exercise.name)) throw new Error(`“${to.name}” already has an exercise called “${from.exercise.name}”.`);
  from.slot.exercises.splice(from.index, 1);
  to.exercises.push(from.exercise);
  forgetPreferred(data, exerciseId);
}

/**
 * `items` are the siblings the name must differ from, retired ones included (a name means one thing in the history);
 * `within` names their container for the message.
 */
function checkName(items: { id: string; name: string; retired?: boolean }[], name: string, what: string, exceptId?: string, within?: string): string {
  const n = name.trim();
  if (!n) throw new Error(`The ${what} needs a name.`);
  const key = n.toLocaleLowerCase();
  const clash = items.find((i) => i.id !== exceptId && i.name.trim().toLocaleLowerCase() === key);
  if (clash) {
    const where = within ? ` in “${within}”` : '';
    if (clash.retired) throw new Error(`There is a retired ${what} called “${clash.name}”${where}. Restore it from the Retired bucket instead.`);
    throw new Error(`There is already ${/^[aeiou]/.test(what) ? 'an' : 'a'} ${what} called “${n}”${where}.`);
  }
  return n;
}

// --- import / export -------------------------------------------------------------

export const FORMAT = 'gym_tracker/program';
export const VERSION = 2;

export function programToJson(data: ProgramData): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, ...data }, null, 2) + '\n';
}

/**
 * Parse and check an exported program. Throws an Error describing the first problem found.
 * Split and superset ids may be left out (handy when writing a file by hand); they are generated.
 * A slot in a superset may be given as just its id, or as { slotId, exerciseId } to prefer one of its exercises.
 */
export function programFromJson(text: string): ProgramData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const root = obj(raw, 'file');
  if (root.format !== FORMAT) throw new Error('This is not a gym tracker program file.');
  if (root.version !== VERSION) throw new Error(`Unsupported file version ${String(root.version)} (expected ${VERSION}).`);

  const slots: Slot[] = arr(root.slots, 'slots').map((x, i) => {
    const o = obj(x, `slots[${i}]`);
    const at = `slots[${i}]`;
    return {
      id: str(o.id, `${at}.id`, true),
      name: str(o.name, `${at}.name`, true),
      exercises: arr(o.exercises, `${at}.exercises`).map((y, j) => {
        const e = obj(y, `${at}.exercises[${j}]`);
        const ea = `${at}.exercises[${j}]`;
        const ex: Exercise = { id: str(e.id, `${ea}.id`, true), name: str(e.name, `${ea}.name`, true), details: str(e.details ?? '', `${ea}.details`) };
        if (flag(e.retired, `${ea}.retired`)) ex.retired = true;
        return ex;
      }),
      ...(flag(o.retired, `${at}.retired`) ? { retired: true } : {}),
    };
  });
  unique(slots, 'slot');
  // Exercise ids are unique overall; names only within their slot.
  const exerciseIds = new Set<string>();
  for (const slot of slots) {
    unique(slot.exercises, 'exercise', ` in slot “${slot.name}”`);
    for (const e of slot.exercises) {
      if (exerciseIds.has(e.id)) throw new Error(`Duplicate exercise id “${e.id}”.`);
      exerciseIds.add(e.id);
    }
  }
  const slotsById = new Map(slots.map((s) => [s.id, s]));
  const slotIds = new Set(slotsById.keys());

  const groupIds = new Set<string>();
  const groupId = (v: unknown, at: string) => {
    const id = v === undefined ? uid() : str(v, at, true);
    if (groupIds.has(id)) throw new Error(`${at}: duplicate id “${id}”.`);
    groupIds.add(id);
    return id;
  };
  const splits: Split[] = arr(root.splits, 'splits').map((x, i) => {
    const at = `split ${splitLetter(i)}`;
    const o = obj(x, at);
    const seen = new Set<string>();
    return {
      id: groupId(o.id, `${at} id`),
      description: str(o.description ?? '', `${at} description`),
      supersets: arr(o.supersets, `${at} supersets`).map((y, j) => {
        const s = obj(y, `${at} superset ${j + 1}`);
        return {
          id: groupId(s.id, `${at} superset ${j + 1} id`),
          slots: arr(s.slots, `${at} superset ${j + 1}`).map((v, k): Placement => {
            const pa = `${at} ${positionLabel(j, k)}`;
            const p: Record<string, unknown> = typeof v === 'string' ? { slotId: v } : obj(v, pa);
            const slotId = ref(p.slotId, pa, slotIds, 'slot');
            if (slotsById.get(slotId)!.retired) throw new Error(`${pa}: slot “${slotId}” is retired, so it cannot be in a split.`);
            if (seen.has(slotId)) throw new Error(`${pa}: slot “${slotId}” is already in this split.`);
            seen.add(slotId);
            if (p.exerciseId === undefined) return { slotId };
            const exerciseId = str(p.exerciseId, `${pa} exercise`, true);
            const slot = slotsById.get(slotId)!;
            const ex = slot.exercises.find((e) => e.id === exerciseId);
            if (!ex) throw new Error(`${pa}: exercise “${exerciseId}” is not in slot “${slot.name}”.`);
            if (ex.retired) throw new Error(`${pa}: exercise “${exerciseId}” is retired, so it cannot be preferred.`);
            return { slotId, exerciseId };
          }),
        };
      }),
    };
  });

  return { slots, splits };
}

// Checks for reading files and stored records: each throws an Error naming where the problem is.

export function obj(v: unknown, at: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(`${at}: expected an object.`);
  return v as Record<string, unknown>;
}

export function arr(v: unknown, at: string): unknown[] {
  if (!Array.isArray(v)) throw new Error(`${at}: expected a list.`);
  return v;
}

export function str(v: unknown, at: string, required = false): string {
  if (typeof v !== 'string') throw new Error(`${at}: expected text.`);
  if (required && !v.trim()) throw new Error(`${at}: must not be empty.`);
  return v.trim();
}

/** An optional true/false; absent is false. */
function flag(v: unknown, at: string): boolean {
  if (v === undefined) return false;
  if (typeof v !== 'boolean') throw new Error(`${at}: expected true or false.`);
  return v;
}

function ref(v: unknown, at: string, known: Set<string>, what: string): string {
  const id = str(v, at, true);
  if (!known.has(id)) throw new Error(`${at}: unknown ${what} “${id}”.`);
  return id;
}

function unique(items: { id: string; name: string }[], what: string, where = ''): void {
  const ids = new Set<string>();
  items.forEach((item, i) => {
    if (ids.has(item.id)) throw new Error(`Duplicate ${what} id “${item.id}”.`);
    if (nameTaken(items.slice(0, i), item.name)) throw new Error(`Duplicate ${what} name “${item.name}”${where}.`);
    ids.add(item.id);
  });
}

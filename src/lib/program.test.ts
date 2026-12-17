import { describe, expect, it } from 'vitest';
import {
  addSplit,
  addSuperset,
  createExercise,
  createSlot,
  deleteExercise,
  deleteSlot,
  deleteSplit,
  deleteSuperset,
  emptyProgram,
  moveSlot,
  moveSplit,
  moveExercise,
  moveSupersetTo,
  placeSlot,
  preferredExercise,
  preferredIn,
  programFromJson,
  programToJson,
  renameSlot,
  restoreExercise,
  restoreSlot,
  retiredItems,
  retireExercise,
  retireSlot,
  setPreferred,
  stepExercise,
  stepSlot,
  splitLetter,
  unusedSlots,
  updateExercise,
} from './program';
import type { ProgramData, Superset } from './types';

/** Placements without a preference. */
const at = (...slots: string[]) => slots.map((slotId) => ({ slotId }));
/** The slot ids of a superset. */
const ids = (ss: Superset) => ss.slots.map((p) => p.slotId);

function sample(): ProgramData {
  return {
    slots: [
      {
        id: 'quads',
        name: 'Squat / quads',
        exercises: [
          { id: 'lp', name: 'Leg press', details: 'Seat 5' },
          { id: 'hs', name: 'Hack squat', details: '' },
        ],
      },
      { id: 'chest', name: 'Chest press', exercises: [{ id: 'bp', name: 'Bench press', details: '' }] },
      { id: 'calves', name: 'Calves', exercises: [{ id: 'cr', name: 'Calf raise', details: '' }] },
    ],
    splits: [
      { id: 'A', description: 'Legs and chest', supersets: [{ id: 'A1', slots: at('quads', 'chest') }] },
      { id: 'B', description: 'Other', supersets: [{ id: 'B1', slots: [] }] },
    ],
  };
}

const names = (items: { name: string }[]) => items.map((i) => i.name);
const exercisesOf = (d: ProgramData) => d.slots.map((s) => s.exercises.map((e) => e.id));

describe('splitLetter', () => {
  it('counts like spreadsheet columns', () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(splitLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA']);
  });
});

describe('moveSlot', () => {
  const sets = (): Superset[] => [{ id: 's1', slots: at('a', 'b') }, { id: 's2', slots: at('c', 'd') }];
  const all = (s: Superset[]) => s.map(ids);

  it('swaps within a superset', () => {
    const s = sets();
    moveSlot(s, 0, 0, 1);
    expect(all(s)).toEqual([['b', 'a'], ['c', 'd']]);
  });

  it('crosses into the neighbouring superset', () => {
    const s = sets();
    moveSlot(s, 0, 1, 1);
    expect(all(s)).toEqual([['a'], ['b', 'c', 'd']]);
    moveSlot(s, 1, 0, -1);
    expect(all(s)).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('stays put at the very top and bottom', () => {
    const s = sets();
    moveSlot(s, 0, 0, -1);
    moveSlot(s, 1, 1, 1);
    expect(all(s)).toEqual(all(sets()));
  });
});

describe('Unused bucket', () => {
  it('lists slots in no split', () => {
    expect(names(unusedSlots(sample()))).toEqual(['Calves']);
  });

  it('collects what deleting a container leaves behind', () => {
    const d = sample();
    deleteSuperset(d, 'A1');
    expect(names(unusedSlots(d))).toEqual(['Calves', 'Chest press', 'Squat / quads']);
  });

  it('keeps a slot out of the bucket while another split still has it', () => {
    const d = sample();
    placeSlot(d, 'quads', null, 'B1');
    deleteSplit(d, 'A');
    expect(names(unusedSlots(d))).toEqual(['Calves', 'Chest press']);
  });
});

describe('slots', () => {
  it('moves between supersets, into the bucket and back', () => {
    const d = sample();
    placeSlot(d, 'chest', 'A1', 'B1');
    expect(d.splits.map((s) => ids(s.supersets[0]))).toEqual([['quads'], ['chest']]);
    placeSlot(d, 'chest', 'B1', null);
    expect(names(unusedSlots(d))).toEqual(['Calves', 'Chest press']);
    placeSlot(d, 'calves', null, 'A1');
    expect(ids(d.splits[0].supersets[0])).toEqual(['quads', 'calves']);
  });

  it('allows a slot in several splits but only once per split', () => {
    const d = sample();
    placeSlot(d, 'quads', null, 'B1');
    expect(() => placeSlot(d, 'quads', null, addSuperset(d, 'A').id)).toThrow(/already in split A/);
    const a2 = d.splits[0].supersets[1].id;
    placeSlot(d, 'quads', 'A1', a2); // moving within the same split is fine
    expect(d.splits[0].supersets.map(ids)).toEqual([['chest'], ['quads']]);
  });

  it('steps across supersets', () => {
    const d = sample();
    const a2 = addSuperset(d, 'A');
    stepSlot(d, 'A1', 'chest', 1);
    expect(d.splits[0].supersets.map(ids)).toEqual([['quads'], ['chest']]);
    expect(ids(a2)).toEqual(['chest']);
  });

  it('deletes its exercises with it', () => {
    const d = sample();
    deleteSlot(d, 'quads');
    expect(exercisesOf(d)).toEqual([['bp'], ['cr']]);
    expect(ids(d.splits[0].supersets[0])).toEqual(['chest']);
  });

  it('checks names', () => {
    const d = sample();
    expect(() => createSlot(d, ' calves ')).toThrow(/already a slot/);
    expect(() => renameSlot(d, 'chest', '')).toThrow(/needs a name/);
    renameSlot(d, 'chest', ' Chest ');
    expect(d.slots[1].name).toBe('Chest');
  });
});

describe('supersets and splits', () => {
  it('moves a superset to another split unless a slot would be there twice', () => {
    const d = sample();
    placeSlot(d, 'quads', null, 'B1');
    expect(() => moveSupersetTo(d, 'A1', 'B')).toThrow(/“Squat \/ quads” is already in split B/);
    placeSlot(d, 'quads', 'B1', null);
    moveSupersetTo(d, 'A1', 'B');
    expect(d.splits[0].supersets).toEqual([]);
    expect(d.splits[1].supersets.map((ss) => ss.id)).toEqual(['B1', 'A1']);
  });

  it('adds and reorders splits', () => {
    const d = sample();
    const c = addSplit(d);
    expect(c.supersets).toHaveLength(1);
    moveSplit(d, c.id, -1);
    expect(d.splits.map((s) => s.id)).toEqual(['A', c.id, 'B']);
  });
});

describe('exercises', () => {
  it('are created in a slot with a name unique within that slot', () => {
    const d = sample();
    expect(() => createExercise(d, 'quads', 'leg PRESS')).toThrow(/already an exercise called “leg PRESS” in “Squat \/ quads”/);
    expect(createExercise(d, 'calves', 'Leg press').name).toBe('Leg press'); // same name, other slot: fine
    expect(createExercise(d, 'calves', ' Seated calf raise ', ' slow ')).toMatchObject({ name: 'Seated calf raise', details: 'slow' });
    expect(names(d.slots[2].exercises)).toEqual(['Calf raise', 'Leg press', 'Seated calf raise']);
  });

  it('move to another slot and reorder within it', () => {
    const d = sample();
    moveExercise(d, 'lp', 'calves');
    expect(exercisesOf(d)).toEqual([['hs'], ['bp'], ['cr', 'lp']]);
    stepExercise(d, 'lp', -1);
    expect(exercisesOf(d)).toEqual([['hs'], ['bp'], ['lp', 'cr']]);
  });

  it('cannot move into a slot that has an exercise of the same name', () => {
    const d = sample();
    createExercise(d, 'chest', 'Hack squat');
    expect(() => moveExercise(d, 'hs', 'chest')).toThrow(/“Chest press” already has an exercise called “Hack squat”/);
    expect(exercisesOf(d)[0]).toEqual(['lp', 'hs']);
  });

  it('delete', () => {
    const d = sample();
    deleteExercise(d, 'lp');
    expect(exercisesOf(d)).toEqual([['hs'], ['bp'], ['cr']]);
  });

  it('validates edits before changing anything', () => {
    const d = sample();
    expect(() => updateExercise(d, 'lp', 'hack SQUAT', 'x')).toThrow(/already an exercise/);
    updateExercise(d, 'bp', 'hack SQUAT', ''); // other slot: fine
    expect(d.slots[1].exercises[0].name).toBe('hack SQUAT');
    expect(d.slots[0].exercises[0]).toEqual({ id: 'lp', name: 'Leg press', details: 'Seat 5' });
    updateExercise(d, 'lp', 'leg press', ' Seat 6 ');
    expect(d.slots[0].exercises[0]).toEqual({ id: 'lp', name: 'leg press', details: 'Seat 6' });
  });
});

describe('preferred exercise per split', () => {
  /** quads in A (1a) and B (1a), preferring nothing. */
  function twoSplits(): ProgramData {
    const d = sample();
    placeSlot(d, 'quads', null, 'B1');
    return d;
  }
  const preferred = (d: ProgramData, ssId: string) => {
    const ss = d.splits.flatMap((s) => s.supersets).find((ss) => ss.id === ssId)!;
    return preferredExercise(d.slots[0], ss.slots.find((p) => p.slotId === 'quads')!)?.id;
  };

  it('defaults to the first exercise and can differ per split', () => {
    const d = twoSplits();
    expect([preferred(d, 'A1'), preferred(d, 'B1')]).toEqual(['lp', 'lp']);
    setPreferred(d, 'B1', 'quads', 'hs');
    expect([preferred(d, 'A1'), preferred(d, 'B1')]).toEqual(['lp', 'hs']);
    expect(preferredIn(d, 'hs')).toEqual([1]);
    expect(preferredIn(d, 'lp')).toEqual([0]);
    setPreferred(d, 'B1', 'quads', null);
    expect(d.splits[1].supersets[0].slots[0]).toEqual({ slotId: 'quads' });
  });

  it("only takes one of the slot's exercises", () => {
    const d = twoSplits();
    expect(() => setPreferred(d, 'A1', 'quads', 'bp')).toThrow(/no longer exists/);
    expect(() => setPreferred(d, 'A1', 'calves', 'cr')).toThrow(/no longer exists/);
  });

  it('survives reordering exercises', () => {
    const d = twoSplits();
    setPreferred(d, 'B1', 'quads', 'hs');
    stepExercise(d, 'hs', -1);
    expect([preferred(d, 'A1'), preferred(d, 'B1')]).toEqual(['hs', 'hs']);
    stepExercise(d, 'hs', 1);
    expect([preferred(d, 'A1'), preferred(d, 'B1')]).toEqual(['lp', 'hs']);
  });

  it('moves with the slot', () => {
    const d = twoSplits();
    setPreferred(d, 'A1', 'quads', 'hs');
    const a2 = addSuperset(d, 'A');
    stepSlot(d, 'A1', 'chest', 1);
    stepSlot(d, 'A1', 'quads', 1);
    expect(a2.slots).toEqual([{ slotId: 'quads', exerciseId: 'hs' }, { slotId: 'chest' }]);
    placeSlot(d, 'quads', a2.id, 'A1');
    expect(d.splits[0].supersets[0].slots).toEqual([{ slotId: 'quads', exerciseId: 'hs' }]);
  });

  it('is forgotten when the slot leaves the split', () => {
    const d = twoSplits();
    setPreferred(d, 'A1', 'quads', 'hs');
    placeSlot(d, 'quads', 'A1', null);
    placeSlot(d, 'quads', null, 'A1');
    expect(preferred(d, 'A1')).toBe('lp');
  });

  it('falls back to the first exercise when the preferred one is deleted or moved away', () => {
    const d = twoSplits();
    createExercise(d, 'quads', 'Squat');
    setPreferred(d, 'A1', 'quads', 'hs');
    const sq = d.slots[0].exercises[2].id;
    setPreferred(d, 'B1', 'quads', sq);
    deleteExercise(d, 'hs');
    moveExercise(d, sq, 'calves');
    expect(d.splits.map((s) => s.supersets[0].slots.find((p) => p.slotId === 'quads'))).toEqual([{ slotId: 'quads' }, { slotId: 'quads' }]);
  });
});

describe('import / export', () => {
  it('round-trips', () => {
    expect(programFromJson(programToJson(sample()))).toEqual(sample());
    const d = sample();
    setPreferred(d, 'A1', 'quads', 'hs');
    expect(programFromJson(programToJson(d))).toEqual(d);
    expect(programFromJson(programToJson(emptyProgram()))).toEqual(emptyProgram());
  });

  it('takes a plain slot id for a slot without preference', () => {
    const json = JSON.parse(programToJson(sample()));
    json.splits[0].supersets[0].slots = ['quads', { slotId: 'chest' }];
    expect(programFromJson(JSON.stringify(json))).toEqual(sample());
  });

  it('fills in missing details, descriptions and group ids', () => {
    const json = JSON.parse(programToJson(sample()));
    delete json.slots[0].exercises[0].details;
    delete json.splits[0].description;
    delete json.splits[0].id;
    delete json.splits[0].supersets[0].id;
    const d = programFromJson(JSON.stringify(json));
    expect(d.slots[0].exercises[0].details).toBe('');
    expect(d.splits[0].description).toBe('');
    expect(d.splits[0].id).toMatch(/^[0-9a-f]{16}$/);
    expect(d.splits[0].supersets[0].id).toMatch(/^[0-9a-f]{16}$/);
  });

  it.each([
    ['not json', /valid JSON/],
    ['{"format":"other","version":1}', /not a gym tracker/],
    ['{"format":"gym_tracker/program","version":99}', /version 99/],
  ])('rejects %s', (text, error) => {
    expect(() => programFromJson(text)).toThrow(error);
  });

  it('rejects broken references and duplicates', () => {
    const edit = (f: (j: any) => void) => {
      const j = JSON.parse(programToJson(sample()));
      f(j);
      return () => programFromJson(JSON.stringify(j));
    };
    expect(edit((j) => (j.splits[0].supersets[0].slots[1] = 'nope'))).toThrow(/split A 1b: unknown slot/);
    expect(edit((j) => (j.splits[0].supersets[0].slots[1] = 'quads'))).toThrow(/already in this split/);
    expect(edit((j) => (j.splits[0].supersets[0].slots[0].exerciseId = 'bp'))).toThrow(/split A 1a: exercise “bp” is not in slot “Squat \/ quads”/);
    expect(edit((j) => (j.splits[0].supersets[0].slots[0].exerciseId = 'hs'))).not.toThrow();
    expect(edit((j) => (j.slots[2].exercises[0].id = 'lp'))).toThrow(/Duplicate exercise id/);
    expect(edit((j) => (j.slots[0].exercises[1].name = 'LEG press'))).toThrow(/Duplicate exercise name “LEG press” in slot “Squat \/ quads”/);
    expect(edit((j) => (j.slots[1].exercises[0].name = 'Leg press'))).not.toThrow();
    expect(edit((j) => (j.slots[1].name = 'squat / QUADS'))).toThrow(/Duplicate slot name/);
    expect(edit((j) => (j.splits[1].id = 'A'))).toThrow(/duplicate id “A”/);
    expect(edit((j) => delete j.slots[0].exercises)).toThrow(/slots\[0\]\.exercises: expected a list/);
  });
});

describe('retiring', () => {
  it('takes an exercise out of use, falling back to the next active one, and restores it', () => {
    const d = sample();
    setPreferred(d, 'A1', 'quads', 'hs');
    retireExercise(d, 'hs');
    const place = d.splits[0].supersets[0].slots[0];
    expect(place.exerciseId).toBeUndefined();
    expect(preferredExercise(d.slots[0], place)?.id).toBe('lp');
    retireExercise(d, 'lp');
    expect(preferredExercise(d.slots[0], place)).toBeUndefined();
    expect(() => setPreferred(d, 'A1', 'quads', 'lp')).toThrow(/no longer exists/);
    expect(retiredItems(d).exercises.map((x) => x.exercise.name)).toEqual(['Hack squat', 'Leg press']);
    restoreExercise(d, 'lp');
    expect(preferredExercise(d.slots[0], place)?.id).toBe('lp');
    expect(d.slots[0].exercises[0]).not.toHaveProperty('retired');
  });

  it('takes a slot out of every split, out of Unused, and back into Unused', () => {
    const d = sample();
    placeSlot(d, 'quads', null, 'B1');
    retireSlot(d, 'quads');
    expect(ids(d.splits[0].supersets[0])).toEqual(['chest']);
    expect(ids(d.splits[1].supersets[0])).toEqual([]);
    expect(names(unusedSlots(d))).toEqual(['Calves']);
    expect(names(retiredItems(d).slots)).toEqual(['Squat / quads']);
    expect(() => placeSlot(d, 'quads', null, 'B1')).toThrow(/retired. Restore it first/);
    restoreSlot(d, 'quads');
    expect(names(unusedSlots(d))).toEqual(['Calves', 'Squat / quads']);
    expect(retiredItems(d).slots).toEqual([]);
  });

  it('keeps retired names taken', () => {
    const d = sample();
    retireExercise(d, 'hs');
    expect(() => createExercise(d, 'quads', 'hack SQUAT')).toThrow(/retired exercise called “Hack squat” in “Squat \/ quads”. Restore it/);
    retireSlot(d, 'calves');
    expect(() => createSlot(d, 'Calves')).toThrow(/retired slot called “Calves”/);
  });

  it('round-trips through the file, and a retired item cannot be in use there', () => {
    const d = sample();
    retireExercise(d, 'hs');
    retireSlot(d, 'calves');
    expect(programFromJson(programToJson(d))).toEqual(d);
    const edit = (change: (j: any) => void) => {
      const j = JSON.parse(programToJson(sample()));
      change(j);
      return () => programFromJson(JSON.stringify(j));
    };
    expect(edit((j) => (j.slots[0].retired = true))).toThrow(/split A 1a: slot “quads” is retired/);
    expect(
      edit((j) => {
        j.slots[0].exercises[1].retired = true;
        j.splits[0].supersets[0].slots[0] = { slotId: 'quads', exerciseId: 'hs' };
      }),
    ).toThrow(/exercise “hs” is retired, so it cannot be preferred/);
    expect(edit((j) => (j.slots[2].retired = 'yes'))).toThrow(/retired: expected true or false/);
  });
});

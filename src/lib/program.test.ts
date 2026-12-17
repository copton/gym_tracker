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
  programFromJson,
  programToJson,
  renameSlot,
  stepExercise,
  stepSlot,
  splitLetter,
  unusedSlots,
  updateExercise,
} from './program';
import type { ProgramData, Superset } from './types';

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
      { id: 'A', description: 'Legs and chest', supersets: [{ id: 'A1', slotIds: ['quads', 'chest'] }] },
      { id: 'B', description: 'Other', supersets: [{ id: 'B1', slotIds: [] }] },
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
  const sets = (): Superset[] => [{ id: 's1', slotIds: ['a', 'b'] }, { id: 's2', slotIds: ['c', 'd'] }];
  const ids = (s: Superset[]) => s.map((ss) => ss.slotIds);

  it('swaps within a superset', () => {
    const s = sets();
    moveSlot(s, 0, 0, 1);
    expect(ids(s)).toEqual([['b', 'a'], ['c', 'd']]);
  });

  it('crosses into the neighbouring superset', () => {
    const s = sets();
    moveSlot(s, 0, 1, 1);
    expect(ids(s)).toEqual([['a'], ['b', 'c', 'd']]);
    moveSlot(s, 1, 0, -1);
    expect(ids(s)).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('stays put at the very top and bottom', () => {
    const s = sets();
    moveSlot(s, 0, 0, -1);
    moveSlot(s, 1, 1, 1);
    expect(ids(s)).toEqual(ids(sets()));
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
    expect(d.splits.map((s) => s.supersets[0].slotIds)).toEqual([['quads'], ['chest']]);
    placeSlot(d, 'chest', 'B1', null);
    expect(names(unusedSlots(d))).toEqual(['Calves', 'Chest press']);
    placeSlot(d, 'calves', null, 'A1');
    expect(d.splits[0].supersets[0].slotIds).toEqual(['quads', 'calves']);
  });

  it('allows a slot in several splits but only once per split', () => {
    const d = sample();
    placeSlot(d, 'quads', null, 'B1');
    expect(() => placeSlot(d, 'quads', null, addSuperset(d, 'A').id)).toThrow(/already in split A/);
    const a2 = d.splits[0].supersets[1].id;
    placeSlot(d, 'quads', 'A1', a2); // moving within the same split is fine
    expect(d.splits[0].supersets.map((ss) => ss.slotIds)).toEqual([['chest'], ['quads']]);
  });

  it('steps across supersets', () => {
    const d = sample();
    const a2 = addSuperset(d, 'A');
    stepSlot(d, 'A1', 'chest', 1);
    expect(d.splits[0].supersets.map((ss) => ss.slotIds)).toEqual([['quads'], ['chest']]);
    expect(a2.slotIds).toEqual(['chest']);
  });

  it('deletes its exercises with it', () => {
    const d = sample();
    deleteSlot(d, 'quads');
    expect(exercisesOf(d)).toEqual([['bp'], ['cr']]);
    expect(d.splits[0].supersets[0].slotIds).toEqual(['chest']);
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

describe('import / export', () => {
  it('round-trips', () => {
    expect(programFromJson(programToJson(sample()))).toEqual(sample());
    expect(programFromJson(programToJson(emptyProgram()))).toEqual(emptyProgram());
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
    expect(edit((j) => (j.splits[0].supersets[0].slotIds[1] = 'nope'))).toThrow(/split A 1b: unknown slot/);
    expect(edit((j) => (j.splits[0].supersets[0].slotIds[1] = 'quads'))).toThrow(/already in this split/);
    expect(edit((j) => (j.slots[2].exercises[0].id = 'lp'))).toThrow(/Duplicate exercise id/);
    expect(edit((j) => (j.slots[0].exercises[1].name = 'LEG press'))).toThrow(/Duplicate exercise name “LEG press” in slot “Squat \/ quads”/);
    expect(edit((j) => (j.slots[1].exercises[0].name = 'Leg press'))).not.toThrow();
    expect(edit((j) => (j.slots[1].name = 'squat / QUADS'))).toThrow(/Duplicate slot name/);
    expect(edit((j) => (j.splits[1].id = 'A'))).toThrow(/duplicate id “A”/);
    expect(edit((j) => delete j.slots[0].exercises)).toThrow(/slots\[0\]\.exercises: expected a list/);
  });
});

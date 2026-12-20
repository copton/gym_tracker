import { describe, expect, it } from 'vitest';
import type { ExerciseLog, ProgramData, Workout } from './types';
import {
  daysBetween,
  finishWorkout,
  isDate,
  lastLog,
  logCounts,
  missingFromProgram,
  newWorkout,
  nextSplit,
  removeLog,
  reopenableWorkout,
  reopenWorkout,
  setLog,
  setSkipped,
  slotLogCount,
  workoutSlotIds,
  workoutsFromJson,
  workoutsToJson,
} from './workout';

function program(): ProgramData {
  return {
    slots: [
      { id: 'quads', name: 'Squat / quads', exercises: [{ id: 'lp', name: 'Leg press', details: '' }, { id: 'hs', name: 'Hack squat', details: '' }] },
      { id: 'chest', name: 'Chest press', exercises: [{ id: 'bp', name: 'Bench press', details: '' }] },
      { id: 'calves', name: 'Calves', exercises: [{ id: 'cr', name: 'Calf raise', details: '' }] },
    ],
    splits: [
      { id: 'A', description: 'Legs', supersets: [{ id: 'A1', slots: [{ slotId: 'quads' }, { slotId: 'chest' }] }, { id: 'A2', slots: [{ slotId: 'calves' }] }] },
      { id: 'B', description: 'Push', supersets: [{ id: 'B1', slots: [{ slotId: 'chest' }] }] },
      { id: 'C', description: 'Pull', supersets: [{ id: 'C1', slots: [{ slotId: 'quads', exerciseId: 'hs' }] }] },
    ],
  };
}

const log = (slotId: string, exerciseId: string, over: Partial<ExerciseLog> = {}): ExerciseLog => ({
  slotId,
  slotName: slotId,
  exerciseId,
  exerciseName: exerciseId,
  weight: '60 kg',
  reps: 10,
  sets: 3,
  result: 'stay',
  ...over,
});

let clock = 0;
function workout(splitId: string, date: string, over: Partial<Workout> = {}): Workout {
  return {
    id: `w${++clock}`,
    date,
    created: clock,
    splitId,
    splitLetter: splitId,
    splitDescription: '',
    status: 'finished',
    logs: [],
    skippedSlots: [],
    ...over,
  };
}

describe('dates', () => {
  it('counts calendar days, across months and years', () => {
    expect(daysBetween('2026-12-17', '2026-12-17')).toBe(0);
    expect(daysBetween('2026-12-10', '2026-12-17')).toBe(7);
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // DST in Europe
  });

  it('checks dates', () => {
    expect(isDate('2026-12-17')).toBe(true);
    expect(isDate('2026-02-30')).toBe(false);
    expect(isDate('17.12.2026')).toBe(false);
  });
});

describe('nextSplit', () => {
  it('starts with A', () => {
    expect(nextSplit(program(), [])).toBe(0);
  });

  it('follows the latest workout and wraps around', () => {
    const d = program();
    expect(nextSplit(d, [workout('A', '2026-12-01')])).toBe(1);
    expect(nextSplit(d, [workout('A', '2026-12-01'), workout('C', '2026-12-03')])).toBe(0);
  });

  it('counts skipped workouts, but not the open one', () => {
    const d = program();
    expect(nextSplit(d, [workout('A', '2026-12-01'), workout('B', '2026-12-02', { status: 'skipped' })])).toBe(2);
    expect(nextSplit(d, [workout('A', '2026-12-01'), workout('B', '2026-12-02', { status: 'open' })])).toBe(1);
  });

  it('goes by date, then by start time', () => {
    const d = program();
    // Logged later, but dated earlier: a forgotten workout.
    expect(nextSplit(d, [workout('B', '2026-12-05'), workout('A', '2026-12-01')])).toBe(2);
    expect(nextSplit(d, [workout('A', '2026-12-05'), workout('B', '2026-12-05')])).toBe(2);
  });

  it('follows the program as it is now', () => {
    const d = program();
    d.splits.reverse(); // C, B, A
    expect(nextSplit(d, [workout('C', '2026-12-01')])).toBe(1);
    d.splits.splice(0, 1); // C deleted
    expect(nextSplit(d, [workout('C', '2026-12-01')])).toBe(0);
    expect(nextSplit({ slots: [], splits: [] }, [])).toBeNull();
  });
});

describe('lastLog', () => {
  it('finds the latest finished log of the same exercise, from any split', () => {
    const older = workout('A', '2026-12-01', { logs: [log('quads', 'hs', { weight: '50 kg' })] });
    const newer = workout('C', '2026-12-05', { logs: [log('quads', 'hs', { weight: '55 kg', result: 'add' })] });
    const other = workout('A', '2026-12-08', { logs: [log('quads', 'lp')] });
    const open = workout('B', '2026-12-09', { status: 'open', logs: [log('quads', 'hs', { weight: '70 kg' })] });
    const found = lastLog([older, newer, other, open], 'hs');
    expect(found?.log.weight).toBe('55 kg');
    expect(found?.workout).toBe(newer);
    expect(lastLog([older], 'cr')).toBeUndefined();
  });
});

describe('logging', () => {
  it('logs one exercise per slot, replacing an earlier log', () => {
    const w = newWorkout(program(), 0, 'open', '2026-12-17');
    expect(w).toMatchObject({ splitId: 'A', splitLetter: 'A', splitDescription: 'Legs', status: 'open', date: '2026-12-17' });
    setLog(w, log('quads', 'lp', { weight: ' 60 kg ' }));
    setLog(w, log('quads', 'hs'));
    expect(w.logs.map((l) => [l.exerciseId, l.weight])).toEqual([['hs', '60 kg']]);
    removeLog(w, 'quads');
    expect(w.logs).toEqual([]);
  });

  it('rejects bad numbers without changing anything', () => {
    const w = newWorkout(program(), 0, 'open');
    expect(() => setLog(w, log('quads', 'lp', { reps: 0 }))).toThrow(/Reps/);
    expect(() => setLog(w, log('quads', 'lp', { sets: 2.5 }))).toThrow(/Sets/);
    expect(() => setLog(w, log('quads', 'lp', { reps: NaN }))).toThrow(/Reps/);
    expect(() => setLog(w, log('quads', 'lp', { weight: '  ' }))).toThrow(/weight/);
    expect(w.logs).toEqual([]);
  });

  it('skips slots and supersets, leaving logged slots alone', () => {
    const w = newWorkout(program(), 0, 'open');
    setLog(w, log('quads', 'lp'));
    setSkipped(w, ['quads', 'chest'], true);
    expect(w.skippedSlots).toEqual(['chest']);
    setSkipped(w, ['chest'], true);
    expect(w.skippedSlots).toEqual(['chest']);
    setLog(w, log('chest', 'bp')); // logging a skipped slot after all
    expect(w.skippedSlots).toEqual([]);
    setSkipped(w, ['calves'], true);
    setSkipped(w, ['calves'], false);
    expect(w.skippedSlots).toEqual([]);
  });

  it('finishing skips what was not logged', () => {
    const d = program();
    const w = newWorkout(d, 0, 'open');
    setLog(w, log('chest', 'bp'));
    finishWorkout(w, workoutSlotIds(d, w));
    expect(w.status).toBe('finished');
    expect(w.skippedSlots).toEqual(['quads', 'calves']);
  });

  it('reopening restores the workout as it was before finishing', () => {
    const d = program();
    const w = newWorkout(d, 0, 'open');
    setLog(w, log('chest', 'bp'));
    setSkipped(w, ['calves'], true);
    const before = structuredClone(w);
    finishWorkout(w, workoutSlotIds(d, w));
    const [stored] = workoutsFromJson(workoutsToJson([w]));
    reopenWorkout(stored, [stored]);
    expect(stored).toEqual(before); // quads to do again, calves still skipped
  });

  it('reopens only a finished workout, and only when none is in progress', () => {
    const done = workout('A', '2026-12-01');
    const open = workout('B', '2026-12-02', { status: 'open' });
    const skipped = workout('B', '2026-12-02', { status: 'skipped' });
    expect(() => reopenWorkout(done, [done, open])).toThrow(/in progress/);
    expect(done.status).toBe('finished');
    expect(() => reopenWorkout(skipped, [skipped])).toThrow(/Only a finished/);
  });

  it('offers the latest finished workout for reopening', () => {
    const older = workout('A', '2026-12-01');
    const newer = workout('B', '2026-12-03');
    const skipped = workout('C', '2026-12-04', { status: 'skipped' });
    expect(reopenableWorkout([newer, older, skipped])).toBe(newer);
    expect(reopenableWorkout([newer, workout('C', '2026-12-05', { status: 'open' })])).toBeUndefined();
    expect(reopenableWorkout([skipped])).toBeUndefined();
  });
});

describe('workouts file', () => {
  it('still loads logs without a weight, from before it was required', () => {
    const list = [workout('A', '2026-12-01', { logs: [log('quads', 'lp', { weight: '' })] })];
    expect(workoutsFromJson(workoutsToJson(list))).toEqual(list);
  });

  it('round-trips', () => {
    const list = [
      workout('A', '2026-12-01', { logs: [log('quads', 'lp', { result: 'add' })], skippedSlots: ['chest'] }),
      workout('B', '2026-12-03', { status: 'skipped' }),
      workout('C', '2026-12-05', { status: 'open' }),
    ];
    expect(workoutsFromJson(workoutsToJson(list))).toEqual(list);
  });

  it('reports problems', () => {
    const file = (workouts: unknown[]) => JSON.stringify({ format: 'gym_tracker/workouts', version: 1, workouts });
    expect(() => workoutsFromJson('{')).toThrow(/not valid JSON/);
    expect(() => workoutsFromJson(JSON.stringify({ format: 'gym_tracker/program', version: 1 }))).toThrow(/not a gym tracker workouts file/);
    expect(() => workoutsFromJson(file([workout('A', '2026-13-01')]))).toThrow(/YYYY-MM-DD/);
    expect(() => workoutsFromJson(file([workout('A', '2026-12-01', { logs: [log('quads', 'lp', { reps: -1 })] })]))).toThrow(/log 1: Reps/);
    expect(() => workoutsFromJson(file([workout('A', '2026-12-01', { logs: [log('quads', 'lp'), log('quads', 'hs')] })]))).toThrow(/logged twice/);
    expect(() => workoutsFromJson(file([workout('A', '2026-12-01', { status: 'open' }), workout('B', '2026-12-02', { status: 'open' })]))).toThrow(/More than one/);
  });
});

describe('links to the program', () => {
  const history = () => [
    workout('A', '2026-12-01', { logs: [log('quads', 'lp'), log('chest', 'bp')], skippedSlots: ['calves'] }),
    workout('C', '2026-12-03', { logs: [log('quads', 'lp')] }),
  ];

  it('counts logs per exercise and slot; skips do not count', () => {
    const { exercises, slots } = logCounts(history());
    expect(exercises.get('lp')).toBe(2);
    expect(exercises.get('hs')).toBeUndefined();
    expect(slots.get('chest')).toBe(1);
    expect(slotLogCount(program(), history(), 'quads')).toBe(2);
    expect(slotLogCount(program(), history(), 'calves')).toBe(0);
  });

  it('counts logs of a slot’s exercises, even ones logged in another slot', () => {
    const d = program();
    const moved = [workout('A', '2026-12-01', { logs: [log('chest', 'cr')] })]; // calf raise, once logged under chest
    expect(slotLogCount(d, moved, 'calves')).toBe(1);
  });

  it('lists what the workouts refer to but the program lacks', () => {
    expect(missingFromProgram(program(), history())).toEqual([]);
    const d = program();
    d.slots[0].exercises.splice(0, 1); // leg press gone
    d.slots.splice(1, 1); // chest gone
    expect(missingFromProgram(d, history())).toEqual(['exercise “lp” (quads)', 'slot “chest”', 'exercise “bp” (chest)']);
  });
});

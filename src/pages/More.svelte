<script lang="ts">
  import { allExercises, emptyProgram, programFromJson, programToJson } from '../lib/program';
  import { saveFile } from '../lib/share';
  import { isPersisted } from '../lib/storage';
  import { commit, replaceWorkouts, store } from '../lib/store.svelte';
  import { flash } from '../lib/toast.svelte';
  import type { ProgramData, Workout } from '../lib/types';
  import { listSome, missingFromProgram, workoutsFromJson, workoutsToJson } from '../lib/workout';

  let fileInput: HTMLInputElement;
  let workoutsInput: HTMLInputElement;

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const describe = (d: ProgramData) =>
    `${plural(d.slots.length, 'slot')}, ${plural(allExercises(d).length, 'exercise')}, ${plural(d.splits.length, 'split')}`;
  const counts = $derived(describe(store.data));
  const isEmpty = $derived(!store.data.slots.length && !store.data.splits.length);

  async function exportProgram() {
    const stamp = new Date().toISOString().slice(0, 10);
    await saveFile(`gym-program-${stamp}.json`, programToJson($state.snapshot(store.data)), 'application/json');
  }

  async function importProgram(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let data;
    try {
      data = programFromJson(await file.text());
    } catch (e) {
      flash(`Import failed: ${(e as Error).message}`, true);
      return;
    }
    // Logged slots and exercises must stay in the program (retired at most), or the history would point nowhere.
    const missing = missingFromProgram(data, store.workouts);
    if (missing.length) {
      flash(`Import refused: the file lacks ${listSome(missing)}, which workouts have logs of. Add what is missing to the file (retired if no longer used), or delete the workouts first.`, true);
      return;
    }
    const what = describe(data);
    if (!isEmpty && !confirm(`Replace the current program (${counts}) with the file (${what})?`)) return;
    if (await commit((d) => Object.assign(d, data))) flash(`Imported ${what}.`);
  }

  /** Program and workouts together: workouts cannot outlive the program their logs refer to. */
  async function clearAll() {
    const what = store.workouts.length ? `the whole program (${counts}) and all workouts (${workoutCounts})` : `the whole program (${counts})`;
    if (!confirm(`Delete ${what}? Export first if you want to keep anything.`)) return;
    if ((await replaceWorkouts([])) && (await commit((d) => Object.assign(d, emptyProgram())))) flash('Everything deleted.');
  }

  const describeWorkouts = (list: Workout[]) => {
    const logs = list.reduce((n, w) => n + w.logs.length, 0);
    return `${plural(list.length, 'workout')}, ${plural(logs, 'logged exercise')}`;
  };
  const workoutCounts = $derived(describeWorkouts(store.workouts));

  async function exportWorkouts() {
    const stamp = new Date().toISOString().slice(0, 10);
    await saveFile(`gym-workouts-${stamp}.json`, workoutsToJson($state.snapshot(store.workouts)), 'application/json');
  }

  async function importWorkouts(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let list;
    try {
      list = workoutsFromJson(await file.text());
    } catch (e) {
      flash(`Import failed: ${(e as Error).message}`, true);
      return;
    }
    const missing = missingFromProgram(store.data, list);
    if (missing.length) {
      flash(`Import refused: the workouts have logs of ${listSome(missing)}, which the program lacks. Import the matching program first.`, true);
      return;
    }
    const what = describeWorkouts(list);
    if (store.workouts.length && !confirm(`Replace all workouts (${workoutCounts}) with the file (${what})?`)) return;
    if (await replaceWorkouts(list)) flash(`Imported ${what}.`);
  }

  async function clearWorkouts() {
    if (!confirm(`Delete all workouts (${workoutCounts})? Export them first if you want to keep them.`)) return;
    if (await replaceWorkouts([])) flash('Workouts deleted.');
  }

  const built = new Date(__BUILD_TIME__).toLocaleString();
  const standalone = matchMedia('(display-mode: standalone)').matches;
  let persisted: boolean | null = $state(null);
  isPersisted().then((p) => (persisted = p));
</script>

<section class="card">
  <h2>Program data</h2>
  <p class="hint">Slots, exercises and splits: {counts}. Export a backup or move the program to another device.</p>
  <div class="row">
    <button type="button" class="primary" disabled={isEmpty} onclick={exportProgram}>Export</button>
    <button type="button" class="secondary" onclick={() => fileInput.click()}>Import</button>
    <input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={importProgram} />
  </div>
  <p class="hint">
    Importing replaces the whole program. Workouts are not touched, so the file must still have every slot and exercise
    they have logs of.
  </p>
  <div class="row">
    <button type="button" class="secondary danger" disabled={isEmpty && !store.workouts.length} onclick={clearAll}>Delete everything</button>
  </div>
  <p class="hint">Deletes the program and all workouts, e.g. to start over from edited exports: import the program, then the workouts.</p>
</section>

<section class="card">
  <h2>Workouts</h2>
  <p class="hint">Everything logged: {workoutCounts}. A separate file from the program.</p>
  <div class="row">
    <button type="button" class="primary" disabled={!store.workouts.length} onclick={exportWorkouts}>Export</button>
    <button type="button" class="secondary" onclick={() => workoutsInput.click()}>Import</button>
    <input bind:this={workoutsInput} type="file" accept=".json,application/json" hidden onchange={importWorkouts} />
  </div>
  <p class="hint">Importing replaces all workouts. The program is not touched, so it must have every slot and exercise they log.</p>
  <div class="row">
    <button type="button" class="secondary danger" disabled={!store.workouts.length} onclick={clearWorkouts}>Delete workouts</button>
  </div>
</section>

<section class="card">
  <h2>About</h2>
  <ul class="entries">
    <li><span class="t">Build</span><span class="v">{built}</span></li>
    <li><span class="t">Installed app</span><span class="v">{standalone ? 'yes' : 'no (browser tab)'}</span></li>
    <li>
      <span class="t">Persistent storage</span>
      <span class="v">{persisted === null ? '…' : persisted ? 'yes' : 'no'}</span>
    </li>
  </ul>
  <p class="hint">Data stays on this device. Nothing is sent to a server.</p>
</section>

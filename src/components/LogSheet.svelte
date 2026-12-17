<script lang="ts">
  import { untrack } from 'svelte';
  import * as P from '../lib/program';
  import { commit, commitWorkout, store } from '../lib/store.svelte';
  import type { Result } from '../lib/types';
  import * as W from '../lib/workout';

  let props: { workoutId: string; slotId: string; onclose: () => void } = $props();
  const close = () => props.onclose();
  const slotId = untrack(() => props.slotId);
  const workoutId = untrack(() => props.workoutId);

  const workout = $derived(store.workouts.find((w) => w.id === workoutId));
  const slot = $derived(store.data.slots.find((s) => s.id === slotId));
  /** Where the slot sits in the workout's split, for its label and the split's preferred exercise. */
  const place = $derived.by(() => {
    const split = store.data.splits.find((s) => s.id === workout?.splitId);
    for (const [j, ss] of (split?.supersets ?? []).entries()) {
      const k = P.slotIndex(ss, slotId);
      if (k >= 0) return { label: P.positionLabel(j, k), placement: ss.slots[k] };
    }
    return null;
  });
  const logged = $derived(workout && W.logOf(workout, slotId));
  const skipped = $derived(!!workout && W.isSkipped(workout, slotId));

  // Close once the workout or the slot is gone.
  $effect(() => {
    if (!workout || !slot) close();
  });

  // --- the form ---------------------------------------------------------------------
  // Opens with the earlier log of this slot, else the split's preferred exercise, filled in from its last log.

  let exerciseId = $state('');
  let weight = $state('');
  let reps: number | null = $state(null);
  let sets: number | null = $state(null);
  let result: Result = $state('stay');
  let newName = $state('');

  /** Fill in weight, reps and sets from the exercise's last log (or clear them). The result always starts at stay. */
  function fillFromLast(id: string) {
    const last = W.lastLog(store.workouts, id)?.log;
    weight = last?.weight ?? '';
    reps = last?.reps ?? null;
    sets = last?.sets ?? null;
    result = 'stay';
  }

  untrack(() => {
    if (logged) {
      ({ exerciseId, weight, reps, sets, result } = logged);
    } else if (slot) {
      exerciseId = (place ? P.preferredExercise(slot, place.placement) : P.activeExercises(slot)[0])?.id ?? '';
      if (exerciseId) fillFromLast(exerciseId);
    }
  });

  /** The exercises to pick from: retired ones cannot be done any more. */
  const choices = $derived(slot ? P.activeExercises(slot) : []);
  const exercise = $derived(choices.find((e) => e.id === exerciseId));
  /** The exercise logged here earlier, if it has since been retired or moved to another slot: still shown. */
  const formerExercise = $derived.by(() => {
    if (!logged || choices.some((e) => e.id === logged.exerciseId)) return undefined;
    const retired = store.data.slots.some((s) => s.exercises.some((e) => e.id === logged.exerciseId && e.retired));
    return { id: logged.exerciseId, label: `${logged.exerciseName} (${retired ? 'retired' : 'no longer in this slot'})`, name: logged.exerciseName };
  });
  const preferredId = $derived(slot && place ? P.preferredExercise(slot, place.placement)?.id : undefined);
  const last = $derived(exerciseId ? W.lastLog(store.workouts, exerciseId) : undefined);

  const count = (n: number | null) => n !== null && Number.isInteger(n) && n >= 1;
  /** Weight, reps and sets are all needed to log. */
  const complete = $derived(weight.trim() !== '' && count(reps) && count(sets));

  function pick(id: string) {
    exerciseId = id;
    if (!logged) fillFromLast(id);
  }

  async function save() {
    const s = slot;
    const name = exercise?.name ?? formerExercise?.name;
    if (!s || !name) return;
    const log = { slotId, slotName: s.name, exerciseId, exerciseName: name, weight, reps: reps ?? NaN, sets: sets ?? NaN, result };
    if (await commitWorkout(workoutId, (w) => W.setLog(w, log))) close();
  }

  async function setSkipped(skip: boolean) {
    if (await commitWorkout(workoutId, (w) => W.setSkipped(w, [slotId], skip))) close();
  }

  async function deleteLog() {
    if (!confirm('Delete this log? The slot is open again.')) return;
    await commitWorkout(workoutId, (w) => W.removeLog(w, slotId));
  }

  /** Add an exercise to the slot in the program, e.g. when the usual equipment is busy, and pick it. */
  async function addExercise() {
    const typed = newName;
    let id = '';
    if (await commit((d) => (id = P.createExercise(d, slotId, typed).id))) {
      newName = '';
      pick(id);
    }
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

<div class="backdrop" role="presentation" onclick={close}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label={slot?.name}>
  {#if workout && slot}
    <div class="head">
      <h2>{slot.name}</h2>
      <button type="button" class="link" onclick={close}>Done</button>
    </div>
    <p class="hint ctx">
      Split {workout.splitLetter}{place ? ` · ${place.label}` : ''}{logged ? ' · logged' : skipped ? ' · skipped' : ''}
    </p>

    <form class="group" onsubmit={(e) => { e.preventDefault(); save(); }}>
      {#if choices.length || formerExercise}
        <label class="field">
          <span>Exercise</span>
          <select value={exerciseId} onchange={(e) => pick(e.currentTarget.value)}>
            {#each choices as ex (ex.id)}
              <option value={ex.id}>{ex.id === preferredId && choices.length > 1 ? '★ ' : ''}{ex.name}</option>
            {/each}
            {#if formerExercise}
              <option value={formerExercise.id}>{formerExercise.label}</option>
            {/if}
          </select>
        </label>
        {#if exercise?.details}<p class="hint details">{exercise.details}</p>{/if}

        <div class="last" aria-label="Last time">
          <span class="field-label">Last time</span>
          {#if last}
            <span class="v">{W.logSummary(last.log)}</span>
            <span class="hint">{W.formatDate(last.workout.date)} · {W.daysAgo(W.daysBetween(last.workout.date, W.today()))}</span>
          {:else}
            <span class="hint">Never logged.</span>
          {/if}
        </div>

        <label class="field">
          <span>Weight</span>
          <input type="text" bind:value={weight} placeholder="e.g. 60 kg, stack 7" autocomplete="off" />
        </label>
        <div class="field-row">
          <label class="field"><span>Reps</span><input type="number" inputmode="numeric" min="1" step="1" bind:value={reps} /></label>
          <label class="field"><span>Sets</span><input type="number" inputmode="numeric" min="1" step="1" bind:value={sets} /></label>
        </div>
        <div class="field">
          <span>Result: next time</span>
          <div class="seg" role="radiogroup" aria-label="Result">
            {#each W.RESULTS as r (r.value)}
              <button type="button" role="radio" aria-checked={result === r.value} class:on={result === r.value}
                onclick={() => (result = r.value)}>{r.mark} {r.label}</button>
            {/each}
          </div>
        </div>
        <button type="submit" class="primary" disabled={!complete}>{logged ? 'Save changes' : 'Log'}</button>
      {:else}
        <p class="hint">This slot has no exercises yet. Add one below.</p>
      {/if}
    </form>

    <form class="group row" onsubmit={(e) => { e.preventDefault(); addExercise(); }}>
      <input type="text" placeholder="New exercise in this slot" aria-label="New exercise" bind:value={newName} />
      <button type="submit" class="secondary" disabled={!newName.trim()}>Add</button>
    </form>

    <div class="group row">
      {#if logged}
        <button type="button" class="secondary danger" onclick={deleteLog}>Delete log</button>
      {:else if skipped}
        <button type="button" class="secondary" onclick={() => setSkipped(false)}>Unskip slot</button>
      {:else}
        <button type="button" class="secondary" onclick={() => setSkipped(true)}>Skip slot</button>
      {/if}
    </div>
  {/if}
</div>

<script lang="ts">
  import LogSheet from '../components/LogSheet.svelte';
  import * as P from '../lib/program';
  import { addWorkout, commitWorkout, removeWorkout, store } from '../lib/store.svelte';
  import { flash } from '../lib/toast.svelte';
  import type { Placement, Workout } from '../lib/types';
  import * as W from '../lib/workout';

  const open = $derived(W.openWorkout(store.workouts));
  const next = $derived(W.nextSplit(store.data, store.workouts));
  const recent = $derived(W.byRecency(store.workouts.filter((w) => w.status !== 'open')).slice(0, 5));
  const reopenable = $derived(W.reopenableWorkout(store.workouts));
  const slots = $derived(new Map(store.data.slots.map((s) => [s.id, s])));

  /** The slot whose log sheet is open. */
  let selected: string | null = $state(null);

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const since = (date: string) => W.daysAgo(W.daysBetween(date, W.today()));

  function start() {
    if (next !== null) addWorkout(W.newWorkout(store.data, next, 'open'));
  }

  async function skip() {
    if (next === null) return;
    const w = W.newWorkout(store.data, next, 'skipped');
    if (await addWorkout(w)) flash(`Skipped split ${w.splitLetter}.`, false, { label: 'Undo', run: () => removeWorkout(w.id) });
  }

  async function finish(w: Workout, pending: number) {
    if (pending && !confirm(`${plural(pending, 'slot')} not logged yet will count as skipped. Finish the workout?`)) return;
    const ids = W.workoutSlotIds(store.data, w);
    if (await commitWorkout(w.id, (x) => W.finishWorkout(x, ids))) {
      flash(`Split ${w.splitLetter} finished: ${plural(w.logs.length, 'exercise')} logged.`, false, { label: 'Reopen', run: () => reopen(w.id) });
    }
  }

  function reopen(id: string) {
    commitWorkout(id, (x) => W.reopenWorkout(x, store.workouts));
  }

  async function discard(w: Workout) {
    const logs = w.logs.length ? ` and its ${plural(w.logs.length, 'log')}` : '';
    if (!confirm(`Discard this workout${logs}? Split ${w.splitLetter} will be next again.`)) return;
    await removeWorkout(w.id);
  }

  function setDate(w: Workout, date: string) {
    commitWorkout(w.id, (x) => W.setDate(x, date));
  }

  function skipSlots(w: Workout, ids: string[], skip: boolean) {
    commitWorkout(w.id, (x) => W.setSkipped(x, ids, skip));
  }

  /** What a slot row says under its name. */
  function slotLine(w: Workout, slotId: string, placement: Placement): { text: string; state: 'logged' | 'skipped' | 'todo' } {
    const log = W.logOf(w, slotId);
    if (log) return { text: `${log.exerciseName} · ${W.logSummary(log)}`, state: 'logged' };
    if (W.isSkipped(w, slotId)) return { text: 'Skipped', state: 'skipped' };
    const slot = slots.get(slotId);
    const ex = slot && P.preferredExercise(slot, placement);
    if (!ex) return { text: 'No exercises yet', state: 'todo' };
    const last = W.lastLog(store.workouts, ex.id);
    return { text: last ? `${ex.name} · last ${W.logSummary(last.log)}` : ex.name, state: 'todo' };
  }

  const marks = { logged: '✓', skipped: '–', todo: '' };
</script>

{#if open}
  {@const w = open}
  {@const split = store.data.splits.find((s) => s.id === w.splitId)}
  {@const ids = W.workoutSlotIds(store.data, w)}
  {@const done = ids.filter((id) => W.logOf(w, id)).length}
  {@const skipped = ids.filter((id) => !W.logOf(w, id) && W.isSkipped(w, id)).length}
  {@const pending = ids.length - done - skipped}
  {@const strays = w.logs.filter((l) => !ids.includes(l.slotId))}

  <section class="card">
    <div class="head">
      <h2>Split {w.splitLetter}</h2>
      <input type="date" class="date" aria-label="Date" value={w.date} onchange={(e) => setDate(w, e.currentTarget.value)} />
    </div>
    {#if w.splitDescription}<p class="desc">{w.splitDescription}</p>{/if}
    <p class="hint">
      {done} of {ids.length} logged{skipped ? `, ${skipped} skipped` : ''}. Tap a slot to log it, in any order.
    </p>
  </section>

  {#if !split}
    <p class="hint">This split was deleted from the program. Its logs are kept; finish or discard the workout.</p>
  {:else}
    {#each split.supersets as ss, j (ss.id)}
      {@const ssIds = ss.slots.map((p) => p.slotId)}
      {@const todo = ssIds.filter((id) => !W.logOf(w, id) && !W.isSkipped(w, id))}
      {@const canUnskip = !todo.length && ssIds.some((id) => W.isSkipped(w, id))}
      {#if ss.slots.length}
        <section class="card plan">
          <div class="head">
            <h2>Superset {j + 1}</h2>
            {#if todo.length}
              <button type="button" class="link" onclick={() => skipSlots(w, todo, true)}>Skip superset</button>
            {:else if canUnskip}
              <button type="button" class="link" onclick={() => skipSlots(w, ssIds, false)}>Unskip</button>
            {/if}
          </div>
          {#each ss.slots as p, k (p.slotId)}
            {@const slot = slots.get(p.slotId)}
            {#if slot}
              {@const line = slotLine(w, slot.id, p)}
              <button type="button" class="slot {line.state}" onclick={() => (selected = slot.id)}>
                <span class="t">{P.positionLabel(j, k)}</span>
                <span class="grow">
                  <span class="v">{slot.name}</span>
                  <span class="sub">{line.text}</span>
                </span>
                <span class="mark" aria-hidden="true">{marks[line.state]}</span>
              </button>
            {/if}
          {/each}
        </section>
      {/if}
    {/each}
  {/if}

  {#if strays.length}
    <section class="card plan">
      <h2>No longer in this split</h2>
      {#each strays as log (log.slotId)}
        <div class="slot logged">
          <span class="grow"><span class="v">{log.slotName}</span><span class="sub">{log.exerciseName} · {W.logSummary(log)}</span></span>
          <span class="mark" aria-hidden="true">✓</span>
        </div>
      {/each}
    </section>
  {/if}

  <button type="button" class="primary block" onclick={() => finish(w, pending)}>Finish workout</button>
  <button type="button" class="secondary danger block" onclick={() => discard(w)}>Discard workout</button>

  {#if selected}
    {#key selected}
      <LogSheet workoutId={w.id} slotId={selected} onclose={() => (selected = null)} />
    {/key}
  {/if}
{:else if next === null}
  <section class="card">
    <h2>No program yet</h2>
    <p class="hint">Add splits under <a href="#/program">Program</a>, or import a program under <a href="#/more">More</a>.</p>
  </section>
{:else}
  {@const split = store.data.splits[next]}
  <section class="card">
    <h2>Next: Split {P.splitLetter(next)}</h2>
    {#if split.description}<p class="desc">{split.description}</p>{/if}
    <div class="row">
      <button type="button" class="primary" onclick={start}>Start</button>
      <button type="button" class="secondary" onclick={skip}>Skip</button>
    </div>
    {#if store.data.splits.length > 1}
      <p class="hint">Skip moves on to split {P.splitLetter((next + 1) % store.data.splits.length)}.</p>
    {/if}
  </section>
{/if}

{#if !open && recent.length}
  <section class="card">
    <h2>Recent</h2>
    <ul class="entries">
      {#each recent as w (w.id)}
        <li>
          <span class="grow">
            <span class="v">Split {w.splitLetter} · {w.status === 'skipped' ? 'skipped' : plural(w.logs.length, 'exercise')}</span>
            <span class="sub">{W.formatDate(w.date)}</span>
          </span>
          <span class="t">{since(w.date)}</span>
          {#if w.id === reopenable?.id}
            <button type="button" class="link" onclick={() => reopen(w.id)}>Reopen</button>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

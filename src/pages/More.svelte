<script lang="ts">
  import { allExercises, emptyProgram, programFromJson, programToJson } from '../lib/program';
  import { saveFile } from '../lib/share';
  import { isPersisted } from '../lib/storage';
  import { commit, store } from '../lib/store.svelte';
  import { flash } from '../lib/toast.svelte';
  import type { ProgramData } from '../lib/types';

  let fileInput: HTMLInputElement;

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
    const what = describe(data);
    if (!isEmpty && !confirm(`Replace the current program (${counts}) with the file (${what})?`)) return;
    if (await commit((d) => Object.assign(d, data))) flash(`Imported ${what}.`);
  }

  async function clearProgram() {
    if (!confirm(`Delete the whole program (${counts})? Export it first if you want to keep it.`)) return;
    if (await commit((d) => Object.assign(d, emptyProgram()))) flash('Program deleted.');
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
  <p class="hint">Importing replaces the whole program.</p>
  <div class="row">
    <button type="button" class="secondary danger" disabled={isEmpty} onclick={clearProgram}>Delete program</button>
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

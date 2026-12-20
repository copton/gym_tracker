<script lang="ts">
  import Program from './pages/Program.svelte';
  import More from './pages/More.svelte';
  import WorkoutPage from './pages/Workout.svelte';
  import { requestPersistence } from './lib/storage';
  import { StoredDataError, storeAllWorkouts, storeProgram } from './lib/db';
  import { emptyProgram } from './lib/program';
  import { initStore, store } from './lib/store.svelte';
  import { toast, type ToastAction } from './lib/toast.svelte';

  const tabs = { workout: 'Workout', program: 'Program', more: 'More' } as const;
  type Tab = keyof typeof tabs;

  function current(): Tab {
    const h = location.hash.replace(/^#\/?/, '');
    return h in tabs ? (h as Tab) : 'workout';
  }

  let tab: Tab = $state(current());

  $effect(() => {
    const onHash = () => {
      tab = current();
      toast.message = null; // messages belong to the screen they were shown on
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  });

  let loadError: { message: string; what?: 'program' | 'workouts' } | null = $state(null);
  initStore().catch((e) => (loadError = { message: (e as Error).message, what: e instanceof StoredDataError ? e.what : undefined }));

  async function resetStored(what: 'program' | 'workouts') {
    if (!confirm(`Delete the stored ${what} and start empty?`)) return;
    await (what === 'program' ? storeProgram(emptyProgram()) : storeAllWorkouts([]));
    location.reload();
  }

  /** Clears the message first: the action may show one of its own, e.g. why it failed. */
  function runAction(action: ToastAction) {
    toast.message = null;
    action.run();
  }

  // Ask once to keep our data safe from storage eviction.
  requestPersistence();
</script>

<main>
  {#if loadError}
    {@const what = loadError.what}
    <section class="card">
      <h2>Could not load the data</h2>
      <p>{loadError.message}</p>
      {#if what}
        <p class="hint">If you have an export, delete the stored {what} and import the file again under More.</p>
        <div class="row"><button type="button" class="secondary danger" onclick={() => resetStored(what)}>Delete stored {what}</button></div>
      {/if}
    </section>
  {:else if !store.loaded}
    <p class="hint">Loading…</p>
  {:else if tab === 'workout'}
    <WorkoutPage />
  {:else if tab === 'program'}
    <Program />
  {:else}
    <More />
  {/if}
</main>

<nav>
  {#each Object.entries(tabs) as [key, label] (key)}
    <a href="#/{key}" class:active={tab === key} aria-current={tab === key ? 'page' : undefined}>{label}</a>
  {/each}
</nav>

{#if toast.message}
  {@const action = toast.message?.action}
  <div class="toast" class:error={toast.message.error} role="status">
    <span>{toast.message.text}</span>
    {#if action}
      <button type="button" class="link" onclick={() => runAction(action)}>{action.label}</button>
    {/if}
    <button type="button" class="link" onclick={() => (toast.message = null)}>OK</button>
  </div>
{/if}

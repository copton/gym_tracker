<script lang="ts">
  import Program from './pages/Program.svelte';
  import More from './pages/More.svelte';
  import { requestPersistence } from './lib/storage';
  import { storeProgram } from './lib/db';
  import { emptyProgram } from './lib/program';
  import { initStore, store } from './lib/store.svelte';
  import { toast } from './lib/toast.svelte';

  const tabs = { program: 'Program', more: 'More' } as const;
  type Tab = keyof typeof tabs;

  function current(): Tab {
    const h = location.hash.replace(/^#\/?/, '');
    return h in tabs ? (h as Tab) : 'program';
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

  let loadError = $state('');
  initStore().catch((e) => (loadError = (e as Error).message));

  async function resetProgram() {
    if (!confirm('Delete the stored program and start empty?')) return;
    await storeProgram(emptyProgram());
    location.reload();
  }

  // Ask once to keep our data safe from storage eviction.
  requestPersistence();
</script>

<main>
  {#if loadError}
    <section class="card">
      <h2>Could not load the program</h2>
      <p>{loadError}</p>
      <p class="hint">If you have an export, delete the stored program and import the file again under More.</p>
      <div class="row"><button type="button" class="secondary danger" onclick={resetProgram}>Delete stored program</button></div>
    </section>
  {:else if !store.loaded}
    <p class="hint">Loading…</p>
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
  <div class="toast" class:error={toast.message.error} role="status">
    <span>{toast.message.text}</span>
    <button type="button" class="link" onclick={() => (toast.message = null)}>OK</button>
  </div>
{/if}

<script lang="ts">
  import Home from './pages/Home.svelte';
  import About from './pages/About.svelte';
  import { requestPersistence } from './lib/storage';

  const pages = { home: 'Home', about: 'About' } as const;
  type Page = keyof typeof pages;

  function current(): Page {
    const h = location.hash.replace(/^#\/?/, '');
    return h in pages ? (h as Page) : 'home';
  }

  let page: Page = $state(current());

  $effect(() => {
    const onHash = () => (page = current());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  });

  // Ask once to keep our data safe from storage eviction.
  requestPersistence();
</script>

<main>
  {#if page === 'home'}
    <Home />
  {:else}
    <About />
  {/if}
</main>

<nav>
  {#each Object.entries(pages) as [key, label] (key)}
    <a href="#/{key}" class:active={page === key} aria-current={page === key ? 'page' : undefined}>{label}</a>
  {/each}
</nav>

<script lang="ts">
  import Sheet from '../components/Sheet.svelte';
  import { activeExercises, addSplit, addSuperset, positionLabel, preferredExercise, retiredItems, splitLetter, unusedSlots } from '../lib/program';
  import { commit, store } from '../lib/store.svelte';
  import { collapseAll, collapsed, expandAll, keys, toggle, type TreeNode } from '../lib/tree.svelte';
  import type { Placement, Slot } from '../lib/types';

  let selected: TreeNode | null = $state(null);

  const slots = $derived(new Map(store.data.slots.map((s) => [s.id, s])));
  const freeSlots = $derived(unusedSlots(store.data));
  const retired = $derived(retiredItems(store.data));
  const retiredCount = $derived(retired.slots.length + retired.exercises.length);

  const firstLine = (text: string) => text.split('\n')[0];
  /** The exercise to do here, when there is a choice: starred in the tree. */
  const starred = (slot: Slot, placement: Placement | null) =>
    placement && activeExercises(slot).length > 1 ? preferredExercise(slot, placement)?.id : undefined;
  /** The exercises a slot shows: retired ones live in the Retired bucket, unless the whole slot is retired. */
  const shown = (slot: Slot) => (slot.retired ? slot.exercises : activeExercises(slot));
  /** The starred exercise comes first. */
  function exerciseList(slot: Slot, star: string | undefined): string {
    const list = shown(slot);
    if (!list.length) return 'no exercises';
    const first = list.filter((e) => e.id === star).map((e) => `★ ${e.name}`);
    return [...first, ...list.filter((e) => e.id !== star).map((e) => e.name)].join(' · ');
  }

  async function newSplit() {
    let id = '';
    if (await commit((d) => (id = addSplit(d).id))) selected = { kind: 'split', splitId: id };
  }

  /** Add a superset and open it, ready to take slots. */
  async function newSuperset(splitId: string) {
    let id = '';
    if (await commit((d) => (id = addSuperset(d, splitId).id))) selected = { kind: 'superset', supersetId: id };
  }

  interface Row {
    depth: number;
    /** Expand/collapse key; leaves have none. */
    key?: string;
    /** Whether the branch is open, when its key works the other way round (keys.retiredOpen). */
    open?: boolean;
    node: TreeNode;
    label: string;
    sub?: string;
    tag?: string;
    bucket?: boolean;
    star?: boolean;
  }
</script>

{#snippet row(r: Row)}
  {@const open = r.open ?? (r.key !== undefined && !collapsed.has(r.key))}
  <div class="tree-row" class:bucket={r.bucket} class:top={r.depth === 0} style="--depth: {r.depth}">
    {#if r.key !== undefined}
      {@const key = r.key}
      <button type="button" class="chev" aria-expanded={open} aria-label="{open ? 'Collapse' : 'Expand'} {r.label}"
        onclick={() => toggle(key)}>{open ? '▾' : '▸'}</button>
    {:else}
      <span class="chev" aria-hidden="true"></span>
    {/if}
    <button type="button" class="node" onclick={() => (selected = r.node)}>
      {#if r.tag}<span class="t">{r.tag}</span>{/if}
      <span class="grow">
        <span class="v">{#if r.star}<span class="star" aria-label="Preferred:">★</span>{/if}{r.label}</span>
        {#if r.sub}<span class="sub">{r.sub}</span>{/if}
      </span>
      <span class="more" aria-hidden="true">⋯</span>
    </button>
  </div>
{/snippet}

{#snippet addRow(depth: number, label: string, onclick: () => void)}
  <div class="tree-row add" style="--depth: {depth}">
    <span class="chev" aria-hidden="true"></span>
    <button type="button" class="node" {onclick}><span class="v">{label}</span></button>
  </div>
{/snippet}

<!-- placement null: in the Unused bucket -->
{#snippet slotBranch(slot: Slot, placement: Placement | null, supersetId: string | null, depth: number, tag?: string)}
  {@const key = keys.slot(supersetId, slot.id)}
  {@const star = starred(slot, placement)}
  {@render row({
    depth, key, tag, label: slot.name,
    node: { kind: 'slot', slotId: slot.id, supersetId },
    sub: collapsed.has(key) || !shown(slot).length ? exerciseList(slot, star) : undefined,
  })}
  {#if !collapsed.has(key)}
    {#each shown(slot) as ex (ex.id)}
      {@render row({
        depth: depth + 1, label: ex.name, sub: firstLine(ex.details), star: ex.id === star,
        node: { kind: 'exercise', exerciseId: ex.id, supersetId },
      })}
    {/each}
  {/if}
{/snippet}

<section class="card">
  <div class="row">
    <button type="button" class="secondary" onclick={expandAll}>Expand all</button>
    <button type="button" class="secondary" onclick={() => collapseAll(store.data)}>Collapse all</button>
  </div>
  <p class="hint">Tap an item to edit, add to, move, retire or delete it. Slots in no split wait in the Unused bucket.</p>
</section>

{#each store.data.splits as split, i (split.id)}
  {@const key = keys.split(split.id)}
  <section class="card tree">
    {@render row({ depth: 0, key, label: `Split ${splitLetter(i)}`, sub: firstLine(split.description), node: { kind: 'split', splitId: split.id } })}
    {#if !collapsed.has(key)}
      {#each split.supersets as ss, j (ss.id)}
        {@const ssKey = keys.superset(ss.id)}
        {@render row({
          depth: 1, key: ssKey, label: `Superset ${j + 1}`,
          sub: !ss.slots.length ? 'empty' : collapsed.has(ssKey) ? ss.slots.map((p) => slots.get(p.slotId)?.name).join(' · ') : undefined,
          node: { kind: 'superset', supersetId: ss.id },
        })}
        {#if !collapsed.has(ssKey)}
          {#each ss.slots as p, k (p.slotId)}
            {@const slot = slots.get(p.slotId)}
            {#if slot}{@render slotBranch(slot, p, ss.id, 2, positionLabel(j, k))}{/if}
          {/each}
        {/if}
      {/each}
      {@render addRow(1, '+ Superset', () => newSuperset(split.id))}
    {/if}
  </section>
{/each}

<button type="button" class="secondary block" onclick={newSplit}>+ Split {splitLetter(store.data.splits.length)}</button>

<section class="card tree bucket">
  {@render row({
    depth: 0, key: keys.unusedSlots, bucket: true, label: 'Unused',
    sub: `${freeSlots.length} slot${freeSlots.length === 1 ? '' : 's'} in no split`,
    node: { kind: 'unusedSlots' },
  })}
  {#if !collapsed.has(keys.unusedSlots)}
    {#each freeSlots as slot (slot.id)}
      {@render slotBranch(slot, null, null, 1)}
    {/each}
  {/if}
</section>

{#if retiredCount}
  {@const open = collapsed.has(keys.retiredOpen)}
  <section class="card tree bucket">
    {@render row({
      depth: 0, key: keys.retiredOpen, open, bucket: true, label: 'Retired',
      sub: [
        retired.slots.length ? `${retired.slots.length} slot${retired.slots.length === 1 ? '' : 's'}` : '',
        retired.exercises.length ? `${retired.exercises.length} exercise${retired.exercises.length === 1 ? '' : 's'}` : '',
      ].filter(Boolean).join(', ') + ' no longer used',
      node: { kind: 'retired' },
    })}
    {#if open}
      {#each retired.slots as slot (slot.id)}
        {@render slotBranch(slot, null, null, 1)}
      {/each}
      {#each retired.exercises as { exercise, slot } (exercise.id)}
        {@render row({ depth: 1, label: exercise.name, sub: `in “${slot.name}”`, node: { kind: 'exercise', exerciseId: exercise.id, supersetId: null } })}
      {/each}
    {/if}
  </section>
{/if}

{#if selected}
  {#key selected}
    <Sheet node={selected} onclose={() => (selected = null)} />
  {/key}
{/if}

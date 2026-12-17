<script lang="ts">
  import { untrack } from 'svelte';
  import * as P from '../lib/program';
  import { commit, store } from '../lib/store.svelte';
  import { reveal, type TreeNode } from '../lib/tree.svelte';
  import type { ProgramData } from '../lib/types';

  let props: { node: TreeNode; onclose: () => void } = $props();

  // The item this sheet is about. Starts as the tapped item; follows it when it changes place
  // (a slot stepping into the next superset) or hands over to a new one (a just-added superset).
  let node: TreeNode = $state(untrack(() => props.node));
  const close = () => props.onclose();

  const letter = P.splitLetter;

  interface View {
    title: string;
    context: string[];
    /** Whether the item can move up/down; null when its place has no order (buckets). */
    up: boolean | null;
    down: boolean | null;
  }

  /** Throws when the item no longer exists. */
  function describe(d: ProgramData, n: TreeNode): View {
    switch (n.kind) {
      case 'split': {
        const { index } = P.getSplit(d, n.splitId);
        return { title: `Split ${letter(index)}`, context: [], up: index > 0, down: index < d.splits.length - 1 };
      }
      case 'superset': {
        const { split, splitIndex, superset, index } = P.getSuperset(d, n.supersetId);
        const names = superset.slots.map((p) => P.getSlot(d, p.slotId).name);
        return {
          title: `Superset ${index + 1}`,
          context: [`Split ${letter(splitIndex)}`, names.length ? names.join(' · ') : 'No slots yet'],
          up: index > 0,
          down: index < split.supersets.length - 1,
        };
      }
      case 'slot': {
        const slot = P.getSlot(d, n.slotId);
        if (n.supersetId === null) return { title: slot.name, context: ['Unused: in no split'], up: null, down: null };
        const { split, splitIndex, superset, index: j } = P.getSuperset(d, n.supersetId);
        const k = P.slotIndex(superset, slot.id);
        if (k < 0) throw new Error('moved away');
        const others = P.slotPlaces(d, slot.id).filter((p) => p.split !== splitIndex);
        return {
          title: slot.name,
          context: [
            `Split ${letter(splitIndex)} · ${P.positionLabel(j, k)}`,
            ...(others.length ? [`Also in ${others.map((p) => `split ${letter(p.split)} (${P.positionLabel(p.superset, p.slot)})`).join(', ')}`] : []),
          ],
          up: j > 0 || k > 0,
          down: j < split.supersets.length - 1 || k < superset.slots.length - 1,
        };
      }
      case 'exercise': {
        const { exercise, slot, index } = P.getExercise(d, n.exerciseId);
        const preferred = slot.exercises.length > 1 ? P.preferredIn(d, exercise.id) : [];
        return {
          title: exercise.name,
          context: [`In “${slot.name}”`, ...(preferred.length ? [`Preferred in split ${preferred.map(letter).join(', ')}`] : [])],
          up: index > 0,
          down: index < slot.exercises.length - 1,
        };
      }
      case 'unusedSlots':
        return {
          title: 'Unused',
          context: ['Slots in no split. Remove a slot from its superset to park it here without losing it.'],
          up: null,
          down: null,
        };
    }
  }

  const view: View | null = $derived.by(() => {
    try {
      return describe(store.data, node);
    } catch {
      return null;
    }
  });

  // Close once the item is gone (deleted, or moved by this sheet).
  $effect(() => {
    if (!view) close();
  });

  // --- edit fields --------------------------------------------------------------

  let name = $state('');
  let details = $state('');
  let description = $state('');
  let newName = $state('');

  untrack(() => {
    const n = node;
    try {
      if (n.kind === 'split') description = P.getSplit(store.data, n.splitId).split.description;
      if (n.kind === 'slot') name = P.getSlot(store.data, n.slotId).name;
      if (n.kind === 'exercise') ({ name, details } = P.getExercise(store.data, n.exerciseId).exercise);
    } catch {
      /* gone: the sheet closes */
    }
  });

  async function save() {
    const n = node;
    const ok = await commit((d) => {
      if (n.kind === 'split') P.setDescription(d, n.splitId, description);
      if (n.kind === 'slot') P.renameSlot(d, n.slotId, name);
      if (n.kind === 'exercise') P.updateExercise(d, n.exerciseId, name, details);
    });
    if (ok) close();
  }

  // --- order ----------------------------------------------------------------------

  function step(by: number) {
    const n = node;
    commit((d) => {
      switch (n.kind) {
        case 'split':
          return P.moveSplit(d, n.splitId, by);
        case 'superset':
          return P.moveSuperset(d, n.supersetId, by);
        case 'slot': {
          if (!n.supersetId) return;
          const { split } = P.getSuperset(d, n.supersetId);
          P.stepSlot(d, n.supersetId, n.slotId, by);
          // It may have crossed into the neighbouring superset.
          const now = split.supersets.find((ss) => P.hasSlot(ss, n.slotId));
          if (now) node = { ...n, supersetId: now.id };
          return;
        }
        case 'exercise':
          return P.stepExercise(d, n.exerciseId, by);
      }
    });
  }

  // --- move to / add existing -----------------------------------------------------
  // Moving an exercise to another slot is there to correct mistakes.

  interface Option {
    value: string;
    label: string;
    disabled?: boolean;
  }
  interface Group {
    label?: string;
    options: Option[];
  }

  const moveGroups: Group[] = $derived.by(() => {
    const d = store.data;
    const n = node;
    switch (n.kind) {
      case 'superset':
        return [{ options: d.splits.map((s, i) => ({ value: s.id, label: `Split ${letter(i)}`, disabled: s.supersets.some((ss) => ss.id === n.supersetId) })) }];
      case 'slot': {
        const slots = new Map(d.slots.map((s) => [s.id, s.name]));
        const groups: Group[] = d.splits.map((s, i) => {
          const clash = s.supersets.some((ss) => ss.id !== n.supersetId && P.hasSlot(ss, n.slotId));
          return {
            label: `Split ${letter(i)}`,
            options: s.supersets.map((ss, j) => ({
              value: ss.id,
              label: `Superset ${j + 1}${ss.slots.length ? `: ${ss.slots.map((p) => slots.get(p.slotId)).join(', ')}` : ''}`,
              disabled: clash || ss.id === n.supersetId,
            })),
          };
        });
        return groups;
      }
      case 'exercise': {
        const { exercise } = P.getExercise(d, n.exerciseId);
        // Not its own slot, nor one that already has an exercise of that name.
        const slots = P.byName(d.slots).map((s) => ({ value: s.id, label: s.name, disabled: P.nameTaken(s.exercises, exercise.name) }));
        return [{ label: 'Slots', options: slots }];
      }
      default:
        return [];
    }
  });

  async function moveTo(to: string) {
    const n = node;
    const ok = await commit((d) => {
      if (n.kind === 'superset') {
        P.moveSupersetTo(d, n.supersetId, to);
        reveal(d, n);
      } else if (n.kind === 'slot') {
        P.placeSlot(d, n.slotId, n.supersetId, to);
        reveal(d, n);
      } else if (n.kind === 'exercise') {
        P.moveExercise(d, n.exerciseId, to);
        reveal(d, { kind: 'slot', slotId: to, supersetId: null });
      }
    });
    if (ok) close();
  }

  // --- remove a slot from its superset ------------------------------------------------
  // Takes out just this occurrence. A slot left in no split lands in the Unused bucket.

  const placeCount = $derived(node.kind === 'slot' ? P.slotPlaces(store.data, node.slotId).length : 0);

  async function takeOut() {
    const n = node;
    if (n.kind !== 'slot') return;
    const ok = await commit((d) => {
      P.placeSlot(d, n.slotId, n.supersetId, null);
      reveal(d, n);
    });
    if (ok) close();
  }

  const addGroups: Group[] = $derived.by(() => {
    const d = store.data;
    const n = node;
    if (n.kind === 'superset') {
      const inSplit = new Set(d.splits.find((s) => s.supersets.some((ss) => ss.id === n.supersetId))?.supersets.flatMap((ss) => ss.slots.map((p) => p.slotId)));
      const unused = new Set(P.unusedSlots(d).map((s) => s.id));
      return [{ options: P.byName(d.slots).map((s) => ({ value: s.id, label: s.name + (unused.has(s.id) ? ' (unused)' : ''), disabled: inSplit.has(s.id) })) }];
    }
    return [];
  });

  /** Add a new (name given) or existing (id given) child. The sheet stays open to add more. */
  async function addChild(existingId?: string) {
    const n = node;
    // Clear the field right away so typing the next name is not wiped when saving completes.
    const typed = newName;
    if (!existingId) newName = '';
    let added = null as TreeNode | null;
    const ok = await commit((d) => {
      switch (n.kind) {
        case 'split': {
          const ss = P.addSuperset(d, n.splitId);
          added = { kind: 'superset', supersetId: ss.id };
          break;
        }
        case 'superset':
          P.placeSlot(d, existingId ?? P.createSlot(d, typed).id, null, n.supersetId);
          break;
        case 'slot':
          P.createExercise(d, n.slotId, typed);
          break;
        case 'unusedSlots':
          P.createSlot(d, typed);
          break;
      }
      reveal(d, n);
    });
    if (!ok && !existingId && !newName) newName = typed; // let the user fix e.g. a duplicate name
    if (ok && added) node = added; // straight on to filling the new superset
  }

  // --- preferred exercise per split --------------------------------------------------
  // A slot with several exercises can prefer a different one in each split it is in.

  const prefs = $derived.by(() => {
    const n = node;
    if (n.kind !== 'slot') return null;
    try {
      const slot = P.getSlot(store.data, n.slotId);
      if (slot.exercises.length < 2) return null;
      return { slot, places: P.slotPlaces(store.data, slot.id) };
    } catch {
      return null;
    }
  });

  /** The split the exercise sheet was opened from, when it could prefer this exercise there. */
  const preferHere = $derived.by(() => {
    const n = node;
    if (n.kind !== 'exercise' || !n.supersetId) return null;
    try {
      const { slot } = P.getExercise(store.data, n.exerciseId);
      const placement = P.getPlacement(store.data, n.supersetId, slot.id);
      if (slot.exercises.length < 2 || P.preferredExercise(slot, placement)?.id === n.exerciseId) return null;
      return { supersetId: n.supersetId, slotId: slot.id, exerciseId: n.exerciseId, split: P.getSuperset(store.data, n.supersetId).splitIndex };
    } catch {
      return null;
    }
  });

  function prefer(supersetId: string, slotId: string, exerciseId: string | null) {
    commit((d) => P.setPreferred(d, supersetId, slotId, exerciseId));
  }

  // --- delete -------------------------------------------------------------------

  async function remove() {
    const n = node;
    const d = store.data;
    let question = '';
    switch (n.kind) {
      case 'split':
        question = `Delete ${view?.title}? Its slots are kept; those in no other split move to Unused.`;
        break;
      case 'superset':
        if (P.getSuperset(d, n.supersetId).superset.slots.length) {
          question = `Delete ${view?.title}? Its slots are kept; those in no other split move to Unused.`;
        }
        break;
      case 'slot': {
        const places = P.slotPlaces(d, n.slotId).length;
        const count = P.getSlot(d, n.slotId).exercises.length;
        const exercises = count ? ` and its ${count === 1 ? 'exercise' : `${count} exercises`}` : '';
        question = `Delete slot “${view?.title}”${exercises}${places > 1 ? ` from all ${places} splits` : ''}?`;
        break;
      }
      case 'exercise': {
        // Splits that prefer it explicitly fall back to the slot's first remaining exercise.
        const { slot } = P.getExercise(d, n.exerciseId);
        const splits = P.slotPlaces(d, slot.id).filter((p) => p.placement.exerciseId === n.exerciseId);
        const fallback = slot.exercises.find((e) => e.id !== n.exerciseId);
        const note = splits.length && fallback
          ? ` Split ${splits.map((p) => letter(p.split)).join(', ')} will fall back to “${fallback.name}”.`
          : '';
        question = `Delete exercise “${view?.title}”?${note}`;
        break;
      }
    }
    if (question && !confirm(question)) return;
    await commit((d) => {
      if (n.kind === 'split') P.deleteSplit(d, n.splitId);
      if (n.kind === 'superset') P.deleteSuperset(d, n.supersetId);
      if (n.kind === 'slot') P.deleteSlot(d, n.slotId);
      if (n.kind === 'exercise') P.deleteExercise(d, n.exerciseId);
    });
  }

  const childWord: Partial<Record<TreeNode['kind'], string>> = {
    superset: 'slot',
    slot: 'exercise',
    unusedSlots: 'slot',
  };
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

{#snippet picker(label: string, groups: Group[], onpick: (value: string) => void)}
  <select aria-label={label} onchange={(e) => {
    const v = e.currentTarget.value;
    e.currentTarget.value = '';
    if (v) onpick(v);
  }}>
    <option value="">{label}…</option>
    {#each groups as g, i (i)}
      {#if g.label}
        <optgroup label={g.label}>
          {#each g.options as o (o.value)}<option value={o.value} disabled={o.disabled}>{o.label}</option>{/each}
        </optgroup>
      {:else}
        {#each g.options as o (o.value)}<option value={o.value} disabled={o.disabled}>{o.label}</option>{/each}
      {/if}
    {/each}
  </select>
{/snippet}

<div class="backdrop" role="presentation" onclick={close}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label={view?.title}>
  {#if view}
    <div class="head">
      <h2>{view.title}</h2>
      <button type="button" class="link" onclick={close}>Done</button>
    </div>
    {#each view.context as line, i (i)}<p class="hint ctx">{line}</p>{/each}

    {#if node.kind === 'split'}
      <form class="group" onsubmit={(e) => { e.preventDefault(); save(); }}>
        <label class="field">
          <span>Description</span>
          <textarea rows="3" bind:value={description} placeholder="e.g. Legs, focus on quads"></textarea>
        </label>
        <button type="submit" class="secondary">Save description</button>
      </form>
    {:else if node.kind === 'slot'}
      <form class="group row" onsubmit={(e) => { e.preventDefault(); save(); }}>
        <input type="text" aria-label="Slot name" bind:value={name} />
        <button type="submit" class="secondary">Rename</button>
      </form>
      {#if prefs?.places.length}
        {@const { slot, places } = prefs}
        <div class="group">
          <p class="field-label">Exercise per split</p>
          {#each places as p (p.supersetId)}
            <label class="pref">
              <span class="t">{letter(p.split)} · {P.positionLabel(p.superset, p.slot)}</span>
              <select value={p.placement.exerciseId ?? ''}
                onchange={(e) => prefer(p.supersetId, slot.id, e.currentTarget.value || null)}>
                <option value="">{slot.exercises[0].name} (default)</option>
                {#each slot.exercises as ex (ex.id)}<option value={ex.id}>{ex.name}</option>{/each}
              </select>
            </label>
          {/each}
          <p class="hint">The default is the first exercise in the slot's list.</p>
        </div>
      {/if}
    {:else if node.kind === 'exercise'}
      <form class="group" onsubmit={(e) => { e.preventDefault(); save(); }}>
        <label class="field"><span>Name</span><input type="text" bind:value={name} /></label>
        <label class="field">
          <span>Details</span>
          <textarea rows="3" bind:value={details} placeholder="Seat position, machine number, cues…"></textarea>
        </label>
        <button type="submit" class="secondary">Save</button>
      </form>
      {#if preferHere}
        {@const h = preferHere}
        <div class="group row">
          <button type="button" class="secondary" onclick={() => prefer(h.supersetId, h.slotId, h.exerciseId)}>
            ★ Prefer in split {letter(h.split)}
          </button>
        </div>
      {/if}
    {/if}

    {#if view.up !== null}
      <div class="group row">
        <button type="button" class="secondary" disabled={!view.up} onclick={() => step(-1)}>↑ Up</button>
        <button type="button" class="secondary" disabled={!view.down} onclick={() => step(1)}>↓ Down</button>
      </div>
    {/if}

    {#if moveGroups.length}
      <div class="group row">{@render picker('Move to', moveGroups, moveTo)}</div>
    {/if}

    {#if node.kind === 'split'}
      <div class="group row">
        <button type="button" class="secondary" onclick={() => addChild()}>+ Add superset</button>
      </div>
    {:else if childWord[node.kind]}
      <form class="group row" onsubmit={(e) => { e.preventDefault(); addChild(); }}>
        <input type="text" placeholder="New {childWord[node.kind]}" aria-label="New {childWord[node.kind]}" bind:value={newName} />
        <button type="submit" class="secondary" disabled={!newName.trim()}>Add</button>
      </form>
      {#if addGroups.length}
        <div class="group row">{@render picker(`Add existing ${childWord[node.kind]}`, addGroups, (id) => addChild(id))}</div>
      {/if}
    {/if}

    {#if node.kind === 'slot' && node.supersetId}
      <div class="group row">
        <button type="button" class="secondary" onclick={takeOut}>Remove from superset</button>
      </div>
      {#if placeCount === 1}<p class="hint">It is in no other split, so it moves to Unused.</p>{/if}
    {/if}

    {#if node.kind !== 'unusedSlots'}
      <div class="group row">
        <button type="button" class="secondary danger" onclick={remove}>Delete {node.kind}{placeCount > 1 ? ' everywhere' : ''}</button>
      </div>
    {/if}
  {/if}
</div>

import { SvelteSet } from 'svelte/reactivity';
import type { ProgramData } from './types';

/** A tree item the user can select. A slot can appear in several places, so its node also says which superset it sits in. */
export type TreeNode =
  | { kind: 'split'; splitId: string }
  | { kind: 'superset'; supersetId: string }
  /** supersetId null: in the Unused bucket. */
  | { kind: 'slot'; slotId: string; supersetId: string | null }
  /** supersetId: the place of its slot it was opened from (null: the Unused bucket), for that split's preference. */
  | { kind: 'exercise'; exerciseId: string; supersetId: string | null }
  | { kind: 'unusedSlots' }
  /** The Retired bucket. Retired slots and exercises are nodes with supersetId null. */
  | { kind: 'retired' };

/** Expand/collapse keys of the tree's branches. */
export const keys = {
  split: (id: string) => `sp:${id}`,
  superset: (id: string) => `ss:${id}`,
  slot: (supersetId: string | null, slotId: string) => `sl:${supersetId ?? ''}:${slotId}`,
  unusedSlots: 'unused',
  /** The Retired bucket starts closed, so its key is in the set while it is open (the others: while collapsed). */
  retiredOpen: 'retired:open',
};

const STORAGE_KEY = 'gym_tracker.collapsed';

function load(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Collapsed branches; everything else is expanded, so new items show up open. Kept across visits. */
export const collapsed = new SvelteSet<string>(load());

$effect.root(() => {
  $effect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...collapsed]));
  });
});

export function toggle(key: string): void {
  if (collapsed.has(key)) collapsed.delete(key);
  else collapsed.add(key);
}

export function expandAll(): void {
  collapsed.clear();
  collapsed.add(keys.retiredOpen);
}

/** Collapse every branch of the tree. */
export function collapseAll(data: ProgramData): void {
  collapsed.clear();
  const used = new Set<string>();
  for (const split of data.splits) {
    collapsed.add(keys.split(split.id));
    for (const ss of split.supersets) {
      collapsed.add(keys.superset(ss.id));
      for (const { slotId } of ss.slots) {
        collapsed.add(keys.slot(ss.id, slotId));
        used.add(slotId);
      }
    }
  }
  for (const slot of data.slots) if (!used.has(slot.id)) collapsed.add(keys.slot(null, slot.id));
  collapsed.add(keys.unusedSlots);
}

/** Expand the branches leading to a container, so the user sees what just landed in it. */
export function reveal(data: ProgramData, target: TreeNode): void {
  const open = (...ks: string[]) => ks.forEach((k) => collapsed.delete(k));
  switch (target.kind) {
    case 'split':
      return open(keys.split(target.splitId));
    case 'superset':
      for (const split of data.splits) {
        if (split.supersets.some((ss) => ss.id === target.supersetId)) open(keys.split(split.id), keys.superset(target.supersetId));
      }
      return;
    case 'slot': {
      let placed = false;
      for (const split of data.splits) {
        for (const ss of split.supersets) {
          if (ss.slots.some((p) => p.slotId === target.slotId)) {
            open(keys.split(split.id), keys.superset(ss.id), keys.slot(ss.id, target.slotId));
            placed = true;
          }
        }
      }
      if (!placed) open(keys.unusedSlots, keys.slot(null, target.slotId));
      return;
    }
    case 'unusedSlots':
      return open(keys.unusedSlots);
  }
}

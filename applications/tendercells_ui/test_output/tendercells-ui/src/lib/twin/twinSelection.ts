// twinSelection.ts - the one selected item shared by the property map, the 3D digital twin,
// the item / product info panels and the twin's model level.
//
// FIX(2026-12-29): Zach: "Selecting a product on map is not changing to selected product in
// digital twin or product info and twin model level" (also on the Property Twin page). The
// 2D map kept its own selectedItemId, and the 3D twin only knew a fixed `product` prop, so a
// tap on the map never reached the twin, and a tap in the twin did nothing. Everything now
// reads and writes this store, so the map, the twin (highlight + camera focus), the info
// panels and the model level follow one selection, both ways, in Property, Products and
// Simulation.

import { useSyncExternalStore } from 'react';
import type { PropertyItem } from '../../components/property/propertyLayoutStore';

export type SelectionSource = 'init' | 'map' | 'twin' | 'list' | 'page';

export interface TwinSelection {
  itemId: string | null;
  source: SelectionSource;
  /** Bumps on every user selection (0 = nothing picked by the user yet). */
  seq: number;
}

const STORAGE_KEY = 'tendercells_twin_selection_v1';

const readStored = (): TwinSelection => {
  try {
    const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(STORAGE_KEY) : null;
    const id = raw ? (JSON.parse(raw) as { itemId?: string | null }).itemId : null;
    // A selection carried over from another page is a starting point, not a fresh pick.
    return { itemId: typeof id === 'string' ? id : null, source: 'init', seq: 0 };
  } catch {
    return { itemId: null, source: 'init', seq: 0 };
  }
};

let state: TwinSelection = readStored();
const listeners = new Set<() => void>();

/** Current selection. */
export function getTwinSelection(): TwinSelection {
  return state;
}

/**
 * Select an item everywhere (map, 3D twin, info panel, model level).
 *
 * @param itemId - Property item id, or null to clear
 * @param source - Who selected it; 'init' sets a default without counting as a user pick
 */
export function selectTwinItem(itemId: string | null, source: SelectionSource): void {
  if (source === 'init' && state.itemId) return; // never override a real selection with a default
  if (itemId === state.itemId && source === 'init') return;
  state = { itemId, source, seq: source === 'init' ? state.seq : state.seq + 1 };
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ itemId }));
  } catch { /* storage off: in-memory only */ }
  listeners.forEach((l) => l());
}

/** Subscribe to selection changes. */
export function subscribeTwinSelection(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** React hook: the shared selection. */
export function useTwinSelection(): TwinSelection {
  return useSyncExternalStore(subscribeTwinSelection, getTwinSelection, getTwinSelection);
}

/** Tests only: forget the selection. */
export function resetTwinSelection(): void {
  state = { itemId: null, source: 'init', seq: 0 };
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

/** Viewport product family for an item type (inverse of Viewport3D's FAMILY_TO_ITEM_TYPE). */
const TYPE_TO_FAMILY: Record<string, string> = {
  watchtower: 'predator-monitor',
  'rail-module': 'rail-system-modules',
  sensor: 'sensor-pod',
};

/** Item type the viewport uses for a product family. */
export function itemTypeForProduct(product: string): string {
  if (product === 'predator-monitor') return 'watchtower';
  if (product === 'rail-system-modules' || product === 'rail-system') return 'rail-module';
  if (product === 'sensor-pod') return 'sensor';
  return product;
}

/** Product family the twin shows for an item (its type, mapped where names differ). */
export function productForItem(item: Pick<PropertyItem, 'type'>): string {
  return TYPE_TO_FAMILY[item.type] ?? item.type;
}

export type TwinLevel = 'coop-model' | 'product-model' | 'yard-object';

/**
 * The twin's model level for an item: a coop opens the coop model (tier / model picker), any
 * other hardware opens its product model, and an obstacle is just a yard object.
 */
export function twinLevelFor(item: Pick<PropertyItem, 'type' | 'kind'>): TwinLevel {
  if (item.kind !== 'hardware') return 'yard-object';
  return item.type === 'chicken-tender' ? 'coop-model' : 'product-model';
}

export const TWIN_LEVEL_LABEL: Record<TwinLevel, string> = {
  'coop-model': 'Coop model',
  'product-model': 'Product model',
  'yard-object': 'Yard object',
};

export interface TwinViewInput<T extends Pick<PropertyItem, 'id' | 'type' | 'kind'>> {
  items: T[];
  selection: TwinSelection;
  /** A page dedicated to one product passes it; the shared selection then only picks among that product's items. */
  productProp?: string;
  /** A page focused on one item (e.g. Weed Patrol's bed). */
  focusItemId?: string;
}

export interface TwinView<T> {
  /** Product family the twin features (Property view model, coop model picker, highlight). */
  product: string;
  /** Item the twin highlights and frames. */
  activeItem: T | undefined;
  /** Frame the active item even on an overview page (the user picked it). */
  focus: boolean;
  level: TwinLevel | null;
}

/**
 * What the twin shows for the shared selection.
 *
 * @param input - Items, shared selection, the page's own product / focus item
 */
export function resolveTwinView<T extends Pick<PropertyItem, 'id' | 'type' | 'kind'>>(input: TwinViewInput<T>): TwinView<T> {
  const { items, selection, productProp, focusItemId } = input;
  const selected = selection.itemId ? items.find((i) => i.id === selection.itemId) : undefined;
  const userPicked = selection.seq > 0 && !!selected;
  if (focusItemId) {
    const focused = items.find((i) => i.id === focusItemId);
    if (focused) {
      return { product: productProp ?? productForItem(focused), activeItem: focused, focus: true, level: twinLevelFor(focused) };
    }
  }
  if (productProp) {
    const type = itemTypeForProduct(productProp);
    const activeItem = selected && selected.type === type ? selected : items.find((i) => i.type === type && i.kind === 'hardware');
    return { product: productProp, activeItem, focus: userPicked && activeItem === selected, level: activeItem ? twinLevelFor(activeItem) : null };
  }
  if (selected) {
    const product = selected.kind === 'hardware' ? productForItem(selected) : 'chicken-tender';
    return { product, activeItem: selected, focus: userPicked, level: twinLevelFor(selected) };
  }
  const activeItem = items.find((i) => i.type === 'chicken-tender' && i.kind === 'hardware');
  return { product: 'chicken-tender', activeItem, focus: false, level: activeItem ? twinLevelFor(activeItem) : null };
}

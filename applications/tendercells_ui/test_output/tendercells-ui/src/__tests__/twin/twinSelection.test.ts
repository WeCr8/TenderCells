// One selection for the property map, the 3D twin, the info panels and the model level
// (FIX 2026-12-29; Zach: "Selecting a product on map is not changing to selected product in
// digital twin or product info and twin model level", "Same on digital twin property").
import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  getTwinSelection, productForItem, resetTwinSelection, resolveTwinView, selectTwinItem, subscribeTwinSelection, twinLevelFor,
} from '../../lib/twin/twinSelection';
import { pickTwinItem } from '../../lib/twin/twinPick';
import type { PropertyItem } from '../../components/property/propertyLayoutStore';

const item = (id: string, type: PropertyItem['type'], kind: PropertyItem['kind'] = 'hardware'): PropertyItem =>
  ({ id, type, kind, name: id, x: 0, y: 0, width: 4, depth: 4 });
const items = [
  item('coop-1', 'chicken-tender'),
  item('roost-1', 'roaming-roost'),
  item('tower-1', 'watchtower'),
  item('sensor-1', 'sensor'),
  item('tree-1', 'tree' as PropertyItem['type'], 'obstacle'),
];

beforeEach(() => resetTwinSelection());

describe('shared twin selection', () => {
  it('a map tap reaches every subscriber (twin, info panel, level)', () => {
    let calls = 0;
    const off = subscribeTwinSelection(() => { calls++; });
    selectTwinItem('roost-1', 'map');
    expect(getTwinSelection()).toMatchObject({ itemId: 'roost-1', source: 'map', seq: 1 });
    expect(calls).toBe(1);
    off();
  });

  it('map tap -> twin features that product, frames that item, and sets its model level', () => {
    selectTwinItem('roost-1', 'map');
    const v = resolveTwinView({ items, selection: getTwinSelection() });
    expect(v.product).toBe('roaming-roost');
    expect(v.activeItem?.id).toBe('roost-1');
    expect(v.focus).toBe(true);
    expect(v.level).toBe('product-model');

    selectTwinItem('coop-1', 'map');
    const c = resolveTwinView({ items, selection: getTwinSelection() });
    expect(c.product).toBe('chicken-tender');
    expect(c.level).toBe('coop-model'); // coop model picker (tier / model) shows
  });

  it('twin tap -> the map and info panel see the same item (reverse direction)', () => {
    selectTwinItem('coop-1', 'map');
    selectTwinItem('tower-1', 'twin');
    expect(getTwinSelection().itemId).toBe('tower-1'); // PropertyLayoutBuilder reads this as its selectedItemId
    const v = resolveTwinView({ items, selection: getTwinSelection() });
    expect(v.product).toBe('predator-monitor');
    expect(v.activeItem?.id).toBe('tower-1');
  });

  it('maps item types to the twin product names', () => {
    expect(productForItem({ type: 'watchtower' })).toBe('predator-monitor');
    expect(productForItem({ type: 'sensor' })).toBe('sensor-pod');
    expect(productForItem({ type: 'chicken-tender' })).toBe('chicken-tender');
    expect(twinLevelFor({ type: 'tree' as PropertyItem['type'], kind: 'obstacle' })).toBe('yard-object');
  });

  it('a default selection does not jump the camera or override a real pick', () => {
    selectTwinItem('coop-1', 'init');
    expect(getTwinSelection().seq).toBe(0);
    expect(resolveTwinView({ items, selection: getTwinSelection() }).focus).toBe(false);
    selectTwinItem('roost-1', 'map');
    selectTwinItem('coop-1', 'init');
    expect(getTwinSelection().itemId).toBe('roost-1');
  });

  it('a product page keeps its product and only follows picks of that product', () => {
    selectTwinItem('roost-1', 'map');
    const v = resolveTwinView({ items, selection: getTwinSelection(), productProp: 'chicken-tender' });
    expect(v.product).toBe('chicken-tender');
    expect(v.activeItem?.id).toBe('coop-1');
    const second = item('coop-2', 'chicken-tender');
    selectTwinItem('coop-2', 'map');
    const w = resolveTwinView({ items: [...items, second], selection: getTwinSelection(), productProp: 'chicken-tender' });
    expect(w.activeItem?.id).toBe('coop-2');
    expect(w.focus).toBe(true);
  });

  it('focusItemId (a page about one item) wins', () => {
    selectTwinItem('roost-1', 'map');
    expect(resolveTwinView({ items, selection: getTwinSelection(), focusItemId: 'sensor-1' }).activeItem?.id).toBe('sensor-1');
  });

  it('with nothing selected, the coop is featured (as before)', () => {
    const v = resolveTwinView({ items, selection: getTwinSelection() });
    expect(v.product).toBe('chicken-tender');
    expect(v.activeItem?.id).toBe('coop-1');
    expect(v.focus).toBe(false);
  });
});

describe('tap in the 3D twin', () => {
  const scene = new THREE.Scene();
  const box = (id: string, x: number) => {
    const g = new THREE.Group();
    g.userData.itemId = id;
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
    m.position.set(x, 1, 0);
    g.add(m);
    scene.add(g);
    return g;
  };
  box('coop-1', -5);
  const hiddenOnly = box('ghost', 5);
  hiddenOnly.children[0].visible = false;
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 1, 20);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const ndc = (x: number) => new THREE.Vector3(x, 1, 0).project(camera);

  it('returns the item under the pointer', () => {
    const p = ndc(-5);
    expect(pickTwinItem(camera, scene, p.x, p.y)).toBe('coop-1');
  });
  it('ignores hidden meshes and empty ground', () => {
    const p = ndc(5);
    expect(pickTwinItem(camera, scene, p.x, p.y)).toBeNull();
    expect(pickTwinItem(camera, scene, 0, 0.95)).toBeNull();
  });
  it('a twin pick selects the item for the map and info panel', () => {
    const p = ndc(-5);
    selectTwinItem(pickTwinItem(camera, scene, p.x, p.y), 'twin');
    expect(getTwinSelection()).toMatchObject({ itemId: 'coop-1', source: 'twin' });
  });
});

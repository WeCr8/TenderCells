// twinPick.ts - which yard item a tap in the 3D digital twin landed on.
// Every item group carries userData.itemId (Viewport3D createYardItem); the property view's
// featured model carries the active item's id. Hidden meshes (buried CAD, toggled-off parts),
// the selection ring and anything without an item id are skipped.
import * as THREE from 'three';

const shown = (o: THREE.Object3D): boolean => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};

/** Item id of an object or its nearest ancestor that has one. */
export function itemIdOf(o: THREE.Object3D | null): string | null {
  for (let p = o; p; p = p.parent) {
    const id = p.userData?.itemId;
    if (typeof id === 'string' && id) return id;
  }
  return null;
}

/**
 * The yard item under a screen point.
 *
 * @param camera - Scene camera
 * @param root - Scene (or the group to search)
 * @param ndcX - Pointer x in normalised device coords (-1..1)
 * @param ndcY - Pointer y in normalised device coords (-1..1, up)
 * @returns The item id, or null for ground / sky / an object with no item
 */
export function pickTwinItem(camera: THREE.Camera, root: THREE.Object3D, ndcX: number, ndcY: number): string | null {
  const ray = new THREE.Raycaster();
  root.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  for (const hit of ray.intersectObject(root, true)) {
    if (!(hit.object instanceof THREE.Mesh) || hit.object.userData.ignoreBounds || !shown(hit.object)) continue;
    const id = itemIdOf(hit.object);
    if (id) return id;
  }
  return null;
}

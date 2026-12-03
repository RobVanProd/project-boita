import { Mesh, type Object3D } from 'three';

/** Submit all visible mesh parts for one real draw, then restore culling and temporal history. */
export function renderWithUnculledMeshes(subject: Object3D, render: () => void, resetHistory: () => void): number {
  const changed: Mesh[] = [];
  subject.traverseVisible(part => {
    if (part instanceof Mesh && part.frustumCulled) changed.push(part);
  });
  try {
    for (const part of changed) part.frustumCulled = false;
    render();
  } finally {
    for (const part of changed) part.frustumCulled = true;
    resetHistory();
  }
  return changed.length;
}

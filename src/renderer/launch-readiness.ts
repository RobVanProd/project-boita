import { Mesh, type Object3D } from 'three';

/** Submit the launch to the real first pass even when the initial camera faces inland. */
export function renderWithLaunch(launch: Object3D, render: () => void, resetHistory: () => void): number {
  const changed: Mesh[] = [];
  launch.traverseVisible(part => {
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

import {createHash} from 'node:crypto';

// Runs only from the optional Vite configuration. null delegates to Three's stock check.
export function streetShadowGeometryChanged(renderObject) {
  if (!renderObject.camera.userData.biotaStreetAttributeTrial ||
      !renderObject.renderer.backend.isWebGPUBackend || !renderObject.material.isShadowPassMaterial) return null;
  const cached = renderObject.attributes;
  if (cached === null || cached.length === 0) return null;
  const declarations = renderObject.getNodeBuilderState().nodeAttributes;
  if (declarations.length !== cached.length) return null;
  let changed = false;
  for (let i = 0; i < declarations.length; i++) {
    const declaration = declarations[i];
    const previous = cached[i];
    const current = renderObject.geometry.getAttribute(declaration.name);
    // Mixed and node-provided buffers, including interleaved views with a
    // replaceable backing object, retain the complete upstream lifecycle.
    if (declaration.node !== null || !previous.isBufferAttribute || previous.isInterleavedBufferAttribute ||
        !current?.isBufferAttribute || current.isInterleavedBufferAttribute) return null;
    if (current !== previous || current.version !== renderObject.attributesId[declaration.name]) changed = true;
  }
  return changed;
}

const threeHash = '89e9e9dbc747c9801c4c1fe329cc8cdc008038a69447ed206923ac1f6c665686';
function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Pinned shadow geometry pilot anchor changed');
  return source.replace(before, after);
}

export function stationGeometryPlugin() {
  let rendererChanged = false, cameraChanged = false;
  return {
    name: 'biota-private-street-shadow-attribute-trial',
    enforce: 'pre',
    transform(source, file) {
      file = file.replaceAll('\\', '/');
      if (file.endsWith('/node_modules/three/build/three.webgpu.js')) {
        source = source.replaceAll('\r\n', '\n');
        if (createHash('sha256').update(source).digest('hex') !== threeHash) throw Error('Unexpected Three build');
        const anchor = 'const attributesId = this.attributesId;';
        source = replaceOnce(source, anchor, [
          'const scopedChange = streetShadowGeometryChanged( this );',
          'if ( scopedChange !== null ) return scopedChange;',
          anchor,
        ].join('\n'));
        rendererChanged = true;
        return {code: streetShadowGeometryChanged.toString() + '\n' + source, map: null};
      }
      if (file.endsWith('/src/renderer/shadow-camera.ts')) {
        const anchor = 'for (const light of this.lights) light.shadow!.camera.layers.enable(RIGID_SHADOW_LAYER);';
        const mark = 'if (!this.closeFilter && this.lights.length === 3) for (const light of this.lights) light.shadow!.camera.userData.biotaStreetAttributeTrial = true;';
        cameraChanged = true;
        return {code: replaceOnce(source, anchor, anchor + '\n    ' + mark), map: null};
      }
    },
    generateBundle() {
      if (!rendererChanged || !cameraChanged) throw Error('Both isolated pilot patches must be present');
    },
  };
}

import type { Node, TextureNode } from 'three/webgpu';
import { abs, float, Fn, getScreenPosition, getViewPosition, If, length, max, textureLevel, vec2, vec4 } from 'three/tsl';

/** Diagnostic for the 1-pixel stationary cutout/depth transition. Preserve
 * rejection if the previous occluder disappeared or has independent motion. */
export function stableSubpixelEdge(options:{
  depth:TextureNode; velocity:TextureNode; inverseProjection:Node; previousView:Node; previousProjection:Node;
  invSize:Node; at:Node; oldZ:Node; disoccluded:Node; filtered:Node; current:Node;
}) {
  const {depth,velocity,inverseProjection,previousView,previousProjection,invSize,at,oldZ,disoccluded,filtered,current}=options;
  return Fn(()=>{
    const output=filtered.toVar();
    If(disoccluded,()=>{
      const found=float(0).toVar();
      const tolerance=max(.025,abs(oldZ).mul(.003));
      for(const delta of [[0,1],[0,-1],[1,0],[-1,0]]){
        const q=at.add(vec2(delta[0],delta[1]).mul(invSize));
        const z=textureLevel(depth,q,float(0)).r;
        const p=getViewPosition(q,z,inverseProjection);
        const old=previousView.mul(vec4(p,1)).xyz.toVar();
        const projected=getScreenPosition(old,previousProjection);
        const moved=q.sub(textureLevel(velocity,q,float(0)).xy.mul(vec2(.5,-.5)));
        const steady=length(moved.sub(projected).div(invSize)).lessThan(1.75);
        const near=abs(old.z.sub(oldZ)).lessThanEqual(tolerance);
        found.assign(found.max(steady.and(near).select(float(1),float(0))));
      }
      output.assign(found.greaterThan(.5).select(filtered,current));
    });
    return output;
  })();
}

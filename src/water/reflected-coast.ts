import type { Node } from 'three/webgpu';
import { Break, cameraProjectionMatrix, cameraProjectionMatrixInverse, cameraWorldMatrix,
  float, Fn, getViewPosition, If, Loop, mix, normalView, positionView, positionViewDirection,
  positionWorld, reflect, smoothstep, vec2, vec4, viewportDepthTexture, viewportTexture } from 'three/tsl';

/** Trace above-water opaque surfaces in the existing refraction buffers. Unobserved directions keep sky radiance. */
export function reflectedCoast(sky:Node,opaque:ReturnType<typeof viewportTexture>,depth:ReturnType<typeof viewportDepthTexture>) {
  return Fn(()=>{
    const origin=positionView.toVar(),direction=reflect(positionViewDirection.negate(),normalView).normalize().toVar();
    const result=sky.toVar();
    const uvAt=(point:Node)=>{
      const clip=cameraProjectionMatrix.mul(vec4(point,1));
      return vec2(clip.x.div(clip.w).mul(.5).add(.5),clip.y.div(clip.w).mul(-.5).add(.5));
    };
    const last=float(.035).toVar(),travel=float(.23).toVar();
    // Near-normal rays contribute very little specular energy unless a nearby hull
    // interrupts the sky. The same depth test rejects the floor of the inlet.
    Loop(14,()=>{
      const point=origin.add(direction.mul(travel)).toVar();
      const uv=uvAt(point).toVar();
      If(point.z.greaterThan(-.05).or(uv.x.lessThan(.002)).or(uv.x.greaterThan(.998))
        .or(uv.y.lessThan(.002)).or(uv.y.greaterThan(.998)),()=>{Break();});
      const depthAt=depth.sample(uv).r.toVar();
      const geometry=getViewPosition(uv,depthAt,cameraProjectionMatrixInverse).toVar();
      If(depthAt.lessThan(.999999).and(geometry.z.greaterThan(point.z)),()=>{
        const lo=last.toVar(),hi=travel.toVar();
        // Locate the front face at a silhouette crossing before accepting its radiance.
        Loop(4,()=>{
          const mid=hi.add(lo).mul(.5).toVar(),probe=origin.add(direction.mul(mid));
          const at=uvAt(probe).toVar(),d=depth.sample(at).r;
          const candidate=getViewPosition(at,d,cameraProjectionMatrixInverse);
          If(candidate.z.greaterThan(probe.z),()=>{hi.assign(mid);}).Else(()=>{lo.assign(mid);});
        });
        const hit=origin.add(direction.mul(hi)).toVar(),at=uvAt(hit).toVar();
        const surface=getViewPosition(at,depth.sample(at).r,cameraProjectionMatrixInverse).toVar();
        const y=cameraWorldMatrix.mul(vec4(surface,1)).y;
        const tolerance=hi.mul(.012).add(.11).min(3.0);
        const fit=float(1).sub(smoothstep(tolerance,tolerance.mul(3),surface.z.sub(hit.z).abs()));
        const edge=at.min(at.oneMinus());
        const confidence=fit.mul(smoothstep(.003,.035,edge.x.min(edge.y)))
          .mul(smoothstep(-.07,.10,y.sub(positionWorld.y)))
          .mul(smoothstep(.05,.25,hi));
        // LOD zero keeps a small boat or quay face from bleeding into open water.
        result.assign(mix(sky,opaque.sample(at).rgb,confidence));
        Break();
      });
      last.assign(travel);travel.assign(travel.mul(1.70).add(.31));
    });
    return result;
  })();
}

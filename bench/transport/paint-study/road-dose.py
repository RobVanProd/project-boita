from pathlib import Path
import json,numpy as np
import gzip,sys
p=Path(sys.argv[1]).resolve();q=json.loads((p/'projected-plane.json').read_bytes()); cells=np.array(q['ground'])
scene=json.loads(gzip.decompress((Path(__file__).resolve().parents[3]/'docs/media/hero-paint/road-visibility/registered-inputs.json.gz').read_bytes()))['scene'];Y=np.array([.2126,.7152,.0722])
cells=cells[(cells[:,2]==0)&(cells[:,3:5].sum(1)==2)]
pts=cells[:,5:8]
def smooth(t,a,b):
  v=np.clip((t-a)/(b-a),0,1);return v*v*(3-2*v)
def E(s):
  origin=np.array(s['p']); axis=np.array(s['target'])-origin;axis/=np.linalg.norm(axis)
  side=np.cross(axis,[0,1,0]);side/=np.linalg.norm(side);up=np.cross(side,axis)
  vec=pts-origin;d=np.linalg.norm(vec,axis=1);z=(vec@axis).clip(min=.15);x=vec@side;y=vec@up
  def dist(x):
      alpha=x/z-.0175; beta=y/z
      return (.86/(1+(alpha/.115)**2+((beta+.035)/.045)**2)**2+.14/(1+(alpha/.31)**2+((beta+.035)/.12)**2)**2)*(1-.987*smooth(beta,-.023,.012))
  cd=s['cd']*(np.array(s['color'])@Y)*.5*(dist(x+s['halfSpacing'])+dist(x-s['halfSpacing']))
  return cd*smooth((vec@axis)/d,np.cos(.68),np.cos(.68*.72))*np.maximum(0,1-(d/s['range'])**4)**2*(-vec[:,1]/d).clip(min=0)/d**2
es={i:E(s) for i,s in enumerate(scene['original']) if s['name']=='vehicle-low-beam'}
pct=lambda v:dict(zip(['p10','median','p90'],np.percentile(v,[10,50,90]).tolist()))
r={'candidatePlaneSamples':len(pts),'assumedFlatRoadNormal':[0,1,0],'noAdditionalEmitterOcclusionTested':True,'sourceLuxByIndex':{k:pct(e) for k,e in es.items()},'followerShareOfAllUnoccludedVehicleLux':pct(es[6]/sum(es.values()).clip(min=1e-8)),'followerShareOfChaseAndFollowerLux':pct(es[6]/(es[4]+es[6]).clip(min=1e-8))}
(p/'projected-dose.json').write_text(json.dumps(r,indent=2)+'\n');print(r)

from pathlib import Path
import csv,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
import sys
p=Path(sys.argv[1]).resolve();s=json.loads((p/'shadow-rays.json').read_bytes())
q=json.loads((p/'projected-plane.json').read_bytes())
rows=s['rows'];x=np.array([v['xyz'] for v in rows]);norm=np.array([v['normal'] for v in rows]);norm/=np.linalg.norm(norm,axis=1,keepdims=True)
blocked=np.array([[bool(h) for h in v['hits']] for v in rows])
origins=np.array(s['sourceOrigins']);lamp=s['lamp'];fwd=np.array(lamp['target'])-lamp['p'];fwd/=np.linalg.norm(fwd);side=np.cross(fwd,[0,1,0]);side/=np.linalg.norm(side);up=np.cross(side,fwd)
def smooth(y,l,h):
    t=np.clip((y-l)/(h-l),0,1);return t*t*(3-2*t)
Y=np.array([.2126,.7152,.0722]);energies=[]
for origin in origins:
    rel=x-origin;d2=np.sum(rel**2,axis=1);d=np.sqrt(d2)
    z=rel@fwd;a=rel@side/z-.0175;e=rel@up/z
    shape=(.86/(1+(a/.115)**2+((e+.035)/.045)**2)**2+.14/(1+(a/.31)**2+((e+.035)/.12)**2)**2)*(1-.987*smooth(e,-.023,.012))
    incidence=np.maximum(0,np.sum(norm*(-rel/d[:,None]),axis=1))
    E=.5*lamp['cd']*(np.array(lamp['color'])@Y)*shape*incidence/d2*np.maximum(0,1-(d/62)**4)**2*smooth(z/d,np.cos(.68),np.cos(.68*(1-.28)))
    energies.append(E)
energies=np.array(energies).T;ei=(energies*blocked).sum(1);share=ei/energies.sum(1).clip(min=1e-15)
alllight=np.array([v['direct'] for v in rows]);off=np.array([v['without'] for v in rows]);following=(alllight-off)@Y;curr=alllight@Y;loss=following*share
passed=blocked.any(1);frac=loss/(curr.clip(min=1e-12))
def stats(x):return dict(mean=float(np.mean(x)),p10=float(np.quantile(x,.1)),median=float(np.median(x)),p90=float(np.quantile(x,.9)),max=float(np.max(x)))
plane=np.array(q['ground']);both=(plane[:,3:5].sum(1)==2);notHero=(plane[:,2]==0)
prior=[z for z in q['original'] if z['forward']>24 and z['visibleLights']==[0,0]]
roi=np.array([v['pixel'] for v in rows]);mask=roi[passed]
out={'registeredPixels':len(rows),'blockedOneLens':int((blocked.sum(1)==1).sum()),'blockedBothLenses':int((blocked.sum(1)==2).sum()),'affectedPixelBounds':[mask.min(0).tolist(),mask.max(0).tolist()],'nativeLinearFollowerAtAffected':stats(following[passed]),'currentTotalDirectAtAffected':stats(curr[passed]),'blockedLuxAtAffected':stats(ei[passed]),'blockedLensEnergyFractionAtAffected':stats(share[passed]),'estimatedLeakedDirectLuminanceAtAffected':stats(loss[passed]),'estimatedFractionOfAllDirectAtAffected':stats(frac[passed]),'equalLensReferenceMeanEstimatedLeak':float(np.mean(following[passed]/2)),'originalPlaneBothBlocked':len(prior),'originalPlaneHiddenByHero':sum(z['heroObscures'] for z in prior),'originalPlaneOutsideFrame':sum(not z['inFrame'] for z in prior),'potentialScreenUmbraStepPx':q['step'],'potentialScreenUmbraCountVisiblePastHero':int(np.sum(both&notHero)),'potentialScreenUmbraBounds':[plane[both&notHero,:2].min(0).tolist(),plane[both&notHero,:2].max(0).tolist()],'potentialScreenOnlySingleLens':int(np.sum(notHero&~both)),'signedReducedSumAllRegisteredRoadDirect':float(loss.sum()/curr.sum())}
(p/'road-result.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out,indent=1))
with (p/'registered-road.csv').open('w',newline='')as doc:
    w=csv.writer(doc);w.writerow(['pixel_x','pixel_y','world_x','world_y','world_z','leftBlocked','rightBlocked','allDirectY','followerDirectY','estimatedBlockedLux','estimatedDirectRemovedY','firstOccluder'])
    for i,r in enumerate(rows):w.writerow([*r['pixel'],*r['xyz'],*blocked[i].astype(int),curr[i],following[i],ei[i],loss[i],','.join(h['m'] for h in r['hits'] if h)])
im=Image.open(Path(__file__).resolve().parents[3]/'docs/media/hero-paint/road-visibility/registered-road-window.png').convert('RGB')
canvas=Image.new('RGB',(1188,645),'#f4f2ee');draw=ImageDraw.Draw(canvas)
def f(size):
    try: return ImageFont.truetype('segoeui.ttf',size)
    except OSError: return ImageFont.load_default(size=size)
draw.text((18,12),'What the following lamps can actually illuminate',font=f(24),fill='#222')
x0,y0,x1,y1=680,430,1260,790
imgA=im.copy();imgB=imgA.copy();da=ImageDraw.Draw(imgA);db=ImageDraw.Draw(imgB)
for rec,ok in zip(rows,passed):
    px,py=rec['pixel'];px-=x0;py-=y0
    if px<0 or px>=580 or py<0 or py>=360:continue
    if ok:da.ellipse((px-2,py-2,px+2,py+2),fill='#ffa525')
    elif py>=155 and px%2==0 and py%2==0:da.point((px,py),fill='#66c9b3')
for xx,yy,hidden,a,b,*_ in plane:
    if hidden:continue
    px=int(xx)-x0;py=int(yy)-y0
    db.point((px,py),fill='#ea6759' if a+b==2 else '#ffa525')
draw.text((18,62),'Actual sampled asphalt â€¢ readback and mesh rays',font=f(18),fill='#222')
draw.text((605,62),'Potential shadow â€¢ plane projection only',font=f(18),fill='#222')
canvas.paste(imgA,(14,100));canvas.paste(imgB,(594,100))
draw.text((18,490),'Amber: one lens obstructed. Teal: visible sampled road.',font=f(17),fill='#222')
draw.text((605,490),'Red: both lenses obstructed. Amber: one lens.',font=f(17),fill='#222')
draw.text((18,552),'No original ground readbacks cover the red patch. Camera rays test the coupe; other street geometry may further occlude the road.',font=f(16),fill='#333')
draw.text((18,586),'Matched native chase camera and physical lens centres. Grid markers indicate sample locations; they do not depict post-process brightness.',font=f(15),fill='#333')
canvas.save(p/'road-projection.jpg',quality=94)

"""Summarize native held-wind lighting and the effect of replacing only the solar term."""
import argparse,gzip,hashlib,io,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
p=argparse.ArgumentParser(description=__doc__);p.add_argument('run',type=Path);p.add_argument('output',type=Path);p.add_argument('--mask',type=Path,default=Path('docs/media/oak-gate/registration/overcast-bark.png'));a=p.parse_args()
r=a.run;out=a.output;out.mkdir(exist_ok=True,parents=True)
ld=lambda p:json.loads(p.read_text())
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def get(d,n):return np.fromfile(d/(n+'.f32'),'<f4').reshape(180,320,4)
stamp=ld(r/'moving-registration.json');pre=ld(r/'preregistration.json');shutter=ld(r/'held-shutter.json')
A=r/'held-a/overcast';B=r/'held-b/overcast';L=r/'live-sun/overcast'
rows=[]
for d in (A,B,L):
    n=ld(d/'native.json');assert n['phase']['bankGeometry']==pre['geometry42'] and n['phase']['heldGeometry']==pre['geometry43'] and n['phase']['wind']==pre['wind']
    assert n['bundle']==stamp['module'] and n['source']==stamp['source'] and n['field']==stamp['field']
    cfg={s['name']:s for s in n['settings']}
    for key in cfg:
        assert cfg[key]['clearAirPair'] and cfg[key]['atmospherePhase']['ssgiFrames']==64
    rows.append(cfg)
for k in ['mid','atlas-complete']:
    for m in rows[1:]:
        for prop in ['camera','atmospherePhase','atmosphere']:
            assert m[k][prop]==rows[0][k][prop],str((k,prop))
    tested=rows[0][k]['surfaceTransfer'];live=rows[-1][k]['surfaceTransfer']
    assert tested['solarTransfer']==1 and live['solarTransfer']==0 and tested['enabled']==live['enabled']
W=np.array([.2126,.7152,.0722])
mask=np.asarray(Image.open(a.mask))>0;tile=np.asarray(Image.open(r/'shutter-roi.png'))>0;Y=np.arange(180)[:,None]
scope={'tile':tile,'whole':mask,'upper':mask&(Y<90),'lower':mask&(Y>=90)}
report={'phase':shutter['phase'],'source':stamp['source'],'field':stamp['field'],'module':stamp['module'],'shutter':shutter,'nativePackets':{},'regions':{}}
for label,d in [('heldFirst',A),('heldRepeat',B),('liveSolar',L)]:
    report['nativePackets'][label]={f:sha(d/f) for f in ['native.json','mid-resolved-clear.f32','atlas-complete-resolved-clear.f32','mid-resolved.f32','atlas-complete-resolved.f32','mid-velocity.f32','atlas-complete-velocity.f32']}
for n,s in scope.items():
    rec={}
    for view in ['mid','atlas-complete']:
        ac=get(A,view+'-resolved-clear')[s,:3];bc=get(B,view+'-resolved-clear')[s,:3];lc=get(L,view+'-resolved-clear')[s,:3]
        ay=ac@W;ly=lc@W;den=ay.mean(); delta=ly-ay
        rec[view]={'pixels':len(ay),'heldMeanY':float(den),'liveMeanY':float(ly.mean()),'heldRepeatMaxRGB':float(abs(ac-bc).max()),'liveMinusHeldMeanY':float(delta.mean()),'relativeMeanDelta':float(delta.mean()/den),'relativeMAE':float(abs(delta).mean()/den),'p99AbsDeltaY':float(np.quantile(abs(delta),.99))}
    report['regions'][n]=rec
first={}
for key in ['mid-albedo','mid-diffuse','mid-opaque','mid-sky','mid-resolved','mid-resolved-clear','mid-velocity','atlas-complete-resolved','atlas-complete-resolved-clear','atlas-complete-velocity']:
    fa=get(A,key);fb=get(B,key)
    first[key]={}
    for group,region in [('tile',tile),('fixed',mask),('sensor',np.ones_like(mask))]:
        delta=abs(fa[region]-fb[region]);same=np.all(delta==0,axis=1)
        first[key][group]={'pixels':int(len(same)),'identicalRGBA':int(same.sum()),'maxAbsolute':float(delta.max())}
report['heldRepeatControls']=first
fr=r/'frozen/overcast';wood=np.any(get(fr,'authored-albedo')[:,:,:3]!=get(fr,'without-wood')[:,:,:3],axis=2)
delta=get(A,'mid-resolved')-get(B,'mid-resolved')
report['firstAtmosphericTileByCurrentSurface']={}
for n,region in [('wood',tile&wood),('surroundings',tile&~wood)]:
    raw=delta[region];y=raw[:,:3]@W
    report['firstAtmosphericTileByCurrentSurface'][n]={'pixels':int(region.sum()),'different':int(np.any(raw!=0,axis=1).sum()),'maxAbsRGBA':np.max(abs(raw),axis=0).tolist(),'meanDeltaY':float(y.mean()),'maxAbsDeltaY':float(abs(y).max())}

# Independent material-hiding readbacks classify the *current* sample at the
# registered center. A filtered pixel may also include nearby branches or sky.
albedo=get(A,'mid-albedo')[:,:,:3]
branches=np.any(albedo!=get(A,'mid-without-wood')[:,:,:3],axis=2)
leaves=np.any(albedo!=get(A,'mid-without-leaves')[:,:,:3],axis=2)
assert not np.any(branches&leaves&tile)
ya=get(A,'mid-resolved')[:,:,:3]@W;yb=get(B,'mid-resolved')[:,:,:3]@W;dy=yb-ya
total=np.abs(dy[tile]).sum()
surfaces={}
for tag,region in [('wood',tile&branches),('oakLeaves',tile&leaves),('other',tile&~(branches|leaves))]:
    surfaces[tag]={'pixels':int(region.sum()),'differentY':int(np.count_nonzero(dy[region])),'absYFraction':float(abs(dy[region]).sum()/total),'maxAbsDeltaY':float(abs(dy[region]).max())}
iy,ix=np.unravel_index(np.where(tile,abs(dy),-1).argmax(),dy.shape)
gy,gx=np.gradient((ya+yb)*.5);design=np.column_stack([gx[tile],gy[tile],np.ones(tile.sum())]);fit=np.linalg.lstsq(design,dy[tile],rcond=None)[0]
report['firstAtmosphericAttribution']={'surfaces':surfaces,'maxAbsLuminancePixelXY':[int(ix),int(iy)],'maxPixelIsOakLeaf':bool(leaves[iy,ix]),'uniformShiftFit':{'xPixels':float(fit[0]),'yPixels':float(fit[1]),'offsetY':float(fit[2]),'explainedVariance':float(1-((dy[tile]-design@fit)**2).sum()/((dy[tile]-dy[tile].mean())**2).sum())}}
(out/'native-shutter.json').write_text(json.dumps(report,indent=2)+'\n')
# Keep an independent raw sample table for the complete tile, including the sky.
t=np.argwhere(tile);x,y=t[:,1],t[:,0]
pack=np.column_stack([x,y,*[get(d,v+'-resolved-clear')[tile,:3] for d,v in [(A,'mid'),(A,'atlas-complete'),(B,'atlas-complete'),(L,'mid'),(L,'atlas-complete')]],np.linalg.norm(get(A,'mid-velocity')[tile,:2]*[160,90],axis=-1)])
buf=io.StringIO();np.savetxt(buf,pack,delimiter=',',fmt=['%d','%d']+['%.9g']*16,header='x,y,'+','.join(tag+'_'+c for tag in ('bare_first','chart_first','chart_repeat','bare_live','chart_live') for c in 'rgb')+',motion_px',comments='')
(out/'native-tile.csv.gz').write_bytes(gzip.compress(buf.getvalue().encode(),mtime=0))
print(report['regions'])

atmos=[get(d,n+'-resolved')[tile,:] for d,n in [(A,'mid'),(B,'mid'),(L,'mid'),(A,'atlas-complete'),(B,'atlas-complete')]]
buf=io.StringIO();np.savetxt(buf,np.column_stack([x,y,*atmos]),delimiter=',',fmt=['%d','%d']+['%.9g']*20,header='x,y,'+','.join(tag+'_'+c for tag in ['ordinary_first','ordinary_repeat','ordinary_live','chart_first','chart_repeat'] for c in 'rgba'),comments='')
(out/'atmospheric-tile.csv.gz').write_bytes(gzip.compress(buf.getvalue().encode(),mtime=0))

def display(v):
    x=np.clip(v,0,1)
    return np.round(255*np.where(x<=.0031308,12.92*x,1.055*x**(1/2.4)-.055)).astype('u1')
canvas=Image.new('RGB',(1000,261),(21,27,30));draw=ImageDraw.Draw(canvas);font=ImageFont.load_default(size=14)
draw.text((10,6),'Moved oak in overcast light at 43 seconds',font=ImageFont.load_default(size=20),fill='white')
for i,(label,d,v) in enumerate([('Ordinary street',A,'mid'),('Study with the 42 s solar chart',A,'atlas-complete'),('Same study with live sun shadows',L,'atlas-complete')]):
    xx=10+330*i;draw.text((xx,34),label,font=font,fill=(222,227,223))
    canvas.paste(Image.fromarray(display(get(d,v+'-resolved-clear')[:,:,:3])),(xx,56))
draw.text((10,241),'Native 320 x 180 readbacks. All panels use the same linear-to-sRGB conversion and unit exposure.',font=font,fill=(222,227,223))
canvas.save(out/'native-light.png',optimize=True)
# Include original native and shutter receipts with reproducible gzip headers.
for label,p in [('held-first',A/'native.json'),('held-repeat',B/'native.json'),('live-sun',L/'native.json'),('held-shutter',r/'held-shutter.json')]:
    (out/(label+'.json.gz')).write_bytes(gzip.compress(p.read_bytes(),mtime=0))

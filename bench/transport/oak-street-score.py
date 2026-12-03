"""Test the published bark rectangles in the measured street while reporting foreground occluders."""
import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
from exr import read_exr,layer_rgb

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("reference",type=Path)
p.add_argument("native",type=Path)
p.add_argument("masks",type=Path)
p.add_argument("output",type=Path)
p.add_argument("--lights",nargs="+",choices=("back","front","overcast"),default=["back","front"])
p.add_argument("--samples",type=int,default=1024)
p.add_argument("--aperture-proof",type=Path,help="Read camera-restricted convergence references only after certifying the identical full-frame control")
p.add_argument("--atlas-size",type=int,default=512,help="Required registered receiver size for this comparison")
a=p.parse_args();rows=[]
luma=np.array([.2126,.7152,.0722])
def raw(folder,stem):
    return np.fromfile(folder/(stem+'.f32'),'<f4').reshape(180,320,4)[...,:3]
for light in a.lights:
    ref=a.reference/light; native=a.native/light
    receipt=json.loads((native/'native.json').read_text())
    if not receipt['ordinaryStreet']:raise ValueError('An isolated fixture cannot supply the street comparison')
    refs=[];ids=[];grays=[];expected_content=None;expected_images=None
    for seed in (17,83):
        prefix='wood' if a.aperture_proof else 'full'
        d=ref/f'{prefix}-{a.samples}-{seed}'
        proof=json.loads((d/'render.json').read_text())
        if a.aperture_proof:
            calibration=json.loads(a.aperture_proof.read_text())
            digest=hashlib.sha256((a.masks/(light+"-bark.png")).read_bytes()).hexdigest()
            if (not calibration["identical"] or calibration["world"]!=proof["sourceContentSHA256"] or
                    calibration["geometry"]!=proof["geometrySHA256"] or calibration["aperture"]!=proof["sampleAperture"] or
                    proof["sampleAperture"]["maskSHA256"]!=digest):
                raise ValueError("Restricted camera has no matching full-frame equivalence proof")
        if (proof['view']!=light or proof['seed']!=seed or proof['samples']!=a.samples or
                proof['bounces']!=8 or proof['denoising'] or not proof['spatialCloud']):
            raise ValueError('The street reference came from different camera or integration settings')
        if proof['geometrySHA256']!=receipt['hashes']['geometry.bin']:raise ValueError('Wind geometry differs')
        if expected_content is not None and proof['sourceContentSHA256']!=expected_content:
            raise ValueError('The two independent references describe different streets')
        expected_content=proof['sourceContentSHA256']
        images=proof['generatedImageHashes']
        if not {'Decoded production sky','Measured cloud attenuation'}<=set(images):
            raise ValueError('The registered sky or cloud input is missing')
        if expected_images is not None and images!=expected_images:
            raise ValueError('The independent seeds received different illumination maps')
        expected_images=images
        gray_proof=json.loads((d/'gray.json').read_text())
        if any(gray_proof.get(key)!=value for key,value in proof.items() if key!='seconds'):
            raise ValueError('Calibration card does not describe the reference street and sampling')
        if gray_proof['cardHeight']!=.55:raise ValueError('Wrong calibration target height')
        for setting in receipt['settings']:
            np.testing.assert_allclose(setting['camera'],proof['camera']['world'],rtol=0,atol=1e-9)
            if setting['surfaceTransfer']['sourceManifestSHA256']!=proof['sourceManifestSHA256']:raise ValueError('Street scene donors differ')
            if setting['surfaceTransfer']['channels'] and setting['surfaceTransfer']['size']!=a.atlas_size:
                raise ValueError('Expected the registered receiver resolution')
        exr=read_exr(d/'reference.exr');refs.append(layer_rgb(exr,'Combined')@luma)
        ids.append(exr['transport.Object Index.X']==1)
        gray=read_exr(d/'gray.exr')
        gid=gray['transport.Object Index.X']
        if gid.shape!=(16,32) or not np.all(gid==31000):
            raise ValueError('Gray crop occluded or resized: '+str((gid.shape,np.unique(gid))))
        grays.append(float((layer_rgb(gray,'Combined')@luma).mean()))
    target=np.mean(refs,axis=0)
    original=np.asarray(Image.open(a.masks/(light+'-bark.png')))>0
    modes=[settings["name"] for settings in receipt["settings"]]
    if not modes or set(modes)-{'mid','atlas','atlas-complete'}:raise ValueError('Unexpected wood material controls')
    geometry_mode='mid' if 'mid' in modes else modes[0]
    visible=(raw(native,geometry_mode+'-albedo')!=raw(native,geometry_mode+'-without-wood')).any(-1)&ids[0]&ids[1]
    clear_air=all(x.get('clearAirPair') for x in receipt['settings'])
    stages=['opaque','composite','resolved']
    if clear_air:stages.append('resolved-clear')
    for mode in modes:
        footprint='opaque-footprint-mean'
        scored=stages+[footprint] if (native/(mode+'-'+footprint+'.f32')).is_file() else stages
        if footprint in scored:
            settings=next(row for row in receipt['settings'] if row['name']==mode)
            points=settings.get('footprintPhases',[])
            if len(points)!=64 or len({p[0] for p in points})<8:
                raise ValueError('Incomplete registered native subpixel footprint')
        for stage in scored:
            observed=raw(native,mode+'-'+stage)@luma
            for region,rect in [('wood',original),('wood-upper',original&(np.arange(180)[:,None]<90)),
                                ('wood-lower',original&(np.arange(180)[:,None]>=90))]:
                for name,mask in [('frozen',rect),('visibleWood',rect&visible)]:
                    if not mask.any():raise ValueError('No measured pixels for '+light+' '+region)
                    illum=max(target[mask].mean(),.01*np.mean(grays))
                    diff=(observed-target)[mask]/illum
                    rows.append(dict(light=light,region=region,mask=name,view=mode,stage=stage,pixels=int(mask.sum()),
                        sameAtmosphere=stage!='resolved',
                        originalPixels=int(rect.sum()),streetWoodPixels=int((rect&visible).sum()),grayY=np.mean(grays),
                        refY=target[mask].mean(),nativeY=observed[mask].mean(),bias=diff.mean(),nmae=np.abs(diff).mean(),
                        graySeedRelative=abs(grays[0]-grays[1])/np.mean(grays),
                        seedBias=abs((refs[0]-refs[1])[mask].mean())/illum,
                        seedNMAE=abs(refs[0]-refs[1])[mask].mean()/illum))
a.output.parent.mkdir(parents=True,exist_ok=True)
with a.output.open('w',newline='') as f:
    out=csv.DictWriter(f,fieldnames=rows[0]);out.writeheader();out.writerows(rows)
for r in rows:
    if r['mask']=='visibleWood' and r['stage'] in ('resolved','resolved-clear') and r['region']=='wood':
        print(r['light'],r['view'],r['stage'],r['pixels'],round(100*r['bias'],2),round(100*r['nmae'],2))

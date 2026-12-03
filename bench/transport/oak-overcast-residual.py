"""Diagnose the locked overcast bark result using existing native/EXR pixels and transfer maps."""
import argparse
import gzip
import json
import os
from pathlib import Path

os.environ['OPENBLAS_NUM_THREADS'] = '1'
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from exr import layer_rgb, read_exr

def project(doc,d,chart):
 mesh=doc['meshes'][0];at=mesh['attributes']['position']
 p=np.memmap(d/'geometry.bin',dtype='<f4',mode='r',offset=at['offset'],shape=(at['length']//3,3))
 uv=np.fromfile(chart/'wood-uv.f32','<f4').reshape(-1,2)
 assert len(uv)==len(p)
 C=np.array(doc['camera']['projection']).reshape(4,4).T@np.linalg.inv(np.array(doc['camera']['world']).reshape(4,4).T)
 clip=p@C[:,:3].T+C[:,3]; uvpix=clip[:,:2]/clip[:,3,None]*[160,-90]+[160,90]
 image=np.zeros((180,320,2));depth=np.full((180,320),np.inf)
 for tri in np.arange(len(p)).reshape(-1,3):
    xy=uvpix[tri];w=clip[tri,3]
    if w.min()<=0:continue
    l,t=np.maximum([0,0],np.floor(xy.min(0))).astype(int);r,b=np.minimum([320,180],np.ceil(xy.max(0))).astype(int)
    if r<=l or b<=t:continue
    m=(xy[1:]-xy[0]).T
    if abs(np.linalg.det(m))<1e-10:continue
    yy,xx=np.mgrid[t:b,l:r];st=(np.stack([xx+.5,yy+.5],-1)-xy[0])@np.linalg.inv(m).T
    bary=np.concatenate([1-st.sum(-1,keepdims=True),st],-1);q=bary/w
    z=1/np.maximum(q.sum(-1),1e-12);old=depth[t:b,l:r];use=(bary.min(-1)>=0)&(z<old)
    old[use]=z[use];image[t:b,l:r][use]=(q[use]*z[use,None])@uv[tri]
 return image,depth

def main(root, mask_path, out):
    y = np.array([.2126,.7152,.0722])
    fixture = root/'registered/overcast'
    chart = root/'chart'
    uv, depth = project(json.loads((fixture/'scene.json').read_text()), fixture, chart)
    mask = np.asarray(Image.open(mask_path))>0
    assert np.isfinite(depth[mask]).all()
    upper = mask & (np.arange(180)[:,None] < 90)
    full = read_exr(root/'reference/overcast/full-16-17/reference.exr')
    refs = [read_exr(root/f'reference/overcast/wood-4096-{seed}/reference.exr') for seed in (17,83)]
    def ref_rgb(k):
        return np.mean([layer_rgb(x,k) for x in refs],axis=0)
    def ref_term(category):
        return np.mean([layer_rgb(x,category+' Color') * (layer_rgb(x,category+' Direct')+layer_rgb(x,category+' Indirect')) for x in refs],axis=0)
    reference = ref_rgb('Combined')
    ref_pigment = ref_rgb('albedo')
    diffuse = ref_term('Diffuse')
    glossy = ref_term('Glossy')
    denominator = (reference@y)[upper].mean()
    def native(k,mode='atlas-complete',variant='split'):
        raw = np.fromfile(root/f'array-pair/native-{variant}/overcast/{mode}-{k}.f32',dtype='<f4')
        return raw.reshape(180,320,4)[:,:,:3]
    opaque = native('opaque')
    albedo = native('albedo')
    specular = native('environment-specular')
    sky = native('sky')
    ambient = native('diffuse')
    def score(error,selected=upper):
        values=(error@y)[selected]/denominator
        return {'pixels':int(selected.sum()),'bias':float(values.mean()),'nmae':float(abs(values).mean())}
    def sample(image):
        size=image.shape[0]
        coords=np.stack([uv[:,:,1]*size-.5,uv[:,:,0]*size-.5])
        if image.ndim==2:
            return map_coordinates(image.astype('f4',copy=False),coords,order=1,mode='nearest')
        return np.stack([map_coordinates(image[:,:,k].astype('f4',copy=False),coords,order=1,mode='nearest') for k in range(3)],axis=-1)
    manifest=json.loads((root/'split/manifest.json').read_text())
    def unpack(channel):
        c=manifest['channels'][channel]
        b=gzip.decompress((root/'split'/c['file']).read_bytes())
        if channel=='solarEnergy':return np.frombuffer(b,'<f2').reshape(1024,1024)
        packed=np.frombuffer(b,'<u4').reshape(256,256)
        exponent=(packed>>27).astype('i4')-24
        return np.stack([((packed>>k)&511)*np.exp2(exponent) for k in (0,9,18)],axis=-1)+c['offset']
    low = {k:sample(unpack(k)) for k in ('sky','bounce','solar')}
    energy = sample(unpack('solarEnergy'))
    hue = low['solar'];hue_y=hue@y
    chromaticity=np.tile(manifest['zeroEnergyHue'],(*hue_y.shape,1))
    np.divide(hue,hue_y[:,:,None],out=chromaticity,where=hue_y[:,:,None]>0)
    low['solar']=chromaticity*energy[:,:,None]
    incident = sum(low.values())
    # Only the diffuse part is reconstructed from the chart. The measured
    # angle-dependent native specular terms remain in opaque for all density tests.
    base_diffuse = albedo*incident
    base_gloss = opaque-base_diffuse
    high = {k:sample(np.memmap(chart/f'wood-{k}.f16',dtype='<f2',mode='r',shape=(2048,2048,3))) for k in low}
    result = {'upperPixels':int(upper.sum()),'normalizerY':float(denominator),
        'referenceAOVClosure':score(reference-diffuse-glossy),
        'centered':score(opaque-reference),'resolved':score(native('resolved-clear')-reference),
        'measuredNativeClosure':score(opaque-native('direct')-ambient-specular),
        'checkPackedSkyDiffuse':score(albedo*low['sky']-sky),
        'checkPackedAmbientDiffuse':score(albedo*(low['sky']+low['bounce'])-ambient),
        'diffuseError':score(base_diffuse-diffuse),'inferredGlossError':score(base_gloss-glossy),
        'diffuseOnlyPigmentSubstitution':score(opaque+(ref_pigment-albedo)*incident-reference),
        'changeVisibleGlossToReference':score(base_diffuse+glossy-reference),
        'changeVisibleDiffuseToReference':score(base_gloss+diffuse-reference),
        'highResolutionDiffuseOnly':{},
        'shadeParameters':{'nativeMeanAlbedoY':float((albedo@y)[upper].mean()),'cyclesMeanAlbedoY':float((ref_pigment@y)[upper].mean()),'meanAbsoluteAlbedoY':float(abs((albedo-ref_pigment)@y)[upper].mean()),
                           'roughnessNativeMean':float(native('roughness')[:,:,0][upper].mean()),
                           'roughnessCyclesMean':float(np.mean([v['transport.roughness.X'][upper].mean() for v in refs]))}}
    for keys in [('sky',),('bounce',),('solar',),('sky','bounce'),('sky','bounce','solar')]:
        delta=sum(high[k]-low[k] for k in keys)*albedo
        result['highResolutionDiffuseOnly']['+'.join(keys)] = score(opaque+delta-reference)
    result['skyResolutionOnly']={}
    raw_sky=np.memmap(chart/'wood-sky.f16',mode='r',dtype='<f2',shape=(2048,2048,3))
    for size in (256,512,1024,2048):
        block=2048//size
        down=raw_sky.reshape(size,block,size,block,3).mean((1,3),dtype=np.float32)
        delta=albedo*(sample(down)-low['sky'])
        result['skyResolutionOnly'][str(size)]=score(opaque+delta-reference)
    true_wood=(full['transport.Object Index.X']==1)&(albedo!=native('without-wood')).any(2)
    assert np.all(true_wood[mask])
    dist=distance_transform_edt(np.pad(true_wood,6,mode='edge'))[6:-6,6:-6]
    result['edgeDistance']={}
    for name,group in [('within2',dist<=2),('above2to5',(dist>2)&(dist<=5)),('beyond5',dist>5)]:
        group &= upper
        result['edgeDistance'][name]={'centered':score(opaque-reference,group),'resolved':score(native('resolved-clear')-reference,group)}
    control_a=native('resolved-clear','mid','baseline')
    control_b=native('resolved-clear','mid')
    result['repeatedControl']=score(control_a-control_b)
    result['repeatedControl']['maxAbsoluteLinearY']=float(abs((control_a-control_b)@y)[upper].max())
    result['geometryNormal']={'note':'Cycles Normal is not an explicit material normal AOV. The native shading normal includes mapped bark relief.'}
    n=np.mean([np.stack([r['transport.Normal.'+k] for k in 'XYZ'],axis=-1) for r in refs],axis=0)
    # Blender X/-Y/Z forward axis -> Three X/Y/Z.
    n=n[:,:,[0,2,1]].copy();n[:,:,2]*=-1
    n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-8)
    shading=native('normals').astype('f8');shading/=np.maximum(np.linalg.norm(shading,axis=-1,keepdims=True),1e-8)
    angles=np.degrees(np.arccos(np.clip((shading*n).sum(2),-1,1)))[upper]
    result['geometryNormal']['angleQuartilesDegrees']=np.quantile(angles,[.25,.50,.75]).tolist()
    out.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')

if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for k in ('run','mask','output'):parser.add_argument(k,type=Path)
    args=parser.parse_args()
    main(args.run,args.mask,args.output)

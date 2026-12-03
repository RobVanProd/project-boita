"""Measure registered original and held oak silhouettes, preserving every vertex and sensor point."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('prior',type=Path)
p.add_argument('current',type=Path)
p.add_argument('output',type=Path)
p.add_argument('--mask',type=Path,default=Path('docs/media/oak-gate/registration/overcast-bark.png'))
args=p.parse_args()
prior,current=args.prior,args.current
args.output.mkdir(parents=True,exist_ok=True)
def load(f):return json.loads(f.read_text(encoding='utf-8-sig'))
def sha(f):
    with f.open('rb') as s:return hashlib.file_digest(s,'sha256').hexdigest()

pre=load(current/'preregistration.json')
moving=load(current/'moving-registration.json')
assert pre['geometry43']==moving['geometrySHA256']
masks=[];inputs=[];objects=[];scenes=[];geometry=[]
for root in [prior,current]:
    frozen=root/'frozen/overcast'
    registered=root/'registered/overcast'
    donor=load(root/'donor-receipt.json')
    scene=load(registered/'scene.json');scenes.append(scene)
    doc=load(root/'donors/overcast-posed/donors.json');objects.append(doc['objects'])
    def image(name):return np.fromfile(frozen/(name+'.f32'),'<f4').reshape(180,320,4)[:,:,:3]
    masks.append(np.any(image('authored-albedo')!=image('without-wood'),axis=-1))
    geometry.append((registered/'geometry.bin').read_bytes())
    assert donor['source']['commit']==pre['source'] and donor['field']['decodedSHA256']==pre['field']
    assert donor['worldTime']==scene['audit']['time'] and donor['wind']==scene['audit']['wind']
    inputs.append({'time':donor['worldTime'],'wind':donor['wind'],'objects':donor['objects'],'geometries':donor['geometries'],'materials':donor['materials'],'textures':donor['textures'],'exportBytes':donor['exportBytes'],'worldManifestSHA256':donor['sourceManifestSHA256'],'fullWorldSHA256':donor['contentSHA256'],'heroBytes':len(geometry[-1]),'heroSHA256':sha(registered/'geometry.bin'),'moduleSHA256':load(frozen/'data.json')['bundle'],'silhouetteSourceSHA256':{n:sha(frozen/(n+'.f32')) for n in ['authored-albedo','without-wood']}})
assert [i['heroSHA256'] for i in inputs]==[pre['geometry42'],pre['geometry43']]
assert len(geometry[0])==len(geometry[1])
allowed=np.zeros(len(geometry[0]),dtype=bool)
parts={}
for mesh in scenes[0]['meshes'][:2]:
    v=mesh['attributes']['position'];start=v['offset'];end=start+v['length']*4
    allowed[start:end]=True
    a,b=[np.frombuffer(x[start:end],'<f4').reshape(-1,3) for x in geometry]
    parts[mesh['name']]={'corners':len(a),'changedCorners':int(np.any(a!=b,axis=1).sum()),'maxMetres':float(np.linalg.norm(a-b,axis=1).max())}
ident=np.frombuffer(geometry[0],'u1')==np.frombuffer(geometry[1],'u1')
assert ident[~allowed].all()
old,new=masks
fixed=np.asarray(Image.open(args.mask))>0
tile=np.asarray(Image.open(current/'shutter-roi.png'))>0
z={}
for label,m in [('fixed',fixed),('shutter',tile),('full',np.ones_like(tile))]:
    z[label]={'sensorPixels':int(m.sum()),'priorWood':int((m&old).sum()),'currentWood':int((m&new).sum()),'entered':int((m&new&~old).sum()),'vacated':int((m&old&~new).sum()),'sameWood':int((m&old&new).sum())}
assert all(a['name']==b['name'] for a,b in zip(*objects))
report={'registration':pre,'inputs':inputs,'sameCamera':scenes[0]['camera']==scenes[1]['camera'],'sameLighting':scenes[0]['lighting']==scenes[1]['lighting'],'sameMaterialRecords':scenes[0]['materials']==scenes[1]['materials'],'unchangedNonpositionBytes':int((~allowed).sum()),'parts':parts,'objectsWithChangedWorldMatrix':sum(a['world']!=b['world'] for a,b in zip(*objects)),'coverage':z}
(args.output/'phase-inputs.json').write_text(json.dumps(report,indent=2)+'\n')
# The three panels use the same 32x32 source tile. Nearest-pixel magnification retains the measured edges.
x,y=np.where(tile)[1].min(),np.where(tile)[0].min()
a,b=old[y:y+32,x:x+32],new[y:y+32,x:x+32]
bg=[28,36,40];ink=[217,220,210]
def plane(mask):
    return np.where(mask[:,:,None],ink,bg).astype('u1')
oldview,newview,delta=plane(a),plane(b),plane(b&a)
delta[b&~a]=[255,181,75];delta[a&~b]=[65,202,229]
canvas=Image.new('RGB',(650,276),(19,25,28));draw=ImageDraw.Draw(canvas);font=ImageFont.load_default(size=15);title=ImageFont.load_default(size=19)
draw.text((12,9),'Station oak at a fixed wind shutter',font=title,fill='white')
for i,(cap,pixels) in enumerate([('42 s',oldview),('43 s',newview),('Coverage change',delta)]):
    xx=12+i*215;draw.text((xx,40),cap,font=font,fill=(222,228,223));canvas.paste(Image.fromarray(pixels).resize((192,192),Image.Resampling.NEAREST),(xx,60))
draw.text((12,255),f"32 x 32 sensor pixels. Amber gained wood ({z['shutter']['entered']}). Cyan lost wood ({z['shutter']['vacated']}).",font=font,fill=(217,220,210))
canvas.save(args.output/'phase-silhouette.png',optimize=True)

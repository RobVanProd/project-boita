from pathlib import Path
import argparse,hashlib,json,shutil
from urllib.parse import urlparse
p=argparse.ArgumentParser(description='Authenticate the held phase before creating a Cycles fixture.')
p.add_argument('--module-sha',help='SHA-256 of the frozen local study bundle');p.add_argument('run',type=Path);p.add_argument('old',type=Path);args=p.parse_args();r=args.run;old=args.old
load=lambda f:json.loads(f.read_text(encoding='utf-8-sig'))
def digest(f):
    with f.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
def require(cond,message):
    if not cond:raise ValueError(message)
pre=load(r/'preregistration.json');site={'moduleSHA256':args.module_sha} if args.module_sha else load(r/'site.json');don=load(r/'donor-receipt.json');hist=old/'registered/overcast';src=r/'frozen/overcast';dst=r/'registered/overcast'
target=load(src/'scene.json');base=load(hist/'scene.json');info=load(src/'data.json')
require(don['source']['commit']==pre['source'] and not don['source']['sourceDirty'] and don['source']['fieldSHA256']==pre['field'],'Release or field differs')
require(don['objects']==load(old/'donor-receipt.json')['objects'] and don['objects']>=749,'World census differs')
require(info['bundle']==site['moduleSHA256'] and {z['sha256'] for z in don['bundle']}=={site['moduleSHA256']},'Native bundle differs')
require(don['worldTime']==info['clock']==target['audit']['time']==pre['targetTime'],'Wind clocks differ')
require(don['wind']==target['audit']['wind']==info['wind']==pre['wind'] and don['weather']==target['lighting']['weather']==pre['weather'],'Wind or weather differs')
require(target['camera']==base['camera'] and info['backend']=='webgpu' and info['blades'] is None,'Lens, projection, backend or oak species differs')
for k in ['root','instance','triangles','bounds','selected']:
    require(target['audit'][k]==base['audit'][k],f'Registered {k} changed')
require(target['materials']==base['materials'] and target['meshes']==base['meshes'],'Material or topology differs')
def texture(t):return {**t,'source':urlparse(t.get('source','')).path}
require([texture(t) for t in target['textures']]==[texture(t) for t in base['textures']],'Texture sampler differs')
require(digest(src/'geometry.bin')==pre['geometry43'] and digest(hist/'geometry.bin')==pre['geometry42'],'Geometry did not match independently predicted phase')
files=['geometry.bin','data.json']
for t in target['textures']:
    f=t['filename'];require(digest(src/f)==digest(hist/f),'Texture bytes differ '+f);files.append(f)
# The sun/environment can be time-dependent. The physical renderer consumes the target's own weather and camera settings.
target['audit']['specimen']='released-station-oak'
dst.mkdir(exist_ok=True,parents=True)
for f in files:
    if (dst/f).exists():require(digest(dst/f)==digest(src/f),'Refusing to replace a saved fixture')
    else:shutil.copyfile(src/f,dst/f)
data=json.dumps(target,separators=(',',':')).encode()
require(not (dst/'scene.json').exists() or (dst/'scene.json').read_bytes()==data,'Refusing to replace an earlier registration')
(dst/'scene.json').write_bytes(data)
receipt={'source':pre['source'],'field':pre['field'],'module':info['bundle'],'donorSHA256':don['contentSHA256'],'geometrySHA256':pre['geometry43'],'time':info['clock'],'wind':info['wind'],'sameCamera':True,'sameMaterialInputs':True,'oldAndNewLightingIdentical':target['lighting']==base['lighting'],'fixture':{f:digest(dst/f) for f in files+['scene.json']}}
(r/'moving-registration.json').write_text(json.dumps(receipt,indent=2)+'\n')

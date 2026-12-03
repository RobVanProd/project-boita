"""Predict the ordinary oak wind pose from posed-instance inputs and validate the frozen 42 s export."""
import argparse,json
from pathlib import Path
import numpy as np
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('run',type=Path)
p.add_argument('weather',choices=['noon','overcast'])
p.add_argument('output',type=Path)
a=p.parse_args()
donor=a.run/'donors'/f'{a.weather}-posed'
fixture=a.run/'registered'/('back' if a.weather=='noon' else 'overcast')
doc=json.loads((donor/'donors.json').read_text()); f=json.loads((fixture/'scene.json').read_text())
out={'weather':a.weather,'time':42,'timeSamples':[42,42.25,42.5,43,44,46],'parts':{}}
for part_i,name in enumerate(('wood','leaves')):
    obj=next(x for x in doc['objects'] if x.get('stationPart')==name)
    mesh=doc['geometries'][obj['geometry']]
    def attr(k):
        info=mesh['attrs'][k];return np.fromfile(donor/info['file'],'<f4').reshape(-1,info['size'])
    ix=np.fromfile(donor/mesh['indices'],'<u4')
    mat=np.array(obj['world']).reshape(4,4).T@np.fromfile(donor/obj['instances'],'<f4').reshape(4,4).T
    xyz=(attr('position')@mat[:3,:3].T+mat[:3,3]).astype('f4').astype('f8')
    bend=attr('bend')[:,0].astype('f8');x,y,z=xyz.T
    along=-.92*x+.38*z;across=.38*x+.92*z
    def pose(t):
        gust=.36*np.sin(along*.16-t*.91)+.22*np.sin(along*.053+across*.073-t*.36)+.48
        d=(gust*bend*bend*.245+np.sin(along*1.35+y*.7-t*3.4)*bend*.026)*doc['wind']
        return (xyz+d[:,None]*np.array([-.92,0,.38])).astype('f4')[ix]
    frozen=f['meshes'][part_i]['attributes']['position']
    reference=np.fromfile(fixture/'geometry.bin','<f4',count=frozen['length'],offset=frozen['offset']).reshape(-1,3)
    original=pose(42);error=np.linalg.norm(reference-original,axis=1)
    assert error.max()<1e-5, (name,error.max())
    rows={}
    for t in out['timeSamples']:
        delta=np.linalg.norm(pose(t)-original,axis=1)
        rows[str(t)]={'medianMetres':float(np.median(delta)),'p95Metres':float(np.quantile(delta,.95)),'maxMetres':float(delta.max())}
    out['parts'][name]={'corners':len(original),'maxOriginalPositionErrorMetres':float(error.max()),'motion':rows}
a.output.write_text(json.dumps(out,indent=2)+'\n')

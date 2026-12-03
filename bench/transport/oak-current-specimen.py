"""Assemble a path-tracing fixture after registering native camera, source and wood coverage."""
import argparse
import hashlib
import json
from pathlib import Path
from shutil import copyfile

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('run',type=Path)
root = p.parse_args().run
registration = json.loads((root/'registration.json').read_text())
donor = json.loads((root/'donor-receipt.json').read_text())
assert donor['source']['sourceDirty'] is False
assert all(donor['station'][part]['name'] == 'Coastal live oak: '+part for part in ('wood','leaves'))
modules = {m['sha256'] for m in donor['bundle']}
for view, receipt in registration.items():
    source = root/'frozen'/view
    output = root/'registered'/view
    output.mkdir(parents=True,exist_ok=True)
    scene = json.loads((source/'scene.json').read_text(encoding='utf-8-sig'))
    data = json.loads((source/'data.json').read_text(encoding='utf-8-sig'))
    assert data['blades'] is None and data['bundle'] in modules
    assert scene['audit']['triangles'] == [31112,10720,2]
    assert scene['audit']['time'] == donor['worldTime'] and scene['lighting']['weather'] == donor['weather']
    assert any(t.get('source','').endswith('/station-oak/sprigs.png') for t in scene['textures'])
    assert receipt['matchesHistoricalCamera'] and receipt['matchesHistoricalLighting']
    assert receipt['totalFrozen'] == receipt['nativeWoodVisibleFrozen']
    for name,checked in receipt['files'].items():
        assert checked['sameAsHistorical']
        assert hashlib.sha256((source/name).read_bytes()).hexdigest() == checked['currentSHA256']
        if not (output/name).exists(): copyfile(source/name,output/name)
        assert hashlib.sha256((output/name).read_bytes()).hexdigest() == checked['currentSHA256']
    if not (output/'data.json').exists(): copyfile(source/'data.json',output/'data.json')
    assert (output/'data.json').read_bytes() == (source/'data.json').read_bytes()
    scene['audit']['specimen'] = 'released-station-oak'
    (output/'scene.json').write_text(json.dumps(scene,separators=(',',':')),encoding='utf-8')

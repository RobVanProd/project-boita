"""Compare first-use CPU and native pipeline work for the real station windshield and close sun map."""

import argparse
import gzip
import json
import math
from collections import Counter
from pathlib import Path
from statistics import median

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('control', type=Path)
parser.add_argument('candidate', type=Path)
parser.add_argument('output', type=Path)
parser.add_argument('--pace', nargs=2, type=Path, metavar=('CONTROL', 'CANDIDATE'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
result = {}
for name, path in [('control', args.control), ('candidate', args.candidate)]:
    payload = path.read_bytes()
    d = json.loads(payload)
    assert d['mode'] == 'trace' and d['variant'] == 'first-playable' and d['presentation'] == 'foreground'
    assert d['focused'] and not d['focusChanges'] and d['settings']['sourceDirty'] is False
    if name == 'control':
        recipe, witnesses, camera = d['recipe'], d['witnesses'], d['firstRenderedCamera']
    else:
        assert (recipe, witnesses, camera) == (d['recipe'], d['witnesses'], d['firstRenderedCamera'])
    frames, audit = d['frames'], d['audit']
    assert list(range(120)) == [f['frame'] for f in frames] == [f['frame'] for f in audit['cabinFrames']] == [f['frame'] for f in audit['rayFrames']]
    costs = []
    for f in frames:
        stages = Counter()
        for group, counters in f['counts'].items():
            stages[group.split('/')[0]] += counters['objectCpuMs'] + counters['stageCpuMs']
        costs.append(stages)
    active = [q['frame'] for q in audit['rayFrames'] if q['active'] > 0]
    cabin = next(c['frame'] for c in audit['cabinFrames'] if c['weight'] > 0)
    rays = audit['rayFrames']
    if name == 'control':
        active_control, cabin_control = active, cabin
    else:
        assert active == active_control and cabin == cabin_control
        for before, after in zip(result['control']['raySamples'], rays):
            assert before['active'] == after['active'] and before['frame'] == after['frame']
            if after['active']:
                assert before['placements'] == after['placements']
    pipeline_counts = Counter((item['frame'],item['pass']) for item in audit['pipelines'])
    def selected_stage(i):
        return {k: round(v, 3) for k,v in costs[i].items() if 'windshield' in k or k == 'cabin shadow'}
    result[name] = {
        'bundle': d['bundle'], 'source': d['settings']['commit'], 'readyMs': d['settings']['firstPlayableReadyAt'], 'settledDraw': d['settings']['settledDraw'],
        'openingActiveFrame': active[0], 'lastActiveFrame': active[-1], 'closeSunFirstFrame': cabin,
        'closeSunStart': audit['cabinFrames'][cabin],
        'raySamples': [{k:q[k] for k in ['frame','active','placements','geometryBytes','frameBytes','reservedFrameBytes','posedUploadBytes']} for q in rays],
        'activeMedianMs': {k:median(costs[i][k] for i in active) for k in costs[active[0]] if 'windshield' in k},
        'staticGeometryChecks': d.get('sceneryChecks', []),
        'criticalFrames': [{ 'index':i, 'cpuSubmitMs':frames[i]['submit'], 'callbackIntervalMs':frames[i]['interval'],
                         'stagesMs':selected_stage(i), 'pipelines':{p:n for (j,p),n in pipeline_counts.items() if j==i}}
                         for i in sorted(set([0,1,71,74,81,86,87,89,113,114,115,cabin,*active]))],
        'newPipelines': audit['pipelines'],
    }
    (args.output / (name+'-trace.json.gz')).write_bytes(gzip.compress(payload, mtime=0))
if args.pace:
    for name, path in zip(('control', 'candidate'), args.pace):
        payload = path.read_bytes()
        d = json.loads(payload)
        assert d['mode'] == 'pace' and d['presentation'] == 'foreground' and d['variant'] == 'first-playable'
        assert d['bundle'] == result[name]['bundle'] and d['recipe'] == recipe and d['settings']['sourceDirty'] is False
        assert d['focused'] and not d['focusChanges'] and len(d['witnesses']) == 480
        if name == 'control':
            paced_witnesses = d['witnesses']
        else:
            assert d['witnesses'] == paced_witnesses
        runs = []
        for index in range(4):
            rows = [r for r in d['frames'] if r['run'] == index and r['interval'] is not None]
            assert len(rows) == 119
            intervals = sorted(r['interval'] for r in rows)
            runs.append({'run':index, 'fps':1000*len(rows)/sum(intervals), 'p95Ms':intervals[math.ceil(.95*len(rows))-1],
                         'p99Ms':intervals[math.ceil(.99*len(rows))-1], 'maxMs':max(intervals)})
        result[name]['pace'] = {'readyMs':d['settings']['firstPlayableReadyAt'], 'settledDraw': d['settings']['settledDraw'],
                                'windshieldPreparation':d['settings'].get('windshieldPreparation'), 'traversals':runs}
        (args.output / (name+'-pace.json.gz')).write_bytes(gzip.compress(payload, mtime=0))
(args.output/'activation.json').write_text(json.dumps(result, indent=2)+'\n',encoding='utf8')

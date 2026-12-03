"""Select registered opaque hero materials, retaining the vehicle's optical and emissive paths."""
import hashlib
import json


def source_selection(manifest, expected_sha):
    raw=manifest.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expected_sha:raise ValueError("Posed donor manifest differs from world")
    donors=json.loads(raw)
    hero=[o for o in donors['objects'] if 158<=o['id']<=219]
    if len(hero)!=62 or (hero[0]['name'],hero[-1]['name'])!=('mesh_90','Driver forearm and hand'):
        raise ValueError("Unexpected registered hero object set")
    ids={i for o in hero for i in o['materials']}
    others={i for o in donors['objects'] if not 158<=o['id']<=219 for i in o['materials']}
    if ids!=set(range(76,110)) or ids&others:raise ValueError("Hero material shared outside vehicle")
    records=[donors['materials'][i] for i in sorted(ids)]
    transmitted={r['id'] for r in records if r['transparent'] or r['alphaTest'] or r['opacity']!=1 or r['maps']['alphaMap'] is not None}
    if transmitted!={86,90,102}:raise ValueError("Registered optical coverage changed")
    return {r['id']+1:r for r in records if r['id'] not in transmitted}


def absorb_hero(bpy, scene, manifest, expected_sha):
    selection=source_selection(manifest,expected_sha)
    # Fixture materials and captured donors can share pass indices. Match the
    # original names and require every expected material slot to resolve.
    seen=set()
    changed=[]
    for mat in {m for obj in scene.objects if obj.type=='MESH' for m in obj.data.materials if m}:
        record=selection.get(mat.pass_index)
        if record is None or not (mat.name==record['name'] or mat.name.startswith(record['name']+'.')):continue
        if not mat.use_nodes:raise ValueError('Opaque material missing shader '+mat.name)
        tree=mat.node_tree
        surfaces=[n for n in tree.nodes if n.type=='OUTPUT_MATERIAL' and n.is_active_output]
        bs=[n for n in tree.nodes if n.type=='BSDF_PRINCIPLED']
        if len(surfaces)!=1 or len(bs)!=1:raise ValueError('Unexpected opaque shader '+mat.name)
        if bs[0].inputs['Alpha'].is_linked or abs(bs[0].inputs['Alpha'].default_value-1)>1e-6:
            raise ValueError('Would accidentally change opacity '+mat.name)
        emission=tree.nodes.new('ShaderNodeEmission')
        for source,dst in [('Emission Color','Color'),('Emission Strength','Strength')]:
            old,new=bs[0].inputs[source],emission.inputs[dst]
            if old.is_linked:tree.links.new(old.links[0].from_socket,new)
            else:new.default_value=old.default_value
        # A black opaque emission closure absorbs incident light. Authored
        # dashboard and lamp radiance are emitted at their original strength.
        tree.links.new(emission.outputs[0],surfaces[0].inputs['Surface'])
        changed.append(dict(name=mat.name,slot=mat.pass_index,emissive=record['emissive'],intensity=record['emissiveIntensity']))
        seen.add(mat.pass_index)
    if seen!=set(selection):raise ValueError('Missing hero opaque slots '+str(sorted(set(selection)-seen)))
    return sorted(changed,key=lambda m:(m['slot'],m['name']))

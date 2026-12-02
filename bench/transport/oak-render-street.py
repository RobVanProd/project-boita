"""Execute the registered camera, gray, and paired independent street references in an initialized Cycles world."""
import hashlib,json,time
from pathlib import Path
import bpy,numpy as np
from mathutils import Matrix
scene=bpy.context.scene
camera=scene.camera
light=spec['lighting']
A=np.array([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1]])
oak_parts={'Coastal live oak: wood','Coastal live oak: leaves'}
scene.render.threads_mode='FIXED';scene.render.threads=args.threads
scene.cycles.samples=args.samples
# The street is frozen for a reference. Compact static acceleration retains
# exact intersections and avoids storing the update capacity of a dynamic BVH.
scene.cycles.debug_bvh_type='STATIC_BVH'
scene.cycles.debug_use_compact_bvh=True
scene.render.use_persistent_data=False
# Keep every donor and its real shadow, but use distinct object IDs for the
# two primary oak surfaces. Other materials may independently reuse ID 1.
if any(o.pass_index in (1,2) for o in scene.objects if o.type=="MESH" and o.name not in oak_parts):
    raise ValueError("Opaque street object collides with the station tree IDs")
for view in args.oak_street_views:
    record=json.loads((view/'scene.json').read_text(encoding='utf-8-sig'))
    if record['lighting']!=spec['lighting'] or (view/'geometry.bin').read_bytes()!=(args.fixture/'geometry.bin').read_bytes():
        raise ValueError('Street cameras must describe one identical time, geometry and light')
    if record['camera']['fov']!=spec['camera']['fov'] or record['camera']['projection']!=spec['camera']['projection']:
        raise ValueError("Registered camera projection differs")
    camera.matrix_world=Matrix((A@np.asarray(record['camera']['world']).reshape(4,4).T).tolist())
    stop=None;aperture=None
    if args.oak_street_mask:
        from cycles_camera_aperture import camera_mask_stop
        stop,aperture=camera_mask_stop(view.name,args.oak_street_mask,record["camera"])
    prefix="wood" if stop else "full"
    provenance={
        'sourceManifestSHA256':proof['sourceManifestSHA256'],'sourceContentSHA256':proof['contentSHA256'],
        'geometrySHA256':hashlib.sha256((view/'geometry.bin').read_bytes()).hexdigest(),
        'view':view.name,'camera':record['camera'],'samples':args.samples,'bounces':args.bounces,
        'blender':bpy.app.version_string,'worldTime':spec['audit']['time'],'weather':light['weather'],
        'spatialCloud':args.cloud_spatial,'denoising':scene.cycles.use_denoising,
        'generatedImageHashes':restored_images,
    }
    if aperture:provenance["sampleAperture"]=aperture
    for seed in args.oak_street_seeds:
        target=args.output/view.name/f'{prefix}-{args.samples}-{seed}'
        target.mkdir(parents=True,exist_ok=True)
        prior=target/'render.json'
        if (target/'reference.exr').is_file() and prior.is_file():
            receipt=json.loads(prior.read_text())
            if any(receipt.get(k)!=v for k,v in {**provenance,'seed':seed}.items()):
                raise ValueError('Previous street render provenance differs')
            print('Retained previous validated street reference',view.name,seed,flush=True)
            continue
        scene.cycles.seed=seed
        scene.render.filepath=str((target/'reference.exr').resolve())
        started=time.monotonic()
        bpy.ops.render.render(write_still=True)
        (target/'render.json').write_text(json.dumps({**provenance,'seed':seed,
            'seconds':time.monotonic()-started},indent=2)+'\n')
        print("Completed street reference",view.name,seed,flush=True)
    if stop:
        mesh=stop.data;black=mesh.materials[0]
        bpy.data.objects.remove(stop,do_unlink=True);bpy.data.meshes.remove(mesh);bpy.data.materials.remove(black)
    # Predeclared 18% virtual card in the lower-left calibration rectangle.
    # Only primary rays see the card; the streetscape still blocks and returns
    # all lighting. The beauty references above never include the card.
    matrix=np.asarray(record['camera']['world']).reshape(4,4).T
    origin=matrix[:3,3];inverse=np.linalg.inv(np.asarray(record['camera']['projection']).reshape(4,4).T)
    corners=[]
    for px,py in ((12,139),(52,139),(52,163),(12,163)):
        ray=matrix[:3,:3]@(inverse@np.array([px/160-1,1-py/90,-1,1]))[:3]
        if ray[1]>=0:raise ValueError("Gray comparison pixel does not intersect the horizontal target")
        corners.append(origin+ray*(-.55/ray[1]))
    positions=np.asarray(corners)@A[:3,:3].T
    face=(0,1,2,3) if np.cross(positions[1]-positions[0],positions[2]-positions[0])[2]>0 else (3,2,1,0)
    plane=bpy.data.meshes.new('Street calibration card')
    plane.from_pydata(positions.tolist(),[],[face]);plane.update()
    card=bpy.data.objects.new(plane.name,plane);scene.collection.objects.link(card);card.pass_index=31000
    card.visible_diffuse=card.visible_glossy=card.visible_transmission=card.visible_volume_scatter=card.visible_shadow=False
    pigment=bpy.data.materials.new('Street 18 percent');pigment.use_nodes=True;plane.materials.append(pigment)
    pigment.node_tree.nodes.clear();closure=pigment.node_tree.nodes.new('ShaderNodeBsdfDiffuse')
    closure.inputs['Color'].default_value=(.18,.18,.18,1)
    pigment.node_tree.links.new(closure.outputs[0],pigment.node_tree.nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
    scene.render.use_border=True;scene.render.use_crop_to_border=True
    scene.render.border_min_x=16/320;scene.render.border_max_x=48/320
    scene.render.border_min_y=1-159/180;scene.render.border_max_y=1-143/180
    for seed in args.oak_street_seeds:
        target=args.output/view.name/f'{prefix}-{args.samples}-{seed}'
        gray_stamp={**provenance,'seed':seed,'cardOrigin':origin.tolist(),'cardHeight':.55}
        if (target/'gray.exr').is_file() and (target/'gray.json').is_file():
            gray_receipt=json.loads((target/'gray.json').read_text())
            if gray_receipt!=gray_stamp:
                raise ValueError('Existing street gray calibration differs')
            continue
        scene.cycles.seed=seed
        scene.render.filepath=str((target/'gray.exr').resolve())
        bpy.ops.render.render(write_still=True)
        (target/'gray.json').write_text(json.dumps(gray_stamp,indent=2)+'\n')
    scene.render.use_border=False;scene.render.use_crop_to_border=False
    bpy.data.objects.remove(card,do_unlink=True);bpy.data.meshes.remove(plane);bpy.data.materials.remove(pigment)

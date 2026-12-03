"""CPU Cycles unit-diffuse receiver control and registered noon street bake. Use via Blender -b -P."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from cycles_reference_images import lighting_source, restore_generated

sys.path.insert(0,str(Path(__file__).resolve().parent))
from analytic_controls import MODES,setup as physical_fixture

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("mode",choices=["analytic","street",*MODES])
p.add_argument("out",type=Path)
p.add_argument("--world",type=Path)
p.add_argument("--registration",type=Path)
p.add_argument("--public",type=Path,default=Path("public"))
p.add_argument("--absorb-opaque-hero",type=Path,metavar="POSED_DONOR_MANIFEST")
p.add_argument("--device",choices=["CPU","HIP"],default="CPU")
p.add_argument("--compact-bvh",action="store_true",help="Use the compact Cycles acceleration structure without changing scene data.")
p.add_argument("--mesh-share-plan",type=Path,help="Reconstruct registered posed meshes using a compatible native Blender mesh copy before rendering.")
p.add_argument("--samples",type=int,default=1024)
p.add_argument("--seeds",type=int,nargs="+",default=[17])
p.add_argument("--threads",type=int,default=2)
p.add_argument("--offset-mm",type=float,default=.35)
p.add_argument("--components",nargs="+",choices=["sky","bounce","bounce-with-sun","solar-direct","leaf-transmission-off","emitters-direct","emitters-indirect"],default=["sky"])
a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
a.out.mkdir(parents=True,exist_ok=True)
if a.absorb_opaque_hero and (a.mode!="street" or set(a.components)-{"bounce","bounce-with-sun","sky","emitters-direct","emitters-indirect"}):
    raise ValueError("Use the registered street with direct-sky or bounced controls")

axis=np.asarray([[1,0,0],[0,0,-1],[0,1,0]])


def attach(tree,node_input,value):
    if isinstance(value,bpy.types.NodeSocket):
        tree.links.new(value,node_input)
    else:
        node_input.default_value=value


def math_node(tree,operation,left,right=None):
    n=tree.nodes.new("ShaderNodeMath")
    n.operation=operation
    attach(tree,n.inputs[0],left)
    if right is not None:attach(tree,n.inputs[1],right)
    return n.outputs[0]


def clear_sheet(mat):
    t=mat.node_tree;t.nodes.clear()
    geo=t.nodes.new("ShaderNodeNewGeometry")
    dot=t.nodes.new("ShaderNodeVectorMath");dot.operation="DOT_PRODUCT"
    t.links.new(geo.outputs["Normal"],dot.inputs[0])
    t.links.new(geo.outputs["Incoming"],dot.inputs[1])
    c=math_node(t,"MINIMUM",math_node(t,"ABSOLUTE",dot.outputs["Value"]),1.)
    c2=math_node(t,"MULTIPLY",c,c)
    cos_t=math_node(t,"SQRT",math_node(t,"SUBTRACT",1,math_node(t,"DIVIDE",math_node(t,"SUBTRACT",1,c2),2.25)))
    def polarization(x,y):
        ratio=math_node(t,"DIVIDE",math_node(t,"SUBTRACT",x,y),math_node(t,"ADD",x,y))
        r=math_node(t,"MULTIPLY",ratio,ratio)
        return math_node(t,"DIVIDE",r,math_node(t,"ADD",1,r))
    weight=math_node(t,"ADD",polarization(c,math_node(t,"MULTIPLY",cos_t,1.5)),
                     polarization(cos_t,math_node(t,"MULTIPLY",c,1.5)))
    through=t.nodes.new("ShaderNodeBsdfTransparent")
    mirror=t.nodes.new("ShaderNodeBsdfGlossy")
    mirror.inputs["Roughness"].default_value=0
    mirror.inputs["Color"].default_value=(1,1,1,1)
    mix=t.nodes.new("ShaderNodeMixShader")
    t.links.new(weight,mix.inputs[0]);t.links.new(through.outputs[0],mix.inputs[1]);t.links.new(mirror.outputs[0],mix.inputs[2])
    t.links.new(mix.outputs[0],t.nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])


def target(rows):
    mesh=bpy.data.meshes.new("Skin receiver coordinates")
    verts=[];faces=[];normals=[]
    for r in rows:
        center=np.asarray(r["point"],float)
        geometric=np.asarray(r["geometric"],float);geometric/=np.linalg.norm(geometric)
        normal=np.asarray(r["normal"],float);normal/=np.linalg.norm(normal)
        if np.dot(geometric,normal)<=0:raise ValueError("Shading normal faces into surface")
        u=np.cross(geometric,[1,0,0] if abs(geometric[0])<.8 else [0,1,0]);u/=np.linalg.norm(u)
        v=np.cross(geometric,u)
        i=len(verts)
        for phi in (0,2*np.pi/3,4*np.pi/3):
            verts.append((center+a.offset_mm/1000*geometric+.00007*(np.cos(phi)*u+np.sin(phi)*v)).tolist())
            normals.append(normal.tolist())
        faces.append((i,i+1,i+2))
    mesh.from_pydata(verts,[],faces);mesh.update()
    for poly in mesh.polygons:poly.use_smooth=True
    mesh.normals_split_custom_set_from_vertices(normals)
    material=bpy.data.materials.new("Unit diffuse sampler")
    material.use_nodes=True
    t=material.node_tree;t.nodes.clear()
    diffuse=t.nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value=(1,1,1,1)
    t.links.new(diffuse.outputs[0],t.nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    mesh.materials.append(material)
    obj=bpy.data.objects.new(mesh.name,mesh);bpy.context.scene.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT");obj.select_set(True);bpy.context.view_layer.objects.active=obj
    color=mesh.color_attributes.new(name="Unit receiver",type="FLOAT_COLOR",domain="CORNER")
    mesh.color_attributes.active_color=color
    return color


source={}
if a.mode=="analytic":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    world=bpy.data.worlds.new("Uniform red analytic sky");world.use_nodes=True;scene.world=world
    t=world.node_tree;t.nodes.clear()
    bg=t.nodes.new("ShaderNodeBackground");bg.inputs["Color"].default_value=(.30,0,0,1)
    t.links.new(bg.outputs[0],t.nodes.new("ShaderNodeOutputWorld").inputs["Surface"])
    sun=bpy.data.lights.new("Green solar irradiance of pi","SUN");sun.color=(0,1,0);sun.energy=np.pi;sun.angle=0
    lamp=bpy.data.objects.new(sun.name,sun);scene.collection.objects.link(lamp)
    # Unoccluded unit Lambertian radiance for constant L and direct normal irradiance pi.
    rows=[dict(id=str(i),point=[2*i,0,0],normal=n,geometric=n,expected=[.30,max(n[2],0),0])
          for i,n in enumerate([[0,0,1],[1,0,0],[0,0,-1],[np.sqrt(.75),0,.5]])]
    # For the tilted normal, the geometric hemisphere clips the cosine lobe.
    # Its remaining projected solid angle is pi*(1+dot(Ns,Ng))/2.
    rows.append(dict(id="tilted-shading-normal",point=[8,0,0],normal=[np.sqrt(.75),0,.5],
                     geometric=[0,0,1],expected=[.225,.5,0]))
    filters={"DIRECT"}
elif a.mode in MODES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    rows,component=physical_fixture(a.mode,clear_sheet)
    if a.components!=[component]:raise ValueError("Wrong baking component for "+a.mode)
    source["expected"]=rows[0]["expected"]
else:
    j=json.loads(a.registration.read_text());cache=json.loads((a.world/"world.json").read_text())
    if cache["proof"]["sourceTime"]!=42 or cache["proof"]["wind"]!=j["weather"]["noon"]["wind"] or cache["proof"]["weather"]!="noon":
        raise ValueError("Different street lighting phase")
    if cache["proof"]["provenance"]["fieldSHA256"]!=j["decodedFieldSHA256"]:raise ValueError("Different lighting field")
    worldfile=a.world/"world.blend"
    with worldfile.open("rb") as f:blendsha=hashlib.file_digest(f,"sha256").hexdigest()
    if blendsha!=cache["blendSHA256"]:raise ValueError("Cached world fingerprint mismatch")
    if a.compact_bvh:
        # No interactive edits are saved. Avoid retaining an undo snapshot of the
        # imported street while setting up the small receiver chart.
        bpy.context.preferences.edit.use_global_undo=False
    bpy.ops.wm.open_mainfile(filepath=str(worldfile.resolve()),load_ui=False,use_scripts=False)
    if a.mesh_share_plan:
        sys.path.insert(0,str(Path(__file__).resolve().parent))
        from shared_meshes import install
        mesh_share_receipt=install(bpy,bpy.context.scene,a.mesh_share_plan,blendsha)
    missing=[im.name for im in bpy.data.images if im.source=="FILE" and im.filepath and not im.packed_file and not Path(bpy.path.abspath(im.filepath)).is_file()]
    if missing:raise ValueError("Missing donor textures "+str(missing[:5]))
    restored=restore_generated(a.world,lighting_source(Path(cache["fixture"]),a.public))
    scene=bpy.context.scene
    rows=[]
    for v in [v for v in j["views"] if v["time"]==42]:
        for w in v["receivers"]:
            rows.append(dict(id=v["id"]+"/"+str(w["index"]),region=w["region"],point=(axis@w["world"]).tolist(),
                normal=(axis@w["traceNormal"]).tolist(),geometric=(axis@w["geometricNormal"]).tolist()))
    names=["BodyWindshield","BodyWindowsRearSides","BodyRearwindow","BodyDoorRWindow","BodyDoorLWindow"]
    expected_ids=[87,91,91,91,91]
    mats=set()
    for name,idx in zip(names,expected_ids):
        obj=scene.objects.get(name)
        if obj is None or len(obj.data.materials)!=1:raise ValueError("Lost original pane "+name)
        m=obj.data.materials[0]
        if m.pass_index!=idx or not m.name.startswith("carconcept-Glass"):raise ValueError("Unregistered optical material "+m.name)
        mats.add(m)
    for m in mats:clear_sheet(m)
    source=dict(worldSHA256=blendsha,textureHashes=restored,glassMaterials=sorted(m.name for m in mats),glassObjects=names,
        donorSHA256=cache["proof"]["contentSHA256"],registeredPhase=42)
    if a.mesh_share_plan:source["meshSharing"]=mesh_share_receipt
    if a.absorb_opaque_hero:
        sys.path.insert(0,str(Path(__file__).resolve().parent))
        from bounce_control import absorb_hero
        source["opaqueHeroAbsorbers"]=absorb_hero(bpy,scene,a.absorb_opaque_hero,cache["proof"]["sourceManifestSHA256"])
    sun=bpy.data.lights["Measured directional sun"]
    original_sun=sun.energy
    bg=scene.world.node_tree.nodes["Background"]
    strength=bg.inputs["Strength"]
    original_strength=strength.default_value
    original_link=strength.links[0].from_socket if strength.is_linked else None
    if a.mode=="street":
        source["sceneLights"]=[dict(name=o.name,kind=o.data.type,energy=o.data.energy) for o in scene.objects if o.type=="LIGHT"]

    if "leaf-transmission-off" in a.components and a.components[-1]!="leaf-transmission-off":
        raise ValueError("Run the leaf control last, after its intact comparison.")

def configure(component):
    if a.mode=="analytic":return {"DIRECT"}
    if a.mode in MODES:return {"INDIRECT"} if component=="bounce" else {"DIRECT"}
    sun.energy=0 if component in ("sky","bounce","leaf-transmission-off","emitters-direct","emitters-indirect") else original_sun
    for link in list(strength.links):scene.world.node_tree.links.remove(link)
    strength.default_value=original_strength
    if component in ("solar-direct","emitters-direct","emitters-indirect"):
        strength.default_value=0
    elif original_link is not None:
        scene.world.node_tree.links.new(original_link,strength)
    source["worldEnabled"]=component not in ("solar-direct","emitters-direct","emitters-indirect")
    source["sunEnergy"]=float(sun.energy)

    if component=="leaf-transmission-off":
        changed=[]
        for m in bpy.data.materials:
            if not m.use_nodes:continue
            for node in m.node_tree.nodes:
                if node.type!="BSDF_TRANSLUCENT":continue
                socket=node.inputs["Color"]
                for link in list(socket.links):m.node_tree.links.remove(link)
                socket.default_value=(0,0,0,1);changed.append(m.name)
        if not changed:raise ValueError("Could not locate diffuse leaf transmission")
        source["mutedLeafClosures"]=changed
    return {"DIRECT"} if component in ("solar-direct","sky","emitters-direct") else {"INDIRECT"}

scene.render.engine="CYCLES";scene.cycles.device="CPU"
if a.device=="HIP":
    preferences=bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type="HIP"
    available=preferences.get_devices_for_type("HIP")
    matches=[d for d in available if d.type=="HIP" and "RX 7800 XT" in d.name]
    if len(matches)!=1:raise ValueError("Expected the registered dedicated 7800 XT HIP device")
    for d in preferences.devices:d.use=(d.id==matches[0].id)
    if [d.id for d in preferences.devices if d.use]!=[matches[0].id]:
        raise ValueError("Unexpected CPU/GPU hybrid settings")
    scene.cycles.device="GPU"
    source["selectedHIP"]=dict(name=matches[0].name,id=matches[0].id)
source["cyclesRequest"]=a.device

if a.compact_bvh:
    scene.cycles.debug_bvh_type="STATIC_BVH"
    scene.cycles.debug_use_compact_bvh=True
    scene.cycles.debug_use_spatial_splits=False
    scene.cycles.debug_bvh_time_steps=0
source["compactBVH"]=bool(scene.cycles.debug_use_compact_bvh)

scene.render.threads_mode="FIXED";scene.render.threads=a.threads
scene.cycles.samples=a.samples
scene.cycles.max_bounces=8;scene.cycles.diffuse_bounces=8;scene.cycles.glossy_bounces=8;scene.cycles.transparent_max_bounces=96
scene.cycles.use_denoising=False;scene.cycles.use_adaptive_sampling=False
color=target(rows)
scene.render.bake.target="VERTEX_COLORS";scene.render.bake.use_clear=True
for component in a.components:
    filters=configure(component)
    for seed in a.seeds:
        scene.cycles.seed=seed
        bpy.ops.object.bake(type="DIFFUSE",pass_filter=filters,target="VERTEX_COLORS")
        data=np.empty(4*len(color.data),"f4");color.data.foreach_get("color",data)
        rgb=data.reshape(len(rows),3,4)[:,:,:3].mean(axis=1)
        if not np.isfinite(rgb).all() or np.any(rgb<0):raise ValueError("Invalid diffuse bake")
        for r,e in zip(rows,rgb):r["rgb"]=e.tolist()
        if a.mode=="analytic" and np.max(np.abs(rgb-np.asarray([r["expected"] for r in rows])))>.003:
            raise ValueError("Analytic diffuse receiver calibration exceeded 0.003 scene-linear units.")
        if a.mode in MODES:
            err=np.max(abs(rgb-np.asarray([r["expected"] for r in rows])))
            if err>.006:raise ValueError(f"{a.mode} exceeds the registered 0.006 channel tolerance: {rgb.tolist()}, expected {rows[0]['expected']}")
        proof=dict(mode=a.mode,component=component,blender=bpy.app.version_string,source=source,
                   samples=a.samples,seed=seed,bounces=8,offsetMillimetres=a.offset_mm,rows=rows)
        prefix="absorbing-hero-" if a.absorb_opaque_hero else ""
        out=a.out/f"{prefix}{a.mode}-{component}-{a.samples}-{seed}.json"
        out.write_text(json.dumps(proof,indent=2)+"\n",encoding="utf8")
        print("Recorded",out,flush=True)

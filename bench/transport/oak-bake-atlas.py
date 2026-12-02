"""Bake UV-independent surface irradiance onto an additional wood UV chart.
Executed inside the already imported, illuminated Cycles fixture."""
# An irradiance bake reads material closures and visibility. The registered
# photographic comparison's many camera AOVs have no consumer in a UV bake.
for prop in layer.bl_rna.properties:
    if prop.identifier.startswith("use_pass_") and prop.identifier!="use_pass_combined" and prop.type=="BOOLEAN" and not prop.is_readonly:
        setattr(layer,prop.identifier,False)
receiver = bpy.data.objects["Coastal live oak: wood"]
original = receiver.data
# The original bark UV corners and loop order identify the same botanical
# surface across wind poses. Preserve one chart for interpolation across weather.
import hashlib
primary_uv=np.empty(len(original.loops)*2,dtype=np.float32)
original.uv_layers["UV"].data.foreach_get("uv",primary_uv)
topology=hashlib.sha256(primary_uv.astype("<f4").tobytes()).hexdigest()
dilation=3
if args.oak_chart_from:
    chart=json.loads((args.oak_chart_from/"lightmap.json").read_text())
    scale=args.oak_lightmap//chart["size"]
    if chart.get("botanicalUvSHA256")!=topology or scale<1 or scale*chart["size"]!=args.oak_lightmap:
        raise ValueError("Surface chart belongs to a different wood scaffold or resolution")
    dilation=chart.get("dilationPixels",3)*scale
    uv=np.fromfile(args.oak_chart_from/"wood-uv.f32",dtype="<f4")
    if uv.size!=primary_uv.size or not np.isfinite(uv).all():
        raise ValueError("Invalid shared UV chart")
else:
    pos = np.empty(len(original.vertices)*3,np.float32)
    original.vertices.foreach_get("co",pos)
    points, indices = np.unique(pos.reshape(-1,3),axis=0,return_inverse=True)
    tmp_mesh = bpy.data.meshes.new("Oak chart construction")
    tmp_mesh.from_pydata(points.tolist(),[],indices.reshape(-1,3).tolist())
    tmp_mesh.update()
    if len(tmp_mesh.loops) != len(original.loops):
        raise ValueError("Chart construction discarded original corners")
    tmp = bpy.data.objects.new("Oak chart construction",tmp_mesh)
    bpy.context.scene.collection.objects.link(tmp)
    bpy.ops.object.select_all(action="DESELECT")
    tmp.select_set(True)
    bpy.context.view_layer.objects.active=tmp
    tmp_mesh.uv_layers.new(name="Receiver")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(65),island_margin=0.0,scale_to_bounds=True)
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=1.5/args.oak_lightmap)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv=np.empty(len(tmp_mesh.loops)*2,dtype=np.float32)
    tmp_mesh.uv_layers.active.data.foreach_get("uv",uv)
    if not np.isfinite(uv).all() or uv.min() < -.0001 or uv.max()>1.0001:
        raise ValueError("Invalid lightmap chart")
    bpy.data.objects.remove(tmp,do_unlink=True)
    bpy.data.meshes.remove(tmp_mesh)
uv.astype("<f4").tofile(args.output/"wood-uv.f32")
layer=original.uv_layers.new(name="Receiver")
layer.data.foreach_set("uv",uv)
original.uv_layers["UV"].active_render=True
bpy.ops.object.select_all(action="DESELECT")
receiver.select_set(True)
bpy.context.view_layer.objects.active=receiver
size=args.oak_lightmap
target=bpy.data.images.new("Camera-independent diffuse transfer",width=size,height=size,alpha=True,float_buffer=True)
target.colorspace_settings.name="Non-Color"
for mat in receiver.data.materials:
    tex=mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image=target
    mat.node_tree.nodes.active=tex
scene.render.bake.target="IMAGE_TEXTURES"
original_sun=sun.energy
for name,mode,energy in [("sky","DIRECT",0),("bounce","INDIRECT",original_sun),("solar","DIRECT",original_sun)]:
    sun.energy=energy
    if name=="solar":
        # The static receiver control samples true cutout occlusion, including
        # those shadow frequencies smaller than the ordinary cascade texel.
        tree.links.remove(bg.inputs["Strength"].links[0])
        bg.inputs["Strength"].default_value=0
    bpy.ops.object.bake(type="DIFFUSE",pass_filter={mode},target="IMAGE_TEXTURES",uv_layer="Receiver",
                        margin=dilation,margin_type="EXTEND",use_clear=True)
    pix=np.empty(size*size*4,np.float32);target.pixels.foreach_get(pix)
    rgb=pix.reshape(size,size,4)[:,:,:3]
    if not np.isfinite(rgb).all() or rgb.mean()<=0:
        raise ValueError("Invalid "+name+" atlas")
    rgb.astype("<f2").tofile(args.output/("wood-"+name+".f16"))
(args.output/"lightmap.json").write_text(json.dumps({"size":size,"dilationPixels":dilation,"loops":len(original.loops),"samples":args.samples,
    "botanicalUvSHA256":topology,"uvSHA256":hashlib.sha256(uv.astype("<f4").tobytes()).hexdigest(),
    "worldDonors":({k:v for k,v in json.loads((args.output/"world-donors.json").read_text()).items()
        if k in ("contentSHA256","sourceManifestSHA256","sourceBundle","provenance","existingOak")} if args.oak_street else None),
    "seed":args.seed,"weather":spec["lighting"]["weather"],"targets":["diffuse-direct without sun","diffuse-indirect with sun","diffuse-direct without world"],
    "vertexColorExcludedByBakePass":True},indent=2)+"\n",encoding="utf8")

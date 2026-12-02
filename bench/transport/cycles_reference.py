"""Render exported BIOTA runtime geometry with Blender Cycles. Run via blender -b -P ... -- --help."""

import argparse, hashlib, json, math, sys, time
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0,str(Path(__file__).resolve().parent))
from cycles_reference_images import generated_hashes, lighting_source, restore_generated, save_generated

parser = argparse.ArgumentParser()
parser.add_argument("fixture", type=Path)
parser.add_argument("--samples", type=int, default=128)
parser.add_argument("--oak-chart-from",type=Path,help="Use an existing surface-chart directory for the same indexed scaffold across weather and wind poses")
parser.add_argument("--oak-lightmap", type=int, default=0, help="Bake camera-independent wood sky and bounce maps at this square resolution")
parser.add_argument("--cutout-aov", action="store_true", help="Prevent transparent texels from contributing to additive material AOVs")
parser.add_argument("--oak-transfer", action="store_true", help="Measure diffuse sky and bounced incident radiance at every wood corner, independent of camera")
parser.add_argument("--foliage-coverage", action="store_true", help="Unit-emitting alpha-tested foliage and black opaque surfaces against a black world")
parser.add_argument(
    "--crop-pixels",
    type=int,
    nargs=4,
    help="Top-down pixel box, exclusive right and bottom, maintaining full original sensor and raster.",
)
parser.add_argument("--seed", type=int, default=17)
parser.add_argument("--threads", type=int, default=8)
parser.add_argument("--output", type=Path, required=True)
parser.add_argument("--public", type=Path, default=Path("public"))
parser.add_argument("--bounces", type=int, default=8)
parser.add_argument(
    "--surround",
    type=Path,
    help="Append an exported 8 m guard visible only to secondary rays, preserving the original primary mesh package.",
)
parser.add_argument(
    "--check-cloud",
    action="store_true",
    help="Separate analytic Lambert-card unit test of cloud projection and sun calibration, not the road fixture.",
)
parser.add_argument(
    "--cloud-spatial",
    action="store_true",
    help="Trace the exact exported solar shadow modulation through a camera-invisible cloud filter.",
)
parser.add_argument(
    "--sky-only-glossy",
    action="store_true",
    help="Secondary control: geometry invisible to glossy rays only; preserves primary camera intersections and solar shadows.",
)
parser.add_argument(
    "--visibility-samples",
    type=int,
    default=0,
    help="Extra cosine-weighted, 60-metre physical occlusion AOV; samples per shade.",
)
parser.add_argument(
    "--sky-scale",
    type=float,
    default=None,
    help="Override the exported probe intensity only for a separately labelled experiment.",
)
parser.add_argument('--secondary-donors', type=Path, help='Uncut, time- and weather-matched scene for secondary rays outside the physical camera fixture.')
parser.add_argument('--oak-street-from',type=Path,help='Reload a verified Blender street cache without rebuilding the donor meshes')
parser.add_argument('--oak-image-receipt',type=Path,help='Freeze generated sky and cloud pixels from the original registered lighting for a saved street world')
parser.add_argument('--oak-street-cache',type=Path,help='Save a verified native Blender world for a lower-peak, restartable CPU reference')
parser.add_argument('--oak-street-mask',type=Path,help='Compute high-sample convergence only on the original wood mask, with a three-pixel camera-only guard')
parser.add_argument('--oak-street-seeds',type=int,nargs='+',choices=(17,83),default=(17,83),help='Run individual registered street seeds when the memory lane is shared')
parser.add_argument('--oak-street-views',type=Path,nargs='+',help='Render matching fixture cameras with two independent seeds on one immutable street world')
parser.add_argument('--oak-street', action='store_true', help='Use the released tree once with actual street secondary donors and remove the isolated gray ground.')
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
if args.oak_street_mask and (not args.oak_street or not args.oak_street_views or len(args.oak_street_views)!=1):
    raise ValueError("A restricted convergence run requires exactly one registered street camera")
spec = json.loads((args.fixture / "scene.json").read_text(encoding="utf-8-sig"))
if args.oak_street and (not args.secondary_donors or spec["audit"].get("specimen") != "released-station-oak"):
    raise ValueError("Street oak requires a released specimen and a registered secondary-donor package")
args.output.mkdir(parents=True, exist_ok=True)
if args.oak_street_from:
    if not args.oak_street or bool(args.oak_street_views)==bool(args.oak_lightmap) or args.oak_street_cache:
        raise ValueError("Choose the registered street camera or surface bake when reopening a cached world")
    cache_dir=args.oak_street_from.resolve()
    archive=json.loads((cache_dir/'world.json').read_text())
    proof=archive['proof']
    if (archive['bounces']!=args.bounces or archive['spatialCloud']!=args.cloud_spatial or
        archive['cutoutAOV']!=args.cutout_aov or archive['blender']!=bpy.app.version_string or
        proof['weather']!=spec['lighting']['weather'] or proof['sourceTime']!=spec['audit']['time'] or
        proof['sourceManifestSHA256']!=hashlib.sha256((args.secondary_donors/'donors.json').read_bytes()).hexdigest()):
        raise ValueError("Cached Blender world is not the registered donor or illumination model")
    with (cache_dir/'world.blend').open('rb') as saved:
        if hashlib.file_digest(saved,'sha256').hexdigest()!=archive['blendSHA256']:raise ValueError("Cached world bytes differ")
    bpy.ops.wm.open_mainfile(filepath=str(cache_dir/'world.blend'),load_ui=False,use_scripts=False)
    missing=[(im.name,bpy.path.abspath(im.filepath)) for im in bpy.data.images
        if im.source=='FILE' and im.filepath and not im.packed_file and not Path(bpy.path.abspath(im.filepath)).is_file()]
    if missing:raise ValueError("Cached street world lost required texture files: "+str(missing[:5]))
    restored_images=restore_generated(cache_dir,lighting_source(args.fixture,args.public))
    bpy.context.preferences.edit.use_global_undo=False
    if args.oak_lightmap:
        scene=bpy.context.scene;layer=scene.view_layers[0];sun=bpy.data.lights['Measured directional sun']
        tree=scene.world.node_tree;bg=tree.nodes['Background'];light=spec['lighting']
        scene.cycles.samples=args.samples;scene.cycles.seed=args.seed
        scene.render.threads_mode='FIXED';scene.render.threads=args.threads
        scene.cycles.debug_bvh_type='STATIC_BVH';scene.cycles.debug_use_compact_bvh=True
        # A newly added Receiver layer must never become the bark pigment or normal-map UV.
        # Match the explicit UV nodes used by the original fresh-import bake.
        for material in bpy.data.materials:
            if not material.use_nodes:continue
            graph=material.node_tree
            for coord in list(graph.nodes):
                if coord.bl_idname!='ShaderNodeTexCoord' or not coord.outputs['UV'].is_linked:continue
                mapped=graph.nodes.new('ShaderNodeUVMap');mapped.uv_map='UV'
                for connection in list(coord.outputs['UV'].links):
                    graph.links.new(mapped.outputs['UV'],connection.to_socket)
        (args.output/'world-donors.json').write_text(json.dumps(proof,indent=2),encoding='utf8')
        script=Path(__file__).with_name('oak-bake-atlas.py')
    else:
        script=Path(__file__).with_name('oak-render-street.py')
    exec(compile(script.read_text(encoding='utf8'),str(script),'exec'),globals())
    sys.exit(0)
bpy.ops.wm.read_factory_settings(use_empty=True)
if args.oak_lightmap or args.oak_street:
    # The unattended UV chart operations never undo. Avoid retaining snapshots
    # of millions of donor triangles while Cycles builds the same world BVH.
    bpy.context.preferences.edit.use_global_undo=False
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = args.samples
scene.cycles.seed = args.seed
scene.cycles.use_denoising = False
scene.cycles.use_adaptive_sampling = False
scene.cycles.pixel_filter_type = "BOX"
scene.render.filter_size = 1.0
scene.cycles.max_bounces = args.bounces
scene.cycles.diffuse_bounces = args.bounces
scene.cycles.glossy_bounces = args.bounces
scene.cycles.transparent_max_bounces = 24
scene.cycles.sample_clamp_direct = 0
scene.cycles.sample_clamp_indirect = 0
scene.render.threads_mode = "FIXED"
scene.render.threads = args.threads
scene.render.resolution_x = spec["camera"]["width"]
scene.render.resolution_y = spec["camera"]["height"]
scene.render.resolution_percentage = 100
if args.crop_pixels:
    x0, y0, x1, y1 = args.crop_pixels
    w, h = scene.render.resolution_x, scene.render.resolution_y
    if not (0 <= x0 < x1 <= w and 0 <= y0 < y1 <= h):
        raise ValueError("Crop lies outside sensor")
    scene.render.use_border = True
    scene.render.use_crop_to_border = False
    scene.render.border_min_x = x0 / w
    scene.render.border_max_x = x1 / w
    scene.render.border_min_y = 1 - y1 / h
    scene.render.border_max_y = 1 - y0 / h
scene.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
scene.render.image_settings.use_exr_interleave = True
scene.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
scene.render.image_settings.color_depth = "32"
scene.render.image_settings.exr_codec = "ZIP"
scene.view_settings.view_transform = "Standard"
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
layer = scene.view_layers[0]
layer.name = "transport"
layer.pass_alpha_threshold = 0.01
for kind in [
    "normal",
    "position",
    "z",
    "diffuse_direct",
    "diffuse_indirect",
    "diffuse_color",
    "glossy_direct",
    "glossy_indirect",
    "glossy_color",
    "emit",
    "environment",
    "object_index",
    "material_index",
]:
    setattr(layer, "use_pass_" + kind, True)
for name in ["albedo", "roughness", "primaryTransparency"] + (
    ["fixtureVisibility60m"] if args.visibility_samples else []
):
    a = layer.aovs.add()
    a.name = name
    a.type = "COLOR" if name == "albedo" else "VALUE"


def node(tree, name, **attributes):
    n = tree.nodes.new(name)
    for k, v in attributes.items():
        setattr(n, k, v)
    return n


def attach(tree, to, value):
    if isinstance(value, bpy.types.NodeSocket):
        tree.links.new(value, to)
    else:
        to.default_value = value


def channel(tree, color, output):
    n = node(tree, "ShaderNodeSeparateColor")
    attach(tree, n.inputs[0], color)
    return n.outputs[output]


def multiply(tree, a, b, scalar=False):
    if scalar:
        n = node(tree, "ShaderNodeMath", operation="MULTIPLY")
        attach(tree, n.inputs[0], a)
        attach(tree, n.inputs[1], b)
    else:
        n = node(tree, "ShaderNodeVectorMath", operation="MULTIPLY")
        attach(tree, n.inputs[0], a)
        attach(tree, n.inputs[1], b)
    return n.outputs[0]


def mapping(t, tree, uv):
    m = t["matrix"]
    split = node(tree, "ShaderNodeSeparateXYZ")
    attach(tree, split.inputs[0], uv)
    out = node(tree, "ShaderNodeCombineXYZ")
    for i in (0, 1):
        v = node(tree, "ShaderNodeMath", operation="MULTIPLY_ADD")
        attach(tree, v.inputs[0], split.outputs[0])
        v.inputs[1].default_value = m[i]
        v.inputs[2].default_value = m[6 + i]
        w = node(tree, "ShaderNodeMath", operation="MULTIPLY_ADD")
        attach(tree, w.inputs[0], split.outputs[1])
        w.inputs[1].default_value = m[3 + i]
        attach(tree, w.inputs[2], v.outputs[0])
        value = w.outputs[0]
        if i == 1 and not t["flipY"]:
            flip = node(tree, "ShaderNodeMath", operation="SUBTRACT")
            flip.inputs[0].default_value = 1
            attach(tree, flip.inputs[1], value)
            value = flip.outputs[0]
        attach(tree, out.inputs[i], value)
    return out.outputs[0]


cache = {}


def load_image(t):
    if t["id"] not in cache:
        im = bpy.data.images.load(str((args.fixture / t["filename"]).resolve()))
        im.colorspace_settings.name = "sRGB" if t["colorSpace"] == "srgb" else "Non-Color"
        im.alpha_mode = "CHANNEL_PACKED"
        cache[t["id"]] = im
    return cache[t["id"]]


def baked_image(record, key, tree, uv):
    info = record["baked"]
    W, H = info["width"], info["height"]
    data = np.fromfile(args.fixture / info[key], "<f2").astype(np.float32)
    if data.size != W * H * 4 or not np.isfinite(data).all():
        raise ValueError("Invalid GPU bake " + info[key])
    pixels = data.reshape(H, W, 4)
    if info["topDown"]:
        pixels = pixels[::-1]
    if key == "normal":
        # Blender stores vector inputs in its Z-up world coordinate system. Fit to [0,1]
        # for texture sockets so signed vectors are not clamped during color conversion.
        pixels = pixels.copy()
        nx, ny, nz = (pixels[:, :, i].copy() for i in range(3))
        pixels[:, :, 0] = nx * 0.5 + 0.5
        pixels[:, :, 1] = -0.5 * nz + 0.5
        pixels[:, :, 2] = ny * 0.5 + 0.5
    im = bpy.data.images.new(info[key], width=W, height=H, float_buffer=True)
    im.colorspace_settings.name = "Non-Color"
    im.alpha_mode = "CHANNEL_PACKED"
    im.pixels.foreach_set(np.ascontiguousarray(pixels).ravel())
    im.update()
    image = node(tree, "ShaderNodeTexImage", image=im)
    image.extension = "EXTEND"
    attach(tree, image.inputs["Vector"], uv)
    return image


def setup_material(record, authored_tangent=False):
    m = bpy.data.materials.new(record["name"] or "production surface")
    m.use_nodes = True
    m.pass_index = record["id"] + 1
    t = m.node_tree
    t.nodes.clear()
    output = node(t, "ShaderNodeOutputMaterial")
    bs = node(t, "ShaderNodeBsdfPrincipled")
    uv = node(t, "ShaderNodeUVMap", uv_map="UV").outputs["UV"] if args.oak_lightmap else node(t, "ShaderNodeTexCoord").outputs["UV"]
    uv_color = node(t, "ShaderNodeVertexColor", layer_name="Color") if record["vertexColors"] else None
    images = {}

    def tex(key):
        i = record["maps"][key]
        if i is None:
            return None
        info = spec["textures"][i]
        if i not in images:
            n = node(t, "ShaderNodeTexImage", image=load_image(info))
            n.extension = "REPEAT" if info["wrapS"] == 1000 or info["wrapT"] == 1000 else "EXTEND"
            n.interpolation = "Linear"
            attach(t, n.inputs["Vector"], mapping(info, t, uv))
            images[i] = n
        return images[i]

    def texture_value(key, which, base, scalar=False):
        n = tex(key)
        if not n:
            return base
        v = channel(t, n.outputs["Color"], which) if which else n.outputs["Color"]
        return multiply(t, v, base, scalar)

    albedo = texture_value("map", None, record["color"])
    if uv_color:
        albedo = multiply(t, albedo, uv_color.outputs["Color"])
    attach(
        t, bs.inputs["Base Color"], albedo if isinstance(albedo, bpy.types.NodeSocket) else (*albedo, 1)
    )
    rough = texture_value("roughnessMap", "Green", record["roughness"], True)
    attach(t, bs.inputs["Roughness"], rough)
    attach(t, bs.inputs["Metallic"], texture_value("metalnessMap", "Blue", record["metalness"], True))
    bs.inputs["IOR"].default_value = record["ior"]
    bs.inputs["Specular IOR Level"].default_value = record["specularIntensity"] * 0.5
    bs.inputs["Coat Weight"].default_value = record["clearcoat"]
    bs.inputs["Coat Roughness"].default_value = record["clearcoatRoughness"]
    bs.inputs["Transmission Weight"].default_value = record["transmission"]
    em = texture_value("emissiveMap", None, record["emissive"])
    attach(t, bs.inputs["Emission Color"], em if isinstance(em, bpy.types.NodeSocket) else (*em, 1))
    bs.inputs["Emission Strength"].default_value = record["emissiveIntensity"]
    normal = None
    if tex_normal := tex("normalMap"):
        normal_node = node(t, "ShaderNodeNormalMap")
        normal_node.inputs["Strength"].default_value = record["normalScale"][0]
        attach(t, normal_node.inputs["Color"], tex_normal.outputs["Color"])
        normal = normal_node.outputs[0]
    if authored_tangent and tex_normal:
        # Use the imported tangent frame rather than deriving a second Mikk frame from
        # independently split triangles. All attributes here are already in Blender world axes.
        geom = node(t, "ShaderNodeNewGeometry")
        tt = node(t, "ShaderNodeAttribute", attribute_name="ThreeTangent")
        sign = node(t, "ShaderNodeAttribute", attribute_name="ThreeHandedness")
        vx = node(t, "ShaderNodeVectorMath", operation="NORMALIZE")
        attach(t, vx.inputs[0], tt.outputs["Vector"])
        tangent = vx.outputs[0]
        cross = node(t, "ShaderNodeVectorMath", operation="CROSS_PRODUCT")
        attach(t, cross.inputs[0], geom.outputs["Normal"])
        attach(t, cross.inputs[1], tangent)
        bitangent = node(t, "ShaderNodeVectorMath", operation="SCALE")
        attach(t, bitangent.inputs[0], cross.outputs[0])
        attach(t, bitangent.inputs["Scale"], sign.outputs["Fac"])
        unpack = node(t, "ShaderNodeVectorMath", operation="MULTIPLY_ADD")
        attach(t, unpack.inputs[0], tex_normal.outputs["Color"])
        unpack.inputs[1].default_value = (2, 2, 2)
        unpack.inputs[2].default_value = (-1, -1, -1)
        xyz = node(t, "ShaderNodeSeparateXYZ")
        attach(t, xyz.inputs[0], unpack.outputs[0])
        vectors = []
        for j, basis in enumerate([tangent, bitangent.outputs[0], geom.outputs["Normal"]]):
            v = node(t, "ShaderNodeVectorMath", operation="SCALE")
            attach(t, v.inputs[0], basis)
            weight = (
                xyz.outputs[j] if j == 2 else multiply(t, xyz.outputs[j], record["normalScale"][j], True)
            )
            attach(t, v.inputs["Scale"], weight)
            vectors.append(v.outputs[0])
        add = node(t, "ShaderNodeVectorMath", operation="ADD")
        attach(t, add.inputs[0], vectors[0])
        attach(t, add.inputs[1], vectors[1])
        total = node(t, "ShaderNodeVectorMath", operation="ADD")
        attach(t, total.inputs[0], add.outputs[0])
        attach(t, total.inputs[1], vectors[2])
        nn = node(t, "ShaderNodeVectorMath", operation="NORMALIZE")
        attach(t, nn.inputs[0], total.outputs[0])
        normal = nn.outputs[0]
    if tex_bump := tex("bumpMap"):
        bump = node(t, "ShaderNodeBump")
        bump.inputs["Distance"].default_value = record["bumpScale"]
        attach(t, bump.inputs["Height"], channel(t, tex_bump.outputs["Color"], "Red"))
        if normal:
            attach(t, bump.inputs["Normal"], normal)
        normal = bump.outputs[0]
    if record.get("baked"):
        coords = node(t, "ShaderNodeUVMap", uv_map="Baked")
        surface = baked_image(record, "surface", t, coords.outputs[0])
        bakednormal = baked_image(record, "normal", t, coords.outputs[0])
        albedo = surface.outputs["Color"]
        rough = surface.outputs["Alpha"]
        attach(t, bs.inputs["Base Color"], albedo)
        attach(t, bs.inputs["Roughness"], rough)
        vector = node(t, "ShaderNodeVectorMath", operation="MULTIPLY_ADD")
        attach(t, vector.inputs[0], bakednormal.outputs["Color"])
        vector.inputs[1].default_value = (2, 2, 2)
        vector.inputs[2].default_value = (-1, -1, -1)
        nn = node(t, "ShaderNodeVectorMath", operation="NORMALIZE")
        attach(t, nn.inputs[0], vector.outputs[0])
        normal = nn.outputs[0]
    if normal:
        attach(t, bs.inputs["Normal"], normal)
    opacity = record["opacity"]
    diffuse = tex("map")
    if diffuse:
        opacity = multiply(t, opacity, diffuse.outputs["Alpha"], True)
    if alpha := tex("alphaMap"):
        opacity = multiply(t, opacity, channel(t, alpha.outputs[0], "Green"), True)
    if uv_color:
        opacity = multiply(t, opacity, uv_color.outputs["Alpha"], True)
    if record["alphaTest"] > 0:
        test = node(t, "ShaderNodeMath", operation="GREATER_THAN")
        attach(t, test.inputs[0], opacity)
        test.inputs[1].default_value = record["alphaTest"]
        opacity = test.outputs[0]
    if record["transparent"] or record["alphaTest"] > 0:
        attach(t, bs.inputs["Alpha"], opacity)
    for name, value in [
        ("albedo", albedo),
        ("roughness", rough),
        ("primaryTransparency", 1.0 if record["transparent"] else 0.0),
    ]:
        a = node(t, "ShaderNodeOutputAOV")
        a.aov_name = name
        if args.cutout_aov and record["alphaTest"] > 0:
            value = multiply(t, value, opacity, scalar=name != "albedo")
        if name == "albedo" and not isinstance(value, bpy.types.NodeSocket):
            value = (*value, 1)
        attach(t, a.inputs["Color" if name == "albedo" else "Value"], value)
    if args.visibility_samples:
        ao = node(t, "ShaderNodeAmbientOcclusion")
        ao.inputs["Distance"].default_value = 60
        if hasattr(ao, "samples"):
            ao.samples = args.visibility_samples
        if normal:
            attach(t, ao.inputs["Normal"], normal)
        out_ao = node(t, "ShaderNodeOutputAOV")
        out_ao.aov_name = "fixtureVisibility60m"
        attach(t, out_ao.inputs["Value"], ao.outputs["AO"])
    surface = bs.outputs[0]
    if record["leafThickness"]:
        # Diffuse transmission uses the exported tissue thickness and optical coefficients.
        # Cycles' translucent closure is reciprocal and integrated over incident directions;
        # Three's added direct-light lobe has explicitly angle-dependent Beer attenuation.
        scatter = node(t, "ShaderNodeBsdfTranslucent")
        factor = np.exp(-np.array([7000, 2600, 10000]) * record["leafThickness"]) * 0.34 * 0.96
        inv = node(t, "ShaderNodeVectorMath", operation="SUBTRACT")
        inv.inputs[0].default_value = (1, 1, 1)
        attach(t, inv.inputs[1], albedo)
        attach(t, scatter.inputs["Color"], multiply(t, inv.outputs[0], factor.tolist()))
        add = node(t, "ShaderNodeAddShader")
        attach(t, add.inputs[0], surface)
        attach(t, add.inputs[1], scatter.outputs[0])
        surface = add.outputs[0]
        cut = node(t, "ShaderNodeMixShader")
        attach(t, cut.inputs[0], opacity)
        attach(t, cut.inputs[1], node(t, "ShaderNodeBsdfTransparent").outputs[0])
        attach(t, cut.inputs[2], surface)
        surface = cut.outputs[0]
    if args.foliage_coverage and not record["leafThickness"]:
        if record['alphaTest'] or record['transparent'] or record['opacity']!=1:
            raise ValueError('The registered matte requires opaque wood and ground')
        # Keep mesh IDs and the authored sidedness. A real wood closure can
        # still receive direct light from emissive leaves even with no bounces.
        absorber=node(t,"ShaderNodeEmission")
        absorber.inputs["Strength"].default_value=0
        surface=absorber.outputs[0]
    if record["side"] in (0, 1):
        facing = node(t, "ShaderNodeNewGeometry").outputs["Backfacing"]
        sided = node(t, "ShaderNodeMixShader")
        attach(t, sided.inputs[0], facing)
        transparent = node(t, "ShaderNodeBsdfTransparent").outputs[0]
        attach(t, sided.inputs[1], surface if record["side"] == 0 else transparent)
        attach(t, sided.inputs[2], transparent if record["side"] == 0 else surface)
        surface = sided.outputs[0]
    if args.foliage_coverage and record["leafThickness"]:
        m.cycles.emission_sampling = "NONE"
        emitter = node(t, "ShaderNodeEmission")
        emitter.inputs["Color"].default_value = (1, 1, 1, 1)
        gate = node(t, "ShaderNodeMixShader")
        attach(t, gate.inputs[0], opacity)
        attach(t, gate.inputs[1], node(t, "ShaderNodeBsdfTransparent").outputs[0])
        attach(t, gate.inputs[2], emitter.outputs[0])
        surface = gate.outputs[0]
    attach(t, output.inputs["Surface"], surface)
    return m


def axes(points):
    return np.ascontiguousarray(
        np.stack((points[:, 0], -points[:, 2], points[:, 1]), axis=1), dtype=np.float32
    )


def import_package(directory, secondary_only=False):
    global spec, cache
    original_spec, original_dir, original_cache = spec, args.fixture, cache
    args.fixture = directory
    cache = {}
    spec = json.loads((directory / "scene.json").read_text(encoding="utf-8-sig"))
    if secondary_only and (
        not spec["audit"].get("secondaryOnly")
        or spec["lighting"]["weather"] != original_spec["lighting"]["weather"]
    ):
        raise ValueError("Invalid secondary-ray guard package")
    materials = [setup_material(record) for record in spec["materials"]]
    tangent_materials = {}
    binary = np.fromfile(args.fixture / "geometry.bin", "<f4")

    def attr(mesh, key):
        a = mesh["attributes"].get(key)
        if a is None:
            return None
        return binary[a["offset"] // 4 : a["offset"] // 4 + a["length"]].reshape(-1, a["itemSize"])

    for source in spec["meshes"]:
        name = source["name"]
        coords = axes(attr(source, "position"))
        N = len(coords)
        mesh = bpy.data.meshes.new(name)
        mesh.vertices.add(N)
        mesh.vertices.foreach_set("co", coords.ravel())
        mesh.loops.add(N)
        mesh.polygons.add(N // 3)
        mesh.loops.foreach_set("vertex_index", np.arange(N, dtype=np.int32))
        mesh.polygons.foreach_set("loop_start", np.arange(0, N, 3, dtype=np.int32))
        mesh.polygons.foreach_set("use_smooth", np.ones(N // 3, dtype=bool))
        mesh.update(calc_edges=True)
        uv = mesh.uv_layers.new(name="UV")
        uv.data.foreach_set("uv", attr(source, "uv").ravel())
        bake = attr(source, "bakeUV")
        if bake is not None:
            mesh.uv_layers.new(name="Baked").data.foreach_set("uv", bake.ravel())
        colors = attr(source, "color")
        if colors is None and spec["materials"][source["material"]]["vertexColors"]:
            colors = np.ones((N, 4), dtype=np.float32)
        if colors is not None:
            mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT").data.foreach_set(
                "color", colors.ravel()
            )
        mesh.normals_split_custom_set(axes(attr(source, "normal")))
        tangent = attr(source, "tangent")
        mid = source["material"]
        physical = materials[mid]
        if tangent is not None:
            mesh.attributes.new("ThreeTangent", "FLOAT_VECTOR", "POINT").data.foreach_set(
                "vector", axes(tangent[:, :3]).ravel()
            )
            mesh.attributes.new("ThreeHandedness", "FLOAT", "POINT").data.foreach_set(
                "value", np.ascontiguousarray(tangent[:, 3])
            )
            if mid not in tangent_materials:
                tangent_materials[mid] = setup_material(spec["materials"][mid], True)
            physical = tangent_materials[mid]
        ob = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(ob)
        ob.pass_index = source["id"]
        mesh.materials.append(physical)
        if args.sky_only_glossy:
            ob.visible_glossy = False
        if secondary_only:
            ob.visible_camera = False
    spec, args.fixture, cache = original_spec, original_dir, original_cache


import_package(args.fixture)
if args.surround:
    import_package(args.surround, True)
if args.secondary_donors:
    if args.surround:
        raise ValueError('Select a single secondary geometry package')
    module = Path(__file__).with_name('cycles_world_donors.py')
    exec(compile(module.read_text(encoding='utf-8'),str(module),'exec'))

A = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]])
cam = bpy.data.cameras.new("Matched unjittered camera")
camera = bpy.data.objects.new("Measured road camera", cam)
scene.collection.objects.link(camera)
scene.camera = camera
camera.matrix_world = Matrix((A @ np.asarray(spec["camera"]["world"]).reshape(4, 4).T).tolist())
cam.sensor_fit = "VERTICAL"
cam.sensor_height = 32
cam.lens = 16 / math.tan(math.radians(spec["camera"]["fov"] / 2))
cam.clip_start = 0.05
cam.clip_end = 350
light = spec["lighting"]
sky = light["sky"]
sunparam = light["sun"]


def cloud_sample(x, y, z):
    values = sunparam.get("cloudRatio")
    direction = sunparam["direction"]
    if values is None:
        return 1.0
    grid = np.floor(np.clip(np.array(values).reshape(33, 33), 0, 2) * 127.5 + 0.5) / 127.5
    h = max(0.05, direction[1])
    u = np.clip((x - direction[0] * y / h) / 100 + 16, 0, 32)
    v = np.clip((z - direction[2] * y / h) / 100 + 16, 0, 32)
    i, j = int(u), int(v)
    f, g = u - i, v - j
    return float(
        (1 - g) * ((1 - f) * grid[j, i] + f * grid[j, min(32, i + 1)])
        + g * ((1 - f) * grid[min(32, j + 1), i] + f * grid[min(32, j + 1), min(32, i + 1)])
    )


low, high = spec["audit"]["bounds"]
sunscale = cloud_sample(*[(a + b) * 0.5 for a, b in zip(low, high)])
cloud_values = [
    cloud_sample(x, y, z)
    for x in np.linspace(low[0], high[0], 9)
    for y in np.linspace(low[1], high[1], 5)
    for z in np.linspace(low[2], high[2], 9)
]
sun = bpy.data.lights.new("Measured directional sun", "SUN")
sun.energy = sunparam["irradiance"] * sunscale
sun.angle = 0
sun.color = sunparam["color"]
obj = bpy.data.objects.new(sun.name, sun)
scene.collection.objects.link(obj)
direction = axes(np.array([sunparam["direction"]]))[0]
obj.rotation_euler = Vector(-direction).to_track_quat("-Z", "Y").to_euler()
if args.cloud_spatial and sunparam.get("cloudRatio"):
    # An infinite directional emitter has no textured source coordinates in Cycles. A
    # transparent shadow-only plane carries the same measured 33x33 throughput. Non-solar
    # rays transmit unity. Projecting the point of intersection gives exactly the same
    # world XZ ground intercept as the runtime shading point for every parallel solar ray.
    grid = (
        np.floor(np.clip(np.array(sunparam["cloudRatio"]).reshape(33, 33), 0, 2) * 127.5 + 0.5) / 127.5
    )
    peak = float(grid.max())
    sun.energy = sunparam["irradiance"] * peak
    g = bpy.data.meshes.new("Directional irradiance lookup")
    g.from_pydata(
        [(-3000, -3000, 24), (3000, -3000, 24), (3000, 3000, 24), (-3000, 3000, 24)], [], [(0, 1, 2, 3)]
    )
    g.update()
    sh = bpy.data.objects.new("Measured cloud throughput, shadow rays only", g)
    scene.collection.objects.link(sh)
    sh.visible_camera = sh.visible_diffuse = sh.visible_glossy = sh.visible_transmission = (
        sh.visible_volume_scatter
    ) = False
    sh.visible_shadow = True
    filtering = bpy.data.materials.new("Solar cloud transmittance")
    filtering.use_nodes = True
    g.materials.append(filtering)
    ct = filtering.node_tree
    ct.nodes.clear()
    geometry = node(ct, "ShaderNodeNewGeometry")
    coords = node(ct, "ShaderNodeCombineXYZ")
    dx, dy, dz = sunparam["direction"]
    for i, axis in enumerate([(1, 0, -dx / max(0.05, dy)), (0, -1, -dz / max(0.05, dy))]):
        dot = node(ct, "ShaderNodeVectorMath", operation="DOT_PRODUCT")
        attach(ct, dot.inputs[0], geometry.outputs["Position"])
        dot.inputs[1].default_value = axis
        uv = node(ct, "ShaderNodeMath", operation="MULTIPLY_ADD")
        attach(ct, uv.inputs[0], dot.outputs["Value"])
        uv.inputs[1].default_value = 1 / 3300
        uv.inputs[2].default_value = 0.5
        attach(ct, coords.inputs[i], uv.outputs[0])
    cloud = bpy.data.images.new("Measured cloud attenuation", width=33, height=33, float_buffer=True)
    cloud.colorspace_settings.name = "Non-Color"
    pixels = np.ones((33, 33, 4), np.float32)
    pixels[:, :, :3] = (grid / peak)[:, :, None]
    cloud.pixels.foreach_set(pixels.ravel())
    cloud.update()
    image = node(ct, "ShaderNodeTexImage", image=cloud)
    image.extension = "EXTEND"
    attach(ct, image.inputs[0], coords.outputs[0])
    dot = node(ct, "ShaderNodeVectorMath", operation="DOT_PRODUCT")
    attach(ct, dot.inputs[0], geometry.outputs["Incoming"])
    dot.inputs[1].default_value = direction
    ab = node(ct, "ShaderNodeMath", operation="ABSOLUTE")
    attach(ct, ab.inputs[0], dot.outputs["Value"])
    sel = node(ct, "ShaderNodeMath", operation="GREATER_THAN")
    attach(ct, sel.inputs[0], ab.outputs[0])
    sel.inputs[1].default_value = 0.999999
    passthrough = node(ct, "ShaderNodeBsdfTransparent")
    attenuate = node(ct, "ShaderNodeBsdfTransparent")
    attach(ct, attenuate.inputs["Color"], image.outputs[0])
    choose = node(ct, "ShaderNodeMixShader")
    attach(ct, choose.inputs[0], sel.outputs[0])
    attach(ct, choose.inputs[1], passthrough.outputs[0])
    attach(ct, choose.inputs[2], attenuate.outputs[0])
    attach(ct, node(ct, "ShaderNodeOutputMaterial").inputs["Surface"], choose.outputs[0])

# The runtime photo stores a log2-coded upper hemisphere, with row zero at zenith.
path = args.public / sky["path"].removeprefix("public/")
photo = bpy.data.images.load(str(path.resolve()))
photo.colorspace_settings.name = "Non-Color"
W, H = photo.size
rgba = np.empty(W * H * 4, np.float32)
photo.pixels.foreach_get(rgba)
data = rgba.reshape(H, W, 4)[::-1, :, :3]
ew, eh = 1536, 768
u = (np.arange(ew) + 0.5) / ew
v = (np.arange(eh) + 0.5) / eh
az = (u - 0.5) * 2 * math.pi
elev = (v - 0.5) * math.pi
dy = np.sin(elev)
xx = ((az / (2 * math.pi) + sky["rotation"]) % 1) * W - 0.5
yy = np.arccos(np.clip(dy, 0, 1)) * (2 / math.pi) * H - 0.5
j = np.floor(yy).astype(int)
i = np.floor(xx).astype(int)
fx = (xx - i)[None, :, None]
fy = (yy - j)[:, None, None]


def row(y):
    return (
        data[np.clip(y, 0, H - 1)[:, None], i[None, :] % W] * (1 - fx)
        + data[np.clip(y, 0, H - 1)[:, None], (i[None, :] + 1) % W] * fx
    )


encoded = row(j) * (1 - fy) + row(j + 1) * fy
radiance = (np.exp2(3 * encoded) - 1) * sky["radiance"] * np.asarray(sky["tint"])
blend = np.clip((dy + 0.18) / (0.18 - 0.012), 0, 1)
blend = blend**2 * (3 - 2 * blend)
rgb = np.asarray(sky["lower"]) * (1 - blend[:, None, None]) + radiance * blend[:, None, None]
world = bpy.data.worlds.new("Runtime probe sky")
scene.world = world
world.use_nodes = True
tree = world.node_tree
env = node(tree, "ShaderNodeTexEnvironment")
im = bpy.data.images.new("Decoded production sky", width=ew, height=eh, float_buffer=True)
im.colorspace_settings.name = "Linear Rec.709"
pix = np.ones((eh, ew, 4), np.float32)
pix[:, :, :3] = rgb
im.pixels.foreach_set(pix.ravel())
im.update()
env.image = im
bg = tree.nodes.get("Background")
attach(tree, bg.inputs["Color"], env.outputs[0])
lp = node(tree, "ShaderNodeLightPath")
strength = node(tree, "ShaderNodeMath", operation="MULTIPLY_ADD")
attach(tree, strength.inputs[0], lp.outputs["Is Camera Ray"])
scale = sky["strength"] if args.sky_scale is None else args.sky_scale
strength.inputs[1].default_value = 1 - scale
strength.inputs[2].default_value = scale
attach(tree, bg.inputs["Strength"], strength.outputs[0])
if args.check_cloud:
    if not args.cloud_spatial:
        raise ValueError("Use --cloud-spatial for the analytic cloud check")
    for obj in list(scene.objects):
        if obj.type == "MESH" and not obj.name.startswith("Measured cloud throughput"):
            bpy.data.objects.remove(obj, do_unlink=True)
    tree.links.remove(bg.inputs["Strength"].links[0])
    bg.inputs["Strength"].default_value = 0
    mesh = bpy.data.meshes.new("Analytic solar calibration card")
    mesh.from_pydata(
        [(-300, -300, 2.68), (300, -300, 2.68), (300, 300, 2.68), (-300, 300, 2.68)], [], [(0, 1, 2, 3)]
    )
    mesh.update()
    ob = bpy.data.objects.new(mesh.name, mesh)
    scene.collection.objects.link(ob)
    card = bpy.data.materials.new("Known Lambert response")
    card.use_nodes = True
    mesh.materials.append(card)
    card.node_tree.nodes.clear()
    closure = node(card.node_tree, "ShaderNodeBsdfDiffuse")
    closure.inputs["Color"].default_value = (0.5, 0.5, 0.5, 1)
    attach(
        card.node_tree,
        node(card.node_tree, "ShaderNodeOutputMaterial").inputs["Surface"],
        closure.outputs["BSDF"],
    )
    scene.cycles.max_bounces = 0
start = time.monotonic()
if args.oak_lightmap:
    atlas_script=Path(__file__).with_name("oak-bake-atlas.py")
    exec(compile(atlas_script.read_text(encoding="utf-8-sig"),str(atlas_script),"exec"),globals())
    sys.exit(0)
if args.oak_transfer:
    receiver = bpy.data.objects.get("Coastal live oak: wood")
    if receiver is None:
        raise ValueError("Missing oak wood receiver")
    bpy.ops.object.select_all(action="DESELECT")
    receiver.select_set(True)
    bpy.context.view_layer.objects.active = receiver
    # Duplicate vertices in the frozen mesh share an authored normal and botanical
    # UV. Baking into a CORNER layer retains those seams without view dependence.
    storage = receiver.data.color_attributes.new(name="IncidentTransfer", type="FLOAT_COLOR", domain="CORNER")
    receiver.data.color_attributes.active_color = storage
    scene.render.bake.target = "VERTEX_COLORS"
    count = len(storage.data)
    channels = []
    original_sun = sun.energy
    for name, mode, energy in (("sky", "DIRECT", 0), ("bounce", "INDIRECT", original_sun)):
        sun.energy = energy
        scene.render.bake.use_clear = True
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={mode}, target="VERTEX_COLORS")
        buffer = np.empty(count*4, dtype=np.float32)
        storage.data.foreach_get("color", buffer)
        rgb = buffer.reshape(count,4)[:,:3].copy()
        if not np.isfinite(rgb).all() or rgb.mean() <= 0:
            raise ValueError("Invalid "+name+" transfer")
        rgb.astype("<f4").tofile(args.output / ("wood-"+name+".f32"))
        channels.append({"name":name,"min":rgb.min(0).tolist(),"mean":rgb.mean(0).tolist(),"max":rgb.max(0).tolist()})
    (args.output / "transfer.json").write_text(json.dumps({"vertices":count,"channels":channels,"samples":args.samples,
        "seed":args.seed,"bounces":args.bounces,"weather":spec["lighting"]["weather"]}, indent=2))
    sys.exit(0)
if args.foliage_coverage:
    sun.energy = 0
    tree.links.remove(bg.inputs["Strength"].links[0])
    bg.inputs["Strength"].default_value = 0
    scene.cycles.max_bounces = 0
    scene.cycles.transparent_max_bounces = 128
if args.oak_image_receipt:
    if not args.cloud_spatial or args.foliage_coverage or args.check_cloud:
        raise ValueError('Capture the unaltered spatial production sky and cloud shader')
    frozen=save_generated(args.oak_image_receipt,lighting_source(args.fixture,args.public))
    print('Frozen reference images',[(r['name'],r['sha256']) for r in frozen['images']],flush=True)
    sys.exit(0)
if args.oak_street_cache:
    # Save the authored world once. Reloading in a fresh Blender process releases
    # the importer and its temporary arrays before the renderer allocates a BVH.
    if not args.oak_street:raise ValueError("Only the registered street world can be cached")
    cache_dir=args.oak_street_cache.resolve();cache_dir.mkdir(exist_ok=True,parents=True)
    save_generated(cache_dir,lighting_source(args.fixture,args.public))
    bpy.ops.wm.save_as_mainfile(filepath=str(cache_dir/'world.blend'),compress=False)
    with (cache_dir/'world.blend').open('rb') as saved:blend_digest=hashlib.file_digest(saved,'sha256').hexdigest()
    (cache_dir/'world.json').write_text(json.dumps({'blendSHA256':blend_digest,'proof':proof,'fixture':str(args.fixture.resolve()),
      'bounces':args.bounces,'spatialCloud':args.cloud_spatial,'cutoutAOV':args.cutout_aov,'blender':bpy.app.version_string},indent=2))
    print("Saved verified street world",blend_digest,flush=True)
    sys.exit(0)
if args.oak_street_views:
    if not args.oak_street:raise ValueError("Street reference camera list requires the registered donor world")
    restored_images=generated_hashes()
    script=Path(__file__).with_name("oak-render-street.py")
    exec(compile(script.read_text(encoding="utf8"),str(script),"exec"),globals())
    sys.exit(0)
scene.render.filepath = str((args.output / "reference.exr").resolve())
bpy.ops.render.render(write_still=True)
metadata = {
    "cropPixels": args.crop_pixels,
    "foliageCoverage": args.foliage_coverage,
    "coverageOpaqueBlack": args.foliage_coverage,
    "samples": args.samples,
    "seed": args.seed,
    "bounces": args.bounces,
    "secondaryOnlySurround": str(args.surround.resolve()) if args.surround else None,
    "skyOnlyGlossyControl": args.sky_only_glossy,
    "cutoutAov": args.cutout_aov,
    "visibilitySamples": args.visibility_samples,
    "cpuThreads": args.threads,
    "seconds": time.monotonic() - start,
    "blender": bpy.app.version_string,
    "resolution": [scene.render.resolution_x, scene.render.resolution_y],
    "meshes": len(spec["meshes"]),
    "triangles": sum(r["triangles"] for r in spec["audit"]["selected"]),
    "weather": light["weather"],
    "skyIntensity": scale,
    "analyticCloudCard": args.check_cloud,
    "spatialCloudControl": args.cloud_spatial,
    "sunCloudAtFixtureCentre": sunscale,
    "sunCloudRangeSampled405Points": [min(cloud_values), max(cloud_values)],
    "hemisphereApproximationExcluded": light["hemisphere"],
    "secondaryWorld": str(args.secondary_donors.resolve()) if args.secondary_donors else None,
    "colorSpace": "scene-linear Rec.709, no display transform/exposure, independent seed, no denoising",
    "fixture": str(args.fixture.resolve()),
}
(args.output / "render.json").write_text(json.dumps(metadata, indent=2))

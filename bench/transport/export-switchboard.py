"""Inspect exact author graphs/slots and export original skinned LOD0 and source textures, without package writes."""

from pathlib import Path
import gc, json, os
import unreal as u

out = Path(os.environ["BIOTA_SWITCHBOARD_WORK"]).resolve()
selection = os.environ.get("BIOTA_SWITCHBOARD_MODEL", "both")
if selection not in {"both", "pickup", "sedan"}:
    raise ValueError("BIOTA_SWITCHBOARD_MODEL must be pickup, sedan or both")

out.mkdir(parents=True, exist_ok=True)


def opt(fn, fallback=None):
    try:
        return fn()
    except Exception:
        return fallback


def prop(obj, key, default=None):
    return opt(lambda: obj.get_editor_property(key), default)


def save(p, v):
    p.write_text(json.dumps(v, indent=2), encoding="utf8")


def vec(x):
    return [x.r, x.g, x.b, x.a]


def safe(v):
    if v is None or isinstance(v, (int, float, bool, str)):
        return v
    if hasattr(v, "r") and hasattr(v, "a"):
        return vec(v)
    if hasattr(v, "get_path_name"):
        return v.get_path_name()
    return str(v)


def material(m):
    e = u.MaterialEditingLibrary
    mparent = m
    outx = {
        "name": m.get_name(),
        "path": m.get_path_name(),
        "scalars": {},
        "vectors": {},
        "textures": {},
        "roots": {},
        "expressions": {},
    }
    if isinstance(m, u.MaterialInstanceConstant):
        for k in e.get_scalar_parameter_names(m):
            outx["scalars"][str(k)] = e.get_material_instance_scalar_parameter_value(
                m, k
            )
        for k in e.get_vector_parameter_names(m):
            outx["vectors"][str(k)] = vec(
                e.get_material_instance_vector_parameter_value(m, k)
            )
        for k in e.get_texture_parameter_names(m):
            t = e.get_material_instance_texture_parameter_value(m, k)
            if t:
                outx["textures"][str(k)] = t.get_path_name()
        while isinstance(mparent, u.MaterialInstance):
            mparent = mparent.get_editor_property("parent")
    outx["parent"] = mparent.get_path_name()
    outx["blend"] = str(prop(mparent, "blend_mode"))
    outx["twoSided"] = safe(prop(mparent, "two_sided"))

    def walk(x):
        if not x:
            return None
        k = x.get_name()
        if k in outx["expressions"]:
            return k
        v = {"class": x.get_class().get_name()}
        outx["expressions"][k] = v
        for a in (
            "texture",
            "parameter_name",
            "default_value",
            "constant",
            "const_a",
            "const_b",
            "const_alpha",
            "r",
            "g",
            "b",
            "a",
            "sampler_type",
            "desc",
        ):
            value = prop(x, a)
            if value is not None:
                v[a] = safe(value)
        v["inputs"] = [
            walk(y)
            for y in opt(lambda: e.get_inputs_for_material_expression(mparent, x), [])
        ]
        return k

    for channel in [
        "BASE_COLOR",
        "NORMAL",
        "ROUGHNESS",
        "METALLIC",
        "AMBIENT_OCCLUSION",
        "OPACITY",
        "OPACITY_MASK",
        "EMISSIVE_COLOR",
        "SPECULAR",
        "CLEAR_COAT",
        "CLEAR_COAT_ROUGHNESS",
    ]:
        key = getattr(u.MaterialProperty, "MP_" + channel, None)
        if key is None:
            continue
        x = opt(lambda: e.get_material_property_input_node(mparent, key))
        if x:
            outx["roots"][channel] = {
                "node": walk(x),
                "output": str(
                    opt(
                        lambda: e.get_material_property_input_node_output_name(
                            mparent, key
                        ),
                        "",
                    )
                ),
            }
    return outx


def get_one(tag, asset, folder):
    dest = out / tag
    dest.mkdir(exist_ok=True)
    textures = dest / "textures"
    textures.mkdir(exist_ok=True)
    mesh = u.load_asset(asset)
    if not isinstance(mesh, u.SkeletalMesh):
        raise RuntimeError("Failed to load " + asset)
    slots = []
    for s in mesh.get_editor_property("materials"):
        m = s.material_interface
        slots.append(
            {"slot": str(s.material_slot_name), "material": material(m) if m else None}
        )
    record = {
        "source": asset,
        "type": mesh.get_class().get_name(),
        "skeleton": mesh.skeleton.get_path_name(),
        "physicsAsset": safe(prop(mesh, "physics_asset")),
        "lodCount": len(prop(mesh, "lod_info", [])),
        "slots": slots,
        "textureData": [],
    }
    save(dest / "source.json", record)
    opts = u.GLTFExportOptions()
    opts.export_uniform_scale = 0.01
    opts.export_source_model = True
    opts.default_level_of_detail = 0
    opts.export_vertex_colors = True
    opts.export_vertex_skin_weights = True
    opts.export_animation_sequences = False
    opts.export_cameras = False
    opts.export_lights = False
    opts.bake_material_inputs = u.GLTFMaterialBakeMode.DISABLED
    opts.texture_image_format = u.GLTFTextureImageFormat.NONE
    g = dest / "geometry.glb"
    r = u.GLTFExporter.export_to_gltf(mesh, str(g), opts, [])
    msg = r[-1] if isinstance(r, tuple) else r
    record["exportWarnings"] = [str(v) for v in getattr(msg, "warnings", [])]
    record["exportErrors"] = [str(v) for v in getattr(msg, "errors", [])]
    if record["exportErrors"] or not g.exists():
        raise ValueError(str(record["exportErrors"]))
    for asset_path in sorted(
        u.EditorAssetLibrary.list_assets(folder, recursive=False, include_folder=False)
    ):
        texture = u.load_asset(asset_path)
        if not isinstance(texture, u.Texture2D):
            continue
        dst = textures / (texture.get_name() + ".png")
        task = u.AssetExportTask()
        task.object = texture
        task.filename = str(dst)
        task.automated = True
        task.prompt = False
        task.replace_identical = True
        task.exporter = u.TextureExporterPNG()
        if not u.Exporter.run_asset_export_task(task) or not dst.is_file():
            raise ValueError("Texture export failed " + texture.get_name())
        record["textureData"].append(
            {
                "path": texture.get_path_name(),
                "file": dst.name,
                "sRGB": prop(texture, "srgb"),
                "compression": str(prop(texture, "compression_settings")),
                "flipGreenChannel": prop(texture, "flip_green_channel"),
            }
        )
        del task, texture
    save(dest / "source.json", record)


for tag, asset, folder in [
    (
        "pickup",
        "/Game/VehicleVarietyPack/Skeletons/SK_Pickup",
        "/Game/VehicleVarietyPack/Textures/Pickup",
    ),
    (
        "sedan",
        "/Game/VehicleVarietyVol2/Skeletons/SK_Sedan_01a",
        "/Game/VehicleVarietyVol2/Textures/Sedan",
    ),
]:
    if selection not in ("both", tag):
        continue
    get_one(tag, asset, folder)
    gc.collect()
    opt(lambda: u.SystemLibrary.collect_garbage())

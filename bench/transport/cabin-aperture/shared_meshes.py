"""Copy only the distinct posed attributes of source-compatible street meshes inside Blender."""

import hashlib
import json

import numpy as np


def store_layer(source, target, key):
    src, dst = source.attributes[key], target.attributes[key]
    if (src.domain, src.data_type) != (dst.domain, dst.data_type):
        raise ValueError(f"Layer schema {key} differs")
    dtype, n, field = {
        "FLOAT_VECTOR": ("f4", 3, "vector"),
        "FLOAT2": ("f4", 2, "vector"),
        "FLOAT_COLOR": ("f4", 4, "color"),
        "INT16_2D": ("i2", 2, "value"),
    }[src.data_type]
    v = np.empty(len(src.data) * n, dtype=dtype)
    try:
        src.data.foreach_get(field, v)
    except TypeError:
        if src.data_type != "INT16_2D":
            raise
        v = np.empty(len(src.data) * n, dtype="i4")
        src.data.foreach_get(field, v)
    dst.data.foreach_set(field, v)


def material_slots(mesh):
    return tuple(m.name_full if m else None for m in mesh.materials)


def render_settings(mesh):
    return (
        mesh.use_auto_texspace,
        tuple(mesh.texspace_location),
        tuple(mesh.texspace_size),
        tuple((uv.name, uv.active_render) for uv in mesh.uv_layers),
        mesh.uv_layers.active.name if mesh.uv_layers.active else None,
        mesh.color_attributes.default_color_name,
        mesh.color_attributes.active_color_name,
        mesh.shape_keys is not None,
        mesh.animation_data is not None,
    )


def object_bindings(scene):
    return {
        o.name_full: (
            o.data.name_full,
            tuple(v for row in o.matrix_world for v in row),
            tuple(
                (s.link, s.material.name_full if s.material else None)
                for s in o.material_slots
            ),
            o.pass_index,
        )
        for o in scene.objects
        if o.type == "MESH"
    }


def install(bpy, scene, recipe_file, world_hash):
    raw = recipe_file.read_bytes()
    recipe = json.loads(raw)
    if recipe["sourceSHA256"] != world_hash:
        raise ValueError("The mesh-sharing recipe belongs to a different frozen world")
    bindings = object_bindings(scene)
    if len({row["child"] for row in recipe["pairs"]}) != len(recipe["pairs"]):
        raise ValueError("Duplicate source child mesh")
    installed = []
    for row in recipe["pairs"]:
        original = bpy.data.meshes[row["child"]]
        template = bpy.data.meshes[row["parent"]]
        if original.library or template.library or original.keys() or template.keys():
            raise ValueError("Unregistered linked or custom mesh properties")
        if material_slots(original) != material_slots(template):
            raise ValueError("Different native material slots")
        clone = template.copy()
        for attr in row["different"]:
            store_layer(original, clone, attr)
        clone.update()
        # Native copies also retain the template's already-evaluated generated-texture bounds.
        # Restore the posed source bounds and the source's original automatic/manual selection.
        clone.use_auto_texspace = False
        clone.texspace_location = original.texspace_location
        clone.texspace_size = original.texspace_size
        clone.use_auto_texspace = original.use_auto_texspace
        before, after = render_settings(original), render_settings(clone)
        if before != after:
            changed = [
                (i, v, w) for i, (v, w) in enumerate(zip(before, after)) if v != w
            ]
            raise ValueError(f"Mesh render metadata changed: {row['child']} {changed}")
        if [
            len(clone.vertices),
            len(clone.edges),
            len(clone.polygons),
            len(clone.loops),
        ] != row["dimensions"]:
            raise ValueError("Vertex, edge, face or corner count changed")
        old_name = original.name
        original.user_remap(clone)
        if original.users:
            raise ValueError("Unexpected remaining source mesh references")
        bpy.data.meshes.remove(original)
        clone.name = old_name
        installed.append(clone.name_full)
    if object_bindings(scene) != bindings:
        raise ValueError(
            "Scene object bindings, transforms, material slots or pass identities changed"
        )
    return dict(
        recipeSHA256=hashlib.sha256(raw).hexdigest(),
        worldSHA256=world_hash,
        restoredMeshNames=installed,
        objectBindings=len(bindings),
        plannedSharedBytes=recipe["plannedSharedBytes"],
    )

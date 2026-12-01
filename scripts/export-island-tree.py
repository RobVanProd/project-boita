"""Run with Blender 4.3.2, the verified source blend, then -- <output-directory>."""
import bpy
import json
import sys
from pathlib import Path

if bpy.app.version_string != '4.3.2':
    raise RuntimeError('Use Blender 4.3.2 to reproduce the committed reduction and glTF export.')
output = Path(sys.argv[sys.argv.index('--') + 1])
source = bpy.data.objects['island_tree_02_LOD1']
mesh = source.data.copy()
mesh.calc_loop_triangles()
source_triangles = len(mesh.loop_triangles)
if source_triangles != 322050:
    raise RuntimeError(f'The source LOD changed: {source_triangles} triangles.')
target = bpy.data.objects.new('island_tree_02_biota_lod2', mesh)
bpy.context.scene.collection.objects.link(target)
for obj in list(bpy.data.objects):
    if obj != target:
        bpy.data.objects.remove(obj, do_unlink=True)
bpy.context.view_layer.objects.active = target
target.select_set(True)
modifier = target.modifiers.new('BIOTA_95k_static_lod', 'DECIMATE')
modifier.ratio = 95000 / source_triangles
modifier.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier=modifier.name)
target.data.calc_loop_triangles()
triangles = len(target.data.loop_triangles)
if triangles != 95000:
    raise RuntimeError(f'The derived tree budget changed: {triangles} triangles.')
materials = {}
for triangle in target.data.loop_triangles:
    material = target.material_slots[target.data.polygons[triangle.polygon_index].material_index].name
    materials[material] = materials.get(material, 0) + 1
report = {
    'source': 'island_tree_02_LOD1', 'sourceTriangles': source_triangles, 'target': 95000,
    'triangles': triangles, 'materials': materials,
    'uvSets': [uv.name for uv in target.data.uv_layers],
    'bounds': [[min(v.co[i] for v in target.data.vertices), max(v.co[i] for v in target.data.vertices)] for i in range(3)],
}
output.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(output / 'island_tree_02_biota.gltf'), export_format='GLTF_SEPARATE',
    use_selection=True, export_materials='PLACEHOLDER', export_yup=True,
    export_texcoords=True, export_normals=True, export_tangents=False,
)
(output / 'geometry-audit.json').write_text(json.dumps(report, indent=2))
print('BIOTA tree export:', json.dumps(report))

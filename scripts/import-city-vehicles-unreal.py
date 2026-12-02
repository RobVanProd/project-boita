"""Run inside UnrealEditor-Cmd's PythonScript commandlet, via import-city-vehicles.py."""
import json
import os
import struct
import tempfile
import traceback
from pathlib import Path

import unreal


def material_details(material):
    item = {'name':material.get_name(),'asset':material.get_path_name(),'parents':[],'scalars':{},'vectors':{},'textures':{}}
    parent = material
    while isinstance(parent, unreal.MaterialInstance):
        parent = parent.get_editor_property('parent')
        if not parent: break
        item['parents'].append(parent.get_path_name())
    if isinstance(material, unreal.MaterialInstanceConstant):
        edit = unreal.MaterialEditingLibrary
        for key in edit.get_scalar_parameter_names(material):
            item['scalars'][str(key)] = edit.get_material_instance_scalar_parameter_value(material,key)
        for key in edit.get_vector_parameter_names(material):
            v = edit.get_material_instance_vector_parameter_value(material,key)
            item['vectors'][str(key)] = [v.r,v.g,v.b,v.a]
        for key in edit.get_texture_parameter_names(material):
            t = edit.get_material_instance_texture_parameter_value(material,key)
            if t: item['textures'][str(key)] = t.get_path_name()
    return item


def export_textures(folder, mats):
    folder.mkdir(exist_ok=True)
    paths = {v for m in mats.values() for v in m['textures'].values()}
    with tempfile.TemporaryDirectory(dir=folder.parent) as tmp:
        stage = Path(tmp)
        for path in sorted(paths):
            # Only the vehicle's own source atlases. Shared procedural dirt/noise
            # and engine default textures belong to the Unreal master shader.
            if '/Texture/T_veh' not in path or '/vehicle' not in path: continue
            texture = unreal.EditorAssetLibrary.load_asset(path)
            output = stage/(texture.get_name()+'.png')
            task=unreal.AssetExportTask()
            task.object=texture; task.filename=str(output); task.automated=True; task.prompt=False
            task.replace_identical=True; task.exporter=unreal.TextureExporterPNG()
            success = unreal.Exporter.run_asset_export_task(task)
            # Unreal writes source virtual textures as one PNG per authored UDIM.
            if not success or not (output.exists() or list(stage.glob(output.stem+'.1[0-9][0-9][0-9].png'))):
                raise RuntimeError('Source texture export failed: '+path)
        generated = {f.name for f in stage.glob('*.png')}
        for f in stage.glob('*.png'): f.replace(folder/f.name)
        for stale in folder.glob('T_veh*.png'):
            if stale.name not in generated: stale.unlink()


def execute(job):
    library = unreal.EditorAssetLibrary
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    registry.search_all_assets(True)
    if any(e.get('staticAssembly') for e in job['vehicles']):
        unreal.EditorLoadingAndSavingUtils.new_blank_map(False)
    reports = []
    for entry in job['vehicles']:
        path = entry['sourceAsset']
        obj = library.load_asset(path)
        if not obj:
            raise RuntimeError('Cannot load ' + path)
        options = unreal.GLTFExportOptions()
        options.set_editor_property('export_uniform_scale', .01)
        options.set_editor_property('default_level_of_detail', entry.get('lod', 0))
        options.set_editor_property('export_source_model',False)
        options.set_editor_property('export_vertex_skin_weights', True)
        options.set_editor_property('export_animation_sequences', False)
        options.set_editor_property('export_cameras', False)
        options.set_editor_property('export_lights', False)
        bake_mode = unreal.GLTFMaterialBakeMode.DISABLED if job.get('geometryOnly') else unreal.GLTFMaterialBakeMode.USE_MESH_DATA
        options.set_editor_property('bake_material_inputs', bake_mode)
        pixels = entry.get('textureSize', 1024)
        options.set_editor_property('default_material_bake_size', unreal.GLTFMaterialBakeSize(x=pixels, y=pixels, auto_detect=False))
        actors = []
        component_report = []
        material_report = {}
        original_actor = None
        if isinstance(obj, unreal.Blueprint):
            actor_class = library.load_blueprint_class(path)
            actor_system = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
            spawned = actor_system.spawn_actor_from_class(actor_class, unreal.Vector(0, 0, 0))
            if not spawned:
                raise RuntimeError('Cannot instantiate ' + path)
            original_actor = spawned
            hierarchy = [spawned, *spawned.get_all_child_actors(True)]
            if entry.get('staticAssembly'):
                # City Sample's 21 KB skeletal mesh drives sockets. The visible
                # sheet-metal body, glazing and four tyres are static components.
                # Snapshot their evaluated transforms and material overrides, so
                # the browser receives the authored assembly without Chaos physics.
                for actor in hierarchy:
                    for component in actor.get_components_by_class(unreal.StaticMeshComponent):
                        mesh = component.get_editor_property('static_mesh')
                        if not mesh or not component.get_editor_property('visible') or component.get_editor_property('hidden_in_game'):
                            continue
                        t = component.get_world_transform()
                        name = mesh.get_name()
                        duplicate = actor_system.spawn_actor_from_class(unreal.StaticMeshActor, t.translation, t.rotation.rotator())
                        duplicate.set_actor_label(name)
                        target = duplicate.static_mesh_component
                        target.set_mobility(unreal.ComponentMobility.MOVABLE)
                        target.set_static_mesh(mesh)
                        duplicate.set_actor_transform(t, False, True)
                        materials = []
                        for i in range(component.get_num_materials()):
                            material = component.get_material(i)
                            if material:
                                target.set_material(i, material)
                                materials.append(material.get_name())
                                if material.get_name() not in material_report:
                                    material_report[material.get_name()] = material_details(material)
                        actors.append(duplicate)
                        # Some commandlets load StaticMeshEditor without creating
                        # its window-backed subsystem. This read-only query only
                        # accesses the supplied mesh's section info map.
                        meshes = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem) or unreal.get_default_object(unreal.StaticMeshEditorSubsystem)
                        lod = min(entry.get('lod',0), mesh.get_num_lods()-1)
                        section_slots = [meshes.get_lod_material_slot(mesh,lod,s) for s in range(mesh.get_num_sections(lod))]
                        section_materials = [component.get_material(s).get_name() for s in section_slots]
                        component_report.append({'node':name,'mesh':mesh.get_path_name(),'materials':materials,
                                                 'lod':lod,'sectionSlots':section_slots,'sectionMaterials':section_materials,
                                                 'socket':str(component.get_attach_socket_name()),
                                                 'ueCentimetres':[t.translation.x,t.translation.y,t.translation.z]})
                if len(actors) < 6:
                    raise RuntimeError('Incomplete vehicle body, glass and four wheel assembly: '+str(component_report))
                (Path(job['work']) / (entry['id'] + '-components.json')).write_text(json.dumps(component_report, indent=2))
                (Path(job['work']) / (entry['id'] + '-materials.json')).write_text(json.dumps(material_report, indent=2))
            else:
                actors = hierarchy
            obj = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
        output = str(Path(job['work']) / (entry['id'] + '.glb'))
        result = unreal.GLTFExporter.export_to_gltf(obj, output, options, actors)
        messages = result[-1] if isinstance(result, tuple) else result
        warnings = [str(v) for v in getattr(messages, 'warnings', [])]
        errors = [str(v) for v in getattr(messages, 'errors', [])]
        if errors or not Path(output).exists() or Path(output).stat().st_size < 64:
            raise RuntimeError(f'{path}: {errors} {warnings}')
        if component_report:
            with open(output,'rb') as f:
                f.seek(12); length = struct.unpack('<I',f.read(4))[0]; f.seek(20)
                document = json.loads(f.read(length))
            material_ids = {}
            for component in component_report:
                node = next(n for n in document['nodes'] if n.get('name') == component['node'])
                primitives = document['meshes'][node['mesh']]['primitives']
                # r5.8 GLTFDelayedMeshTasks groups the selected LOD's
                # nonempty sections by original material-slot index, ascending.
                sections = [component['materials'][index] for index in sorted(set(component['sectionSlots']))]
                if len(sections) != len(primitives):
                    raise ValueError(f"{component['node']}: {len(primitives)} primitives vs {len(sections)} source sections")
                for prim, name in zip(primitives, sections):
                    key = str(prim['material']); detail = dict(material_report[name])
                    detail['parent'] = detail['parents'][0].split('.')[-1] if detail['parents'] else name
                    if key in material_ids and material_ids[key]['name'] != name:
                        raise ValueError(f'Conflicting original UE material slots for glTF material {key}')
                    material_ids[key] = detail
            (Path(job['work'])/(entry['id']+'-slots.json')).write_text(json.dumps({'materials':material_ids},indent=2))
        reports.append({'id':entry['id'], 'sourceAsset':path, 'components':component_report, 'warnings':warnings})
        if job.get('sourceAtlases'):
            export_textures(Path(job['work']) / (entry['id']+'-textures'),material_report)
        if original_actor:
            if entry.get('staticAssembly'):
                for duplicate in actors: actor_system.destroy_actor(duplicate)
            actor_system.destroy_actor(original_actor)
    return reports


job_path = Path(os.environ['BIOTA_CITY_VEHICLE_JOB'])
job = json.loads(job_path.read_text(encoding='utf-8-sig'))
result_path = Path(job['work']) / 'unreal-report.json'
try:
    result_path.write_text(json.dumps({'vehicles':execute(job)}, indent=2))
except BaseException:
    result_path.write_text(json.dumps({'error':traceback.format_exc()},indent=2))
    raise

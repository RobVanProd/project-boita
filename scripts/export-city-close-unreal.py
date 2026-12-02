"""Unreal Editor commandlet used by import-city-close.py to export the authored truck body."""

import os
from pathlib import Path

import unreal

source = "/Game/CitySampleVehicles/vehicle04_Truck/Mesh/SM_vehTruck_vehicle04_No_Wheel"
mesh = unreal.EditorAssetLibrary.load_asset(source)
if not isinstance(mesh, unreal.StaticMesh):
    raise ValueError("Missing City Sample source body: " + source)

options = unreal.GLTFExportOptions()
options.export_uniform_scale = 0.01
options.export_source_model = True
options.default_level_of_detail = 0
options.export_vertex_colors = True
options.bake_material_inputs = unreal.GLTFMaterialBakeMode.DISABLED
options.export_animation_sequences = False
options.export_vertex_skin_weights = False
options.export_cameras = False
options.export_lights = False
options.texture_image_format = unreal.GLTFTextureImageFormat.NONE

destination = Path(os.environ["BIOTA_PICKUP_SOURCE_STUDY"]) / "authored-static-body.glb"
result = unreal.GLTFExporter.export_to_gltf(mesh, str(destination), options, [])
messages = result[-1] if isinstance(result, tuple) else result
errors = [str(error) for error in messages.errors]
if errors or not destination.is_file():
    raise RuntimeError(f"Source-model export failed: {errors}")

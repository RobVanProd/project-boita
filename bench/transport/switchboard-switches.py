from pathlib import Path
import os, json
import unreal as u

out = Path(os.environ["BIOTA_SWITCHBOARD_WORK"]).resolve()
selection = os.environ.get("BIOTA_SWITCHBOARD_MODEL", "both")
if selection not in {"both", "pickup", "sedan"}:
    raise ValueError("BIOTA_SWITCHBOARD_MODEL must be pickup, sedan or both")

sedit = u.get_editor_subsystem(u.SkeletalMeshEditorSubsystem)
for key in ("pickup", "sedan"):
    if selection not in ("both", key):
        continue
    j = json.loads((out / key / "source.json").read_text())
    mesh = u.load_asset(j["source"])
    lod = sedit.get_lod_count(mesh)
    data = {
        "lodCount": lod,
        "vertices": [sedit.get_num_verts(mesh, i) for i in range(lod)],
        "materials": {},
    }
    for x in j["slots"]:
        spec = x["material"]
        asset = u.load_asset(spec["path"])
        slot = data["materials"][spec["name"]] = {}
        if isinstance(asset, u.MaterialInstanceConstant):
            for expression in spec["expressions"].values():
                if expression["class"] == "MaterialExpressionStaticSwitchParameter":
                    name = expression["parameter_name"]
                    slot[name] = (
                        u.MaterialEditingLibrary.get_material_instance_static_switch_parameter_value(
                            asset, name
                        )
                    )
    (out / key / "switches.json").write_text(json.dumps(data, indent=2))

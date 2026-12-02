# Incorporate the optional Switchboard lab vehicles

The single-cab pickup comes from [Vehicle Variety Pack](https://www.fab.com/listings/dc1ada50-2523-44b1-b0e2-a72d14076fb4). The sedan comes from [Vehicle Variety Pack Volume 2](https://www.fab.com/listings/591e3b3f-9d49-4cd2-8e28-d471c1a10cab). Install the assets you have obtained in a local Unreal Editor project with the Python Editor Script, Editor Scripting Utilities and glTF Exporter plugins enabled. The export scripts read the original mesh, material instances, texture settings and static switches from the mounted packages.

To convert just one pack, set `BIOTA_SWITCHBOARD_MODEL` to `pickup` or `sedan` before running either Unreal script and run only its matching packing command. The default exports both packs.

The examples use PowerShell from the repository root. Set the editor and project paths to your installation. Use Python with NumPy, SciPy and Pillow for the packing step. Raw source exports and incorporated GLBs stay in your private working directory.

```powershell
$editor = 'PATH/TO/UnrealEditor-Cmd.exe'
$project = 'PATH/TO/MyVehicles.uproject'
$env:BIOTA_SWITCHBOARD_WORK = (New-Item -ItemType Directory -Force 'bench/results/switchboard-source').FullName
$export = (Resolve-Path 'bench/transport/export-switchboard.py').Path
$switches = (Resolve-Path 'bench/transport/switchboard-switches.py').Path
& $editor $project '-run=pythonscript' "-script=$export" '-unattended' '-nop4' '-NullRHI'
if ($LASTEXITCODE) { throw "Unreal mesh and material export failed ($LASTEXITCODE)" }
& $editor $project '-run=pythonscript' "-script=$switches" '-unattended' '-nop4' '-NullRHI'
if ($LASTEXITCODE) { throw "Unreal material-switch export failed ($LASTEXITCODE)" }
$env:BIOTA_LAB_VEHICLES = (New-Item -ItemType Directory -Force 'bench/results/switchboard-lab').FullName
python bench/transport/pack-switchboard.py $env:BIOTA_SWITCHBOARD_WORK pickup $env:BIOTA_LAB_VEHICLES
python bench/transport/pack-switchboard.py $env:BIOTA_SWITCHBOARD_WORK sedan $env:BIOTA_LAB_VEHICLES
npm run build
npm run build:lab
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open [the pickup camera](http://127.0.0.1:4173/lab/?labView=pickup&labVehicle=pickup) and select a model in the Vehicle menu. A lab build copies only the incorporated GLBs and their manifest into the local preview. It verifies each loaded vehicle against its manifest digest and registers its geometry with the wet-road reflection pass. Both wheel sets align at their measured axle centres. Production street traffic is configured separately.

The original 2048-pixel material bake produced pickup SHA-256 `ce3b9bf4ac6605a7ed1f6a5b6f3271546c3745670db788a53a3eea3b0874c955` and sedan `b44775834b4dfbed36738f62464fd4f34fe95dd93389b2989b10ec1dd30dbf65`. Publisher revisions or exporter/texture encoder versions can change these values. Preserve input records, including the material and switch JSON, to compare later runs.

The close-detail City Sample option uses a separate, model-specific shell and the standard City Sample vehicle installation. The [City close-detail importer](../../scripts/import-city-close.py) produces two outputs. The geometry-only street model is written to its `--output` path. The complete rig with its original materials and wheels is written to `city-04-close-shell.glb` in its `--work` directory. After running the importer with the licensed inputs listed in its `--help`, install that complete rig into the same private directory as the other lab vehicles and rebuild the lab.

```powershell
python bench/transport/install-lab-city-close.py bench/results/city-close-rebuild/city-04-close-shell.glb $env:BIOTA_LAB_VEHICLES
npm run build:lab
```

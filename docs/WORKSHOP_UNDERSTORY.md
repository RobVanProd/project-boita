# Woodland floor around the service lot

The western grove and the north and south fence margins had long, almost uniform green openings. The new floor breaks those openings into rooted sward, dry blades, exposed soil and fallen leaves. The same sampled habitat places the short runners and chooses the ground pigment, normals and roughness beneath them. The curled leaves follow traced outlines from the photographed atlas. Each leaf seats on the actual terrain triangles under the canopy.

The first trial changed the overhead image but yielded only 0.61 mean absolute display-luminance difference in the registered noon standing patch. Its broad patterns ran in bands. The revised treatment uses irregular colonies and physically lifted leaf edges. The independent still review found the overhead gain most visible and a smaller improvement at standing height. Soft mottling and a few flat-looking leaves remain visible.

## Measurements

The static lighting bake area-averages the underlying sward and litter, consistent with the rest of the ground detail below its 1.25 m voxel size. The same three existing surface surveys supply the sward, stubble and substrate below the canopy litter. The installed source-file, large geometry, oak, shoreline and east-bank fingerprints match the preceding field. The new BIR2 field changes 209,058 of 7,335,674 decoded bytes.

The authored floor has 8,394 separate runner segments planted outside the fence and paved footprints. Ground contact follows the rendered support, with the curl bounded to 1.5 through 28.5 mm at leaf vertices. The pale, sparse regions farther from the lot remain outside this treatment.

## Integrated native captures

![Previous and revised woodland floor under the same overhead camera at noon and in wet weather](media/workshop-floor/overview.jpg)

![Matched standing-height grove and fence-margin views](media/workshop-floor/at-grade.jpg)

Eight views of the integrated High build completed on the RX 7800 XT at native 1920 x 1080 with the installed City Sample fleet. The captures include both weathers at standing height and overhead, the wet fence, ordinary V2 traffic, V4 water and the approved V5 steering grip. The exact runtime files and assets at tested source `e7fbdc8` match production `8de3ee5`. A separate six-second V2 recording retained 202 callback timestamps. It is a scoped motion check. The full integrated route timing gate remains open. [Camera, build, frame and motion fingerprints](media/workshop-floor/capture.json) | [Complete native view receipts](media/workshop-floor/native-receipts.json.gz)

| Registered view | Mean absolute display luma change | Added submitted draws | Added submitted triangles |
| --- | ---: | ---: | ---: |
| Overhead noon, west grove | 10.173 | 23 | 301,156 |
| Overhead wet, north clearing | 7.774 | 23 | 301,156 |
| Standing noon, grove floor | 2.352 | 15 | 272,134 |
| Standing wet, grove floor | 3.485 | 15 | 272,134 |
| Wet fence ground | 8.981 | 10 | 181,164 |
| V2 road control | 0.262 | 8 | 83,838 |
| V4 water control | 0.119 | 0 | 0 |

Luminance changes use fixed crops and 8-bit display values. Counts cover all submitted passes in each view. The native screenshots and independent still review establish a local woodland improvement. At overhead distance parts of the open ground still read as soft patches. The ground outside this site and the wider coastal scene retain separate visual gates.

## Reproduction

Test with the existing City Sample fleet and High WebGPU. Use the same weather, exposure and fixed registered camera recipes on each build. The two additional files used by the workspace runner and image scorer are under bench/transport.

~~~powershell
node --import tsx scripts/bake-irradiance.ts
npm run build
$env:BIOTA_ADDITIONAL_POSES='bench/transport/workshop-floor-poses.json'
node bench/transport/holdout-capture.mjs $url $dir $bundle still-V1-noon still-V1-wet workshop-floor-noon workshop-floor-wet workshop-fence-wet still-V2-noon still-V4-noon
python bench/transport/workshop-floor-report.py $previous $current $report
node --import tsx --test tests/bank-ground.test.ts
~~~

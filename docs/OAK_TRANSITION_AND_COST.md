# Oak fallback, changing weather and local rendering cost

The weather-specific oak receiver passed nine static regions. A native full-street control now verifies that a rejected input preserves the original tree and that explicit fallback restores the ordinary opaque, albedo and diffuse output. A repeated-shutter control also verifies the restored overcast image once current and previous wind agree. The source revision is `ed73a17`. Both arms use the same diagnostic module, the same private fleet and the 512² overcast sky package. [Static results and package budget](OAK_CURRENT_STREET_REFERENCE.md)

## Missing input and field fallback

After intentionally corrupting the scalar solar texture, the study rejected its SHA-256 digest. The stage verifies that the original geometry, material and lighting hook retained their JavaScript identities. The study now assigns the UV-mapped geometry only after decoding and checking all the required data. At the original overcast camera, all 8,440 registered wood pixels had identical opaque, albedo and indirect diffuse luminance to the bare tree. The final temporal difference averaged 0.0127% of mean bare luminance. [Rejected-input receipt](media/oak-current-reference/transition/missing.json.gz) · [Fixture shader patch against ed73a17](media/oak-current-reference/transition/receiver-atomic.patch)

The explicit fallback sets surface-receiver weight to zero and allows normal screen-space diffuse replacement with weight one. The attached tree reproduced the bare opaque, diffuse and albedo channels exactly at the registered overcast camera and after switching to sunset. The temporal differences, relative to the mean luminance of the corresponding bare frame, averaged 0.0044% at the initial overcast camera and 0.0717% at sunset. Weights of 0.25, 0.50 and 0.75 were also checked against linear interpolation between the endpoints while the camera, wind and weather remained fixed. These are settled blend weights. A continuous weather transition has its own temporal behavior. [All blend weights and fallback stages](media/oak-current-reference/transition/fallback.json) · [Bare page](media/oak-current-reference/transition/bare.json.gz) · [Attached page](media/oak-current-reference/transition/attached.json.gz)

## First return control

![Absolute resolved luminance differences after restoring the overcast camera and time](media/oak-current-reference/transition/return.png)

Both panels compare the original 42 s overcast capture with the return to overcast and 42 s after sunset at 44 s. Blue denotes zero change, yellow denotes a change of 0.015 scene-linear luminance or more, and gray is outside the frozen mask. Within each arm the camera, current time, wind, solar direction, weather, receiver and SSGI weights match. The harness resets temporal jitter to index zero, supplies SSGI frame IDs 1000 through 1063 and verifies 64 updates before each temporal readback.

Pre-temporal opaque, diffuse and albedo match exactly on return. Settled luminance changes by 8.65% of its mean with the bare field and 8.61% with the attached receiver. Their per-pixel signed changes correlate at 0.941. Eighty-four percent of nonzero bare changes retain their sign in the attached arm. The return differences are not identical: subtracting the paired bare change leaves 4.68% mean absolute difference relative to the attached starting frame. The result supplies a repeated-control discrepancy and cannot establish a working dynamic weather transition. [Matching state, pixel correspondence and projected wood velocity](media/oak-current-reference/transition/history.json)

The two captures use different previous wind states. The initial oak fixture advances the wind clock at 42 s twice. After the weather round trip, a single update jumps from the preceding sunset at 44 s to overcast at 42 s. A vegetation update first copies the current clock and wind into the previous uniforms. With the normal simulation loop stopped, repeated pipeline draws do not update those values. The analytic deformation reproduces all 93,336 original wood positions exactly. Reprojecting the preceding 44 s, wind 0.7 positions to the current 42 s, wind 0.9 positions gives 0.053, 0.182 and 0.555 sensor pixels of displacement at the median, p90 and p99. The maximum is 0.667 pixels. The transition study did not record the native velocity target. The independent shutter test below measures the actual velocity buffer after restoring the time once and twice.

At moving times 42.25, 43 and 44 s the harness compared ordinary lighting to baked ambient illumination with live shadow cascades. The captures are paired native images; evaluating physical fidelity at those poses requires pose-matched references. The sky and sun direction in this renderer change when a weather preset commits. Simulation time changes the selected vegetation pose.

## Settled previous wind restores the image

![Actual scene velocity and returned oak luminance after one and two simulation updates](media/oak-current-reference/transition/shutter.png)

Both arms keep the camera fixed. Each begins with an overcast 42 s shutter and a repeated static shutter, proceeds to sunset at 44 s, then returns to overcast at 42 s. The first return updates the simulation once. The second updates it once more at exactly the same time. The harness reads the current production velocity attachment directly after the temporal readback and before any material inspection draw. It converts the stored NDC displacement to 320 × 180 sensor pixels. The same initial temporal jitter and 64 SSGI phase IDs apply to every capture. [Bare chronology](media/oak-current-reference/transition/shutter-bare.json.gz) · [Attached chronology](media/oak-current-reference/transition/shutter-attached.json.gz)

| Shutter | Native median / p99 / max motion | Bare resolved error against first shutter | Attached resolved error against first shutter |
| --- | --- | ---: | ---: |
| Repeated initial | 0 / 0.00031 / 0.00052 px | 0.427% | 0.488% |
| Return after one update | 0.05354 / 0.55894 / 0.67266 px | 8.628% | 8.548% |
| Return after two updates | 0 / 0.00031 / 0.00052 px | 0.427% | 0.488% |

**The settled return exactly reproduced the repeated initial shutter on every registered wood pixel.** All RGBA values of the velocity, resolved image, albedo, diffuse and opaque buffers matched across the 8,440 selected pixels in both arms. Outside this mask, the full-sensor maximum resolved difference was 0.01099 in one channel. The previous-wind mismatch explains the oak-specific discrepancy in the stopped-loop fixture. Ordinary frame drawing advances all simulation systems every frame, including frozen frames. These results validate the sampled static return; moving-branch illumination still needs independent references at the corresponding poses. [Full control summaries](media/oak-current-reference/transition/shutter.json) · [Registered per-pixel motion and luminance](media/oak-current-reference/transition/shutter-pixels.csv.gz)

## Warm orbit on the RX 7800 XT

The full-street study uses a 1,920 × 1,080 high-profile foreground Chrome window. A 120-frame route follows a half-radian orbit around the existing oak with its animation clock stepping at 30 Hz. The first whole orbit warms the resources. Each uninstrumented arm then repeats all 120 camera and wind samples three times. CPU submission surrounds the renderer call. Each measured pass-timing arm uses a separate page and three registered 24-frame windows within the orbit. The pass sum omits gaps; the elapsed timestamp span includes them.

| Median measurement | Ordinary field | Attached receiver and live solar |
| --- | ---: | ---: |
| Uninstrumented frame interval | 16.70 ms | 16.70 ms |
| CPU submission | 13.10 ms | 13.10 ms |
| GPU pass sum | 10.94 ms | 10.98 ms |
| First-to-last GPU timestamp span | 16.45 ms | 16.52 ms |
| GPU passes | 23 | 23 |

Uninstrumented p95 frame interval was 16.72 versus 16.80 ms. CPU p95 submission was 14.40 versus 14.70 ms, and GPU p95 elapsed span was 18.61 versus 18.28 ms. These four short pages describe one camera orbit with one measured tree. Cost of a full island of receivers, first-use loading, ordinary tour p95 and production weather switching remain unmeasured. [Timing tables and percentiles](media/oak-current-reference/transition/orbit-cost.json) · [Bare frame times](media/oak-current-reference/transition/cost-bare.json.gz) · [Attached frame times](media/oak-current-reference/transition/cost-attached.json.gz) · [Bare timestamps](media/oak-current-reference/transition/gpu-bare.json.gz) · [Attached timestamps](media/oak-current-reference/transition/gpu-attached.json.gz)

## Reproduction

Build the registered study as in the static guide, with `BIOTA_OAK_RECEIVER_OVERLAY` pointing to the shader produced by applying the archived atomic-assignment patch to a clean release copy. The tested JS SHA-256 is `501ecca76bf4f6a9ce1c181326894f75e8c849542dd31c0c41bf267af11e84ca`. Put the weather-specific 512² sky package in a local bank directory. Launch each mode sequentially to give it a separate native page.

```powershell
foreach ($mode in 'missing','bare','attached','cost-bare','cost-attached','gpu-attached','gpu-bare') {
    node bench/transport/oak-transition-native.mjs $studyURL $overcastBank "$result/$mode" overcast $mode
}
python bench/transport/oak-transition-score.py $result docs/media/oak-gate/registration/overcast-bark.png "$result/fallback.json"
python bench/transport/oak-orbit-cost.py $result "$result/orbit-cost.json"
```

For the five-shutter wind-history control, enable `BIOTA_OAK_HISTORY=1` and run the bare and attached modes of the same command into separate output directories. Run `python bench/transport/oak-return-score.py RESULT docs/media/oak-gate/registration/overcast-bark.png REPORT` to regenerate the summary and paired CSV.

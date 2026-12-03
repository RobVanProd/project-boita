# V7 windshield and cabin transfer

The production screen-space donor accepts reflected radiance from the front pane. Correcting the order of the diffuse-light update changes mean absolute luminance by 0.72% across the 639 sampled backings. Reflectivity and transmitted backing radiance vary sharply across the view.

![Same V7 windshield crop with the production and deferred optical composition](media/pane-transfer/comparison.jpg)

| Backing | Rays | Reflected Y | Transmitted Y | Reflection share | Mean absolute compositor change / mean current Y |
| --- | ---: | ---: | ---: | ---: | ---: |
| All covered backings | 639 | 0.04783 | 0.02044 | 70.1% | 0.72% |
| Scanned facial skin | 7 | 0.03908 | 0.07492 | 34.3% | 5.82% |
| Hair | 5 | 0.05407 | 0.00598 | 90.0% | 0.51% |
| Cotton shirt | 45 | 0.02787 | 0.04197 | 39.9% | 0.99% |
| Dashboard | 348 | 0.04059 | 0.01723 | 70.2% | 0.69% |
| Windshield gasket | 69 | 0.09631 | 0.00486 | 95.2% | 0.10% |

Y is mean scene-linear outgoing luminance. Reflection share uses the ratio of summed contributions. The transmitted term includes all light returned by the opaque backing. Seven rays hit the original scanned facial mesh. This sample is too sparse to characterize all face pixels or distinguish incident sky, sun and wall bounce. The dashboard partly dominates the aggregate because it occupies much more of the sampled pane.

## Independent controls

| Backing | Rays | Mean measured F | Donor change for black to white | Predicted change | Mean signed change in composed Y |
| --- | ---: | ---: | ---: | ---: | ---: |
| street | 639 | 0.23465 | 0.07806 | 0.07809 | +0.000474 |
| gray18 | 90 | 0.22474 | 0.20793 | 0.20801 | +0.000700 |
| gray72 | 90 | 0.22474 | 0.22022 | 0.22028 | +0.002787 |

All three arms retained the four ordinary MRTs. Backing metadata remained unchanged and the 35 outside-pane samples reproduced the production composite. The luminance share from pane reflection is largest on the dark rubber gasket. The more luminous face and shirt transmit substantially more light. These differences are local. The experiment supports preserving the current production optics and keeping this compositor change experimental.

The cut uses the ordinary full fleet and close geometry with a private readback hook. V7, noon, seed 20261201, simulation time 42 s, high profile and 1920 × 1080. Native adapter {'vendor': 'amd', 'architecture': 'rdna-3', 'device': '', 'description': ''}.

Base revision `91383cb888b28ca26cf6c24b017a31b0e5c6e648`. Fixture bundle SHA-256 `84ee3e051a70f6c43b8dd61eb4c5780d4ee3dd7a0e11be4abb7b0ee7c59a0d79`. The native outputs exclude display exposure, bloom, atmospheric fog and temporal resolve. Each side shows the same method of converting unexposed scene-linear RGB to sRGB. Transfer-order evidence is specific to this registered cut.

[Numeric breakdown](media/pane-transfer/optical-components.json) · [Native receipt](media/pane-transfer/fixture.json.gz) · [All labelled production rays](media/pane-transfer/street-samples.json.gz) · [Original current crop](media/pane-transfer/street-current.png) · [Deferred comparison crop](media/pane-transfer/street-deferred.png)

## Measurement and reproduction

The zero-optical-weight control leaves the windshield in the sunlight shadow pass. Two further controls replace its reflected radiance with black or unit white at the original Fresnel weight. Their difference measures the optical weight at each pixel. Each tagged ray intersects the actual windshield and the closest opaque hero-car surface behind it. The calculation retains the measured reflection once and transmits the opaque screen-space correction. In symbols, the counterfactual is `C_glazed + (1 − F) × (L_opaque − C_opaque)`. Both native cabin states average the same twelve SSGI phases. Each matte backing compares a single matched phase. The capture runner rejects software adapters and missing close geometry. The code records receiver metadata separately from visible beauty.

The four main RGBA16F attachments already occupy 32 bytes per pixel. This control uses readbacks to evaluate the change in operation order. A production version would need a late depth-tested, one-colour windshield draw before temporal resolve. Performance and motion of such a production pass were outside this experiment. The estimate on a fixed view leaves the separately calibrated Fresnel, captured local environment, opaque lighting, physical sun shadow, and suspension of temporal and display processing explicit.

[Exact fixture source patch](media/pane-transfer/fixture.patch) · [18% card rays](media/pane-transfer/gray18-samples.json.gz) · [72% card rays](media/pane-transfer/gray72-samples.json.gz)

To reproduce the recorded fixture, use a separate checkout at the base revision above and apply the linked patch with `git apply`. Install the repository's pinned dependencies and provide its normal private City Sample package. The repository supplies the public scanned driver and hero vehicle. Commands and native capture options are in `bench/transport/PANE_TRANSFER_STUDY.md` inside the patch. The native runner accepts the expected JS SHA-256 and a loopback URL. The capture harness is deliberately absent from the ordinary production build.

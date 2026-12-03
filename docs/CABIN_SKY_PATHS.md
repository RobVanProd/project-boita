# Direct sky through the driver’s windows

At noon on the registered 42-second passage, tracing light through the driver’s actual window openings brings the side view within **+2.47%** of the path-traced direct-sky mean. The frontal view still exceeds its reference by **12.35%**. The experiment covers upward direct sky at the 36 registered skin locations. The separate cabin study measures diffuse bounce. [Raw comparison and source fingerprints](media/cabin-street/sky-check.json) · [Matched daylight study](CABIN_STREET_CLOSURE.md)

| Street seen by the rays | V5 side, 16 receivers | V7 front, 20 receivers |
| --- | ---: | ---: |
| Shell and glass, clear exterior | 0.14202 | 0.18818 |
| Sheltered by rigid street and traffic | 0.13380 | 0.17457 |
| Including vegetation, treating whole leaf cards as opaque | 0.04145 | 0.11200 |
| Including vegetation with its photographed cutouts | 0.07052 | 0.12845 |
| Cycles direct diffuse sky | 0.06882 | 0.11433 |

Values are scene-linear Rec.709 luminance on a unit diffuse receiver. Of 16,384 launched side rays, 2,201 escaped upward without a diffuse interaction. In front, 6,624 of 20,480 did so. Each escaped path retains its origin, sampled direction and transmission through the sheet. The independent estimate weights the same HDR sky by that throughput, the eligible rigid hits and the wind-deformed vegetation’s actual cutout coverage, then divides by **all** launched paths. Treating the whole atlas sheet as opaque would produce a V7 mean closer to Cycles while losing the measured side illumination and the real shapes of openings. Agreement on one camera does not validate that substitution. [Cutout and blocker controls](CABIN_STREET_FOLIAGE.md)

The reference and estimator assign some specular glass paths differently. The exterior ray test also omits several surface classes present in Cycles. Its remaining frontal error requires investigation at individual sample locations. The stronger side result establishes a useful directional mechanism at this pose. A production fix still needs other headings, sky conditions, diffuse bounce and measured frame cost.

## Reproduction

Use the registered ray directory from the twelve-case cabin test, the repository’s checked-in evidence and its pinned production sky texture. The lightweight scorer needs NumPy and Pillow. It checks the raw ray and blocker digests and verifies that the traced ray count and weighted rigid obstruction agree with the vegetation experiment before applying its cutout result. [Scoring code](../bench/transport/cabin-aperture/sky-check.py) · [Registration procedure](CABIN_STREET_TRANSPORT.md)

```powershell
python bench/transport/cabin-aperture/sky-check.py bench/results/cabin-registered docs/media/cabin-street bench/results/cabin-registered/sky-check.json
```

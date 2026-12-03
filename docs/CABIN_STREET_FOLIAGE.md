# Foliage outside the driver's windows

At clear noon on the first station pass, the visible cutouts, branches and other traced street blockers remove **50.3%** of the upward direct-sky luminance entering the V5 skin witnesses and **31.7%** entering V7. At the opposite heading these fractions are **53.6%** and **51.1%**. Applying a single cabin-darkening factor would discard this directional information. [Native driver views and receiver locations](CABIN_STREET_TRANSPORT.md)

| Pose and noon sky | Rigid street and fleet only | With every vegetation triangle opaque | With actual leaf cutouts |
| --- | ---: | ---: | ---: |
| V5 side, 42 s | 5.8% | 70.8% | 50.3% |
| V7 frontal, 42 s | 7.2% | 40.5% | 31.7% |
| V5 side, 101.5 s | 6.9% | 60.6% | 53.6% |
| V7 frontal, 101.5 s | 4.0% | 69.3% | 51.1% |

The three columns use identical outgoing window paths. The new calculation uses the audited `ed73a17` native donor package, SHA-256 `4e9f09b7b1df74f4fdb1e08e8be18a68b443f450a68dfd4b52ef2053f5eb857b`. It restores the geometry and planting transforms, each material's alpha cutoff, the decoded atlas pixels, UV wrapping and orientation, and the actual time and weather-specific wind displacement. A vertical bounds test retains 5.21 million planted triangles capable of intersecting the strictly ascending rays. On the 12 registered views, switching the alpha lookup from bilinear to nearest changes the blocked fraction by less than 0.6 percentage point. [All poses, weather and first-hit material results](media/cabin-street/foliage-visibility.json)

These fractions count unobstructed paths to the photographed sky. Branches and living tissue can return other radiance to the windows, including diffuse light scattered through the leaves. That contribution requires a separate transport measurement. The two rigid control groups also omit other surface classes. This experiment measures how foliage changes direct sky visibility and the error from treating transparent atlas gaps as solid. [Ray and cutout calculation](../bench/transport/cabin-aperture/foliage-visibility.py)

Use Python 3.13 with NumPy, Pillow and `embreex==4.4.0.post1`. Run after the native-normal registration step in the cabin study. Supply the repaired local noon donor package and its content-addressed receipt.

```powershell
python bench/transport/cabin-aperture/foliage-visibility.py bench/results/cabin-registered $posedDonors $donorReceipt bench/results/cabin-foliage
```

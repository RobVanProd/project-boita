# Reading the GTA VI rendering analysis against BIOTA

Ben Houston reconstructs a plausible frame from public statements, released images and other engines. He identifies a missing piece of evidence himself. A developer frame capture would show the actual passes and their inputs. Sony independently confirms ray-traced shadows and PSSR on PS5 Pro. Internal ray counts, cache layouts, pass budgets and the precise order of operations remain estimates. BIOTA's acceptance target is native 1080p on the designated PC, including its heaviest five-second windows. [Houston's analysis](https://ben3d.ca/blog/gta-6-graphics-rendering-what-we-know-so-far) · [Sony's platform announcement](https://blog.playstation.com/2026/11/10/pre-load-grand-theft-auto-vi-on-ps5-starting-today/) · [BIOTA's standing brief](BIOTA_STANDING_GOAL.md)

### Which scene does the windshield see?

A reflected ray can find the correct moving truck and still return the wrong colour. BIOTA recovered all 3,572 centre and 2,129 edge witnesses in its curved-pane test. That test used unlit black and white materials. The ordinary renderer takes the shaded colour from a nearby capture where its depth matches the ray. At a newly exposed surface, the fallback evaluates diffuse sunlight and the legacy hemisphere lamp. Ordinary weather sets the lamp's intensity to zero. A diffuse surface facing away from the sun can therefore return black even when the world-space field predicts skylight and bounced light there. This finding concerns the fallback contribution. Its share of an ordinary drive remains to be measured. [Registered ray study](WINDSHIELD_RAY_VISIBILITY.md) · [Fallback shader at the reviewed revision](https://github.com/RobVanProd/project-boita/blob/ae12180/src/atmosphere/windshield-ray-scene.ts#L415) · [Production weather setting](https://github.com/RobVanProd/project-boita/blob/ae12180/src/atmosphere/environment.ts#L101)

### What illuminates the rear of the car at night?

The shape of a lamp in a reflection, the directions in which its optics send light, and the energy reaching a particular bumper are three distinct quantities. A broad bright patch on a curved panel gives an ambiguous diagnosis. A matte card at a known angle and distance isolates the beam. A glossy panel at the same location tests the material's response. Finite-area lighting has a published mathematical basis. Applying it still requires an appropriate emission distribution for the source. BIOTA's registered V0 night image gives us a repeatable receiver for these tests. [Heitz et al., polygonal-light shading](https://eheitzresearch.wordpress.com/415-2/) · [V0 inspection](COASTAL_PREFLIGHT_E1.md)

### Where does shallow water begin?

An absorption model needs a water thickness at the pixel being shaded. In BIOTA, several centimetres of water above the actual beach were disappearing before that model ran. The production correction samples the rendered beach grade and uses the beach and water geometry to locate their intersection. Matched noon and wet frames verify the correction independently of water tint and exposure. [Five-view shoreline study and images](SHORE_CONTACT.md)

### Where geometry limits the image

At standing height the registered bank still exposes widely spaced blades over a flat-looking surface. In the closer palm view, repeated folds give the hanging frond a comb-like silhouette. These shapes persist under different illumination. Ground coverage, frond structure and their motion therefore remain part of the final review alongside lighting and reflections. [Independent review and native crops](COASTAL_PREFLIGHT_E1.md)

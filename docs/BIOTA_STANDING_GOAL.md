# BIOTA: Finish the reference-quality coastal slice

**Standing mission for the implementation agent**  
**Issued:** 2 December 2026  
**Baseline:** `997733e16437999cc767c8f8f27647cb11315fe1`  
**Repository:** `RobVanProd/project-boita`

## 1. Mission and scope

Deliver the existing original coastal scene as a convincing, interactive place whose graphical fidelity and natural feel withstand comparison with the supplied GTA VI references. Continue implementation, visual review, measurement and correction until the complete slice meets the acceptance gates below. Treat each release as progress toward this result.

Finish the current street, service lot, verge, trees, vehicle exterior and cabin, shoreline, boat and water views. Use the existing connected road and review route. Cover all ten supplied reference categories using our own setting and assets. Keep the existing scene extent; expansion to a larger island follows acceptance of this slice. The goal does not require Rockstar's content, population, story or map size.

Retain TypeScript, Vite, the pinned Three.js WebGPURenderer/TSL stack, metre scale and the existing production fleet. The ordinary interactive build is the deliverable. A laboratory-only improvement or an opt-in prototype does not close a required production gate. Study public techniques when useful; choose implementations by their measured contribution to this scene. An impostor, new lighting method or renderer subsystem is a means, not a separate completion goal.

## 2. Decision authority and working mode

Own the sequence of work. Maintain a ranked backlog, select the next useful experiment, implement improvements, reject regressions, coordinate specialist agents and integrate successful changes under the repository's existing ownership and release rules. Continue after an experiment fails; update the diagnosis and take the next justified step without asking Rob for another "proceed."

Use the authorised Windows/D-drive environment and actual RX 7800 XT for hardware evidence. The owner's Linux workstation remains reserved for another project. Coordinate commits, dependencies and shared-file edits with the integration owner as required by AGENTS.md. This mission does not grant new spending, infrastructure or publication permissions.

Escalate only a concrete blocker that requires the owner: missing access or indispensable input, a purchase, a new external commitment, or an unavoidable change to scope or acceptance. State what is blocked, what was attempted and the smallest decision needed. Continue unrelated authorised work while that decision is pending.

## 3. Completion has two states

**Candidate complete:** all engineering gates pass on the same production configuration; an independent preflight review provisionally passes the Section 5 visual rubric with no unresolved severe defect; the full playable slice and evidence package are ready for one final visual review.

**Reference quality accepted:** the visual rubric passes independent human review. Use three reviewers when available, retaining scores and reasons. Agent reviews are useful preflight evidence and remain provisional. If human review is unavailable, report "candidate complete; perceptual acceptance pending" rather than certifying GTA VI parity. Do not keep inventing optional engineering work while waiting for that final review.

The existing fidelity-first scope and hardware rules remain in force. [S1, S2]

<!-- page -->

# Visual acceptance: the whole place must hold up

## 4. Freeze the review contract

Inventory the ten supplied references by their actual filenames and record the current scene views that address each one. Preserve the existing 48 camera/weather checks. Register the cameras, lens, time, weather, exposure, output and internal resolution, traffic seed and production assets before comparing builds. Identify any missing source image as unavailable; do not invent its contents.

Use the references to assess image quality, scale, material separation, lighting and composition. Different original content makes pixelwise similarity to GTA screenshots unsuitable as a parity test. Use matched renders of BIOTA itself for numerical renderer diagnostics.

Review native 1080p stills, ordinary real-time motion and the continuous route. Include standing height, a close tree/ground view, driving, the windshield, overhead ground, shoreline and water. Include noon, low sun, overcast, wet and night conditions. Fixed-rate exported video can compare appearance; its encoded frame rate is not a hardware-performance measurement.

An independent reviewer should also select several reproducible viewpoints inside the existing scene, before the next implementation pass. Keep these as holdout views. Preserve failed viewpoints and masks; do not remove difficult samples to improve a score. Declare camera or exposure changes as separate experiments and retain the original controls.

## 5. Judge the seven visual dimensions

Use the existing 0-5 rubric: 0 broken, 1 prototype, 2 clearly artificial, 3 credible but below reference, 4 comparable fidelity, 5 visibly better in the specified dimension.

- Proportions and composition: believable road, vehicle, tree and building scale from every required viewpoint.
- Asset and material detail: distinct wood, foliage, asphalt, soil, paint, glass, metal, cloth and cabin surfaces; detail at a credible physical scale.
- Lighting and indirect light: coherent direct and sky light, readable shade, plausible local bounce and stable exposure.
- Shadows and contact: objects rooted on surfaces, attached shadows, continuous geometry and believable vehicle/water contact.
- Vegetation and terrain: natural crown structure, stable leaf coverage and transitions across the visible ground beyond the planted strip.
- Water and atmosphere: depth, reflection, refraction, wake decay and distant haze that agree with the scene and light.
- Motion and temporal stability: continuous traffic and environmental motion, with no conspicuous shimmer, popping, ghosting or delayed reflections.

**Visual gate:** each reference category receives an overall score of at least 4; each applicable dimension averages at least 4 across its relevant views; no individual dimension score is below 3; no severe visible defect remains. Record reviewers separately. A severe defect is one that repeatedly dominates a required ordinary view or breaks scene coherence in normal motion, even when other scores are high.

Visible life needs coherent causes: rooted wind motion, wheel rotation and steering tied to travel, believable driver contact, persistent shadows, and a boat/wake sharing one water state. Continue these through camera cuts and off-screen intervals. Full ecological, population or economic simulation is outside this milestone.

Include the current crown, windshield edges and sparse bank in the whole-scene review. [S2]

<!-- page -->

# Engineering gates: evidence that supports the image

## 6. Correct scene inputs and optical behaviour

The following additional tolerances are proposed project acceptance budgets. They are not universal perceptual thresholds and do not, by themselves, certify reference parity. Keep them fixed during evaluation; a failed gate remains open until corrected or explicitly changed by the owner.

**Input integrity.** Use the actual released geometry, materials, decoded textures, alpha cutoffs, colour spaces and environment in lighting references. Required missing images fail clearly. Record fingerprints for the production bake and its inputs. Ordinary and diagnostic paths must retain identical production assets and detail choices.

**Oak lighting.** On predeclared, resolved bark regions of the current tree, require scene-linear mean luminance bias at most 10% in magnitude and normalized mean absolute luminance error at most 15%, separately under backlight, front light and overcast. Normalize both by the greater of mean reference-region luminance and 1% of a registered 18%-gray reference patch's luminance under that light. The absolute-error gate prevents bright and dark pixels cancelling within a region. Establish reference convergence and reconcile material closures first. Report low-signal or incomparable regions and representative resolved leaves explicitly; do not silently exclude them.

**Foliage coverage.** In registered crown regions and several view directions, target at most two percentage points of absolute coverage difference from a converged same-scene reference at the evaluation resolution. Record the alpha-filtering method and silhouette differences. Inspect stationary wind and moving-camera sequences; matching a still's average coverage does not excuse flicker, clump flattening or holes in motion.

**Windshield reflection.** Against an independently defined curved-pane reference, recover at least 95% of eligible object-visible reflection samples separately in the centre and edge regions. Keep false object detections at or below 2% of eligible absent/occluded samples. Register masks and thresholds before the implementation change, retain all justified edge regions, and compare position and shape as well as detection. These tests must include moving donors, moving cameras, an off-screen donor, a blocker and the existing incidence angles. Updates must appear on the first eligible render; no repeatable unexplained dropout may remain.

**Material response.** Preserve the calibrated Fresnel and dry/wet controls. Fix incorrect light transport, missing reflected geometry or filtering at their source. Broad brightness changes, false ambient fill, double reflections or global glass-opacity changes cannot substitute for those corrections. The intended result must also pass visual review across the whole pane and scene.

**Stable optimisation inputs.** Batching, culling and LOD changes must preserve the intended world, reflection donors and bake inputs. Where an approximation changes representation, quantify its visible error and cost. Keep stable instance identities and actual production geometry in measurements.

## 7. Functional release gate

Run the real build and test commands and the existing 48 native camera/weather checks on the final configuration. Require zero missing assets, unhandled renderer errors, invalid/nonfinite geometry or shader values, and device losses. Preserve existing useful regressions and add targeted checks for actual new failure modes. Test counts, compilation and passing screenshots establish their specific properties; they do not replace optical or perceptual acceptance. [S1, S2]

<!-- page -->

# Responsiveness and autonomous execution

## 8. One declared fidelity configuration

Use native 1920 x 1080 internal and output resolution on the authorised RX 7800 XT, with the production fleet and all effects counted as part of the accepted result. Record browser, driver, adapter/backend, build hash and quality settings. Do not lower resolution, remove difficult objects or use a diagnostic fleet to pass.

The required floor remains 30 fps; 60 fps remains a stretch goal. Across three ordinary full-route runs of at least 60 seconds, and the focused station route, require p95 frame intervals at most 33.3 ms and p99 at most 50 ms. Require the 30 fps cadence in every rolling ten-second segment: from each callback, end at the first callback at least ten seconds later; compute 1000 times the number of intervening intervals divided by elapsed milliseconds. Apply only the declared timer tolerance below to the equivalent 33.333 ms mean-interval budget. Report every run and raw rate.

Apply the same pacing bar to the first controllable traversal after declared startup readiness. Retain all intervals. No application-caused first-use stall above 100 ms may remain after readiness; investigate every repeatable frame above 50 ms. Record the empty-page browser cadence. A documented timer/presentation tolerance up to 0.5 ms may account for quantisation at the numeric boundary; it must be fixed before judging the run and cannot excuse an additional missed presentation interval.

Report CPU work, active GPU pass times and total GPU span separately. Software rendering, a fixed-rate movie and an average FPS figure cannot establish these gates.

## 9. Loading is part of the delivered experience

Measure loading, resource preparation, first draw and interactive readiness separately. Proposed readiness budgets are median at most 30 seconds with warm caches and 45 seconds with cold browser caches, from navigation until interaction is ready, using the existing local asset server. Record browser and shader cache conditions and network transfer separately. Use three trials per condition and matched baseline controls. The reported 29.3-second first draw does not establish incremental preparation cost. If noise obscures acceptance, allow one further paired trial set; then retain UNVERIFIED until a new diagnosis justifies more measurement.

A visible, truthful loading state is acceptable. Do not trade a traversal hitch for an unreported startup delay, claim readiness while known first-use work remains, or discard preparation cost from the report. If timing variance prevents a conclusion, report it and preserve the comparison.

## 10. Continue through this loop without a new prompt

1. Inspect the current ordinary scene, latest main and open evidence. Retain completed fixes and preserve other contributors' work.
2. Choose the most important remaining failure by visible impact, motion impact, affected area and confidence in the diagnosis. Keep numerical and perceptual evidence distinct.
3. Run a bounded experiment that can distinguish competing causes. Write the expected result and rejection condition first.
4. Implement the strongest supported correction, integrate it into the ordinary build, and run the targeted functional and visual controls.
5. Keep a verified improvement or revert a regression. Record the cause and next decision. Continue to the next open gate without asking Rob to select another routine task.
6. Once the integrated candidate appears to pass, run the full release suite and an independent critique. Fix newly exposed failures, then assemble one final review package.

At a forced stop, save the commit, open gates, rejected approaches and exact next action. Leave status IN PROGRESS or BLOCKED. [S1, S2]

<!-- page -->

# Starting point and final handoff

## 11. Baseline at 997733e

These figures come from the owner's supplied release report. They are starting evidence, not a new independent benchmark performed while drafting this mission.

| Area | Reported state | Meaning for this mission |
|---|---|---|
| First station traversal | Longest interval 33.5 ms; previous release 283 ms | Preserve the launch-readiness fix. |
| Warm station | 34.2-34.8 fps | Retain full quality; evaluate frame pacing and margin. |
| Wet tour | 41.47 fps overall | Overall throughput does not close the heavy-route gate. |
| Heavy 35-55 s section | 31.42 fps; maximum 50.2 ms | Measure the entire delivery distribution on the final build. |
| Startup | First draw 29.3 s; incremental preparation cost uncertain | Keep loading time and preparation cost visible. |
| Current oak | Bark 45.9%, 30.2%, 34.8% darker than Cycles in backlit, front-lit and overcast conditions | Lighting remains open; albedo agreement within 1.6% does not close it. |
| Leaf bake input | Actual atlas decoded; 16.84% cutout coverage; missing input fails | Treat the old missing-atlas defect as resolved. |
| Static reflection batching | Per-placement donors; identical probe radiance/coverage across cell widths; wider cells shipped | Preserve donor independence and the measured optimisation. |
| Dynamic windshield prototype | 85% centre / 43% edge recovery; off-screen donor and first-render updates demonstrated | Finish whole-pane behaviour before counting it as a released solution. |
| Release checks | 48 native views, 120 TypeScript tests and CI passed | Retain the controls; visual acceptance remains open. |

Start with crown light transport and coverage, and the whole-pane reflection failure. Then judge the whole street, cabin, bank and coast against the reference rubric; reprioritise from the images and motion. Keep the first-use and batching improvements. Do not restart their already resolved diagnoses.

<!-- page -->

# One final handoff

## 12. Deliver the complete candidate

Deliver the playable production build with documented controls, exact source/build identity, the fixed reference comparison set, real-time native motion recordings, raw timing data, current-scene optical controls and a concise limitations register. Identify any separately required licensed local assets without redistributing them improperly. Mark every acceptance gate PASS, FAIL or UNVERIFIED and link its evidence. Independent review must refer to the same delivered configuration.

While working, give short progress updates: goal status; visible change; measured result; remaining failure; next action already underway. An incremental release should not end with a request for the next task. The final handoff should explain why the whole slice is ready for review and identify any genuinely unresolved gate.

**Instruction to carry forward:** Own this goal through completion. A better tree, a faster route and a more accurate reflection are progress. The deliverable is the complete, coherent, playable coastal slice at the agreed visual and real-time quality bar.

## Sources and precedence

- **S1:** [Repository AGENTS.md at the baseline](https://github.com/RobVanProd/project-boita/blob/997733e16437999cc767c8f8f27647cb11315fe1/AGENTS.md): ownership, stack, hardware restrictions and evidence rules.
- **S2:** [Existing BIOTA engineering specification](https://github.com/RobVanProd/project-boita/blob/997733e16437999cc767c8f8f27647cb11315fe1/docs/BIOTA_AGENT_SPEC.md): scope, reference categories, visual rubric, 30 fps floor and 60 fps stretch goal.
- **S3:** Owner's release report supplied with the request for a standing goal, baseline [997733e](https://github.com/RobVanProd/project-boita/commit/997733e16437999cc767c8f8f27647cb11315fe1). Baseline figures above are attributed to that report.

This standing brief adds execution and completion criteria. It does not erase ownership rules, grant access or spending, or justify unsupported claims. Later explicit owner instructions take precedence.

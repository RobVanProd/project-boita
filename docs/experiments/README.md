# Rejected cloud-volume experiment

`cloud-volume-rejected.ts` preserves the final experimental shader for review. It is not imported by the application and is not an accepted rendering feature.

The first version evaluated procedural three-dimensional noise inside a ray march. Its native diagnostic terminated with exit 137 before image readback. The process termination was observed; its exact cause was not established.

The revised version used an original 128³ scalar texture, sixteen view samples, two sunlight samples per view step, and approximate distance haze. It executed without reported shader errors, but both the native 1920×1080 road view with sixteen fixed-time frames and the coastal view showed obvious horizontal bands. Increasing sample count and reducing coverage did not remove that visible defect. The implementation therefore restores the previous sparse projected clouds.

This is a failed visual experiment, not evidence of a working volumetric atmosphere or a measured hardware cost. Revisit it only with a matched image comparison and hardware profiling. Retain the failed images and settings with the diagnostic evidence; a successful compilation cannot overrule the image result.

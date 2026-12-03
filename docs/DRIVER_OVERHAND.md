# Driver’s overhand steering grip

The driver’s wrists now approach from outside the steering wheel. The fingers curl inward over the far side of the rim and each thumb opposes them from the cabin side. The revised hand pose uses the existing MakeHuman anatomy, skin and finger lengths. The driver and the boat operator use their own hand poses.

![Previous and revised steering grips from the matched V5 view](media/driver-overhand/driver-grip.jpg)

A rigid half-turn put the wrists on the expected side but turned the thumbs outward. On the imported wheel’s flattened section, it also let some finger triangles cross the rim as the driver fed the wheel. The final pose refits the wrists and phalanges and carries each pad in its original radial and depth position as it moves to a different rim cross-section. That gives the fingers room to follow the tube without projecting neighboring points across opposite sides.

The independent rim test sampled both hands at 281 equally spaced steering angles from −2.8 to +2.8 radians. Zero of 961,582 digit vertices and zero of 1,661,272 digit triangle centroids were classified inside the rim. Every digit had a vertex within 3.72 mm of the rim at every sampled angle. The check uses the indexed surfaces of the imported wheel. It measures discrete poses and does not measure grip force. [Summary](media/driver-overhand/contact.json) · [Per-angle results](media/driver-overhand/contact-sweep.json.gz)

The matched V5 and V7 frames both use native 1920 × 1080 High WebGPU, frozen noon at simulation time 42 and the same production fleet. The V5 crop shows the driver’s hands and wrists directly. The full V7 frames retain the production windshield. The ordinary preview serves clean source `e3d1d74`. Its compiled renderer matches the photographed candidate except for the two embedded revision strings and the flag recording a clean tree. [Build and frame fingerprints](media/driver-overhand/native.json) · [Live release and field fingerprints](media/driver-overhand/preview.json)

To regenerate the car pose, run `python scripts/build-driver-grip.py SOURCE src/world/driver-grip-overhand.json --car-overhand` with the licensed source files registered by the script. To repeat the steering sweep, run `node --import tsx bench/transport/driver-rim-contact.ts SOURCE/grip-digits.json RESULT.json 281`. Run the existing driver and skipper tests to verify turn behavior and the independent helm fit.

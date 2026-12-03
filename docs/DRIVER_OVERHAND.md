# Driver’s overhand steering grip

The driver now holds the upper rim with the backs of both hands facing the cabin. The fingers wrap over the rim toward the dashboard, and each thumb opposes them at the inner edge. The pose was rebuilt from the original MakeHuman joints and skin. The boat operator keeps the original helm pose.

![The earlier hand pose and the reset grip from the matched V5 cabin view](media/driver-overhand/reset-comparison.jpg)

The first attempt moved the wrists and kept a curled profile that still showed the fingers across the driver-facing surface. The reset positions the back of each hand using the donor’s metacarpal frame, with the thumb solved independently at its original bone lengths. The imported steering wheel’s positive local Z axis points toward the driver. A half-turn around the radial contact axis converts the donor grip into that frame. During steering, the pad fit carries each contact’s radial and depth position as the hand moves onto a different tube cross-section.

The rim test sampled both hands at 281 equally spaced steering angles from −2.8 to +2.8 radians. Zero of 961,582 digit vertices were classified inside the rim. Eight of 1,661,272 triangle centroids entered it, to a maximum depth of 0.49 mm. Every digit had a vertex within 3.98 mm at each sampled angle. The right thumb comes within 1.03 mm of the original rim in the neutral pose. [Summary](media/driver-overhand/reset-contact.json) · [Per-angle results](media/driver-overhand/reset-contact-sweep.json.gz)

The matched V5 and V7 frames use native 1920 × 1080 High WebGPU, frozen noon at simulation time 42 and the same production fleet. The V5 crop shows the hands directly. V7 also includes the production windshield. The ordinary workstation preview serves source `c878276`. [Build and frame fingerprints](media/driver-overhand/reset-native.json) · [Live release fingerprints](media/driver-overhand/reset-preview.json)

To regenerate the car pose, run `python scripts/build-driver-grip.py SOURCE src/world/driver-grip-overhand.json --car-overhand` with the licensed source files registered by the script. To repeat the steering sweep, run `node --import tsx bench/transport/driver-rim-contact.ts SOURCE/grip-digits.json RESULT.json 281`. Run the existing driver and skipper tests to verify turn behavior and the independent helm fit.

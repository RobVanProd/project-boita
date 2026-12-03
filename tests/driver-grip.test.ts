import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, Quaternion, TorusGeometry, Vector3 } from 'three';
import { fitDriverArms } from '../src/world/driver-arms';

test('both articulated hands remain on the same points of the turning steering wheel', () => {
  const cockpit = new Group();
  const wheel = new Group();
  wheel.position.set(.002, .707, .930);
  wheel.rotation.x = -.36;
  cockpit.add(wheel);
  const ring = new Mesh(new TorusGeometry(.17, .012, 12, 64));
  ring.name = 'InteriorSteeringWheel01';
  wheel.add(ring);
  const update = fitDriverArms(cockpit, wheel, new MeshStandardMaterial(), new MeshStandardMaterial());
  const get = (name: string) => {
    const object = cockpit.getObjectByName(name);
    assert.ok(object, name);
    return object;
  };
  const hands = [get('driver-grip-high'), get('driver-grip-low')];
  assert.ok(hands[0].position.y > hands[1].position.y + .04);
  const localContacts = hands.map(hand => wheel.worldToLocal(hand.getWorldPosition(new Vector3())));
  const forearms = cockpit.children.filter(object => object.name === 'driver-forearm');
  assert.equal(forearms.length, 2);
  for (const arm of forearms) {
    const elbow = wheel.worldToLocal(arm.getWorldPosition(new Vector3()));
    const direction = wheel.worldToLocal(arm.localToWorld(new Vector3(0, 1, 0))).sub(elbow);
    // In the neutral bind pose the wrist is 100 mm towards the driver.
    const wrist = elbow.clone().addScaledVector(direction, (-.1 - elbow.z) / direction.z);
    assert.ok(Math.hypot(wrist.x, wrist.y) > .195, 'wrist approaches from inside the steering wheel');
  }
  const initial = forearms.map(arm => arm.quaternion.clone());
  const rest = wheel.quaternion.clone();
  for (const angle of [-.48, .49, 0]) {
    wheel.quaternion.copy(rest).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle));
    update(42);
    for (const [i, hand] of hands.entries()) {
      const local = wheel.worldToLocal(hand.getWorldPosition(new Vector3()));
      assert.ok(local.distanceTo(localContacts[i]) < 1e-9, 'grip slipped relative to the rim');
    }
    for (const [i, arm] of forearms.entries()) {
      assert.ok(arm.scale.toArray().every(Number.isFinite));
      if (angle) assert.ok(initial[i].angleTo(arm.quaternion) > .04, 'forearm stayed rigid while steering');
    }
  }
  for (const angle of [-2.7, 2.7]) {
    wheel.quaternion.copy(rest).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle));
    update(68);
    assert.ok(hands[0].position.x > hands[1].position.x + .09, 'the arms crossed at full steering lock');
    for (const hand of hands) {
      const local = wheel.worldToLocal(hand.getWorldPosition(new Vector3()));
      assert.ok(Math.abs(Math.hypot(local.x, local.y) - .17) < .014, 'feeding hand left the physical rim');
    }
  }
});

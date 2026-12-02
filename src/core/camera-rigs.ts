import { Vector3 } from 'three';
import { boatPosition } from '../water/waves';

/** Translate the reviewed camera with the continuous vessel path, without
 * resetting waves, traffic or boat phase when the user selects a view. */
export function trackBoatCamera(
  time: number,
  position: readonly [number, number, number],
  target: readonly [number, number, number],
  referenceTime = 42,
) {
  const origin = boatPosition(referenceTime), current = boatPosition(time);
  const offset = new Vector3(current.x - origin.x, 0, current.z - origin.z);
  return {
    position: new Vector3(...position).add(offset),
    target: new Vector3(...target).add(offset),
  };
}

/** Camera fixed to the hero car, with the cowl and windshield framing its driver. */
export function windshieldCamera(position:Vector3,heading:number) {
  const axis=new Vector3(Math.sin(heading),0,Math.cos(heading));
  const eye=position.clone().addScaledVector(axis,2.08);eye.y+=1.28;
  const target=position.clone().addScaledVector(axis,.45);target.y+=.947;
  return {position:eye,target};
}

import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Point } from "./world.ts";

type Arm = { side: number; shoulder: TransformNode; elbow: TransformNode };
const grip = new Vector3(0, -.305, .02);
const forearmLength = grip.length();
const palmDirection = grip.normalizeToNew();
const upperLength = .28;
const handSpacing = .19;
const smooth = (x: number) => x*x*(3-2*x);

export function hockeyStickPose(stick: TransformNode, arms: Arm[]) {
  const shaft = Vector3.Zero(), target = Vector3.Zero(), reach = Vector3.Zero(), pole = Vector3.Zero();
  const upper = Vector3.Zero(), lower = Vector3.Zero(), lowerRotation = Quaternion.Identity();
  let elapsed = Infinity, availableIn = 0;
  stick.rotationQuaternion = Quaternion.Identity();
  for (const {shoulder,elbow} of arms) {
    shoulder.rotationQuaternion ??= Quaternion.Identity();
    elbow.rotationQuaternion ??= Quaternion.Identity();
  }

  return (dt: number, position: Point, heading: number, santa: Point | undefined, sway: number) => {
    elapsed += dt;
    availableIn = Math.max(0, availableIn-dt);
    if (santa && availableIn === 0) {
      const dx = santa.x-position.x, dz = santa.z-position.z;
      const distance = Math.hypot(dx,dz);
      if (distance <= 2.15 && dx*Math.sin(heading)+dz*Math.cos(heading) >= distance*.4) {
        elapsed = 0;
        availableIn = 1.65;
      }
    }
    let windup = 0, sweep = 0;
    if (elapsed < .52) windup = smooth(elapsed/.52);
    else if (elapsed < .74) {
      sweep = smooth((elapsed-.52)/.22);
      windup = 1-sweep;
    } else if (elapsed < 1.12) sweep = 1-smooth((elapsed-.74)/.38);

    // All points are in torso space; the stick and both grips inherit the same body lean.
    const recoil = Math.min(0, arms[0].shoulder.position.z + .005, arms[1].shoulder.position.z + .005);
    stick.position.set(.085*windup-.045*sweep, .14+.20*windup+.085*sweep+.012*sway, .245+.05*sweep+recoil);
    shaft.set(.80-.43*windup-.75*sweep, .54-1.42*windup-.25*sweep, -.25+.51*windup-.71*sweep).normalize();
    Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, shaft, stick.rotationQuaternion!);
    for (const {side,shoulder,elbow} of arms) {
      shaft.scaleToRef(side*handSpacing,target);
      target.addInPlace(stick.position);
      target.subtractToRef(shoulder.position,reach);
      const distance = reach.length();
      reach.scaleInPlace(1/distance);
      // Bend the elbow outward; solve the two segments to the centre of its glove.
      pole.set(side*.70,-.82,-.42);
      reach.scaleAndAddToRef(-Vector3.Dot(pole,reach),pole);
      pole.normalize();
      const along = (upperLength**2 - forearmLength**2 + distance**2)/(2*distance);
      reach.scaleToRef(along,upper);
      pole.scaleAndAddToRef(Math.sqrt(Math.max(0,upperLength**2-along**2)),upper);
      target.subtractToRef(shoulder.position,lower).subtractInPlace(upper).normalize();
      Quaternion.FromUnitVectorsToRef(Vector3.DownReadOnly,upper.normalize(),shoulder.rotationQuaternion!);
      Quaternion.FromUnitVectorsToRef(palmDirection,lower,lowerRotation);
      shoulder.rotationQuaternion!.conjugateToRef(elbow.rotationQuaternion!);
      elbow.rotationQuaternion!.multiplyInPlace(lowerRotation);
    }
  };
}

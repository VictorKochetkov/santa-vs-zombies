import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

type Arm = { side: number; shoulder: TransformNode; elbow: TransformNode };
const grip = new Vector3(0, -.305, .02);
const forearmLength = grip.length();
const palmDirection = grip.normalizeToNew();
const upperLength = .28;
const handSpacing = .19;

export function armGripSolver() {
  const reach = Vector3.Zero(), pole = Vector3.Zero();
  const upper = Vector3.Zero(), lower = Vector3.Zero(), lowerRotation = Quaternion.Identity();
  return ({side,shoulder,elbow}: Arm, target: Vector3) => {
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
  };
}

function twoHandedGrip(tool: TransformNode, arms: Arm[], roll?: Quaternion) {
  const shaft = Vector3.Zero(), target = Vector3.Zero();
  const solveGrip = armGripSolver();
  tool.rotationQuaternion = Quaternion.Identity();
  for (const {shoulder,elbow} of arms) {
    shoulder.rotationQuaternion ??= Quaternion.Identity();
    elbow.rotationQuaternion ??= Quaternion.Identity();
  }
  return (x: number, y: number, z: number, dx: number, dy: number, dz: number) => {
    const recoil = Math.min(0, arms[0].shoulder.position.z + .005, arms[1].shoulder.position.z + .005);
    tool.position.set(x,y,z+recoil);
    shaft.set(dx,dy,dz).normalize();
    Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, shaft, tool.rotationQuaternion!);
    if (roll) tool.rotationQuaternion!.multiplyInPlace(roll);
    for (const arm of arms) {
      shaft.scaleToRef(arm.side*handSpacing,target);
      target.addInPlace(tool.position);
      solveGrip(arm,target);
    }
  };
}

export function hockeyStickPose(stick: TransformNode, arms: Arm[]) {
  const grip = twoHandedGrip(stick,arms);
  return (windup: number, sweep: number, sway: number) => {
    grip(.085*windup-.045*sweep, .14+.20*windup+.085*sweep+.012*sway, .245+.05*sweep,
      .80-.43*windup-.75*sweep, .54-1.42*windup-.25*sweep, -.25+.51*windup-.71*sweep);
  };
}

export function carryShovelPose(shovel: TransformNode, arms: Arm[]) {
  const grip = twoHandedGrip(shovel,arms,Quaternion.RotationAxis(Vector3.UpReadOnly,1.26));
  return (sway: number) => grip(0,.15+.019*sway,.255, .76,.57+.043*sway,.24);
}

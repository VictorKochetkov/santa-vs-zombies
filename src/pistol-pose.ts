import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { ArmMotion } from "./player-motion";

// Both contacts are in model space relative to their own wrist or weapon.
const palm = new Vector3(0, -.084, .018);
const grip = new Vector3(0, -.072, -.09);
const wristPitch = -1.32;

export function mountPistol(pistol: TransformNode) {
  pistol.rotationQuaternion = Quaternion.RotationAxis(Vector3.RightReadOnly, -wristPitch);
  grip.rotateByQuaternionToRef(pistol.rotationQuaternion, pistol.position);
  palm.subtractToRef(pistol.position, pistol.position);
}

type Joint = { node: TransformNode };
type Arm = { side: number; shoulder: Joint; elbow: Joint; wrist: Joint };

export function poseArm({ side, shoulder, elbow, wrist }: Arm) {
  const upperBind = elbow.node.position.normalizeToNew();
  const lowerBind = wrist.node.position.normalizeToNew();
  const upperLength = elbow.node.position.length();
  const lowerLength = wrist.node.position.length();
  const axis = Vector3.Zero(), bend = Vector3.Zero(), upper = Vector3.Zero(), lower = Vector3.Zero();
  const handRotation = Quaternion.Identity(), forearmRotation = Quaternion.Identity();

  return (contact: Vector3, pitch: number, roll: number, swing = 0, elbowOut = .48) => {
    Quaternion.RotationYawPitchRollToRef(0, pitch, roll, handRotation);
    palm.rotateByQuaternionToRef(handRotation, axis);
    contact.subtractToRef(axis, axis).subtractInPlace(shoulder.node.position);
    const reach = Math.min(axis.length(), upperLength + lowerLength - .001);
    axis.normalize();
    // The elbow stays below and outside the wrist as the hands come together.
    // As the arms drop, the elbow swings behind the ribs instead of flaring sideways.
    bend.set(side * (.48 + (elbowOut - .48) * swing), -1 + .45 * swing, -.25 - .75 * swing);
    axis.scaleAndAddToRef(-Vector3.Dot(bend, axis), bend);
    bend.normalize();
    const along = (upperLength ** 2 - lowerLength ** 2 + reach ** 2) / (2 * reach);
    axis.scaleToRef(along, upper);
    bend.scaleAndAddToRef(Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2)), upper);
    axis.scaleToRef(reach, lower).subtractInPlace(upper);

    const shoulderQ = shoulder.node.rotationQuaternion!, elbowQ = elbow.node.rotationQuaternion!;
    Quaternion.FromUnitVectorsToRef(upperBind, upper.normalize(), shoulderQ);
    Quaternion.FromUnitVectorsToRef(lowerBind, lower.normalize(), forearmRotation);
    shoulderQ.conjugateToRef(elbowQ).multiplyInPlace(forearmRotation);
    forearmRotation.conjugateToRef(wrist.node.rotationQuaternion!).multiplyInPlace(handRotation);
  };
}

export function pistolPose(right: Arm, left: Arm) {
  const rightArm = poseArm(right), leftArm = poseArm(left);
  const hand = Vector3.Zero(), support = Vector3.Zero(), running = Vector3.Zero();
  return (steady: number, stride: number, recoil: number, reloadTilt: number, magazineTravel: number,
    arms: ArmMotion) => {
    // All targets are palm centres in chest space. The gun stays a child of the right wrist.
    const carry = (1 - steady) * (1 - reloadTilt);
    hand.set(.045 + .075 * reloadTilt, .28 - .085 * reloadTilt, .455 - .14 * reloadTilt - .045 * recoil);
    support.set(hand.x - .069, hand.y - .024 - .15 * magazineTravel, hand.z + .006 - .035 * magazineTravel);
    const lift = arms.rise * stride;
    const sweep = arms.swing * stride;
    running.set(arms.width - .024 * stride, arms.height + lift, .183 + sweep * .85);
    Vector3.LerpToRef(hand, running, carry, hand);
    const pitch = wristPitch - .065 + carry * (.60 - .22 * stride) - .19 * recoil - .16 * reloadTilt;
    rightArm(hand, pitch, .23 * reloadTilt, carry, arms.elbowOut);

    running.set(-arms.width - .024 * stride, arms.height - lift, .159 - sweep);
    Vector3.LerpToRef(support, running, carry, support);
    leftArm(support, pitch + .11 + (.35 + .55 * stride) * carry, -.15, carry, arms.elbowOut);
  };
}

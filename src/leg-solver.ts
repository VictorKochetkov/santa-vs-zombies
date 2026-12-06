import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

// Keep a small knee bend even when a swinging foot falls outside its reachable arc.
export const legExtension = .998;

// The knee yields as the heel takes weight, then extends as the body passes over the boot.
export function supportReach(progress: number, loading: number) {
  const t = Math.min(1, progress / .55);
  const absorption = Math.sin(Math.PI * t) ** 2;
  return .996 - loading * absorption;
}

export function legSolver(thigh: number, shin: number) {
  const axis = Vector3.Zero();
  const bend = Vector3.Zero();
  const upper = Quaternion.Identity();
  const lower = Quaternion.Identity();
  const inverse = Quaternion.Identity();
  return (origin: Vector3, target: Vector3, footRotation: Quaternion, pelvisRotation: Quaternion,
    hip: TransformNode, kneeJoint: TransformNode, ankle: TransformNode, kneeHeading: number, swing: number, running: number) => {
    target.subtractToRef(origin, axis);
    // Keep the recovering knee soft while the hip passes the boot. Let the leg unfold
    // progressively on approach instead of reaching its rigid limit before heel strike.
    const halfBend = swing > 0 ? (.10 + .44 * Math.sin(Math.PI * swing) + .065 * swing) * running : 0;
    const extension = Math.min(legExtension, Math.cos(halfBend));
    const reach = Math.min((thigh + shin) * extension, Math.max(Math.abs(thigh - shin) + 0.0001, axis.length()));
    axis.normalize();
    // In the plane of the leg, the knee projects toward the toes.
    const forwardX = Math.sin(kneeHeading), forwardZ = Math.cos(kneeHeading);
    const alongLeg = forwardX * axis.x + forwardZ * axis.z;
    bend.set(forwardX - axis.x * alongLeg, -axis.y * alongLeg, forwardZ - axis.z * alongLeg).normalize();
    const along = (thigh * thigh - shin * shin + reach * reach) / (2 * reach);
    bend.scaleInPlace(Math.sqrt(Math.max(0, thigh * thigh - along * along)));
    const knee = bend.addInPlaceFromFloats(axis.x * along, axis.y * along, axis.z * along);
    axis.scaleInPlace(reach).subtractInPlace(knee);
    Quaternion.FromUnitVectorsToRef(Vector3.DownReadOnly, knee.normalize(), upper);
    Quaternion.FromUnitVectorsToRef(Vector3.DownReadOnly, axis.normalize(), lower);
    pelvisRotation.conjugateToRef(inverse).multiplyToRef(upper, hip.rotationQuaternion!);
    upper.conjugateToRef(inverse).multiplyToRef(lower, kneeJoint.rotationQuaternion!);
    lower.conjugateToRef(inverse).multiplyToRef(footRotation, ankle.rotationQuaternion!);
  };
}

// Totemo's gameplay camera uses Three.js coordinates. Mirror Z for Babylon's left-handed scene.
const baseOffset = { x: 16 * Math.sqrt(3), y: Math.sqrt(512), z: -16 };
const horizontalDistance = Math.hypot(baseOffset.x, baseOffset.z);
export const cameraTargetHeight = 0.58;
export const cameraClip = { near: 0.1, far: 200 };

export function cameraView(angle: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const offset = { x: baseOffset.x * cos - baseOffset.z * sin, y: baseOffset.y, z: baseOffset.x * sin + baseOffset.z * cos };
  const forward = { x: -offset.x / horizontalDistance, z: -offset.z / horizontalDistance };
  const right = { x: forward.z, z: -forward.x };
  return { angle, offset, forward, right };
}

export type CameraView = ReturnType<typeof cameraView>;

export function cameraFrame(aspect: number) {
  const zoom = 1.55;
  const frameScale = 3;
  const halfHeight = frameScale * Math.max(4, 4.4 / aspect) / zoom;
  return { halfHeight, halfWidth: halfHeight * aspect };
}

import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Scene } from "@babylonjs/core/scene";

export type CastShadow = (mesh: AbstractMesh) => void;

export function createWinterLight(scene: Scene) {
  const sky = new HemisphericLight("winter skylight", Vector3.Up(), scene);
  sky.groundColor = Color3.FromHexString("#abc3d6");
  const sun = new DirectionalLight("winter sun", new Vector3(0.6, -0.65, 0.6), scene);
  sun.shadowMinZ = 1;
  sun.shadowMaxZ = 145;
  const shadows = new ShadowGenerator(matchMedia("(pointer: coarse)").matches ? 1024 : 2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = ShadowGenerator.QUALITY_LOW;
  shadows.bias = 0.00022;
  shadows.normalBias = 0.015;
  shadows.setDarkness(0.12);

  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogStart = 44;
  scene.fogEnd = 99;
  const moonlight = Color3.FromHexString("#99b1db");
  const sunlight = Color3.FromHexString("#fff2db");
  const lowSun = Color3.FromHexString("#ffb788");
  const nightSky = Color3.FromHexString("#748ab9");
  const daySky = Color3.FromHexString("#d2e3fa");
  const lightOffset = Vector3.Zero();
  const cast: CastShadow = mesh => {
    mesh.receiveShadows = true;
    shadows.addShadowCaster(mesh, false);
    mesh.onDisposeObservable.addOnce(() => shadows.removeShadowCaster(mesh, false));
  };
  return {
    cast,
    update(daylight: number, hour: number, focus: Vector3, halfWidth: number) {
      const arc = Math.max(0, Math.min(1, (hour - 7) / 10)) * Math.PI;
      const elevation = Math.sin(arc);
      const azimuth = -0.48 + 1.94 * arc / Math.PI;
      sun.direction.set(Math.cos(azimuth), -(0.32 + 0.54 * elevation), Math.sin(azimuth)).normalize();
      sun.direction.scaleToRef(68, lightOffset);
      focus.subtractToRef(lightOffset, sun.position);
      const span = Math.max(54, 2 * halfWidth + 26);
      if (sun.shadowFrustumSize !== span) sun.shadowFrustumSize = span;
      Color3.LerpToRef(nightSky, daySky, daylight, sky.diffuse);
      Color3.LerpToRef(lowSun, sunlight, elevation, sun.diffuse);
      Color3.LerpToRef(moonlight, sun.diffuse, daylight, sun.diffuse);
      Color3.LerpToRef(nightSky, daySky, daylight, scene.fogColor);
      sky.intensity = 0.54 + 0.27 * daylight;
      sun.intensity = 0.13 + 0.66 * daylight;
    },
  };
}

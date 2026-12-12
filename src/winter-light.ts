import { SpotLight } from "@babylonjs/core/Lights/spotLight";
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
  sky.groundColor = Color3.FromHexString("#889eb8");
  const sun = new DirectionalLight("winter moon", new Vector3(0.6, -0.65, 0.6), scene);
  sun.shadowMinZ = 1;
  sun.shadowMaxZ = 145;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const shadows = new ShadowGenerator(coarse ? 1024 : 2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = coarse ? ShadowGenerator.QUALITY_LOW : ShadowGenerator.QUALITY_MEDIUM;
  shadows.bias = 0.00022;
  shadows.normalBias = 0.015;
  shadows.setDarkness(0.06);

  // The shade cuts off the upper hemisphere. One downward shadow map per
  // lantern covers the full pool of light without a six-sided point shadow.
  const casters = () => shadows.getShadowMap()?.renderList ?? [];
  const lanterns = [0,1].map(i => {
    const lamp = new SpotLight("park lantern "+i, Vector3.Zero(), Vector3.Down(), 2.36, 1.45, scene);
    lamp.diffuse.set(1,.62,.34);
    lamp.specular.set(.75,.47,.22);
    lamp.range=7.6;
    lamp.intensity=1.62;
    lamp.shadowMinZ=.85;
    lamp.shadowMaxZ=lamp.range;
    const shadow=new ShadowGenerator(coarse ? 256 : 512,lamp);
    shadow.usePercentageCloserFiltering=true;
    shadow.filteringQuality=coarse ? ShadowGenerator.QUALITY_LOW : ShadowGenerator.QUALITY_MEDIUM;
    shadow.bias=.00065;
    shadow.normalBias=.022;
    shadow.setDarkness(.22);
    const nearby: AbstractMesh[]=[];
    shadow.getShadowMap()!.renderList=nearby;
    return {lamp,nearby};
  });

  // Only submit shadow casters that can intersect each lamp's pool.
  function updateLanterns() {
    for (const {nearby} of lanterns) nearby.length=0;
    for (const mesh of casters()) {
      if (!mesh.isVisible || !mesh.isEnabled()) continue;
      const sphere=mesh.getBoundingInfo().boundingSphere;
      for (const {lamp,nearby} of lanterns) {
        if (lamp.isEnabled() && Vector3.DistanceSquared(sphere.centerWorld,lamp.position)<(lamp.range+sphere.radiusWorld)**2)
          nearby.push(mesh);
      }
    }
  }

  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogStart = 36;
  scene.fogEnd = 62;
  const moonlight = Color3.FromHexString("#9cb9ec");
  const sunlight = Color3.FromHexString("#fff2db");
  const lowSun = Color3.FromHexString("#ffd4ad");
  const nightSky = Color3.FromHexString("#687da1");
  const duskFog = Color3.FromHexString("#233450");
  const daySky = Color3.FromHexString("#d2e3fa");
  const lightOffset = Vector3.Zero();
  const cast: CastShadow = mesh => {
    mesh.receiveShadows = true;
    shadows.addShadowCaster(mesh, false);
    mesh.onDisposeObservable.addOnce(() => shadows.removeShadowCaster(mesh, false));
  };
  return {
    cast,
    lamps: lanterns.map(({lamp}) => lamp),
    casters,
    update(daylight: number, hour: number, focus: Vector3, halfWidth: number) {
      updateLanterns();
      const arc = Math.max(0, Math.min(1, (hour - 7) / 10)) * Math.PI;
      const elevation = Math.sin(arc);
      const azimuth = -0.48 + 1.94 * arc / Math.PI;
      sun.direction.set(Math.cos(azimuth), -(0.265 + 0.595 * elevation), Math.sin(azimuth)).normalize();
      sun.direction.scaleToRef(68, lightOffset);
      focus.subtractToRef(lightOffset, sun.position);
      const span = Math.max(54, 2 * halfWidth + 26);
      if (sun.shadowFrustumSize !== span) sun.shadowFrustumSize = span;
      Color3.LerpToRef(nightSky, daySky, daylight, sky.diffuse);
      Color3.LerpToRef(lowSun, sunlight, elevation, sun.diffuse);
      Color3.LerpToRef(moonlight, sun.diffuse, daylight, sun.diffuse);
      Color3.LerpToRef(duskFog, daySky, daylight, scene.fogColor);
      sky.intensity = 0.225 + 0.585 * daylight;
      sun.intensity = 0.315 + 0.475 * daylight;
    },
  };
}

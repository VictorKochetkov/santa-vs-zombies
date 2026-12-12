import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";

export function material(scene: Scene, hex: string, name: string) {
  const result = new StandardMaterial(name, scene);
  // Sky, moon, two park lamps and the transient shot light.
  result.maxSimultaneousLights = 5;
  result.diffuseColor = Color3.FromHexString(hex);
  result.specularColor = Color3.Black();
  return result;
}

class CanopyCutout extends MaterialPluginBase {
  constructor(material: StandardMaterial | PBRMaterial, private readonly player: Vector3, private readonly cameraAxis: Vector3) {
    super(material, "CanopyCutout", 110);
    this._enable(true);
  }

  override getUniforms() {
    return {
      ubo: [
        { name: "castawayPosition", size: 3, type: "vec3" },
        { name: "cutoutCameraAxis", size: 3, type: "vec3" },
      ],
      fragment: "uniform vec3 castawayPosition; uniform vec3 cutoutCameraAxis;",
    };
  }

  override bindForSubMesh(buffer: UniformBuffer) {
    buffer.updateVector3("castawayPosition", this.player);
    buffer.updateVector3("cutoutCameraAxis", this.cameraAxis);
  }

  override getCustomCode(stage: string) {
    if (stage !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_MAIN_BEGIN: `
        vec3 toPlayer = vPositionW - castawayPosition;
        float front = dot(toPlayer, cutoutCameraAxis);
        float offset = length(toPlayer - front * cutoutCameraAxis);
        float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        float reveal = .62 * (1.0 - smoothstep(.42, 1.0, offset));
        if (front > .04 && dither < reveal) discard;
      `,
    };
  }
}

export function applyCameraCutout(player: Vector3, cameraAxis: Vector3, ...materials: (StandardMaterial | PBRMaterial)[]) {
  for (const material of materials) new CanopyCutout(material, player, cameraAxis);
}


// World-space frost stays continuous across the seams of batched railings and benches.
export class ParkFrost extends MaterialPluginBase {
  constructor(surface: StandardMaterial) {
    super(surface, "ParkFrost", 120);
    this._enable(true);
  }

  override getCustomCode(stage: string) {
    if (stage !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
        vec3 grain = fract(vPositionW * vec3(17.13, 31.71, 19.27));
        grain += dot(grain, grain.yzx + 33.33);
        float fleck = fract((grain.x + grain.y) * grain.z);
        float drift = sin(vPositionW.x*4.7 + vPositionW.z*2.4) * sin(vPositionW.z*6.2);
        float frost = smoothstep(.56, .98, normalW.y) * (.14 + .09*drift + .08*fleck);
        baseColor.rgb = mix(baseColor.rgb * (.91 + .12*fleck), vec3(.81,.89,.94), frost);
      `,
    };
  }
}

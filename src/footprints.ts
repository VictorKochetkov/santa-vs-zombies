import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { Footfall } from "./gait";
import { groundExposure } from "./world";
import { heightAt } from "./park-layout";

const lifetime = 34;
const bootSlots = 144, bladeSlots = 384;
const capacity = bootSlots + bladeSlots;
const subdivisions = 4;
const row = subdivisions + 1;
const verticesPerPrint = row * row;

const vertexSource = `
attribute vec3 position;
attribute vec2 uv;
attribute vec2 footprintState;
uniform mat4 worldViewProjection;
varying vec2 soleUV;
varying vec2 state;

void main() {
  soleUV = uv;
  state = footprintState;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

const fragmentSource = `
precision highp float;
uniform float worldSeconds;
uniform float daylight;
varying vec2 soleUV;
varying vec2 state;

float oval(vec2 p, vec2 center, vec2 radius) {
  return 1.0 - smoothstep(0.82, 1.0, length((p - center) / radius));
}

float sole(vec2 p) {
  float heel = oval(p, vec2(0.0, -0.5), vec2(0.55, 0.36));
  float waist = oval(p, vec2(0.03, -0.12), vec2(0.46, 0.47));
  float toe = oval(p, vec2(-0.02, 0.29), vec2(0.7, 0.59));
  return max(heel, max(waist, toe));
}

void main() {
  float age = worldSeconds - state.x;
  if (state.y == 0.0 || age >= ${lifetime}.0) discard;

  vec2 p = soleUV * 2.0 - 1.0;
  if (state.y < -1.0) {
    float groove = 1.0 - smoothstep(.08,.84,abs(p.x));
    float lip = 1.0 - smoothstep(.1,.45,abs(p.x-.60));
    float fade = 1.0 - smoothstep(5.0,${lifetime}.0,age);
    gl_FragColor = vec4(mix(vec3(.32,.54,.67),vec3(.88,.97,1.),lip), max(groove*.68,lip*.76)*fade);
    return;
  }
  bool ski = state.y < 0.0;
  float shape = ski ? 1.0 - smoothstep(.62,1.0,abs(p.x)) : sole(p);
  float rim = ski ? 0.0 : sole(p + vec2(0.085, -0.052)) * (1.0 - shape);
  float tread = ski ? 0.7 : smoothstep(0.16, 0.38, abs(fract((p.y + abs(p.x) * 0.27) * 3.8) - 0.5));
  vec2 cell = floor(soleUV * vec2(20.0, 34.0));
  float grain = fract(sin(dot(cell, vec2(17.91, 73.24)) + state.x) * 31245.238);
  float covered = smoothstep(2.0, ${lifetime}.0, age);
  float exposed = 1.0 - smoothstep(grain * 0.35 + 0.35, grain * 0.35 + 0.65, covered);
  float depression = shape * mix(0.47, 0.81, tread) * exposed;
  float snowEdge = 0.30 * rim * exposed * (1.0 - covered);
  float alpha = abs(state.y) * (depression + snowEdge) * (1.0 - covered);
  if (alpha < 0.004) discard;
  vec3 compressedSnow = mix(vec3(0.11, 0.18, 0.24), vec3(0.30, 0.39, 0.45), daylight);
  vec3 litSnow = mix(vec3(0.43, 0.52, 0.62), vec3(0.92, 0.95, 0.97), daylight);
  gl_FragColor = vec4(mix(compressedSnow, litSnow, snowEdge / max(0.001, depression + snowEdge)), alpha);
}
`;

export function createFootprints(scene: Scene) {
  const mesh = new Mesh("boot prints on snow", scene);
  const positions = new Float32Array(capacity * verticesPerPrint * 3);
  const state = new Float32Array(capacity * verticesPerPrint * 2);
  const uvs = new Float32Array(state.length);
  const indices: number[] = [];

  for (let slot = 0; slot < capacity; slot++) {
    for (let z = 0; z < row; z++) {
      for (let x = 0; x < row; x++) {
        const index = slot * verticesPerPrint + z * row + x;
        uvs[index * 2] = x / subdivisions;
        uvs[index * 2 + 1] = z / subdivisions;
        if (x < subdivisions && z < subdivisions) {
          indices.push(index, index + 1, index + row + 1, index, index + row + 1, index + row);
        }
      }
    }
  }

  const data = new VertexData();
  Object.assign(data, { positions, indices, uvs });
  data.applyToMesh(mesh, true);
  mesh.setVerticesData("footprintState", state, true, 2);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isVisible = false;
  const shader = new ShaderMaterial("snow footprint shading", scene, { vertexSource, fragmentSource }, {
    attributes: ["position", "uv", "footprintState"],
    uniforms: ["worldViewProjection", "worldSeconds", "daylight"],
    needAlphaBlending: true,
  });
  shader.backFaceCulling = false;
  mesh.material = shader;
  mesh.freezeWorldMatrix();
  void shader.forceCompilationAsync(mesh).catch(() => {});
  let slot = 0, bladeSlot = 0;
  let dirty = false;
  let visibleUntil = 0;

  return {
    stamp(contact: Footfall, seconds: number, ski = false, bladeLength?: number) {
      const blade = bladeLength !== undefined;
      const indexSlot = blade ? bootSlots + bladeSlot : slot;
      const sin = Math.sin(contact.angle);
      const cos = Math.cos(contact.angle);
      const opacity = (0.56 + 0.09 * contact.running) * (1 - 0.85 * groundExposure(contact.x, contact.z));
      for (let z = 0; z < row; z++) {
        const forward = (z / subdivisions - 0.5) * (bladeLength ?? (ski ? .62 : .47)) + (blade ? 0 : .045);
        for (let x = 0; x < row; x++) {
          const across = (x / subdivisions - 0.5) * (blade ? .058 : ski ? .092 : .29);
          const worldX = contact.x + across * cos + forward * sin;
          const worldZ = contact.z - across * sin + forward * cos;
          const index = indexSlot * verticesPerPrint + z * row + x;
          positions[index * 3] = worldX;
          positions[index * 3 + 1] = heightAt(worldX, worldZ) + 0.013 + indexSlot * 0.000002;
          positions[index * 3 + 2] = worldZ;
          state[index * 2] = seconds;
          state[index * 2 + 1] = blade ? -2 : ski ? -.45*opacity : opacity;
        }
      }
      dirty = true;
      if (blade) bladeSlot = (bladeSlot + 1) % bladeSlots;
      else slot = (slot + 1) % bootSlots;
      visibleUntil = seconds + lifetime;
    },

    update(seconds: number, daylight: number) {
      if (dirty) {
        mesh.updateVerticesData("position", positions);
        mesh.updateVerticesData("footprintState", state);
        dirty = false;
      }
      mesh.isVisible = seconds < visibleUntil;
      shader.setFloat("worldSeconds", seconds);
      shader.setFloat("daylight", daylight);
    },
  };
}

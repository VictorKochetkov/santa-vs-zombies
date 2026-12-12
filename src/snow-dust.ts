import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { Footfall } from "./gait";
import { groundExposure } from "./world";
import { heightAt } from "./park-layout";

const capacity = 96;

const vertexSource = `
attribute vec3 position;
attribute vec2 uv;
attribute vec3 launch;
attribute vec4 particle;
uniform mat4 view;
uniform mat4 projection;
uniform float seconds;
varying vec2 shapeUV;
varying float opacity;

void main() {
  float age = seconds - particle.x;
  float life = max(particle.y, 0.001);
  float progress = clamp(age / life, 0.0, 1.0);
  opacity = particle.w * (1.0 - smoothstep(0.08, 1.0, progress));
  shapeUV = uv;
  if (opacity <= 0.0 || age < 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec3 center = position;
  center.xz += launch.xz * age / (1.0 + age * 1.8);
  center.y += launch.y * age - 1.65 * age * age;
  vec4 cameraPoint = view * vec4(center, 1.0);
  cameraPoint.xy += uv * particle.z * (0.65 + 0.85 * progress);
  gl_Position = projection * cameraPoint;
}
`;

const fragmentSource = `
precision highp float;
uniform float daylight;
varying vec2 shapeUV;
varying float opacity;

void main() {
  float edge = 1.0 - smoothstep(0.15, 1.0, length(shapeUV));
  float alpha = edge * opacity;
  if (alpha < 0.005) discard;
  vec3 shade = mix(vec3(0.25, 0.33, 0.44), vec3(0.64, 0.75, 0.83), daylight);
  vec3 bright = mix(vec3(0.57, 0.66, 0.78), vec3(0.98, 0.99, 1.0), daylight);
  gl_FragColor = vec4(mix(shade, bright, smoothstep(-0.6, 0.45, shapeUV.y)), alpha);
}
`;

export function createSnowDust(scene: Scene) {
  const mesh = new Mesh("snow dust from boots", scene);
  const positions = new Float32Array(capacity * 4 * 3);
  const launches = new Float32Array(positions.length);
  const particles = new Float32Array(capacity * 4 * 4);
  const uvs = new Float32Array(capacity * 4 * 2);
  const indices: number[] = [];

  for (let slot = 0; slot < capacity; slot++) {
    const vertex = slot * 4;
    uvs.set([-1, -1, 1, -1, 1, 1, -1, 1], vertex * 2);
    indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
  }

  const data = new VertexData();
  Object.assign(data, { positions, indices, uvs });
  data.applyToMesh(mesh, true);
  mesh.setVerticesData("launch", launches, true, 3);
  mesh.setVerticesData("particle", particles, true, 4);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isVisible = false;
  const shader = new ShaderMaterial("loose snow particles", scene, { vertexSource, fragmentSource }, {
    attributes: ["position", "uv", "launch", "particle"],
    uniforms: ["view", "projection", "seconds", "daylight"],
    needAlphaBlending: true,
  });
  shader.backFaceCulling = false;
  mesh.material = shader;
  mesh.freezeWorldMatrix();
  void shader.forceCompilationAsync(mesh).catch(() => {});
  let slot = 0;
  let visibleUntil = 0;

  return {
    kick(contact: Footfall, seconds: number, powder = 0) {
      const { x, z, angle, running } = contact;
      const cover = Math.max(1 - groundExposure(x, z), Math.min(1,powder*5));
      if (cover < 0.08) return;
      const count = Math.ceil(cover * (5 + 13 * running));
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      for (let i = 0; i < count; i++) {
        const cloud = i < 1 + Math.round(2 * running);
        const side = Math.random() - 0.5;
        const length = Math.random() - 0.5;
        const startX = x + side * cos * 0.16 + length * sin * 0.27;
        const startZ = z - side * sin * 0.16 + length * cos * 0.27;
        const sideSpeed = side * (0.42 + 1.1 * running);
        const backSpeed = (0.09 + Math.random() * 0.38) * (1 + running * 1.35);
        const lift = (0.46 + Math.random() * 0.44) * (1 + running * 0.68);
        const life = (cloud ? 0.34 : 0.25) + Math.random() * 0.09 + running * 0.14;
        const radius = (cloud ? 0.095 + 0.038 * running : 0.022 + Math.random() * 0.024) * (0.6 + cover * 0.4);
        const alpha = (cloud ? 0.44 : 0.77) * Math.sqrt(cover);
        const origin = [startX, heightAt(startX, startZ) + 0.034 + powder*.73, startZ];
        const launch = [sideSpeed * cos - backSpeed * sin, lift, -sideSpeed * sin - backSpeed * cos];
        const state = [seconds, life, radius, alpha];
        for (let corner = 0; corner < 4; corner++) {
          const vertex = slot * 4 + corner;
          positions.set(origin, vertex * 3);
          launches.set(launch, vertex * 3);
          particles.set(state, vertex * 4);
        }
        visibleUntil = Math.max(visibleUntil, seconds + life);
        slot = (slot + 1) % capacity;
      }

      mesh.updateVerticesData("position", positions);
      mesh.updateVerticesData("launch", launches);
      mesh.updateVerticesData("particle", particles);
    },

    update(seconds: number, daylight: number) {
      mesh.isVisible = seconds < visibleUntil;
      if (!mesh.isVisible) return;
      shader.setFloat("seconds", seconds);
      shader.setFloat("daylight", daylight);
    },
  };
}

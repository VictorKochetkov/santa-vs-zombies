import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";

const capacity = 4;
const afterglow = .045;

const vertexSource = `
attribute vec3 position;
attribute vec3 path;
attribute vec2 uv;
attribute vec2 timing;
uniform mat4 view;
uniform mat4 projection;
uniform float seconds;
uniform float halfWidth;
varying vec2 trailUV;
varying float fade;

void main() {
  float age = seconds - timing.x;
  float travel = timing.y;
  if (travel <= 0.0 || age < 0.0 || age >= travel + ${afterglow}) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // Start with a short streak at the muzzle even on the first rendered frame.
  float head = min(1.0, (age + .012) / travel);
  float dissipate = smoothstep(travel, travel + ${afterglow}, age);
  float span = min(.27, 1.65 / max(length(path), .001));
  float tail = max(0.0, head - span * (1.0 - dissipate));
  float along = mix(tail, head, uv.x);
  vec4 point = view * vec4(position + path * along, 1.0);
  vec2 axis = (view * vec4(path, 0.0)).xy;
  vec2 side = vec2(-axis.y, axis.x) / max(length(axis), .0001);
  // Keep the older end narrow and the advancing tip easy to pick out.
  point.xy += side * uv.y * halfWidth * mix(.36, 1.0, uv.x);
  gl_Position = projection * point;
  trailUV = vec2(uv.x, uv.y);
  fade = 1.0 - dissipate;
}
`;

const fragmentSource = `
precision highp float;
varying vec2 trailUV;
varying float fade;
void main() {
  float edge = abs(trailUV.y);
  float head = smoothstep(.56, .86, trailUV.x);
  float core = 1.0 - smoothstep(.16, .64, edge);
  // A copper edge reads on snow; the pale center stays bright against the trees.
  vec3 rim = mix(vec3(.78, .35, .065), vec3(.64, .25, .045), head);
  vec3 center = mix(vec3(1.0, .66, .18), vec3(1.0, .96, .76), head);
  float outline = 1.0 - smoothstep(.72, 1.0, edge);
  float opacity = mix(.13, .98, smoothstep(0.0, .68, trailUV.x)) * outline * fade;
  gl_FragColor = vec4(mix(rim, center, core), opacity);
}
`;

export function createTracers(scene: Scene) {
  const mesh = new Mesh("bullet trails", scene);
  const positions = new Float32Array(capacity * 12);
  const paths = new Float32Array(positions.length);
  const timing = new Float32Array(capacity * 8);
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let slot = 0; slot < capacity; slot++) {
    const i = slot * 4;
    uvs.push(0, -1, 0, 1, 1, 1, 1, -1);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  const data = new VertexData();
  Object.assign(data, { positions, uvs, indices });
  data.applyToMesh(mesh, true);
  mesh.setVerticesData("path", paths, true, 3);
  mesh.setVerticesData("timing", timing, true, 2);
  const shader = new ShaderMaterial("amber bullet trails", scene, {vertexSource, fragmentSource}, {
    attributes: ["position", "path", "uv", "timing"],
    uniforms: ["view", "projection", "seconds", "halfWidth"],
    needAlphaBlending: true,
  });
  shader.backFaceCulling = false;
  mesh.material = shader;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isPickable = false;
  mesh.isVisible = false;
  void shader.forceCompilationAsync(mesh).catch(() => {});
  let next = 0, visibleUntil = 0;

  return {
    add(start: Vector3, end: Vector3, time: number) {
      const path = end.subtract(start);
      const travel = Math.max(.085, Math.min(.175, path.length() * .010));
      for (let i = next * 4; i < next * 4 + 4; i++) {
        start.toArray(positions, i * 3);
        path.toArray(paths, i * 3);
        timing[i * 2] = time;
        timing[i * 2 + 1] = travel;
      }
      mesh.updateVerticesData("position", positions);
      mesh.updateVerticesData("path", paths);
      mesh.updateVerticesData("timing", timing);
      visibleUntil = Math.max(visibleUntil, time + travel + afterglow);
      next = (next + 1) % capacity;
    },
    update(time: number, worldUnitsPerPixel: number) {
      mesh.isVisible = time < visibleUntil;
      shader.setFloat("seconds", time);
      shader.setFloat("halfWidth", Math.max(.036, worldUnitsPerPixel * 2.15));
    },
    clear() {
      timing.fill(0);
      mesh.updateVerticesData("timing", timing);
      visibleUntil = 0;
      mesh.isVisible = false;
    },
  };
}

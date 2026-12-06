import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { randomGenerator } from "./world";

class PlantGeometry {
  readonly positions: number[] = [];
  readonly indices: number[] = [];
  readonly colors: number[] = [];
  readonly uvs: number[] = [];

  vertex(x: number, y: number, z: number, color: Color3) {
    const index = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.colors.push(color.r, color.g, color.b, 1);
    return index;
  }

  ring(offset: number, sides: number) {
    for (let side = 0; side < sides; side++) {
      const current = offset + side;
      const next = offset + (side + 1) % sides;
      this.indices.push(current, current + sides, next, next, current + sides, next + sides);
    }
  }

  build(name: string, scene: Scene) {
    const normals: number[] = [];
    VertexData.ComputeNormals(this.positions, this.indices, normals);
    const data = new VertexData();
    data.positions = this.positions;
    data.indices = this.indices;
    data.colors = this.colors;
    if (this.uvs.length) data.uvs = this.uvs;
    data.normals = normals;
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    return mesh;
  }
}

type WoodTone = { bark: Color3; ridge: Color3; end?: Color3 };
type WoodJoint = { point: Vector3; radius: number };

function woodStem(shape: PlantGeometry, path: WoodJoint[], tone: WoodTone, random: () => number, sides = 6) {
  const first = shape.positions.length / 3;
  const grooves = Array.from({ length: sides }, () => random());
  for (const [row, { point, radius }] of path.entries()) {
    const tangent = path[Math.min(row + 1, path.length - 1)].point
      .subtract(path[Math.max(0, row - 1)].point).normalize();
    const cross = Vector3.Cross(tangent, Math.abs(tangent.y) > 0.9 ? Vector3.RightReadOnly : Vector3.UpReadOnly).normalize();
    const other = Vector3.Cross(tangent, cross);
    for (let side = 0; side < sides; side++) {
      const angle = side * Math.PI * 2 / sides;
      const width = radius * (0.82 + grooves[side] * 0.31);
      const surface = point.add(cross.scale(Math.cos(angle) * width)).add(other.scale(Math.sin(angle) * width));
      if (row === 0 && tone.end) surface.addInPlace(tangent.scale((grooves[side] - 0.46) * radius * 0.75));
      const shade = Color3.Lerp(tone.bark, tone.ridge, grooves[side] * 0.75 + random() * 0.2);
      shape.vertex(surface.x, surface.y, surface.z, shade);
    }
    if (row) shape.ring(first + (row - 1) * sides, sides);
  }
  if (!tone.end) return;

  const end = shape.positions.length / 3;
  for (let side = 0; side < sides; side++) {
    const offset = (first + side) * 3;
    shape.vertex(shape.positions[offset], shape.positions[offset + 1], shape.positions[offset + 2],
      Color3.Lerp(tone.bark, tone.end, 0.52 + grooves[side] * 0.34));
  }
  const { point } = path[0];
  const center = shape.vertex(point.x, point.y, point.z, tone.end);
  for (let side = 0; side < sides; side++) shape.indices.push(center, end + side, end + (side + 1) % sides);
}

function joint(x: number, y: number, z: number, radius: number): WoodJoint {
  return { point: new Vector3(x, y, z), radius };
}

export function fallenWood(scene: Scene, seed: number, kind: "branch" | "brushwood" | "deadwood") {
  const shape = new PlantGeometry();
  const random = randomGenerator(seed);
  const tone = {
    bark: Color3.FromHexString("#665348"),
    ridge: Color3.FromHexString("#af9477"),
    end: Color3.FromHexString("#d9c6a5"),
  };
  const count = kind === "brushwood" ? 5 : 1;
  const log = kind === "deadwood";
  for (let i = 0; i < count; i++) {
    const angle = (random() - 0.5) * (count === 1 ? 0.5 : 2.85);
    const length = log ? 1.73 : count === 1 ? 1.13 + random() * 0.22 : 0.69 + random() * 0.60;
    const radius = log ? 0.155 : (count === 1 ? 0.05 : 0.033) + random() * 0.019;
    const offset = count === 1 ? 0 : (random() - 0.5) * 0.72;
    const crook = (random() - 0.5) * (log ? 0.19 : 0.30);
    const at = (depth: number, lift: number, sideways: number, width: number) => joint(
      Math.cos(angle) * depth - Math.sin(angle) * sideways,
      radius * 0.83 + lift,
      Math.sin(angle) * depth + Math.cos(angle) * sideways + offset,
      width,
    );
    const elbow = at(length * 0.04, log ? 0.04 : 0.07, crook, radius * 0.72);
    woodStem(shape, [
      at(-length / 2, 0.015, 0, radius),
      at(-length * 0.21, 0.035, crook * 0.35, radius * 0.91),
      elbow,
      at(length * 0.27, 0.025, crook * 0.55, radius * (log ? 0.72 : 0.43)),
      at(length / 2, 0.04, -crook * 0.3, radius * (log ? 0.63 : 0.10)),
    ], tone, random, log ? 10 : 6);
    const fork = (i % 2 ? -1 : 1) * (0.19 + random() * 0.19);
    woodStem(shape, [
      { point: elbow.point, radius: radius * 0.56 },
      at(length * 0.23, 0.07, crook + fork * 0.5, radius * 0.35),
      at(length * 0.40, log ? 0.15 : 0.04, crook + fork, radius * 0.08),
    ], { bark: tone.bark, ridge: tone.ridge }, random, 5);
  }
  return shape.build(kind === "deadwood" ? "weathered fallen log" : kind === "brushwood" ? "scattered dry twigs" : "weathered forked branch", scene);
}

export function winterWillow(scene: Scene, seed: number) {
  const stems = new PlantGeometry();
  const crown = new PlantGeometry();
  const random = randomGenerator(seed);
  const bark = Color3.FromHexString("#6e6551");
  const wood = Color3.FromHexString("#ad8d68");
  const tips = Color3.FromHexString("#9c7557");
  const count = 7 + Math.floor(random() * 3);
  const lean = (random() - 0.4) * 0.35;

  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + (random() - 0.5) * 0.94;
    const reach = 0.32 + random() * 0.55;
    const height = 0.62 + random() * 0.57;
    const bend = (random() - 0.5) * 0.45;
    const at = (t: number, side = 0) => joint(
      Math.cos(angle) * reach * t ** 1.65 + lean * t + Math.sin(angle) * side,
      height * (1.25 * t - 0.25 * t ** 3) - 0.024,
      Math.sin(angle) * reach * t ** 1.65 + Math.cos(angle) * (side + bend * t * t),
      (0.025 + reach * 0.013) * (1 - 0.92 * t),
    );
    const base = at(0);
    base.point.x += (random() - 0.5) * 0.15;
    base.point.z += (random() - 0.5) * 0.15;
    const middle = at(0.39);
    woodStem(stems, [base, at(0.20), middle], { bark, ridge: wood }, random, 5);
    woodStem(crown, [middle, at(0.64), at(0.84), at(1)], { bark: tips, ridge: wood }, random, 5);
    for (const [t, direction] of [[0.43 + random() * 0.13, -1], [0.65 + random() * 0.13, 1]]) {
      const from = at(t);
      const end = at(Math.min(1.05, t + 0.29), direction * (0.14 + random() * 0.19));
      woodStem(crown, [
        { point: from.point, radius: from.radius * 0.48 },
        { point: Vector3.Lerp(from.point, end.point, 0.59), radius: from.radius * 0.26 },
        { point: end.point, radius: 0.0025 },
      ], { bark: tips, ridge: wood }, random, 4);
    }
  }
  return { stems: stems.build("winter willow stems", scene), crown: crown.build("winter willow shoots", scene) };
}

// Each spray bends in two directions. The alpha texture supplies individual needles along its silhouette.
function bough(geometry: PlantGeometry, height: number, angle: number, reach: number,
  width: number, rise: number, bend: number, offset: number, random: () => number) {
  const x = Math.sin(angle);
  const z = Math.cos(angle);
  const twist = (random() - 0.5) * 0.44;
  const sweep = (random() - 0.5) * 0.25 * reach;
  const sunward = 0.85 + random() * 0.15;
  const base = geometry.positions.length / 3;
  for (const [row, t] of [0, 0.32, 0.67, 1].entries()) {
    for (const [col, across] of [-1, 0, 1].entries()) {
      const along = offset + reach * t;
      const side = width * across + sweep * t * t;
      const ridge = width * (0.25 * Math.abs(across) - twist * across);
      const y = height + rise * t - bend * Math.sin(t * Math.PI) - ridge;
      const shade = sunward * (0.70 + t * 0.30);
      geometry.vertex(x * along + z * side, y, z * along - x * side, new Color3(shade, shade, shade));
      geometry.uvs.push(col * 0.5, t);
      if (row && col) {
        const i = base + row * 3 + col;
        geometry.indices.push(i - 4, i - 3, i, i - 4, i, i - 1);
      }
    }
  }
}

export function spruceCrown(scene: Scene, seed: number) {
  const geometry = new PlantGeometry();
  const random = randomGenerator(seed);
  for (let tier = 0; tier < 10; tier++) {
    const t = tier / 10;
    const reach = 1.53 * (1 - t) ** 0.88;
    const count = Math.round(8 - 3 * t);
    const phase = random() * 2 * Math.PI;
    for (let i = 0; i < count; i++) {
      const length = reach * (0.80 + 0.38 * random());
      const angle = phase + (i + random() * 0.35) * 2 * Math.PI / count;
      bough(geometry, 1.17 + 3.04 * t + random() * 0.18, angle, length,
        length * (0.32 + 0.11 * random()), length * (t * 0.6 - 0.47), length * 0.13, 0, random);
    }
  }
  for (let i = 0; i < 4; i++) bough(geometry, 3.93, i * Math.PI / 2, 0.09, 0.085, 0.45, 0, 0, random);
  return geometry.build("layered spruce sprays", scene);
}

export function pineCrown(scene: Scene, seed: number) {
  const geometry = new PlantGeometry();
  const random = randomGenerator(seed);
  for (const [height, reach, count] of [[2.72, 1.37, 5], [3.30, 1.52, 6], [3.92, 1.16, 5], [4.35, 0.65, 5]]) {
    const phase = random() * Math.PI * 2;
    for (let branch = 0; branch < count; branch++) {
      const angle = phase + (branch + random() * 0.33) * 2 * Math.PI / count;
      const length = reach * (0.70 + random() * 0.50);
      const y = height + random() * 0.21;
      bough(geometry, y, angle, length, length * 0.42, 0.24, 0.09, 0, random);
      for (const fork of [-1, 1]) {
        bough(geometry, y + 0.04, angle + fork * 0.23, length * 0.63, length * 0.32,
          0.22 + 0.27 * random(), 0.05, length * 0.40, random);
      }
    }
  }
  return geometry.build("open Scots pine sprays", scene);
}

export function coniferBark(scene: Scene, pine: boolean) {
  const shape = new PlantGeometry();
  const random = randomGenerator(pine ? 431 : 389);
  const dark = Color3.FromHexString(pine ? "#4c4136" : "#423b31");
  const light = Color3.FromHexString(pine ? "#b18a69" : "#887763");
  const sides = 14;
  const grooves = Array.from({ length: sides }, () => random());
  for (let row = 0; row <= 10; row++) {
    const t = row / 10;
    for (let side = 0; side < sides; side++) {
      const angle = 2 * Math.PI * side / sides + 0.045 * Math.sin(row + side);
      const ridge = grooves[side] * 0.65 + random() * 0.35;
      const radius = (0.046 + 0.126 * (1 - t) + 0.033 * (1 - t) ** 9) * (0.92 + ridge * 0.17);
      const tint = ridge * 0.48 + (pine ? t * t * 0.50 : t * 0.19);
      shape.vertex(Math.sin(angle) * radius, 2.2 * t - 1.1, Math.cos(angle) * radius, Color3.Lerp(dark, light, tint));
    }
    if (row) shape.ring((row - 1) * sides, sides);
  }
  for (const [row, y] of [[0, -1.1], [10, 1.1]]) {
    const center = shape.vertex(0, y, 0, light);
    for (let i = 0; i < sides; i++) {
      const a = row * sides + i;
      const b = row * sides + (i + 1) % sides;
      if (row) shape.indices.push(center, b, a);
      else shape.indices.push(center, a, b);
    }
  }
  return shape.build(pine ? "scaly pine bark" : "furrowed spruce bark", scene);
}

export function winterDeciduous(scene: Scene, seed: number, aspen = false) {
  const geometry = new PlantGeometry();
  const random = randomGenerator(seed);
  const bark = Color3.FromHexString(aspen ? "#969f82" : "#d5d0bd");
  const scars = Color3.FromHexString(aspen ? "#686c5c" : "#4c4845");
  const twigs = Color3.FromHexString(aspen ? "#514a3a" : "#685f52");
  const lean = aspen ? 0.17 : 0.38 + random() * 0.31;
  const curve = (y: number) => new Vector3(lean * (y / 4.4) ** 2, y, 0.09 * Math.sin(y * 1.3));
  const trunkSides = 8;
  for (let row = 0; row <= 13; row++) {
    const position = curve(row * (aspen ? 0.41 : 0.34) - 0.08);
    const radius = (aspen ? 0.13 : 0.11) * (1 - 0.93 * row / 13);
    for (let side = 0; side < trunkSides; side++) {
      const angle = side * Math.PI * 2 / trunkSides;
      const shade = random() < (aspen ? 0.10 : 0.21) ? scars : bark.scale(0.75 + random() * 0.25);
      geometry.vertex(position.x + Math.sin(angle) * radius, position.y, position.z + Math.cos(angle) * radius, shade);
    }
    if (row > 0) geometry.ring((row - 1) * trunkSides, trunkSides);
  }

  // Lenticels break up the pale trunks in short horizontal strokes.
  for (let scar = 0; scar < (aspen ? 14 : 35); scar++) {
    const y = 0.14 + random() * (aspen ? 4.65 : 3.70);
    const center = curve(y);
    const radius = (aspen ? 0.13 : 0.11) * (1 - 0.93 * (y + 0.08) / (13 * (aspen ? 0.41 : 0.34))) + 0.002;
    const start = random() * Math.PI * 2;
    const arc = 0.33 + random() * 1.45;
    const thickness = 0.012 + random() * 0.037;
    const base = geometry.positions.length / 3;
    for (let step = 0; step < 3; step++) {
      const angle = start + arc * step / 2;
      const x = center.x + Math.sin(angle) * radius;
      const z = center.z + Math.cos(angle) * radius;
      geometry.vertex(x, y, z, scars);
      geometry.vertex(x, y + thickness * (step === 1 ? 1 : 0.26), z, scars);
      if (step) {
        const a = base + step * 2 - 2;
        geometry.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  function twig(path: Vector3[], radius: number, color: Color3) {
    const sides = 5;
    const base = geometry.positions.length / 3;
    const forward = path[path.length - 1].subtract(path[0]).normalize();
    const right = Vector3.Cross(Vector3.UpReadOnly, forward).normalize();
    const up = Vector3.Cross(forward, right);
    for (const [row, point] of path.entries()) {
      const width = radius * (1 - 0.96 * row / (path.length - 1));
      for (let side = 0; side < sides; side++) {
        const angle = side * 2 * Math.PI / sides;
        const offset = right.scale(Math.cos(angle) * width).add(up.scale(Math.sin(angle) * width));
        const p = point.add(offset);
        geometry.vertex(p.x, p.y, p.z, color);
      }
      if (row > 0) geometry.ring(base + (row - 1) * sides, sides);
    }
  }

  for (let i = 0; i < 8; i++) {
    const y = (aspen ? 2.29 : 1.29) + i * 0.34 + random() * 0.24;
    const angle = i * 2.4 + (random() - 0.5) * 0.61;
    const reach = ((aspen ? 1.09 : 1.4) - i * 0.09) * (0.67 + random() * 0.48);
    const root = curve(y);
    const tip = root.add(new Vector3(Math.sin(angle) * reach, (aspen ? 1.04 : 0.8) + random() * 0.53, Math.cos(angle) * reach));
    const elbow = Vector3.Lerp(root, tip, 0.55);
    elbow.y -= 0.15;
    twig([root, elbow, tip], 0.05 - i * 0.004, Color3.Lerp(bark, twigs, 0.46 + random() * 0.45));
    for (let fork = 0; fork < 4; fork++) {
      const placement = 0.23 + fork * 0.2;
      const joint = placement < 0.55 ? Vector3.Lerp(root, elbow, placement / 0.55)
        : Vector3.Lerp(elbow, tip, (placement - 0.55) / 0.45);
      const turn = angle + (fork % 2 ? 0.96 : -0.75) + (random() - 0.5) * 0.44;
      const extent = 0.28 + random() * 0.45;
      const end = joint.add(new Vector3(Math.sin(turn) * extent, 0.3 + random() * 0.49, Math.cos(turn) * extent));
      twig([joint, Vector3.Lerp(joint, end, 0.55), end], 0.022 - fork * 0.002, twigs);
      if (fork < 3) {
        const small = Vector3.Lerp(joint, end, 0.59);
        const shoulder = small.add(new Vector3(Math.cos(turn) * 0.24, 0.21, -Math.sin(turn) * 0.24));
        const bud = shoulder.add(new Vector3(Math.sin(turn) * 0.21, aspen ? 0.17 : -0.15, Math.cos(turn) * 0.21));
        twig([small, shoulder, bud], 0.014, twigs);
        if (!aspen) {
          const pendant = end.add(new Vector3(Math.sin(turn) * 0.17, -0.24, Math.cos(turn) * 0.17));
          twig([end, pendant], 0.012, twigs);
        }
      }
    }
  }
  return geometry.build(aspen ? "tall bare aspen" : "bare branching birch", scene);
}

export function grassClump(scene: Scene, seed: number, count = 15) {
  const geometry = new PlantGeometry();
  const random = randomGenerator(seed);
  const base = Color3.FromHexString("#60513a");
  const stem = Color3.FromHexString("#b8a47b");
  const tip = Color3.FromHexString("#d5bd85");
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + (random() - 0.5) * 0.55;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const length = 0.34 + random() * 0.67;
    const spread = 0.12 + random() * 0.37;
    const start = random() * 0.20;
    const width = 0.033 + random() * 0.019;
    const offset = geometry.positions.length / 3;
    for (const [row, t] of [0, 0.35, 0.68, 1].entries()) {
      const bend = start + t ** 1.6 * spread;
      const edge = Math.max(0.001, width * (1 - t));
      const y = length * (t - t ** 4 * (i % 3 === 0 ? 0.25 : 0.05));
      const shade = t < 0.4 ? Color3.Lerp(base, stem, t * 2.5) : Color3.Lerp(stem, tip, t);
      geometry.vertex(x * bend - z * edge, y, z * bend + x * edge, shade);
      geometry.vertex(x * bend + z * edge, y, z * bend - x * edge, shade);
      if (row > 0) {
        const a = offset + 2 * (row - 1);
        geometry.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    if (i % 4 === 1) {
      const a = geometry.vertex(x * (start + spread * 0.81), length * 0.87, z * (start + spread * 0.81), stem);
      geometry.vertex(x * (start + spread * 0.94) - z * 0.046, length * 0.99, z * (start + spread * 0.94) + x * 0.046, tip);
      geometry.vertex(x * (start + spread * 1.04), length * 1.13, z * (start + spread * 1.04), tip);
      geometry.vertex(x * (start + spread * 0.94) + z * 0.039, length * 1.02, z * (start + spread * 0.94) - x * 0.039, stem);
      geometry.indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
  }
  return geometry.build("bent straw and seed heads", scene);
}

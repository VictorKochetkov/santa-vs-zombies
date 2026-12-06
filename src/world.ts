import type { ResourceKind, TreeSpecies } from "./catalog.ts";

export type Point = { x: number; z: number };
export type Tree = Point & { id: string; size: number; angle: number; type: TreeSpecies };
export type Resource = Point & { id: string; kind: ResourceKind };
export type ChunkCoordinate = { x: number; z: number };
export type WorldChunk = {
  key: string;
  origin: Point;
  trees: Tree[];
  resources: Resource[];
};

export type World = {
  get(coordinate: ChunkCoordinate): WorldChunk;
  treesNear(point: Point, radius: number): Tree[];
  resourcesNear(point: Point, radius: number): Resource[];
};

// This frame belongs to the starting trail and must stay fixed when the view changes.
export const cameraAngle = -Math.PI / 4;
export const forward = { x: Math.sin(cameraAngle), z: Math.cos(cameraAngle) };
export const right = { x: forward.z, z: -forward.x };
export const windFrom = { x: -Math.SQRT1_2, z: Math.SQRT1_2 };
export const chunkSize = 22;
export const worldGeneration = 1;
export const spawn: Point = { x: 0, z: 0 };

export function randomGenerator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function chunkSeed(x: number, z: number, salt: number) {
  let hash = Math.imul(x ^ salt, 374761393) + Math.imul(z, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return (hash ^ (hash >>> 16)) >>> 0;
}

export function chunkAt(point: Point): ChunkCoordinate {
  return { x: Math.floor((point.x + chunkSize / 2) / chunkSize), z: Math.floor((point.z + chunkSize / 2) / chunkSize) };
}

export function chunksNear(point: Point, radius: number) {
  const lower = chunkAt({ x: point.x - radius, z: point.z - radius });
  const upper = chunkAt({ x: point.x + radius, z: point.z + radius });
  const chunks: ChunkCoordinate[] = [];
  for (let x = lower.x; x <= upper.x; x++) {
    for (let z = lower.z; z <= upper.z; z++) chunks.push({ x, z });
  }
  return chunks;
}

export function distanceSquared(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function elevationNoise(x: number, z: number, wavelength: number, seed: number) {
  const sampleX = x / wavelength;
  const sampleZ = z / wavelength;
  const cellX = Math.floor(sampleX);
  const cellZ = Math.floor(sampleZ);
  const dx = smoothstep(sampleX - cellX);
  const dz = smoothstep(sampleZ - cellZ);
  const a = chunkSeed(cellX, cellZ, seed);
  const b = chunkSeed(cellX + 1, cellZ, seed);
  const c = chunkSeed(cellX, cellZ + 1, seed);
  const d = chunkSeed(cellX + 1, cellZ + 1, seed);
  const near = a + (b - a) * dx;
  const far = c + (d - c) * dx;
  return (near + (far - near) * dz) / 2147483648 - 1;
}

export function terrainVertexHeight(x: number, z: number) {
  const basin = elevationNoise(x, z, 72, 131) * 7.5;
  const hills = elevationNoise(x, z, 24, 733) * 4.8;
  const ridge = (1 - Math.abs(elevationNoise(x, z, 37, 481))) ** 2 * 4.8 - 2.4;
  const snowDrifts = elevationNoise(x, z, 9, 852) * 0.65;
  const wilderness = basin + hills + ridge + snowDrifts;

  const distance = Math.hypot(x, z);
  if (distance >= 42) return wilderness;

  const across = x * right.x + z * right.z;
  const ahead = x * forward.x + z * forward.z;
  const westHill = 7.3 * Math.exp(-(((across + 13) / 9) ** 2 + ((ahead - 9) / 14) ** 2));
  const eastHill = 5.5 * Math.exp(-(((across - 17) / 12) ** 2 + ((ahead - 16) / 16) ** 2));
  const valley = -2.6 * Math.exp(-(((across - 2) / 8) ** 2 + ((ahead - 12) / 12) ** 2));
  const clearing = westHill + eastHill + valley + snowDrifts * 0.5;
  return clearing + (wilderness - clearing) * smoothstep((distance - 10) / 32);
}

// Ground objects use the same diagonal and heights as the rendered triangles.
export function heightAt(x: number, z: number, sampleVertex = terrainVertexHeight) {
  const west = Math.floor(x);
  const north = Math.floor(z);
  const dx = x - west;
  const dz = z - north;
  const a = sampleVertex(west, north);
  if (dx === 0 && dz === 0) return a;
  const d = sampleVertex(west + 1, north + 1);
  if (dx >= dz) {
    const b = sampleVertex(west + 1, north);
    return a * (1 - dx) + b * (dx - dz) + d * dz;
  }
  const c = sampleVertex(west, north + 1);
  return a * (1 - dz) + c * (dz - dx) + d * dx;
}

export function terrainWindExposure(point: Point) {
  const ground = heightAt(point.x, point.z);
  let horizon = 0;
  for (const distance of [2, 5, 9, 14]) {
    const height = heightAt(point.x + windFrom.x * distance, point.z + windFrom.z * distance);
    horizon = Math.max(horizon, (height - ground) / distance);
  }
  return 1 - 0.82 * smoothstep((horizon - 0.08) / 0.34);
}

export function forestCover(x: number, z: number) {
  return Math.sin(x * 0.06 + z * 0.03) + Math.cos(z * 0.075 - x * 0.026) * 0.8
    + Math.sin(x * 0.131 - z * 0.105) * 0.35 - Math.max(0, 1 - Math.hypot(x, z) / 13) * 0.9;
}

export function groundExposure(x: number, z: number) {
  const wind = 0.57 * Math.sin(x * 0.28 + z * 0.11) + 0.31 * Math.cos(z * 0.26 - x * 0.19);
  return Math.max(0, Math.min(1, (wind + forestCover(x, z) * 0.16 - 0.24) * 1.75));
}

const starter = (depth: number, across = 0): Point => ({
  x: forward.x * depth + right.x * across,
  z: forward.z * depth + right.z * across,
});

const startingResources: [ResourceKind, Point][] = [
  ["branch", starter(1.35)], ["brushwood", starter(3.9, -0.5)],
  ["stone", starter(4.8, 2.65)], ["branch", starter(7.2, 0.55)],
  ["stone", starter(8.9, -2.4)], ["willow", starter(10.0, -0.7)],
  ["fiber", starter(8.85, 2.4)], ["branch", starter(11.9, 2.2)],
  ["fiber", starter(12.4, -2.4)], ["branch", starter(13.6, 2.35)],
  ["deadwood", starter(15.6, -2.7)], ["fiber", starter(16, 2.55)],
  ["willow", starter(17.5, 0.8)], ["fiber", starter(18.4, -2.65)],
];

function chooseTree(point: Point, cover: number, roll: number): TreeSpecies {
  if (roll < 0.18) return "birch";
  if (roll < 0.29) return "aspen";
  const pineLimit = 0.54 + groundExposure(point.x, point.z) * 0.23 + Math.max(0, 0.65 - cover) * 0.15;
  return roll < pineLimit ? "pine" : "spruce";
}

function forageKind(base: ResourceKind, point: Point): ResourceKind {
  // This roll is separate from placement so old saves still refer to the same objects.
  const roll = chunkSeed(Math.floor(point.x * 32), Math.floor(point.z * 32), 1949) / 2 ** 32;
  if (base === "branch") {
    if (roll < 0.12) return "deadwood";
    if (roll < 0.37) return "brushwood";
  }
  return base;
}

function startClearing(point: Point) {
  const depth = point.x * forward.x + point.z * forward.z;
  const across = point.x * right.x + point.z * right.z;
  return distanceSquared(point, spawn) < 70 || (depth > 0 && depth < 23 && Math.abs(across) < 4.5);
}

export function makeChunk(coordinate: ChunkCoordinate, wooded = false): WorldChunk {
  const key = `${coordinate.x}:${coordinate.z}`;
  const origin = { x: coordinate.x * chunkSize - chunkSize / 2, z: coordinate.z * chunkSize - chunkSize / 2 };
  const random = randomGenerator(chunkSeed(coordinate.x, coordinate.z, 713));
  const trees: Tree[] = [];
  const resources: Resource[] = [];
  const add = (kind: ResourceKind, point: Point) => resources.push({ id: `${key}:${resources.length}`, ...point, kind });

  for (const [kind, point] of startingResources) {
    const cell = chunkAt(point);
    if (cell.x === coordinate.x && cell.z === coordinate.z) add(kind, point);
  }

  const forage = ["branch", "branch", "stone", "fiber", "willow"] as const;
  const pointInChunk = (padding: number) => ({
    x: origin.x + padding + random() * (chunkSize - padding * 2),
    z: origin.z + padding + random() * (chunkSize - padding * 2),
  });
  for (let i = 0; i < 20; i++) {
    const point = pointInChunk(1.5);
    if (startClearing(point) || resources.some(resource => distanceSquared(point, resource) < 5)) continue;
    add(forageKind(forage[Math.floor(random() * forage.length)], point), point);
  }

  const treeSlots = 8;
  const spacing = chunkSize / treeSlots;
  for (let row = 0; row < treeSlots; row++) {
    for (let col = 0; col < treeSlots; col++) {
      const point = {
        x: origin.x + (col + .32 + random() * .36) * spacing,
        z: origin.z + (row + .32 + random() * .36) * spacing,
      };
      const cover = forestCover(point.x, point.z);
      const density = Math.max(0.022, Math.min(0.92, (cover + 0.22) * 0.63));
      if (random() > (wooded ? Math.max(.80,density) : density) || (!wooded && startClearing(point))) continue;
      if (resources.some(resource => distanceSquared(point, resource) < 2)) continue;
      if (startingResources.some(([, resource]) => distanceSquared(point, resource) < 2)) continue;
      // Tree IDs retain the original three-metre grid coordinates.
      trees.push({ id: `${key}:tree:${col * 3}:${row * 3}`, ...point, size: 0.66 + random() * 0.78,
        angle: random() * Math.PI * 2, type: chooseTree(point, cover, random()) });
    }
  }
  return { key, origin, trees, resources };
}

export class WinterWorld implements World {
  private readonly treeFilter?: (tree: Tree) => boolean;
  private readonly wooded?: (cell: ChunkCoordinate) => boolean;
  constructor(treeFilter?: (tree: Tree) => boolean, wooded?: (cell: ChunkCoordinate) => boolean) {
    this.treeFilter = treeFilter; this.wooded = wooded;
  }

  private readonly chunks = new Map<string, WorldChunk>();

  get(coordinate: ChunkCoordinate) {
    const key = `${coordinate.x}:${coordinate.z}`;
    const existing = this.chunks.get(key);
    if (existing) {
      this.chunks.delete(key);
      this.chunks.set(key, existing);
      return existing;
    }
    const chunk = makeChunk(coordinate,this.wooded?.(coordinate));
    if (this.treeFilter) chunk.trees = chunk.trees.filter(this.treeFilter);
    this.chunks.set(key, chunk);
    if (this.chunks.size > 64) this.chunks.delete(this.chunks.keys().next().value!);
    return chunk;
  }

  treesNear(point: Point, radius: number) {
    return this.nearby(point, radius, chunk => chunk.trees);
  }

  resourcesNear(point: Point, radius: number) {
    return this.nearby(point, radius, chunk => chunk.resources);
  }

  private nearby<T extends Point>(point: Point, radius: number, select: (chunk: WorldChunk) => T[]) {
    return chunksNear(point, radius).flatMap(coordinate => select(this.get(coordinate)))
      .filter(object => distanceSquared(point, object) <= radius ** 2);
  }
}

export class SpatialIndex<T extends Point> {
  private readonly cells = new Map<string, T[]>();
  private readonly cellSize: number;

  constructor(cellSize: number) {
    this.cellSize = cellSize;
  }

  add(point: T) {
    const key = this.key(this.cell(point.x), this.cell(point.z));
    const cell = this.cells.get(key);
    if (cell) cell.push(point);
    else this.cells.set(key, [point]);
  }

  private key(x: number, z: number) {
    return `${x}:${z}`;
  }

  private cell(value: number) {
    return Math.floor(value / this.cellSize);
  }

  nearby(point: Point, radius: number) {
    const result: T[] = [];
    for (let x = this.cell(point.x - radius); x <= this.cell(point.x + radius); x++) {
      for (let z = this.cell(point.z - radius); z <= this.cell(point.z + radius); z++) {
        const cell = this.cells.get(this.key(x, z));
        if (cell) result.push(...cell);
      }
    }
    return result;
  }
}

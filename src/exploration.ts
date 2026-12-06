import type { Point } from "./world.ts";

export type ExploredTile = [tileX: number, tileZ: number, mask: number];

const cellSize = 2;
const cellsPerTile = 4;
const revealRadius = 3;
export const maxExploredMask = (1 << (cellsPerTile ** 2)) - 1;

function cellLocation(x: number, z: number) {
  const tileX = Math.floor(x / cellsPerTile);
  const tileZ = Math.floor(z / cellsPerTile);
  const index = x - tileX * cellsPerTile + (z - tileZ * cellsPerTile) * cellsPerTile;
  return { tileX, tileZ, key: `${tileX}:${tileZ}`, bit: 1 << index };
}

export class Exploration {
  private readonly tiles = new Map<string, ExploredTile>();
  private lastX = Infinity;
  private lastZ = Infinity;
  revision = 0;

  reveal(point: Point) {
    const x = Math.floor(point.x / cellSize);
    const z = Math.floor(point.z / cellSize);
    if (x === this.lastX && z === this.lastZ) return;
    this.lastX = x;
    this.lastZ = z;

    let changed = false;
    for (let dx = -revealRadius; dx <= revealRadius; dx++) {
      for (let dz = -revealRadius; dz <= revealRadius; dz++) {
        if (dx * dx + dz * dz > revealRadius * revealRadius) continue;
        const { tileX, tileZ, key, bit } = cellLocation(x + dx, z + dz);
        const tile = this.tiles.get(key);
        if (!tile) {
          this.tiles.set(key, [tileX, tileZ, bit]);
          changed = true;
        } else if (!(tile[2] & bit)) {
          tile[2] |= bit;
          changed = true;
        }
      }
    }
    if (changed) this.revision++;
  }

  has(x: number, z: number) {
    const { key, bit } = cellLocation(Math.floor(x / cellSize), Math.floor(z / cellSize));
    return Boolean((this.tiles.get(key)?.[2] ?? 0) & bit);
  }

  snapshot(): ExploredTile[] {
    return [...this.tiles.values()].map(([x, z, mask]) => [x, z, mask]);
  }

  restore(tiles: readonly ExploredTile[]) {
    this.tiles.clear();
    for (const [x, z, mask] of tiles) this.tiles.set(`${x}:${z}`, [x, z, mask]);
    this.lastX = Infinity;
    this.lastZ = Infinity;
    this.revision++;
  }
}

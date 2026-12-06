import { chunkAt, chunksNear, chunkSeed, chunkSize, distanceSquared, forestCover, randomGenerator, type ChunkCoordinate, type Point } from "./world.ts";

export type HareTrail = Point & { angle: number };

const windowMinutes = 360;
const trackLifetime = 150;
export const freshTrackMinutes = 80;
export const trapWaitMinutes = 360;
export const territoryRestMinutes = 1440;
export const rabbitMeal = { cookMinutes: 12, portions: 2 };

function isStartingTrail(coordinate: ChunkCoordinate) {
  return coordinate.x === 0 && coordinate.z === 1;
}

function hareTrail(coordinate: ChunkCoordinate): HareTrail | undefined {
  if (isStartingTrail(coordinate)) return { x: -2.8, z: 17, angle: -0.65 };
  const random = randomGenerator(chunkSeed(coordinate.x, coordinate.z, 5731));
  if (random() >= 0.67) return;
  for (let attempt = 0; attempt < 4; attempt++) {
    // Keep the entire footprint inside its tile and favor the forest edge.
    const x = coordinate.x * chunkSize + (random() - 0.5) * 16;
    const z = coordinate.z * chunkSize + (random() - 0.5) * 16;
    const cover = forestCover(x, z);
    if (cover >= 0.16 && cover <= 1.15 && Math.hypot(x, z) > 10) {
      return { x, z, angle: random() * Math.PI * 2 };
    }
  }
}

function passage(coordinate: ChunkCoordinate, window: number, seed: number) {
  // Give the player one clue near the start. Future passes use the ordinary odds.
  if (window === -1 && isStartingTrail(coordinate)) return -16;
  const random = randomGenerator(chunkSeed(coordinate.x, coordinate.z, chunkSeed(window, 0, 991 ^ seed)));
  if (random() < 0.22) return (window + random()) * windowMinutes;
}

export function visibleHareTrails(point: Point, radius: number, elapsed: number, seed: number) {
  const trails: (HareTrail & { age: number })[] = [];
  for (const coordinate of chunksNear(point, radius)) {
    const trail = hareTrail(coordinate);
    if (!trail || distanceSquared(point, trail) > radius ** 2) continue;
    const window = Math.floor(elapsed / windowMinutes);
    for (const index of [window, window - 1]) {
      const passedAt = passage(coordinate, index, seed);
      if (passedAt !== undefined && passedAt <= elapsed && elapsed - passedAt < trackLifetime) {
        trails.push({ ...trail, age: elapsed - passedAt });
        break;
      }
    }
  }
  return trails;
}

export function trapOutcome(point: Point, setAt: number, elapsed: number, seed: number) {
  if (elapsed < setAt) return "resting";
  const coordinate = chunkAt(point);
  const reviewAt = setAt + trapWaitMinutes;
  const firstWindow = Math.floor(setAt / windowMinutes);
  for (const window of [firstWindow, firstWindow + 1]) {
    const passedAt = passage(coordinate, window, seed);
    if (passedAt !== undefined && passedAt > setAt && passedAt <= Math.min(elapsed, reviewAt)) return "caught";
  }
  return elapsed >= reviewAt ? "empty" : "waiting";
}

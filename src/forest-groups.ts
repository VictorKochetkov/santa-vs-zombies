import { chunkSeed, distanceSquared, randomGenerator, type Point } from "./world.ts";
import type { Zombie } from "./defense.ts";
import type { ZombieKind } from "./zombie-types.ts";

export const wakeRadius = 5;
export const hearingRadius = 16;
const spacing = 38;
const loadRadius = 34;
type Member = { point: Point; kind: ZombieKind; facing: number };

// Untouched sites regenerate from their coordinates. Only disturbed sites need
// a lasting record when Santa leaves and later returns to this part of the woods.
export class ForestGroups {
  private loaded = new Map<string, Zombie[]>();
  private disturbed = new Set<string>();
  private parked = new Map<string, Zombie[]>();
  private lastCheck?: Point;
  private seed: number;

  constructor(seed: number) {
    this.seed = seed;
  }

  hit(member: Zombie) {
    const key = member.restingGroup;
    if (key !== undefined) this.disturbed.add(key);
  }

  hearShot(origin: Point) {
    // All listeners remember the same spot even after the shooter moves.
    const sound = { x: origin.x, z: origin.z };
    for (const [key, pack] of this.loaded) {
      if (!pack.some(z => z.health > 0 && distanceSquared(z, sound) <= hearingRadius ** 2)) continue;
      this.disturbed.add(key);
      for (const z of pack) if (z.health > 0) z.soundTarget = sound;
    }
  }

  update(player: Point, zombies: Zombie[], canEnter: (p: Point) => boolean, walkable: (p: Point) => boolean,
    create: (member: Member) => Zombie, team: readonly {player:Point; injury:number}[]) {
    if (!this.lastCheck || distanceSquared(this.lastCheck, player) >= 3 ** 2) {
      this.lastCheck = { ...player };
      for (const [key, pack] of this.loaded) {
        if (pack.every(z => z.health <= 0 || distanceSquared(player, z) > 40 ** 2)) {
          for (const z of pack) {
            const index = zombies.indexOf(z);
            if (index >= 0) zombies.splice(index, 1);
          }
          const survivors = pack.filter(z => z.health > 0);
          if (survivors.length && this.disturbed.has(key)) this.parked.set(key, survivors);
          this.loaded.delete(key);
        }
      }
      // A group can follow several shots far beyond its original forest site.
      for (const [key, pack] of this.parked) {
        if (!pack.some(z => distanceSquared(player, z) <= loadRadius ** 2) || !pack.every(canEnter)) continue;
        this.parked.delete(key);
        this.loaded.set(key, pack);
        zombies.push(...pack);
      }
      const cellX = Math.floor(player.x / spacing), cellZ = Math.round(player.z / spacing);
      for (let x = cellX - 1; x <= cellX + 1; x++) {
        for (let z = cellZ - 1; z <= cellZ + 1; z++) {
          const key = x + ":" + z;
          if (this.loaded.has(key) || this.disturbed.has(key)) continue;
          const random = randomGenerator(chunkSeed(x, z, this.seed));
          const center = { x: (x + .5) * spacing + (random() - .5) * 8, z: z * spacing + (random() - .5) * 8 };
          if (distanceSquared(player, center) > loadRadius ** 2) continue;
          const members: Member[] = [];
          const count = random() < .5 ? 2 : 3;
          const angle = random() * Math.PI * 2;
          for (let i = 0; i < count; i++) {
            const direction = angle + i * 2 * Math.PI / count;
            const radius = 1.15 + random() * .65;
            const point = { x:center.x + Math.sin(direction) * radius, z:center.z + Math.cos(direction) * radius };
            const kind = i === 0 || random() < .7 ? "walker" : random() < .53 ? "runner" : "brute";
            const facing = direction + Math.PI + (random() - .5) * 2;
            if (walkable(point)) members.push({ point, kind, facing });
          }
          if (members.length < 2 || !members.every(m => canEnter(m.point))) continue;
          const pack = members.map(m => Object.assign(create(m), { restingGroup:key }));
          const sleeper=pack.find(z=>z.kind==="walker" && z.biter);
          if (sleeper && random()<.72) sleeper.rising=0;
          this.loaded.set(key, pack);
          zombies.push(...pack);
        }
      }
    }

    for (const [key, pack] of this.loaded) {
      if (!pack.some(z => z.health > 0 && team.some(hero =>
        distanceSquared(hero.player, z) <= (wakeRadius + 2 * hero.injury) ** 2))) continue;
      for (const z of pack) {
        delete z.restingGroup;
        delete z.soundTarget;
      }
      this.loaded.delete(key);
      this.disturbed.add(key);
    }
  }
}

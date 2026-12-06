import type { ZombieKind, ZombieRide } from "./zombie-types.ts";
import { distanceSquared, type Point } from "./world.ts";

type Pack = { rides?: ZombieRide[]; kinds: ZombieKind[]; count: number; delay: number; spacing: number; spread: number; bearing: number; pace: number };

// Members of a pack enter a few steps apart through the same patch of forest.
export class Waves {
  number = 0;
  private packs: Pack[] = [];
  private index = 0;
  private remaining = 0;
  private wait = 0;
  private rest = 0;
  private entrance?: Point;
  private heading = 0;
  private random: () => number;

  constructor(random: () => number) {
    this.random = random;
  }

  begin(move: Point) {
    this.number++;
    const random = this.random;
    const strength = Math.min(this.number - 1, 8);
    const moving = Math.hypot(move.x, move.z) > .3;
    this.heading = moving ? Math.atan2(move.x, move.z) + (random() - .5) * 2.4 : random() * Math.PI * 2;
    const flank = random() < .5 ? -1 : 1;
    this.packs = [
      { kinds: ["walker", "runner"], count: 2, delay: .1, spacing: 1.05, spread: 1.3, bearing: 0, pace: 1.13 },
      { kinds: ["walker"], count: 1 + Math.floor(strength / 5), delay: 2.1, spacing: .55, spread: 2.3, bearing: flank * .28, pace: .98 },
      { kinds: ["walker", "brute", "walker", "runner", "walker"], count: 3 + Math.floor(strength / 3), delay: 1.1, spacing: .32, spread: 3.2, bearing: -flank * .42, pace: 1 },
    ];
    if (this.number >= 2) {
      this.packs.push({ kinds: ["runner"], rides: ["skier", "cyclist"], count: 2, delay: 1.4, spacing: 1.35,
        spread: 2.4, bearing: flank * .82, pace: 1 });
    }
    if (this.number >= 3) {
      this.packs.push({ kinds: ["walker", "runner", "walker"], count: 2 + Math.floor(strength / 5), delay: .65, spacing: .37,
        spread: 2.3, bearing: flank * (1.05 + random() * .55), pace: 1.05 });
    }
    this.packs.push({ kinds: ["walker"], count: 1 + Math.floor(strength / 6), delay: 1.7, spacing: .92, spread: 1.8, bearing: -.2 * flank, pace: .83 });
    this.rest = 6 + random() * 2.5;
    this.index = 0;
    this.startPack();
  }

  private startPack() {
    const pack = this.packs[this.index];
    this.entrance = undefined;
    this.remaining = pack.count;
    this.wait = pack.delay * (.86 + this.random() * .28);
  }

  next(dt: number, player: Point, move: Point, room: boolean, canEnter: (p: Point) => boolean) {
    this.wait -= dt;
    if (this.wait > 0) return;
    if (this.index === this.packs.length) {
      this.begin(move);
      return;
    }

    const pack = this.packs[this.index];
    let arrival: (Point & { kind: ZombieKind; ride?: ZombieRide; pace: number }) | undefined;
    if (room) {
      // If Santa runs through an entrance or leaves it far behind, pick a fresh
      // entrance for the remaining arrivals. Zombies already in the world keep pursuing.
      const distance = this.entrance ? distanceSquared(this.entrance, player) : Infinity;
      if (distance < 12 ** 2 || distance > 30 ** 2) this.entrance = undefined;
      let direction = this.heading + pack.bearing;
      if (Math.hypot(move.x, move.z) > .3) {
        const travel = Math.atan2(move.x, move.z);
        const turn = Math.atan2(Math.sin(direction - travel), Math.cos(direction - travel));
        direction = travel + Math.max(-1.35, Math.min(1.35, turn));
      }
      for (let attempt = 0; attempt < 18; attempt++) {
        const sector = direction + (this.random() - .5) * (attempt < 9 ? .48 : Math.PI * 2);
        const radius = 15 + this.random() * 4 + Math.floor(attempt / 3) * 2;
        const center = this.entrance ?? { x: player.x + Math.sin(sector) * radius, z: player.z + Math.cos(sector) * radius };
        const point = { x: center.x + (this.random() - .5) * pack.spread, z: center.z + (this.random() - .5) * pack.spread };
        if (distanceSquared(point, player) >= 12 ** 2 && canEnter(point)) {
          this.entrance = center;
          const member = pack.count - this.remaining;
          const kind = pack.kinds[member % pack.kinds.length];
          arrival = { ...point, kind, ride: pack.rides?.[member], pace: pack.pace * (.88 + this.random() * .24) };
          break;
        }
        if (attempt === 5) this.entrance = undefined;
      }
    }

    // Missed arrivals never accumulate into a burst after a crowded or blocked approach.
    if (--this.remaining > 0) this.wait = pack.spacing * (.7 + this.random() * .6);
    else if (++this.index < this.packs.length) this.startPack();
    else this.wait = this.rest;
    return arrival;
  }
}

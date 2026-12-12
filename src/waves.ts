import { tr } from "./locale.ts";
import type { ZombieKind, ZombieRide } from "./zombie-types.ts";
import { distanceSquared, type Point } from "./world.ts";

export const finalWave = 20;

function packCounts(wave: number) {
  const completed = wave - 1;
  // After the two introductory waves, grow faster until the late-game curve catches up.
  const strength = Math.max(2 * completed - 1, completed + Math.floor(completed ** 2 / 12));
  return {
    scouts: 2,
    // Five extra walkers across waves 7–19 bring the campaign to 1,000.
    walkers: Math.floor(strength / 3) + Number(wave >= 7 && (wave - 7) % 3 === 0),
    main: wave <= 3 ? 1 + strength : 2 + strength,
    runners: wave === 1 ? 0 : wave <= 3 ? 1 : 2,
    flank: wave >= 3 ? 1 + Math.floor(strength / 2) : 0,
    stragglers: Math.floor(strength / 3),
  };
}

const laterArrivals = Array<number>(finalWave + 1).fill(0);
for (let wave = finalWave; wave > 0; wave--) {
  const size = Object.values(packCounts(wave)).reduce((sum, count) => sum + count, 0);
  laterArrivals[wave - 1] = laterArrivals[wave] + size;
}

export const campaignTotal = laterArrivals[0];

type Pack = { rides?: ZombieRide[]; kinds: ZombieKind[]; count: number; delay: number; spacing: number; spread: number; bearing: number; pace: number };

const mainFormations: { name: string; kinds: ZombieKind[]; spacing: number; bearing: number }[] = [
  { name: tr("Набег бегунов", "Runner rush"), kinds: ["walker", "runner", "runner"], spacing: .25, bearing: .8 },
  { name: tr("Тяжёлая группа", "Heavy squad"), kinds: ["brute", "walker", "brute", "walker"], spacing: .64, bearing: .18 },
  { name: tr("Фланговая атака", "Flanking attack"), kinds: ["walker", "brute", "runner", "walker"], spacing: .36, bearing: 1.15 },
];
const opening = { name: tr("Разведка", "Scouts"), kinds: ["walker"] as ZombieKind[], spacing: .32, bearing: .42 };

export function waveFormation(wave: number) {
  return wave <= 1 ? opening : mainFormations[(wave - 2) % mainFormations.length];
}

// Members of a pack enter a few steps apart through the same patch of forest.
export class Waves {
  number = 0;
  pending = 0;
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

  get remainingArrivals() { return this.pending + laterArrivals[this.number]; }

  // Ramp up over waves 3–6 without shortening the breaks between waves.
  private get ramp() { return Math.min(4, Math.max(0, this.number - 2)); }
  private get intervalScale() { return 1 - .08 * this.ramp; }
  get pursuitLimit() { return Math.min(18, 7 + this.number + Math.floor(1.5 * this.ramp)); }

  get breakSeconds() {
    if (this.number > 0 && this.number < finalWave && this.index === this.packs.length) return Math.ceil(this.wait);
  }

  get finished() { return this.number === finalWave && this.index === this.packs.length; }

  begin(move: Point) {
    if (this.number >= finalWave) return;
    this.number++;
    const random = this.random;
    const counts = packCounts(this.number);
    // Blocked entries join the next wave at normal spacing, never in a burst.
    if (this.index === this.packs.length) counts.stragglers += this.pending;
    const formation = waveFormation(this.number);
    const moving = Math.hypot(move.x, move.z) > .3;
    this.heading = moving ? Math.atan2(move.x, move.z) + (random() - .5) * 2.4 : random() * Math.PI * 2;
    const flank = random() < .5 ? -1 : 1;
    this.packs = [
      { kinds: ["walker", "runner"], count: counts.scouts, delay: .1, spacing: 1.05, spread: 1.3, bearing: 0, pace: 1.13 },
      { kinds: ["walker"], count: counts.walkers, delay: 2.1, spacing: .55, spread: 2.3, bearing: flank * .28, pace: .98 },
      { kinds: formation.kinds, count: counts.main, delay: 1.1, spacing: formation.spacing, spread: 3.2, bearing: -flank * formation.bearing, pace: 1 },
    ];
    if (counts.runners) {
      const rides: ZombieRide[] = [];
      if (this.number >= 5) rides.push("skier");
      if (this.number >= 8) rides.push("cyclist");
      this.packs.push({ kinds: ["runner"], rides, count: counts.runners, delay: 1.4, spacing: 1.35,
        spread: 2.4, bearing: flank * .82, pace: 1 });
    }
    if (counts.flank) {
      this.packs.push({ kinds: ["walker", "runner", "walker"], count: counts.flank, delay: .65, spacing: .37,
        spread: 2.3, bearing: flank * (1.8 + random() * .55), pace: 1.05 });
    }
    this.packs.push({ kinds: ["walker"], count: counts.stragglers, delay: 1.7, spacing: .92, spread: 1.8, bearing: -2.7 * flank, pace: .83 });
    this.packs = this.packs.filter(pack => pack.count > 0);
    this.rest = 6 + random() * 2.5 - Math.min(2, (this.number - 1) * .15);
    this.pending = this.packs.reduce((total, pack) => total + pack.count, 0);
    this.index = 0;
    this.startPack();
  }

  private startPack() {
    const pack = this.packs[this.index];
    this.entrance = undefined;
    this.remaining = pack.count;
    this.wait = pack.delay * this.intervalScale * (.86 + this.random() * .28);
  }

  next(dt: number, player: Point, move: Point, room: boolean, canEnter: (p: Point) => boolean) {
    if (this.finished) return;
    if (this.index < this.packs.length && !room) return;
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
      const member = pack.count - this.remaining;
      const split = this.number >= 4 && pack.count >= 6;
      if (split && member % 3 === 0) this.entrance = undefined;
      const heading = Math.hypot(move.x, move.z) > .3 ? Math.atan2(move.x, move.z) : this.heading;
      const bearing = split && Math.floor(member / 3) % 2 === 1 ? pack.bearing + Math.PI : pack.bearing;
      const direction = heading + bearing;
      for (let attempt = 0; attempt < 18; attempt++) {
        const sector = direction + (this.random() - .5) * (attempt < 9 ? .48 : Math.PI * 2);
        const radius = 15 + this.random() * 4 + Math.floor(attempt / 3) * 2;
        const center = this.entrance ?? { x: player.x + Math.sin(sector) * radius, z: player.z + Math.cos(sector) * radius };
        const point = { x: center.x + (this.random() - .5) * pack.spread, z: center.z + (this.random() - .5) * pack.spread };
        if (distanceSquared(point, player) >= 12 ** 2 && canEnter(point)) {
          this.entrance = center;
          const kind = pack.kinds[member % pack.kinds.length];
          arrival = { ...point, kind, ride: pack.rides?.[member], pace: pack.pace * (.88 + this.random() * .24) };
          break;
        }
        if (attempt === 5) this.entrance = undefined;
      }
    }

    if (arrival) this.pending--;
    else if (this.number === finalWave) {
      this.wait = .25;
      return;
    }
    if (--this.remaining > 0) this.wait = Math.max(.25, pack.spacing * this.intervalScale) * (.7 + this.random() * .6);
    else if (++this.index < this.packs.length) this.startPack();
    else this.wait = this.rest;
    return arrival;
  }
}

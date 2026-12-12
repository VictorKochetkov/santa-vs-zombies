import type { Zombie } from "./defense.ts";
import { chunkAt, chunkSeed, chunkSize, chunksNear, distanceSquared, type Point } from "./world.ts";
import { parkFixtures } from "./park-layout.ts";
import { fixtureKey } from "./snowman-damage.ts";
import { hearingRadius } from "./forest-groups.ts";

export const riseDuration = .86;
export const rushWarning = .43;
export const rushDuration = .81;
export type LampState = {broken: ReadonlySet<string>};

export type HuntingState = {
  biter?: boolean;
  rising?: number;
  rush?: number;
  searching?: boolean;
  bloodied?: boolean;
};

type Memory = {
  check: number;
  visible: boolean;
  last: Point;
  lost: number;
  cooldown: number;
  hasTrail: boolean;
};

export function clearPath(a: Point, b: Point, open: (p: Point) => boolean) {
  const steps = Math.ceil(Math.sqrt(distanceSquared(a,b)) / .21);
  for (let i=1;i<steps;i++) {
    if (!open({x:a.x+(b.x-a.x)*i/steps,z:a.z+(b.z-a.z)*i/steps})) return false;
  }
  return true;
}

// Only the simulation needs the sensory history. The pose clocks travel in snapshots.
export class Hunt {
  private memories = new WeakMap<Zombie,Memory>();
  private lamps = new Map<string,Point[]>();
  private fixtures?: LampState;

  constructor(fixtures?: LampState) {
    this.fixtures = fixtures;
  }

  // Cache locations only. A lamp may go out while Santa stands still.
  private sightRange(target: Point) {
    const cell = chunkAt(target);
    const key = cell.x + ":" + cell.z;
    let lamps = this.lamps.get(key);
    if (!lamps) {
      const center = {x:cell.x*chunkSize,z:cell.z*chunkSize};
      lamps = chunksNear(center,chunkSize).flatMap(parkFixtures).filter(f => f.kind==="lamp");
      this.lamps.set(key,lamps);
    }
    let nearest = 4 ** 2;
    for (const lamp of lamps) {
      const d = distanceSquared(target,lamp);
      if (d < nearest && !this.fixtures?.broken.has(fixtureKey(lamp))) nearest = d;
    }
    return 11 + 5 * (1 - Math.sqrt(nearest)/4);
  }

  hear(origin: Point, zombies: Zombie[]) {
    for (const z of zombies) {
      const memory = this.memories.get(z);
      if (!memory || memory.visible || distanceSquared(origin,z)>hearingRadius**2) continue;
      memory.last = {x:origin.x,z:origin.z};
      memory.hasTrail = true;
      memory.lost = 0;
    }
  }

  track(z: Zombie, target: Point, injury: number, moving: boolean, dt: number, open: (p: Point) => boolean) {
    const distance = Math.sqrt(distanceSquared(target,z));
    let m = this.memories.get(z);
    if (!m) {
      m = {check:0, visible:false, last:{x:target.x,z:target.z}, lost:0, cooldown:0, hasTrail:false};
      this.memories.set(z,m);
    }
    m.check -= dt;
    m.cooldown = Math.max(0,m.cooldown-dt);
    if (m.check<=0 || distance<1.5) {
      m.check = .14;
      const inRange = distance < 11 || distance < hearingRadius && (moving || distance < this.sightRange(target));
      m.visible = inRange && clearPath(z,target,open);
    }
    const scent = injury * Math.max(0,1-distance/9);
    // Blood prolongs pursuit but never grants a view through scenery.
    if (m.visible) {
      m.hasTrail=true;
      m.last.x=target.x; m.last.z=target.z;
      m.lost=0;
    } else {
      m.lost+=dt;
    }
    // Incoming packs still approach on their original route. Once Santa
    // breaks contact, sweep the last known spot before taking up the trail.
    if (m.lost>5+2*injury && (z.waveMember || (moving && distance<hearingRadius) || scent>0)) {
      m.last.x=target.x; m.last.z=target.z;
      m.lost=0;
    }
    const pursuing = m.visible || (distance>=11 && !m.hasTrail);
    const searching = !pursuing && (distanceSquared(z,m.last)<1 || m.lost>3+2*injury);
    if (searching) z.searching=true;
    else delete z.searching;

    const aligned = (target.x-z.x)*Math.sin(z.facing)+(target.z-z.z)*Math.cos(z.facing) > .82*distance;
    if (!m.visible || z.attack || z.stumble || z.gunAim!==undefined) {
      delete z.rush;
    } else if (z.rush!==undefined) {
      z.rush+=dt;
      if (z.rush>=rushWarning+rushDuration) delete z.rush;
    } else if (z.biter && z.speed>0 && !m.cooldown && aligned && distance>2 && distance<3.85+injury) {
      z.rush=0;
      m.cooldown=6+chunkSeed(z.id,0,93)%3-2.5*injury;
    }
    const burst = z.rush===undefined ? 1 : z.rush<rushWarning ? 0 : z.kind==="walker" ? 2.95 : 1.42;
    return { target:pursuing ? target : m.last, visible:m.visible, pursuing, speed:burst*(1+.21*scent) };
  }
}

import type { Zombie } from "./defense.ts";
import { chunkSeed, type Point } from "./world.ts";

export type RecoilStep = Point & { age: number; downUntil?: number; turn?: number };
export const landingTime = .51;
const catchTime = .25;

// Keep the wave generator's random sequence independent of hit reactions.
export function loseBalance(z: Zombie) {
  if (!z.health || z.ride || z.rising !== undefined || z.reel?.downUntil) return;
  const part = z.hitZone?.part;
  const heavy = z.kind === "brute";
  const weight = heavy ? .56 : 1;
  const unstable = z.rush !== undefined || z.push || z.reel;
  const chance = (part === "leg" ? .43 : .21) + (unstable ? .22 : 0) + (z.kind === "runner" ? .1 : 0);
  const angle = z.hitAngle ?? z.facing + Math.PI;
  const turn = angle + Math.PI - z.facing;
  // A back fall needs a planted heel. For impacts from behind, take a
  // stumbling step forward rather than turning the whole body around.
  const down = Math.cos(turn)>-.25 && chunkSeed(z.id,z.health,208) / 2**32 < chance * (heavy ? .36 : 1);
  const distance = weight * (down ? .63 : part === "shoulder" ? .29 : .39) * (z.reel ? .65 : 1);
  z.reel = {age:0, x:Math.sin(angle)*distance, z:Math.cos(angle)*distance};
  if (down) {
    z.reel.downUntil = landingTime + .46 + .42 * chunkSeed(z.id,z.health,209) / 2**32;
    z.reel.turn = Math.atan2(Math.sin(turn),Math.cos(turn)) * .68;
    delete z.stumble;
  }
  delete z.runVelocity;
  delete z.attack;
  delete z.rush;
  delete z.push;
  delete z.gunAim;
}

function displacement(age: number, falling: boolean) {
  const t = Math.min(1, age / (falling ? landingTime : catchTime));
  // Initial impulse, then drag as the heels catch and the hips hit the snow.
  return 1 - (1-t)**(falling ? 1.65 : 2.25);
}

export function advanceRecoil(z: Zombie, dt: number, open: (point: Point) => boolean) {
  const reel = z.reel!;
  const falling = reel.downUntil !== undefined;
  const before = displacement(reel.age,falling);
  reel.age += dt;
  const fraction = displacement(reel.age,falling) - before;
  z.facing += fraction * (reel.turn ?? 0);
  const steps = Math.ceil(Math.hypot(reel.x,reel.z)*fraction/.07);
  for (let i=0; i<steps; i++) {
    const next = {x:z.x + reel.x*fraction/steps, z:z.z + reel.z*fraction/steps};
    if (!open(next)) break;
    z.x = next.x;
    z.z = next.z;
  }
  if (reel.age < (reel.downUntil ?? catchTime)) return;
  if (reel.downUntil !== undefined) z.rising = reel.age - reel.downUntil;
  delete z.reel;
}

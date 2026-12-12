import type { ZombieKind } from "./zombie-types.ts";
import { chunkSeed, randomGenerator } from "./world.ts";

// Shuffle each run of three IDs so a small group can show the full range.
// Independent permutations keep a jacket from always coming with the same gait.
function variantSlot(id: number, crowdSeed: number, salt: number) {
  const block = Math.floor(id / 3);
  const seed = chunkSeed(block, crowdSeed, salt);
  const direction = seed & 1 ? 1 : 2;
  return (seed % 3 + (id - block * 3) * direction) % 3;
}

const strides = [
  { length: .81, lift: .67, width: .87, beat: .012, sway: .72, dip: .009, lean: .065 },
  { length: .96, lift: 1.01, width: 1.18, beat: .068, sway: 1.55, dip: .042, lean: .023 },
  { length: 1.14, lift: 1.28, width: .99, beat: .021, sway: 1.08, dip: .028, lean: -.042 },
];

export function groundskeeperStyle(id: number, crowdSeed: number) {
  const roll = chunkSeed(id, crowdSeed, 527);
  // Keep the existing biters. Three fifths of the remaining third carry a shovel.
  if (roll % 3 !== 0) return "biter";
  return roll % 5 < 3 ? "shovel" : "empty";
}

export function zombieVariation(id: number, crowdSeed: number) {
  const random = randomGenerator(chunkSeed(id, crowdSeed, 703));
  const stride = strides[variantSlot(id, crowdSeed, 7793)];
  const side = random() < .5 ? -1 : 1;
  return {
    uniformRoll: chunkSeed(Math.floor(id / 3), crowdSeed, 1289) / 2 ** 32,
    uniform: variantSlot(id, crowdSeed, 9173) === 0,
    jacket: variantSlot(id, crowdSeed, 4021), head: variantSlot(id, crowdSeed, 5347),
    height: .95 + random() * .10, width: .92 + random() * .16,
    stride: stride.length * (.97 + random() * .06), lift: stride.lift,
    stanceWidth: stride.width, stepOffset: side * stride.beat, sway: stride.sway,
    dip: stride.dip, lean: stride.lean, armSwing: .75 + random() * .46,
    side, phase: random(),
  };
}

export function zombieGun(profession: string | undefined, id: number, seed: number): "pistol" | "ak" | undefined {
  if (profession === "police") return "pistol";
  if (profession === "swat") return "ak";
  if (profession === "soldier") return chunkSeed(id,seed,1687) % 3 === 0 ? "pistol" : "ak";
}

// The empty walker slot keeps the other uniforms and medkit carriers stable for each seed.
const professions = {
  runner: ["chef", "soldier"], walker: ["police", undefined, "clown", "welder"], brute: ["firefighter", "hockeyPlayer", "bearMascot", "swat"],
} as const;

const earlyBrutes = ["firefighter", "hockeyPlayer"] as const;
const brutesWithMascot = [...earlyBrutes, "bearMascot"] as const;
const earlyWalkers = ["police", undefined, "clown"] as const;

export function zombieProfession(kind: ZombieKind, variation: ReturnType<typeof zombieVariation>, spawnWave = 1) {
  if (!variation.uniform || (kind === "brute" && spawnWave < 7)) return undefined;
  let options: readonly (typeof professions)[ZombieKind][number][] = professions[kind];
  if (kind === "brute" && spawnWave < 13) {
    options = spawnWave < 12 ? earlyBrutes : brutesWithMascot;
  }
  if (kind === "walker" && spawnWave < 14) options = earlyWalkers;
  return options[Math.floor(variation.uniformRoll * options.length)];
}

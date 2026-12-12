import { chunkSeed, randomGenerator } from "./world.ts";

// Multipliers preserve the existing patterns, badges and reflective strips.
// The neutral entries keep the original outfits in circulation.
const jackets = [
  [1,1,1], [1.23,.89,.74], [.73,.83,.96], [1.05,1.13,.83],
  [.72,.68,.68], [1.14,1.13,1.14], [.92,.78,.93],
] as const;
const whites = [[1,1,1], [.98,.93,.82], [.77,.79,.82], [.86,.84,.77]] as const;
const trousers = [[1,1,1], [.69,.72,.79], [1.18,1.08,.85], [.87,1.03,1.2]] as const;
const headwear = [[1,1,1], [1.09,.94,.82], [.82,.92,1.06], [.84,.79,.76]] as const;
const scarves = [[.63,.16,.12], [.85,.64,.29], [.18,.46,.47], [.83,.81,.71]] as const;

// Separate stream from movement, profession and wave generation. A model can
// be rebuilt after leaving the camera or on a second client without rerolling.
export function zombieWardrobe(id: number, crowdSeed: number, pale = false) {
  const random = randomGenerator(chunkSeed(id,crowdSeed,4637));
  const pick = <T>(values: readonly T[]) => values[Math.floor(random()*values.length)];
  const snow = Math.max(0,random()-.38)*.84;
  return {
    jacket: pale ? pick(whites) : pick(jackets),
    trousers: pick(trousers),
    headwear: pick(headwear),
    snow,
    scarf: random()<.32 ? pick(scarves) : undefined,
    bandage: random()<.24,
    side: random()<.5 ? -1 : 1,
  };
}

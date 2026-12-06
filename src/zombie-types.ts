export type ZombieKind = "runner" | "walker" | "brute";

export const zombieTraits = {
  runner: { speed: 2.62, minSpeed: 2.35, maxSpeed: 3.08, health: 2, hitRadius: .34 },
  walker: { speed: 1.04, minSpeed: .88, maxSpeed: 1.28, health: 3, hitRadius: .41 },
  brute:  { speed: 1.46, minSpeed: 1.32, maxSpeed: 1.72, health: 14, hitRadius: .54 },
} as const;

export type ZombieRide = "skier" | "cyclist" | "skater";

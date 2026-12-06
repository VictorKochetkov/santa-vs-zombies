export type ZombieKind = "runner" | "walker" | "brute";

export const zombieTraits = {
  runner: { speed: 2.34, minSpeed: 2.18, maxSpeed: 2.75, health: 2, hitRadius: .34 },
  walker: { speed: .96, minSpeed: .81, maxSpeed: 1.18, health: 3, hitRadius: .41 },
  brute:  { speed: 1.37, minSpeed: 1.23, maxSpeed: 1.61, health: 7, hitRadius: .54 },
} as const;

export type ZombieRide = "skier" | "cyclist" | "skater";

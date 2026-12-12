import { tr } from "./locale.ts";
export const weapons = {
  minigun: { name: tr("Миниган", "Minigun"), capacity: 90, interval: .05, range: 22, reload: 2.4, kick: .9, bloom: .42, maxBloom: 3.8 },
  pistol: { name: tr("Глок", "Glock"), capacity: 15, interval: .25, range: 13, reload: 1.15, kick: .8, bloom: .85, maxBloom: 2.4 },
  ak: { name: tr("АК", "AK"), capacity: 30, interval: .115, range: 21, reload: 1.35, kick: 1.15, bloom: 1.15, maxBloom: 5.5 },
  mp5: { name: "MPX", capacity: 35, interval: .075, range: 16, reload: 1.25, kick: .72, bloom: .48, maxBloom: 3 },
  shotgun: { name: tr("Дробовик", "Shotgun"), capacity: 8, interval: .85, range: 11, reload: .60, kick: 1.55, bloom: 1.4, maxBloom: 3 },
} as const;

export type WeaponId = keyof typeof weapons;
export const fieldWeapons = ["ak", "mp5", "shotgun", "minigun"] as const;

export const weaponPriority: readonly WeaponId[] = ["mp5", "ak", "shotgun", "pistol"];

export const shellSeatProgress = .73;
export const pumpTiming = { pull: .23, back: .35, push: .42, shut: .54 } as const;

export function pumpTravel(seconds: number) {
  const { pull, back, push, shut } = pumpTiming;
  const fraction = Math.max(0, Math.min(1, (seconds-pull)/(back-pull), (shut-seconds)/(shut-push)));
  return fraction*fraction*(3-2*fraction);
}

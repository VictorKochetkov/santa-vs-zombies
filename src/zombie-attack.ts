import type { ZombieKind } from "./zombie-types.ts";

export type AttackStyle = ZombieKind | "hockey" | "cyclePass";
export type ZombieAttack = { style: AttackStyle; age: number };

export const attacks = {
  cyclePass: { startRange: 1.95, reach: 1.10, windup: .12, impact: .24, recover: .50, repeat: 1.10 },
  runner: { startRange: 1.12, reach: 1.05, windup: .20, impact: .32, recover: .58, repeat: .92 },
  walker: { startRange: 1.15, reach: 1.05, windup: .34, impact: .50, recover: .81, repeat: 1.10 },
  brute:  { startRange: 1.22, reach: 1.12, windup: .48, impact: .67, recover: 1.08, repeat: 1.40 },
  hockey: { startRange: 2.15, reach: 1.65, windup: .52, impact: .74, recover: 1.12, repeat: 1.65 },
};

function smooth(progress: number) {
  return progress * progress * (3 - 2 * progress);
}

export function strikePose(attack: ZombieAttack | undefined, ahead = 0) {
  if (!attack) return { windup: 0, strike: 0 };
  const time = attacks[attack.style];
  const age = attack.age + ahead;
  if (age < time.windup) return { windup: smooth(age / time.windup), strike: 0 };
  if (age < time.impact) {
    const strike = smooth((age - time.windup) / (time.impact - time.windup));
    return { windup: 1 - strike, strike };
  }
  return { windup: 0, strike: 1 - smooth(Math.min(1, (age - time.impact) / (time.recover - time.impact))) };
}

import type { Character } from "./winter-survivors";

// Distances in metres, angles in radians. The stride changes cadence at a given
// ground speed. All three outfits share the same skeleton and foot contacts.
export const playerMotion = {
  santa: {
    gait: { halfWidth:.129, strideScale:.87, liftScale:.79, runStance:.26 },
    kneeOut:.07, absorption:.036, sway:.026, hipTurn:.093, shoulderTurn:.055,
    posture:.059, runLean:.069, breathRate:2.05,
    arms: { width:.32, height:-.064, swing:.116, rise:.038, elbowOut:.36 },
  },
  woman: {
    gait: { halfWidth:.085, strideScale:.79, liftScale:.96, runStance:.275 },
    kneeOut:.018, absorption:.029, sway:.016, hipTurn:.115, shoulderTurn:.102,
    posture:.025, runLean:.102, breathRate:2.28,
    arms: { width:.248, height:-.02, swing:.166, rise:.091, elbowOut:.21 },
  },
  man: {
    gait: { halfWidth:.113, strideScale:.947, liftScale:.88, runStance:.24 },
    kneeOut:.045, absorption:.043, sway:.022, hipTurn:.084, shoulderTurn:.084,
    posture:.048, runLean:.129, breathRate:1.88,
    arms: { width:.29, height:-.046, swing:.186, rise:.065, elbowOut:.29 },
  },
} satisfies Record<Character, object>;
export type ArmMotion = (typeof playerMotion)[Character]["arms"];

// Project the actual boot separation onto the pelvis' forward axis. A planted
// left boot out front drives the right hand forward, even when backing up.
export function strideDrive(left: {x:number; z:number}, right: {x:number; z:number},
  sin: number, cos: number, run: number, motion: number) {
  const lead = (left.x - right.x) * sin + (left.z - right.z) * cos;
  return Math.max(-1, Math.min(1, lead / (.54 + .17 * run))) * motion;
}

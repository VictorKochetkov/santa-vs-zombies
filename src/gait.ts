import type { Point } from "./world.ts";

type Foot = Point & { lift: number; swing: number; planted: boolean; stanceProgress: number; pitch: number; heading: number };
type FootState = Foot & { anchor: Point; landing: Point; liftOff: number };
export type Footfall = Point & { angle: number; running: number };

const walkStance = 0.54;
const runStance = 0.44;
const initialPhase = 0.36;
type GaitProfile = {
  legLength?: number;
  halfWidth?: number;
  strideScale?: number;
  liftScale?: number;
  lateralSteps?: boolean;
  phase?: number;
  dragFoot?: number;
  stepOffset?: number;
  walkStance?: number;
  runStance?: number;
};

export function walkingPelvisHeight(previous: number, preferred: number, reachable: number, seconds: number, running = 0) {
  // Follow the support leg through its short stance, but ease the rise out of a deep footprint.
  const change = (preferred - previous) * (1 - Math.exp(-(45 + 40 * running) * seconds));
  return Math.min(reachable, previous + Math.min(change, (.74 + 1.5 * running) * seconds));
}

function stepAt(phase: number, stance: number, running: number) {
  const heelStrike = 0.24 - running * 0.13;
  const pushOff = 0.57 + running * 0.46;
  if (phase < stance) {
    const contact = phase / stance;
    const heel = Math.max(0, 1 - contact / 0.30);
    const toeStart = .36 - .10 * running;
    const toe = Math.max(0, (contact - toeStart) / (1 - toeStart));
    return { lift: 0, swing: 0, pitch: -heelStrike * heel ** 2 + pushOff * toe ** 2 };
  }

  const t = (phase - stance) / (1 - stance);
  const arc = Math.sin(Math.PI * t);
  // After toe-off the heel comes up behind the runner before the knee drives forward.
  const lift = .047 * arc ** 2 * (1.22 - .44 * t) + running * .19 * arc * (1.5 - t);
  // Release the toe early. By the time the swing foot passes the planted foot it is nearly level.
  const unroll = Math.min(1, t / .60);
  const pitch = pushOff * (1 - unroll) * (1 - unroll * (1 - running)) - heelStrike * t;
  return { lift, swing: t, pitch };
}

export function createGait(onFootfall?: (contact: Footfall) => void, profile: GaitProfile = {}) {
  const legLength = profile.legLength ?? .82;
  const width = profile.halfWidth ?? .099;
  const footLanes = [-width, width];
  const feet: FootState[] = [-1, 1].map(() => ({ x: 0, z: 0, lift: 0, swing: 0, planted: true, stanceProgress: .5, pitch: 0, heading: 0, anchor: { x: 0, z: 0 }, landing: { x: 0, z: 0 }, liftOff: 0 }));
  let previous: Point | undefined;
  let phase = profile.phase ?? initialPhase;
  let runBlend = 0;
  let movement = 0;
  let support = 0;
  let flightProgress = 0;
  let flightRise = 0;

  let recovery: { index: number; time: number; lift: number; pitch: number; heading: number } | undefined;

  function finishStride(point: Point, angle: number, delta: number, immediate: boolean) {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const goals = feet.map((_, i) => {
      const lane = footLanes[i];
      return { x: point.x + cos * lane + sin * .035, z: point.z - sin * lane + cos * .035 };
    });
    if (immediate) {
      recovery = undefined;
      feet.forEach((f, i) => Object.assign(f, goals[i], { lift: 0, pitch: 0, heading: angle, planted: true }));
      return;
    }
    // Finish the foot already in swing, then bring the trailing boot underneath the body.
    // The support foot keeps its world-space position until its own recovery step.
    const duration = .19;
    while (delta > 0) {
      if (!recovery) {
        let index = feet.findIndex(f => !f.planted);
        if (index < 0) index = feet.findIndex((f, i) => Math.hypot(f.x - goals[i].x, f.z - goals[i].z) > .003);
        if (index < 0) {
          for (const f of feet) f.pitch *= Math.exp(-delta * 20);
          break;
        }
        const foot = feet[index];
        foot.anchor.x = foot.x;
        foot.anchor.z = foot.z;
        foot.planted = false;
        recovery = { index, time: 0, lift: foot.lift, pitch: foot.pitch, heading: foot.heading };
      }
      const foot = feet[recovery.index];
      const goal = goals[recovery.index];
      const consumed = Math.min(delta, duration - recovery.time);
      recovery.time += consumed;
      delta -= consumed;
      const t = recovery.time / duration;
      const smooth = t * t * (3 - 2 * t);
      foot.x = foot.anchor.x + (goal.x - foot.anchor.x) * smooth;
      foot.z = foot.anchor.z + (goal.z - foot.anchor.z) * smooth;
      foot.pitch = recovery.pitch * (1 - smooth);
      foot.heading = recovery.heading + Math.atan2(Math.sin(angle - recovery.heading), Math.cos(angle - recovery.heading)) * smooth;
      foot.lift = recovery.lift * (1 - smooth) + Math.sin(Math.PI * t) * (recovery.index === profile.dragFoot ? .004 : .047);
      if (t >= 1) {
        foot.lift = 0;
        foot.planted = true;
        onFootfall?.({ x: foot.x, z: foot.z, angle: foot.heading, running: runBlend });
        recovery = undefined;
      }
    }
  }

  return {
    get movement() { return movement; },
    get phase() { return phase; },
    get supportSide() { return support; },
    // The flight arc starts at the last supported pose and finishes at landing height.
    airborneHeight(takeoff: number, landing: number, length: number) {
      return takeoff + (landing - takeoff) * flightProgress + length * flightRise;
    },
    get runBlend() { return runBlend; },

    update(point: Point, angle: number, delta: number, runRequested: boolean, resting: boolean, grade = 0): readonly Foot[] {
      const dx = previous ? point.x - previous.x : 0;
      const dz = previous ? point.z - previous.z : 0;
      const distance = Math.hypot(dx, dz);
      const moving = !resting && distance > 1e-5;
      const initial = !previous;
      previous ??= { ...point };
      previous.x = point.x;
      previous.z = point.z;
      const speed = distance / Math.max(delta, 0.001);
      const target = moving && runRequested ? Math.min(1, speed / 1.65) : 0;
      runBlend += (target - runBlend) * (1 - Math.exp(-delta * 9));
      movement += ((moving ? 1 : 0) - movement) * (1 - Math.exp(-delta * 12));
      // At low speeds shorten the stride so the boot can still clear a snowdrift in one step.
      const slope = Math.max(-0.65, Math.min(0.65, grade));
      const walkCycle = (1.05 + 0.24 * Math.min(1, speed / 1.45)) * (1 - 0.40 * Math.abs(slope));
      const runCycle = 1.62 + 0.52 * Math.max(0, Math.min(1, (speed - 2.4) / 1.2));
      const standingFraction = profile.walkStance ?? walkStance;
      const stance = standingFraction + ((profile.runStance ?? runStance) - standingFraction) * runBlend;
      // A planted boot travels half the stance arc on either side of the hip.
      // Allow for its brief lag at lift-off and for the offset of a limping foot.
      const limpOffset = profile.dragFoot === undefined ? 0 : legLength * .10;
      const travelBias = (slope * .10 - .018) * (1 - runBlend);
      // Uphill, the trailing boot is lower than the hip. Reduce the step on slopes
      // before contact rather than pulling the pelvis down to reach a distant boot.
      const excursion = legLength * (.43 + .085 * runBlend) / (1 + 1.65 * Math.abs(slope))
        - limpOffset - Math.abs(travelBias);
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const across = profile.lateralSteps && moving ? Math.abs((dx * cos - dz * sin) / distance) : 0;
      const preferredCycle = (walkCycle + (runCycle - walkCycle) * runBlend) * (profile.strideScale ?? 1);
      const cycleDistance = Math.min(preferredCycle, excursion / (stance * .5 + .045)) * (1 - .22 * across);
      phase = moving ? (phase + distance / cycleDistance) % 1 : phase;
      flightProgress = 0;
      flightRise = 0;
      if (!moving) {
        for (const foot of feet) { foot.stanceProgress = .5; foot.swing = 0; }
        support *= Math.exp(-delta * 9);
        finishStride(point, angle, delta, initial || resting);
        return feet;
      }
      const restarting = recovery !== undefined;
      recovery = undefined;

      let sinceRelease = 1, untilLanding = 1;
      let totalLoad = 0, lateralLoad = 0;
      feet.forEach((foot, index) => {
        const dragging = index === profile.dragFoot;
        // Open the lanes before setting down a side step. The support boot keeps its anchor.
        const lane = footLanes[index] + (index === 0 ? -1 : 1) * legLength * .26 * across;
        const neutralX = point.x + cos * lane;
        const neutralZ = point.z - sin * lane;
        const footPhase = (phase + index * (0.5 + (profile.stepOffset ?? 0))) % 1;
        sinceRelease = Math.min(sinceRelease, footPhase - stance);
        untilLanding = Math.min(untilLanding, 1 - footPhase);
        foot.stanceProgress = Math.min(1, footPhase / stance);
        const step = stepAt(footPhase, stance, runBlend);
        foot.swing = step.swing;
        if (footPhase < stance) {
          const load = Math.sin(Math.PI * footPhase / stance) ** 2;
          totalLoad += load;
          lateralLoad += index === 0 ? -load : load;
        }
        // Predict the next heel contact. On a straight path its world position stays constant
        // throughout the swing. When steering, the unplanted boot can redirect toward the new path.
        const untilContact = footPhase < stance ? -footPhase : 1 - footPhase;
        const landingOffset = (stance * .5 + untilContact) * cycleDistance + travelBias + (dragging ? -limpOffset : limpOffset);
        const candidateX = neutralX + dx / distance * landingOffset;
        const candidateZ = neutralZ + dz / distance * landingOffset;
        if (restarting && !foot.planted) {
          foot.anchor.x = foot.x;
          foot.anchor.z = foot.z;
          foot.liftOff = step.swing;
          foot.landing.x = footPhase < stance ? foot.x : candidateX;
          foot.landing.z = footPhase < stance ? foot.z : candidateZ;
        }
        if (footPhase < stance) {
          if (!foot.planted) {
            foot.x = foot.landing.x;
            foot.z = foot.landing.z;
            onFootfall?.({ x: foot.x, z: foot.z, angle: foot.heading, running: runBlend });
          }
          foot.planted = true;
        } else {
          if (foot.planted) {
            foot.anchor.x = foot.x;
            foot.anchor.z = foot.z;
            foot.liftOff = step.swing;
            foot.landing.x = candidateX;
            foot.landing.z = candidateZ;
          } else {
            // Redirect early in the swing. Near contact the boot commits to its foothold.
            const steer = (1 - Math.exp(-delta * 14)) * (1 - step.swing);
            foot.landing.x += (candidateX - foot.landing.x) * steer;
            foot.landing.z += (candidateZ - foot.landing.z) * steer;
          }
          foot.heading += Math.atan2(Math.sin(angle - foot.heading), Math.cos(angle - foot.heading)) * (1 - Math.exp(-delta * 18));
          const swing = Math.max(0, (step.swing - foot.liftOff) / (1 - foot.liftOff));
          const walkBlend = swing * swing * (3 - 2 * swing);
          // A running boot travels with the hips through most of swing, then brakes for contact.
          const ramp = .17;
          const edge = Math.min(swing, 1 - swing);
          const rampDistance = edge < ramp ? edge * edge / (2 * ramp) : edge - ramp / 2;
          const fraction = rampDistance / (1 - ramp);
          const runBlendPosition = swing < .5 ? fraction : 1 - fraction;
          const blend = walkBlend + (runBlendPosition - walkBlend) * runBlend;
          foot.x = foot.anchor.x + (foot.landing.x - foot.anchor.x) * blend;
          foot.z = foot.anchor.z + (foot.landing.z - foot.anchor.z) * blend;
          foot.planted = false;
        }
        foot.lift = step.lift * (1 - .35 * across) * (profile.liftScale ?? 1) * (dragging ? .07 : 1);
        // Heel-to-toe roll follows the signed component of travel along the boot.
        const along = (dx * Math.sin(foot.heading) + dz * Math.cos(foot.heading)) / distance;
        // A trailing boot skims toe-first; the sound foot still rolls heel to toe.
        foot.pitch = (dragging ? .045 + step.pitch * .12 : step.pitch) * movement * along;
      });

      if (sinceRelease > 0) {
        const flightSpan = sinceRelease + untilLanding;
        flightProgress = sinceRelease / flightSpan;
        flightRise = Math.min(.15, flightSpan) * flightProgress * (1 - flightProgress) * runBlend;
      }
      const weight = totalLoad > .001 ? lateralLoad / totalLoad : 0;
      support += (weight - support) * (1 - Math.exp(-delta * 12));
      return feet;
    },
  };
}

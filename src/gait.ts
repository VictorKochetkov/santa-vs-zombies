import { ramp, retreatFraction, retreatSteps } from "./shove.ts";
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
  const pushOff = 0.57 + running * 0.26;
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
  const lift = .047 * arc ** 2 * (1.22 - .44 * t) + running * .145 * arc * (1.5 - t);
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

  let lastDirection: Point | undefined;
  let doubleSupport = 0;
  let previousStance = profile.walkStance ?? walkStance;
  let cutLoad = 0;
  let cut: {
    outer: number; time: number; duration: number; plantTime: number; startPhase: number;
    start: Foot[]; goals: Point[]; exit: Point; heading: number; lateral: boolean;
  } | undefined;

  function turnStep(point: Point, angle: number, dt: number) {
    const turn = cut!;
    turn.time = Math.min(turn.duration, turn.time + dt);
    const pushTime = Math.max(0, (turn.time - turn.plantTime) / (turn.duration - turn.plantTime));
    const sin = Math.sin(turn.heading), cos = Math.cos(turn.heading);
    const outerSign = turn.outer === 0 ? -1 : 1;
    const endPhase = turn.outer === 0 ? .5 : 0;
    const phaseTravel = (endPhase - turn.startPhase + 1.5) % 1 - .5;
    const t = turn.time / turn.duration;
    phase = (1 + turn.startPhase + phaseTravel * t * t * (3 - 2 * t)) % 1;
    for (let i = 0; i < feet.length; i++) {
      const foot = feet[i], start = turn.start[i], goal = turn.goals[i];
      const outside = i === turn.outer;
      // Keep the existing support until the braking boot touches down. An airborne
      // boot starts from its actual position and height, even in a two-foot flight.
      const delay = !outside && start.planted ? turn.plantTime : 0;
      const duration = outside ? turn.plantTime : turn.duration - delay;
      const progress = duration > 0 ? Math.max(0, Math.min(1, (turn.time - delay) / duration)) : 1;
      if (!outside && turn.time < turn.duration * .8) {
        const lane = -outerSign * (width + (turn.lateral ? legLength*.23 : 0));
        const lead = legLength * (turn.lateral ? .29 : .14);
        goal.x = point.x + cos * lane + turn.exit.x * lead;
        goal.z = point.z - sin * lane + turn.exit.z * lead;
      }
      const smooth = progress * progress * (3 - 2 * progress);
      const landed = (outside && start.planted) || progress >= 1;
      const contact = landed || (start.planted && progress === 0);
      if (!foot.planted && landed) onFootfall?.({ x:goal.x, z:goal.z, angle:foot.heading, running:runBlend });
      foot.x = start.x + (goal.x - start.x) * smooth;
      foot.z = start.z + (goal.z - start.z) * smooth;
      foot.lift = start.lift * (1 - smooth) + (outside ? 0 : .075) * Math.sin(Math.PI * progress) ** 2;
      if (landed) foot.lift = 0;
      foot.swing = contact ? 0 : progress;
      foot.planted = contact;
      foot.stanceProgress = outside ? pushTime : 0;
      if (!contact) foot.heading += Math.atan2(Math.sin(angle-foot.heading), Math.cos(angle-foot.heading)) * (1 - Math.exp(-dt*20));
      const push = Math.max(0, (pushTime - .45) / .55);
      foot.pitch = outside ? start.pitch * (1 - Math.min(1,turn.time * 16)) + .40 * push * push : start.pitch * (1 - smooth);
    }
    // Clear the support boot on the way through. Steer only the boot in flight.
    const free = feet[1 - turn.outer].planted ? turn.outer : 1 - turn.outer;
    const foot = feet[free];
    if (!foot.planted) {
      const rightX = Math.cos(angle), rightZ = -Math.sin(angle);
      const gap = (feet[1].x - feet[0].x) * rightX + (feet[1].z - feet[0].z) * rightZ;
      const clearance = Math.max(0, width * 1.55 - gap) * (free === 0 ? -1 : 1);
      foot.x += rightX * clearance;
      foot.z += rightZ * clearance;
    }
    cutLoad = outerSign * Math.sin(Math.PI * pushTime) ** 2;
    if (turn.time >= turn.duration) {
      // The new lead boot has landed. Start in double support so the pushing
      // boot can roll off before the regular flight phase resumes.
      phase = endPhase;
      doubleSupport = 1;
      previousStance = .62;
      cut = undefined;
    }
  }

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

  let retreat: { first: number; starts: Foot[]; origin: Point } | undefined;

  return {
    get movement() { return movement; },
    get phase() { return phase; },
    get cutLoad() { return cutLoad; },
    get supportSide() { return support; },
    // The flight arc starts at the last supported pose and finishes at landing height.
    airborneHeight(takeoff: number, landing: number, length: number) {
      return takeoff + (landing - takeoff) * flightProgress + length * flightRise;
    },
    get runBlend() { return runBlend; },

    retreat(point: Point, angle: number, age: number, push: Point, preferredSide: number) {
      if (!retreat) {
        if (!previous) finishStride(point, angle, 0, true);
        const airborne = feet.findIndex(f => !f.planted);
        const fraction = retreatFraction(age);
        retreat = { first:airborne >= 0 ? airborne : Number(preferredSide > 0),
          starts:feet.map(f => ({...f})), origin:{x:point.x-push.x*fraction,z:point.z-push.z*fraction} };
        recovery = cut = undefined;
        runBlend = movement = support = 0;
      }
      previous ??= {...point};
      previous.x = point.x;
      previous.z = point.z;
      const { firstLift, firstPlant, secondLift, secondPlant } = retreatSteps;
      const firstSide = retreat.first === 0 ? -1 : 1;
      const loadStandingBoot = ramp(age,.20,firstLift);
      const changeSupport = ramp(age,firstPlant,secondLift);
      support = firstSide * (-loadStandingBoot + 2*changeSupport - ramp(age,.70,secondPlant));
      for (let i=0; i<2; i++) {
        const first = i === retreat.first;
        const start = retreat.starts[i], foot = feet[i];
        const from = first ? firstLift : secondLift, to = first ? firstPlant : secondPlant;
        const t = Math.min(1, Math.max(0,(age-from)/(to-from)));
        // Peel the boot off the snow before moving it across; lower it over a fixed footprint.
        const blend = ramp(t,.14,.84);
        const stride = first ? .82 : 1;
        const lane = footLanes[i]*1.18;
        const goalX = retreat.origin.x + Math.cos(angle)*lane + push.x*stride;
        const goalZ = retreat.origin.z - Math.sin(angle)*lane + push.z*stride;
        foot.x = start.x + (goalX-start.x)*blend;
        foot.z = start.z + (goalZ-start.z)*blend;
        const lift = Math.sin(Math.PI*t);
        foot.lift = start.lift*(1-ramp(age,0,.15)) + legLength*(first ? .18 : .14)*lift*lift;
        foot.pitch = start.pitch*(1-ramp(age,0,.15)) - .14*Math.sin(2*Math.PI*t);
        foot.heading = start.heading + Math.atan2(Math.sin(angle-start.heading),Math.cos(angle-start.heading))*blend;
        foot.swing = t<1 ? t : 0;
        foot.planted = (t === 0 || t === 1) && foot.lift < .0001;
        foot.stanceProgress = .5;
        if (foot.planted) { foot.anchor.x=foot.x; foot.anchor.z=foot.z; }
      }
      phase = retreat.first === 0 ? .50 : 0;
      return feet;
    },

    update(point: Point, angle: number, delta: number, runRequested: boolean, resting: boolean, grade = 0, aim = angle, intent?: Point): readonly Foot[] {
      retreat = undefined;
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
      const runCycle = 2.15 + 0.52 * Math.max(0, Math.min(1, (speed - 2.4) / 1.2));
      const standingFraction = profile.walkStance ?? walkStance;
      doubleSupport = Math.max(0, doubleSupport - distance / (legLength * .72));
      const regularStance = standingFraction + ((profile.runStance ?? runStance) - standingFraction) * runBlend;
      const desiredStance = regularStance + (.62 - regularStance) * doubleSupport;
      // Under braking a lengthening stance must not overtake a boot that has
      // already lifted and interpret its distant swing target as a touchdown.
      const stance = profile.lateralSteps && moving
        ? Math.min(desiredStance, previousStance + distance / 2.5) : desiredStance;
      previousStance = stance;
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
      // Sideways steps have less room between the boots, especially while aiming across a turn.
      const sidestep = Math.max(0, (across-.5)*2);
      const cycleDistance = Math.min(preferredCycle, excursion / (stance * .5 + .045))
        * (1 - (.22 - .10*runBlend)*across - .20*runBlend*sidestep) * (1 - .22*doubleSupport);
      phase = moving ? (phase + distance / cycleDistance) % 1 : phase;
      flightProgress = 0;
      flightRise = 0;
      if (profile.lateralSteps && runRequested && !resting && !cut && moving) {
        const vx = dx / distance, vz = dz / distance;
        const wish = intent && speed < 2.25 && Math.hypot(intent.x,intent.z) > .3 ? intent : { x:vx, z:vz };
        const wishLength = Math.hypot(wish.x,wish.z);
        const exit = { x:wish.x / wishLength, z:wish.z / wishLength };
        const aimX = Math.cos(aim), aimZ = -Math.sin(aim);
        const lateral = exit.x * aimX + exit.z * aimZ;
        if (lastDirection && exit.x * lastDirection.x + exit.z * lastDirection.z < -.65) {
          // A fore/aft reversal needs a braking plant too. Catch the body on the boot
          // farther along the old path, then place the free boot toward the new exit.
          const sideCut = Math.abs(lateral) > .65;
          const leadingBoot = (feet[1].x-feet[0].x)*lastDirection.x + (feet[1].z-feet[0].z)*lastDirection.z;
          const outer = sideCut ? Number(lateral < 0) : Number(leadingBoot > 0);
          const boot = feet[outer];
          const side = outer === 0 ? -1 : 1;
          const goals = feet.map(f => ({ x:f.x, z:f.z }));
          if (!boot.planted) {
            goals[outer] = { x:point.x + side * aimX * (width + .12), z:point.z + side * aimZ * (width + .12) };
          }
          const braking = vx * exit.x + vz * exit.z < 0;
          cut = { outer, time:0, startPhase:phase, duration:braking ? .21 : .155, plantTime:boot.planted ? 0 : braking ? .085 : .06,
            start:feet.map(f => ({ ...f })), goals, exit, lateral:sideCut, heading:sideCut ? aim+1.04*lateral : angle };
          recovery = undefined;
          lastDirection = undefined;
        } else if (speed > 1.65) {
          lastDirection = { x:vx, z:vz };
        }
      }
      if (!runRequested || resting) cut = undefined;
      if (cut) {
        turnStep(point, angle, delta);
        return feet;
      }
      cutLoad = 0;
      if (resting || !runRequested || movement < .16) lastDirection = undefined;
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
        const lane = footLanes[index] + (index === 0 ? -1 : 1) * legLength * (.26+.04*runBlend) * across;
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
        let candidateX = neutralX + dx / distance * landingOffset;
        let candidateZ = neutralZ + dz / distance * landingOffset;
        // A wide sideways lane already contributes to the lead of the outer foot.
        // Keep its touchdown within reach of the hip predicted at heel strike.
        if (sidestep > 0) {
          const leadX = cos*(lane-footLanes[index]) + dx/distance*(stance*.5*cycleDistance + travelBias);
          const leadZ = -sin*(lane-footLanes[index]) + dz/distance*(stance*.5*cycleDistance + travelBias);
          const excess = sidestep*runBlend*Math.max(0, 1-legLength*.35/Math.max(.001,Math.hypot(leadX,leadZ)));
          candidateX -= leadX*excess;
          candidateZ -= leadZ*excess;
        }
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
            const walkSteer = (1 - Math.exp(-delta * 14)) * (1 - step.swing);
            const runSteer = (1 - Math.exp(-delta * 35)) * Math.min(1, (1-step.swing)*6);
            const correction = Math.hypot(candidateX-foot.landing.x, candidateZ-foot.landing.z);
            const steer = Math.min(walkSteer + (runSteer-walkSteer)*runBlend, 5*delta/Math.max(.001,correction));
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

import type { SweepFoot } from "./snow-bank";
import { legExtension, legSolver, supportReach } from "./leg-solver";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { shellSeatProgress, type WeaponId } from "./weapons";
import { handRecoverAt, ramp, shoveContactAt } from "./shove";
import { mountPistol, pistolPose, poseArm } from "./pistol-pose";
import { createWeaponModel } from "./rifle";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { createGait, walkingPelvisHeight, type Footfall } from "./gait";
import { playerMotion, strideDrive } from "./player-motion";
import { material } from "./materials";
import { ankleHeight, createSurvivorModel, hipHeight, legLengths } from "./survivor-model";
import type { CastShadow } from "./winter-light";
import { groundExposure, type Point } from "./world";
import { heightAt } from "./park-layout";

function smoothStep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t*t*(3-2*t);
}

function rotate(node: TransformNode, yaw: number, pitch: number, roll: number) {
  Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, node.rotationQuaternion!);
}

export function createPlayer(scene: Scene, onFootfall: (contact: Footfall) => void, cast: CastShadow, sweep?: SweepFoot) {
  const root = new TransformNode("player", scene);
  const model = createSurvivorModel(scene, root, cast);
  const rightArm = model.limbs.find(limb => limb.side > 0)!;
  const leftArm = model.limbs.find(limb => limb.side < 0)!;
  const wrist = rightArm.wrist.node;
  const posePistol = pistolPose(rightArm, leftArm);
  const shell = CreateCylinder("shell in left mitten", {height:.097, diameter:.046, tessellation:10}, scene);
  shell.parent = leftArm.wrist.node;
  shell.position.set(.04,-.07,.05);
  shell.rotation.x = .55;
  shell.material = material(scene,"#bc3f31","red shell");
  const rim = CreateCylinder("shell rim", {height:.018, diameter:.049, tessellation:10}, scene);
  rim.parent = shell;
  rim.position.y = -.041;
  rim.material = material(scene,"#d4ad62","brass rim");
  shell.isPickable = rim.isPickable = false;
  shell.setEnabled(false);
  const reachLeft = poseArm(leftArm);
  const reachRight = poseArm(rightArm);
  const rifleRotation = Quaternion.Identity();
  const rifleGrip = Vector3.Zero();
  const shoveInverse = Matrix.Identity(), palm = Vector3.Zero();
  const armJoints = [leftArm.shoulder.node, leftArm.elbow.node, leftArm.wrist.node];
  const carryRotations = armJoints.map(() => Quaternion.Identity());
  const pouchShoulder = Quaternion.RotationYawPitchRoll(.114,.169,.05);
  const pouchElbow = Quaternion.RotationYawPitchRoll(0,-1.01,0);
  const loadShoulder = Quaternion.RotationYawPitchRoll(.607,-.836,.221);
  const loadElbow = Quaternion.RotationYawPitchRoll(0,-.851,0);

  const rifle = new TransformNode("weapon mount", scene);
  rifle.parent = model.chest.node;
  const models = {
    pistol: createWeaponModel(scene, wrist, cast, "pistol"),
    ak: createWeaponModel(scene, rifle, cast, "ak"),
    shotgun: createWeaponModel(scene, rifle, cast, "shotgun"),
    minigun: createWeaponModel(scene, rifle, cast, "minigun"),
    mp5: createWeaponModel(scene, rifle, cast, "mp5"),
  };
  mountPistol(models.pistol.root);
  let selected: WeaponId = "pistol";
  models.shotgun.root.setEnabled(false);
  models.ak.root.setEnabled(false);
  models.mp5.root.setEnabled(false);
  models.minigun.root.setEnabled(false);
  rifle.position.set(.128, .232, .31);

  const legLength = legLengths.thigh + legLengths.shin;
  const style = playerMotion.santa;
  const newGait = () => createGait(onFootfall, { legLength, lateralSteps:true, ...style.gait });
  let gait = newGait();
  let armSwing = 0, sideLean = 0;
  let lowerHeading = 0;
  let previous: Point | undefined;
  let torsoTwist = 0;
  let forwardTravel = 1;
  const targets = model.limbs.map(() => ({ ankle: Vector3.Zero(), hip: Vector3.Zero(), rotation: Quaternion.Identity(), sink: 0 }));
  const solveLeg = legSolver(legLengths.thigh,legLengths.shin);
  let breathing = 0;
  let packSwing = 0;
  let supportHeight = hipHeight;
  let takeoffHeight = hipHeight;
  const supportShift = Vector3.Zero();

  return {
    dispose() { root.dispose(); },
    equip(weapon: WeaponId) {
      if (weapon === selected) return;
      models[selected].root.setEnabled(false);
      selected = weapon;
      models[selected].root.setEnabled(true);
    },
    muzzle() { return Vector3.TransformCoordinates(models[selected].tip, models[selected].root.computeWorldMatrix(true)); },
    update(point: Point, aim: number, delta: number, runRequested = false, recoil = 0, reloadProgress?: number, steadiness = 1, pump = 0, moveIntent?: Point, shoveAge = 1, shoveHeading = aim, contact?: Vector3, barrelSpin = 0) {
      if (selected === "minigun") models.minigun.rotor!.rotation.z += barrelSpin * delta * 35;
      const shove = contact ? ramp(shoveAge,0,shoveContactAt)*(1-ramp(shoveAge,.24,handRecoverAt)) : 0;
      const holdingPistol = selected === "pistol";
      const holdingCarbine = selected === "ak" || selected === "mp5";
      models.pistol.root.setEnabled(holdingPistol);
      const ground = heightAt(point.x, point.z);
      const dx = previous ? point.x-previous.x : 0;
      const dz = previous ? point.z-previous.z : 0;
      const distance = Math.hypot(dx,dz);
      if (!previous || distance > 1.5) {
        lowerHeading = aim;
        torsoTwist = 0;
        gait = newGait();
        armSwing = sideLean = packSwing = 0;
        forwardTravel = 1;
        for (const target of targets) target.sink = 0;
        supportHeight = takeoffHeight = hipHeight;
        supportShift.setAll(0);
      }
      previous ??= { ...point };
      previous.x = point.x; previous.z = point.z;
      // At a strafe the pelvis opens toward the leading foot. Backpedalling keeps both knees facing forward.
      const moving = distance > .0001 && distance < 1.5;
      const lateral = moving ? (dx*Math.cos(aim) - dz*Math.sin(aim)) / distance : 0;
      const desired = aim + 1.26 * lateral * (.72 + .28 * Math.min(1, distance / Math.max(delta * 2.2, .001)));
      const turn = Math.atan2(Math.sin(desired-lowerHeading),Math.cos(desired-lowerHeading));
      lowerHeading += Math.max(-9*delta, Math.min(9*delta, turn*(1-Math.exp(-delta*15))));
      const angle = lowerHeading;
      const targetTwist = Math.atan2(Math.sin(aim-angle),Math.cos(aim-angle));
      torsoTwist += (Math.max(-1.1,Math.min(1.1,targetTwist))-torsoTwist)*(1-Math.exp(-delta*24));
      if (moving) {
        const forward = (dx*Math.sin(angle)+dz*Math.cos(angle))/distance;
        forwardTravel += (forward-forwardTravel)*(1-Math.exp(-delta*12));
      }
      const resting = false;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const travelX = moving ? dx / distance : sin;
      const travelZ = moving ? dz / distance : cos;
      const gradeAhead = heightAt(point.x + travelX * .5, point.z + travelZ * .5) - heightAt(point.x - travelX * .5, point.z - travelZ * .5);
      const feet = gait.update(point, angle, delta, runRequested, resting, gradeAhead, aim, moveIntent);
      const motion = resting ? 0 : gait.movement;
      const run = resting ? 0 : gait.runBlend;
      const cycle = gait.phase * Math.PI * 2;
      const fore = strideDrive(feet[0], feet[1], sin, cos, run, motion);
      armSwing += (fore - armSwing) * (1 - Math.exp(-delta * 23));
      sideLean += (lateral * run - sideLean) * (1 - Math.exp(-delta * 10));
      const transfer = -.5 * Math.sin(cycle) * motion + .5 * gait.supportSide;
      const rise = Math.cos(cycle * 2 - 0.38) * motion;
      root.position.set(point.x, ground, point.z);
      const shoveTurn = Math.atan2(Math.sin(shoveHeading-aim),Math.cos(shoveHeading-aim));
      root.rotation.set(0, angle + shove*shoveTurn, 0);
      const pelvis = model.pelvis.node;
      const across = heightAt(point.x + cos * .18, point.z - sin * .18) - heightAt(point.x - cos * .18, point.z + sin * .18);
      const bank = Math.max(-.19, Math.min(.19, .58 * Math.atan2(across, .36))) * motion * (1 - run);
      const hipYaw = fore * style.hipTurn * (.75 + .25 * run);
      rotate(pelvis, hipYaw, .009 * run, bank + transfer * style.sway);
      pelvis.position.x = transfer * style.sway * (1 - .5 * run) + .065 * gait.cutLoad;
      // Transfer a little weight over the planted boots without driving the walking cycle.
      pelvis.position.z = .145*shove;
      // As a foothold approaches full extension, balance over that boot before lowering the hips.
      let shiftX = 0, shiftZ = 0;
      for (const [i,foot] of feet.entries()) {
        const load = foot.planted ? 1 : smoothStep((foot.swing-.70)/.30);
        const dx = foot.x-point.x, dz = foot.z-point.z;
        const x = dx*cos-dz*sin - model.limbs[i].hip.node.position.x;
        const z = dx*sin+dz*cos;
        const reach = Math.hypot(x,z);
        const shift = load*run*Math.min(.10,Math.max(0,reach-.26))/Math.max(.001,reach);
        shiftX += x*shift;
        shiftZ += z*shift;
      }
      const transferRate = 1-Math.exp(-delta*30);
      supportShift.x += (shiftX-supportShift.x)*transferRate;
      supportShift.z += (shiftZ-supportShift.z)*transferRate;
      pelvis.position.x += supportShift.x;
      pelvis.position.z += supportShift.z;
      const standingHeight = hipHeight - .004;

      let plantedLimit = Infinity;
      const snowCompression = .028 + .016 * run;
      const walkingReach = standingHeight - (1 - groundExposure(point.x, point.z)) * snowCompression;
      // A runner keeps the knee soft at toe-off instead of riding the ankle up to full extension.
      const runningHeight = Math.min(standingHeight - .030, walkingReach);
      let preferredSupport = Infinity;
      let landingHeight = walkingReach;
      for (let i = 0; i < feet.length; i++) {
        const foot = feet[i];
        const target = targets[i];
        const heading = foot.heading;
        sweep?.(foot,foot.x,foot.z,foot.lift,heading);
        const fx = Math.sin(heading);
        const fz = Math.cos(heading);
        const heel = heightAt(foot.x - fx * .105, foot.z - fz * .105);
        const toe = heightAt(foot.x + fx * .19, foot.z + fz * .19);
        const grade = Math.atan2(toe - heel, .295);
        const crossSlope = Math.atan2(heightAt(foot.x + fz * .06, foot.z - fx * .06)
          - heightAt(foot.x - fz * .06, foot.z + fx * .06), .12);
        const sink = foot.planted ? (1 - groundExposure(foot.x, foot.z)) * snowCompression : 0;
        // Snow compresses as the heel takes weight. An instantaneous change here also
        // changes how far the standing leg can reach.
        const compressionRate = foot.planted ? 9 + 15 * run : 18 + 14 * run;
        target.sink += (sink - target.sink) * (1 - Math.exp(-delta * compressionRate));
        model.limbs[i].hip.node.position.applyRotationQuaternionToRef(pelvis.rotationQuaternion!, target.hip);
        target.hip.x += pelvis.position.x;
        target.hip.z += pelvis.position.z;
        const forward = (foot.x - point.x) * fx + (foot.z - point.z) * fz;
        let horizontal2 = 0;

        // A boot rolls about the planted heel on arrival and about the toe on departure.
        // Adjust the ankle around that contact before asking the body to lower on a slope.
        function placeBoot(roll: number) {
          const pitch = roll - grade;
          const pivot = roll > 0 ? .19 : -.105;
          const rollForward = pivot * (1 - Math.cos(roll)) + ankleHeight * Math.sin(roll);
          const dx = foot.x + fx * rollForward - point.x;
          const dz = foot.z + fz * rollForward - point.z;
          const sole = Math.max(heel - .105 * Math.sin(pitch), toe + .19 * Math.sin(pitch));
          target.ankle.set(dx * cos - dz * sin, sole - ground + ankleHeight * Math.cos(pitch) + foot.lift - target.sink, dx * sin + dz * cos);
          horizontal2 = (target.ankle.x - target.hip.x) ** 2 + (target.ankle.z - target.hip.z) ** 2;
          return target.ankle.y + Math.sqrt(Math.max(0, (legLength * legExtension) ** 2 - horizontal2)) - target.hip.y;
        }

        let roll = foot.pitch;
        let legCeiling = placeBoot(roll);
        if (!resting && legCeiling < walkingReach && Math.abs(forward) > .06) {
          const leverage = Math.min(1, (Math.abs(forward) - .06) / .16) * motion * (1 - run);
          const limit = forward < 0 ? .82 : -.36;
          const extra = (limit - roll) * leverage;
          const clearanceGain = placeBoot(roll + extra) - legCeiling;
          if (clearanceGain > 0) roll += extra * Math.min(1, (walkingReach - legCeiling) / clearanceGain);
          legCeiling = placeBoot(roll);
        }
        Quaternion.RotationYawPitchRollToRef(heading - angle, roll - grade, crossSlope, target.rotation);
        if (foot.swing > .5) landingHeight = Math.min(runningHeight, legCeiling - foot.lift - .012 * legLength);
        if (foot.planted) {
          plantedLimit = Math.min(plantedLimit, legCeiling);
          const length = legLength * supportReach(foot.stanceProgress, (.014 + (style.absorption - .014) * run) * motion);
          preferredSupport = Math.min(preferredSupport, target.ankle.y - target.hip.y + Math.sqrt(Math.max(0, length ** 2 - horizontal2)));
        }
      }
      const supported = Number.isFinite(plantedLimit);
      if (supported) preferredSupport -= run*Math.max(0, preferredSupport-runningHeight);
      const pelvisY = supported
        ? walkingPelvisHeight(supportHeight, preferredSupport - .038 * Math.abs(gait.cutLoad), plantedLimit, delta, run)
        : gait.airborneHeight(takeoffHeight, landingHeight, legLength);
      if (supported) takeoffHeight = pelvisY;
      supportHeight = pelvisY;
      pelvis.position.y = pelvisY;
      breathing += delta * (style.breathRate + run * 1.7);
      const breath = Math.sin(breathing);
      const automatic = selected === "ak" || selected === "mp5" || selected === "minigun";
      const brace = automatic ? run * motion * (1 - steadiness) : 0;
      const lean = style.posture + .22*shove + .02 * motion
        + (style.runLean * run - .045 * brace) * forwardTravel * (1 - Math.abs(sideLean));
      // The rib cage inherits the pelvis rotation. Cancel it before adding the
      // opposing shoulder swing, keeping the head steady through the stride.
      const free = holdingPistol ? (1 - steadiness) * (1 - shove) * (1 - Math.sin(Math.PI * (reloadProgress ?? 0))) : 0;
      const shoulderYaw = armSwing * style.shoulderTurn * (.18 + .82 * free);
      const roll = transfer * style.sway * (.76 - .42 * brace) + sideLean * .078;
      rotate(model.chest.node, torsoTwist + .30*shove - hipYaw - shoulderYaw,
        lean + breath * .009 + rise * .022 * brace, -bank * .85 - transfer * style.sway - roll);
      packSwing += (fore - packSwing) * (1 - Math.exp(-delta * 9));
      rotate(model.pack.node, packSwing * .032, rise * .025, (fore - packSwing) * .045);
      model.pack.node.position.y = model.pack.bind.y - model.chest.bind.y + rise * .007 * run;
      // Ease into the reload pose, draw the magazine down, then seat the replacement.
      const reload = reloadProgress ?? 0;
      const loadingShell = selected === "shotgun" && reloadProgress !== undefined;
      // Reach down, lift one shell to the receiver, then return to the fore-end.
      const pouch = loadingShell ? smoothStep(reload / .32) : 0;
      const seat = loadingShell ? smoothStep((reload-.34)/(shellSeatProgress-.34)) : 0;
      const release = loadingShell ? smoothStep((reload-shellSeatProgress)/(1-shellSeatProgress)) : 0;
      shell.setEnabled(loadingShell && reload >= .31 && reload < shellSeatProgress);
      const tilt = loadingShell ? pouch * (1-release) : Math.sin(Math.PI * reload);
      // Fade both carry poses into the magazine-change animation.
      // Bring the stock in toward the shoulder. Both hands and the mount share the
      // same pose weight as the elbows absorb each landing.
      const aimHeight = holdingCarbine ? .68 : 1;
      const carry = (steadiness + brace * (.46 - .10 * rise)) * aimHeight;
      const aimed = carry * (1 - tilt);
      const lowered = (1 - carry) * (1 - tilt);
      rotate(model.head.node, .8 * shoulderYaw - .08 * aimed, -.78 * lean - .045 + rise * .009 + .16 * aimed,
        .72 * roll - .16 * aimed);
      const draw = Math.min(1, Math.max(0, (reload - .16) / .28), Math.max(0, (.82 - reload) / .26));
      const travel = draw * draw * (3 - 2 * draw);
      for (let i = 0; i < model.limbs.length; i++) {
        const leg = model.limbs[i];
        const target = targets[i];
        target.hip.y += pelvisY;
        solveLeg(target.hip, target.ankle, target.rotation, pelvis.rotationQuaternion!, leg.hip.node, leg.knee.node, leg.ankle.node,
          feet[i].heading - angle + leg.side * style.kneeOut, feet[i].swing, run);
        if (holdingPistol || holdingCarbine) continue;
        const support = leg.side < 0;
        // Both mitten centers follow their contacts as the carbine recoils.
        if (support) {
          rotate(leg.shoulder.node, .666 + .026 * lowered + .011 * aimed + .14 * tilt,
            -1.056 - .11 * lowered - .12 * aimed + .151 * recoil + .61 * travel + .25 * pump, .07 + .091 * recoil);
          rotate(leg.elbow.node, 0, -.692 + .59 * lowered - .296 * aimed - .31 * recoil - .26 * tilt - .39 * pump, 0);
        } else {
          rotate(leg.shoulder.node, -.371 + .066 * lowered - .202 * aimed - .12 * recoil,
            -.064 + .173 * lowered - .419 * aimed + .197 * recoil, -.148 + .084 * (1 - tilt));
          rotate(leg.elbow.node, 0, -2.059 + .106 * lowered - .154 * aimed - .158 * recoil, 0);
        }
        if (support && loadingShell) {
          const shoulder = leg.shoulder.node.rotationQuaternion!, elbow = leg.elbow.node.rotationQuaternion!;
          Quaternion.SlerpToRef(shoulder, pouchShoulder, pouch*(1-release), shoulder);
          Quaternion.SlerpToRef(elbow, pouchElbow, pouch*(1-release), elbow);
          Quaternion.SlerpToRef(shoulder, loadShoulder, seat*(1-release), shoulder);
          Quaternion.SlerpToRef(elbow, loadElbow, seat*(1-release), elbow);
        }
        rotate(leg.wrist.node, 0, .08, 0);
      }
      model.liftHem();
      leftArm.shoulder.node.position.z = leftArm.shoulder.bind.z - model.chest.bind.z + (.035 + .035*ramp(shoveAge,shoveContactAt,.23))*shove;
      const stockClearance = holdingCarbine ? .13 + .055 * lowered : 0;
      rifle.position.set(.128 + .027 * lowered - .025 * aimed + (holdingCarbine ? .025 : 0),
        .232 - .087 * lowered + .135 * aimed,
        .31 + .01 * lowered - .032 * aimed + stockClearance - recoil * (holdingCarbine ? .028 : .055));
      rifle.rotation.x = .88*shove + .26 * lowered - .04 * aimed - .09 * recoil - .18 * tilt;
      rifle.rotation.z = .28 * tilt;
      if (holdingCarbine) {
        // Keep both mittens on their contact points as the stock clears the coat.
        Quaternion.RotationYawPitchRollToRef(0, rifle.rotation.x, rifle.rotation.z, rifleRotation);
        rifleGrip.set(.020, -.11, -.09).rotateByQuaternionToRef(rifleRotation, rifleGrip).addInPlace(rifle.position);
        reachRight(rifleGrip, -.95 + rifle.rotation.x, .08);
        rifleGrip.set(-.05, -.042 - .19 * travel, .12 - .085 * travel)
          .rotateByQuaternionToRef(rifleRotation, rifleGrip).addInPlace(rifle.position);
        reachLeft(rifleGrip, -1.38 + rifle.rotation.x, -.38);
      }
      if (holdingPistol) posePistol(steadiness*(1-shove), armSwing, recoil, tilt, travel, style.arms);
      if (shove && contact) {
        model.chest.node.computeWorldMatrix(true).invertToRef(shoveInverse);
        Vector3.TransformCoordinatesToRef(contact,shoveInverse,palm);
        for (const [i,joint] of armJoints.entries()) carryRotations[i].copyFrom(joint.rotationQuaternion!);
        reachLeft(palm,-.95,-.06);
        for (const [i,joint] of armJoints.entries()) {
          const rotation = joint.rotationQuaternion!;
          Quaternion.SlerpToRef(carryRotations[i],rotation,shove,rotation);
        }
      }
      models.shotgun.pumpMount!.position.z = -.105 * pump;
      const { magazineMount } = models[selected];
      magazineMount.position.set(-.04 * travel, -.19 * travel, -.05 * travel);
      magazineMount.rotation.x = -.23 * travel;
      magazineMount.setEnabled(reload < .45 || reload > .55);
    },
  };
}

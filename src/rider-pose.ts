import { isRinkIce } from "./park-layout";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { armGripSolver } from "./hockey-stick";
import { legSolver } from "./leg-solver";
import { crankRadius, crankY, crankZ, gripY, gripZ, wheelRadius, type riderGear } from "./rider-gear";
import type { ZombieRide } from "./zombie-types";

type Limb = { side: number; hip: TransformNode; knee: TransformNode; ankle: TransformNode;
  shoulder: TransformNode; elbow: TransformNode; target: Vector3; sole: Quaternion };
export type RiderTrack = (x: number, z: number, angle: number, bladeLength?: number) => void;

export function riderPose(ride: ZombieRide, gear: ReturnType<typeof riderGear>, root: TransformNode,
  torso: TransformNode, head: TransformNode, limbs: Limb[], phase: number, track?: RiderTrack) {
  const bike = ride === "cyclist" ? gear.bicycle(root) : undefined;
  const skating = ride === "skater";
  if (skating) for (const limb of limbs) gear.skate(limb.ankle);
  const lastContact = skating ? limbs.map(() => ({x:0,z:0,down:false})) : undefined;
  const bladePoint = new Vector3(0,-.136,.032);
  const skis = ride === "skier" ? gear.skis(root) : undefined;
  const solveLeg = legSolver(.394,.356), solveGrip = armGripSolver();
  const upright = Quaternion.Identity(), direction = Vector3.Zero(), hand = Vector3.Zero(), world = Vector3.Zero();
  const inverse = Matrix.Identity();
  let stride = phase*2*Math.PI, wheel = 0, lean = 0, nextPrint = 0;
  let previousHeading: number | undefined;
  for (const limb of limbs) limb.shoulder.rotationQuaternion = Quaternion.Identity();

  return {
    update(distance: number, dt: number, pitch: number, roll: number, neckPitch: number, neckRoll: number, strike: number) {
      // Travel, including interpolation in co-op, drives the hubs, pedals and pole strokes.
      const travel = distance / root.scaling.y;
      stride += travel * (bike ? 1.65 : skating ? 2.05 : 2.85);
      wheel += travel / wheelRadius;
      const heading = root.rotation.y;
      const turn = heading - (previousHeading ?? heading);
      previousHeading = heading;
      const rate = dt > 0 ? Math.atan2(Math.sin(turn),Math.cos(turn))/dt : 0;
      const speed = dt > 0 ? distance/dt : 0;
      const targetLean = skating ? Math.max(-.46,Math.min(.46,-Math.atan(rate*speed/9.81))) : Math.max(-.25,Math.min(.25,-rate*.12));
      lean += (targetLean-lean)*(1-Math.exp(-7*dt));
      root.rotation.z = bike ? lean : 0;
      const beat = Math.cos(stride);
      const hipY = bike ? .91 : .73+.024*Math.cos(2*stride);
      const hipX = bike ? 0 : .065*beat - (skating ? .25*Math.sin(lean) : 0);
      const hipZ = bike ? -.17 : -.035;
      torso.position.set(hipX,hipY+.027,hipZ);
      torso.rotation.set((bike ? .58 : .29+.055*Math.cos(2*stride))+.5*pitch+.1*strike,
        bike ? 0 : .11*beat, (bike ? 0 : -.11*beat) + roll*.4 + (skating ? lean : 0));
      head.rotation.set(-torso.rotation.x*.66+neckPitch*.55,0,neckRoll*.55);
      if (bike) {
        bike.crank.rotation.x = stride;
        for (const tire of bike.wheels) tire.rotation.x = wheel;
      }
      torso.computeWorldMatrix(true).invertToRef(inverse);
      nextPrint -= travel;
      for (const [i,limb] of limbs.entries()) {
        const {side,hip,knee,ankle} = limb;
        hip.position.set(side*.103+hipX,hipY,hipZ);
        if (bike) {
          limb.target.set(side*.145,crankY+.097-side*crankRadius*Math.sin(stride),
            crankZ-.05+side*crankRadius*beat);
          limb.sole.copyFrom(upright);
          hand.set(side*.245,gripY,gripZ);
        } else if (skating) {
          const push = (1 + side*beat)*.5;
          const lift = Math.max(0,side*Math.sin(stride));
          limb.target.set(side*(.10+.22*push),.137+.075*lift,.13-.28*push);
          Quaternion.RotationYawPitchRollToRef(side*.38*push,0,0,limb.sole);
          hand.set(side*(.29+.12*push),.96+.06*lift,.13+.27*side*beat+.15*strike);
        } else if (skis) {
          const {ski,pole} = skis[i];
          const swing = side*beat, recovery = Math.max(0,-side*Math.sin(stride));
          const lift = recovery*.047;
          ski.position.set(side*(.15+.06*recovery),lift,-swing*.235);
          ski.rotation.y = side*(.075+.13*recovery);
          limb.target.set(ski.position.x, .137+lift, ski.position.z-.036);
          Quaternion.RotationYawPitchRollToRef(ski.rotation.y,0,0,limb.sole);
          // The basket travels back along the snow, then lifts for the return stroke.
          const tipZ = -.24+.44*swing;
          const depth = Math.sqrt(1.06**2 - tipZ**2 - .09**2);
          hand.set(side*.275,depth+.12*recovery,.05+.25*swing);
          pole.position.copyFrom(hand);
          direction.set(side*.09,-depth,tipZ).normalize();
          pole.rotationQuaternion ??= Quaternion.Identity();
          Quaternion.FromUnitVectorsToRef(Vector3.DownReadOnly,direction,pole.rotationQuaternion);
          if (track && nextPrint<=0 && travel>0 && lift<.018) {
            Vector3.TransformCoordinatesToRef(ski.position,root.getWorldMatrix(),world);
            track(world.x,world.z,heading+ski.rotation.y);
          }
        }
        solveLeg(hip.position,limb.target,limb.sole,upright,hip,knee,ankle,0,0,0);
        if (lastContact && track) {
          const last = lastContact[i];
          Vector3.TransformCoordinatesToRef(bladePoint,ankle.computeWorldMatrix(true),world);
          const down = side*Math.sin(stride) <= .08 && isRinkIce(world);
          if (down && last.down && distance>0) {
            const dx = world.x-last.x, dz = world.z-last.z;
            const length = Math.hypot(dx,dz);
            if (length >= .11) {
              if (length < .85) track(last.x+dx*.5,last.z+dz*.5,Math.atan2(dx,dz),length);
              last.x = world.x; last.z = world.z;
            }
          } else {
            last.x = world.x; last.z = world.z;
          }
          last.down = down;
        }
        Vector3.TransformCoordinatesToRef(hand,root.getWorldMatrix(),world);
        Vector3.TransformCoordinatesToRef(world,inverse,hand);
        solveGrip(limb,hand);
      }
      if (nextPrint<=0) nextPrint=.40;
    },
    fall() {
      if (skis) for (const [i,{ski,pole}] of skis.entries()) {
        ski.setParent(limbs[i].ankle,true);
        pole.setParent(limbs[i].elbow,true);
      }
      bike?.body.setParent(null,true);
    },
    afterFall() { bike?.body.setParent(root,true); },
    settle(dt: number) {
      if (!bike) return;
      const body=bike.body;
      body.rotationQuaternion ??= Quaternion.FromEulerVector(body.rotation);
      const tip=Quaternion.FromEulerAngles(0,previousHeading ?? 0,1.48);
      Quaternion.SlerpToRef(body.rotationQuaternion,tip,1-Math.exp(-5*dt),body.rotationQuaternion);
    },
  };
}

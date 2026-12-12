import test from "node:test";
import assert from "node:assert/strict";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { createGait } from "../src/gait.ts";
import { playerMotion, strideDrive } from "../src/player-motion.ts";
import { pistolPose } from "../src/pistol-pose.ts";

function arm(side) {
  const joint = (x,y,z) => ({node:{position:new Vector3(x*side,y,z), rotationQuaternion:Quaternion.Identity()}});
  const shoulder = joint(.209,.282,0), elbow = joint(.04,-.278,-.008), wrist = joint(.003,-.218,.016);
  return { side, shoulder, elbow, wrist, hand() {
    const point = new Vector3(0,-.084,.018);
    for (const { node } of [wrist,elbow,shoulder]) {
      point.rotateByQuaternionToRef(node.rotationQuaternion,point).addInPlace(node.position);
    }
    return point;
  }};
}

test("the hand opposite the leading boot advances, including on a reverse stride", () => {
  const right = arm(1), left = arm(-1), pose = pistolPose(right,left);
  for (const { arms } of Object.values(playerMotion)) {
    for (const sign of [-1,1]) {
      const lead = strideDrive({x:sign*.34,z:.1},{x:-sign*.34,z:-.1},1,0,1,1);
      pose(0,lead,0,0,0,arms);
      const r = right.hand(), l = left.hand();
      assert.ok(sign*(r.z-l.z) > .16);
      assert.ok(sign*(r.y-l.y) > .05);
      assert.ok(r.x > .2 && l.x < -.2);
    }
    pose(1,1,0,0,0,arms);
    const held = left.hand();
    pose(1,-1,0,0,0,arms);
    assert.ok(Vector3.Distance(held,left.hand()) < 1e-6);
  }
});

test("each survivor has a distinct cadence over the same distance", () => {
  for (const fps of [30,60,120]) {
    function steps(style) {
      let count = 0;
      const gait = createGait(() => count++, {...style.gait,lateralSteps:true});
      for (let frame=0; frame<=11*fps; frame++) {
        gait.update({x:0,z:3.65*frame/fps},0,1/fps,true,false);
        if (frame === fps) count = 0;
      }
      return count;
    }
    const santa = steps(playerMotion.santa);
    assert.ok(steps(playerMotion.woman) > santa && santa > steps(playerMotion.man));
  }
});

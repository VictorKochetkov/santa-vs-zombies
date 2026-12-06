import { test } from "node:test";
import assert from "node:assert/strict";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { hockeyStickPose } from "../src/hockey-stick.ts";

test("both gloves meet the shaft throughout a proximity swing and return to carry", () => {
  const engine = new NullEngine();
  try {
    const scene = new Scene(engine);
    function joint(parent,x,y,z) {
      const n = new TransformNode("joint",scene);
      n.parent = parent; n.position.set(x,y,z);
      return n;
    }
    const torso = joint(null,7,1,-2);
    torso.scaling.set(1.55,1.15,1.15);
    torso.rotation.set(.14,1.2,-.12);
    const stick = joint(torso,0,0,0);
    const arms = [-1,1].map(side => {
      const shoulder = joint(torso,side*.211,.421,-.005);
      const elbow = joint(shoulder,0,-.28,0);
      if (side > 0) elbow.scaling.x = -1;
      return {side,shoulder,elbow};
    });
    const pose = hockeyStickPose(stick,arms);
    function tick(santa,sway=0) {
      pose(1/60,{x:0,z:0},0,santa,sway);
      for (const {side,elbow} of arms) {
        const glove = Vector3.TransformCoordinates(new Vector3(0,-.305,.02),elbow.computeWorldMatrix(true));
        const onShaft = Vector3.TransformCoordinates(new Vector3(0,side*.19,0),stick.computeWorldMatrix(true));
        assert.ok(Vector3.Distance(glove,onShaft)<.001);
      }
    }
    tick({x:0,z:6});
    const carry = stick.rotationQuaternion.clone();
    for(let i=0;i<60;i++) tick({x:0,z:-1});
    assert.ok(carry.equalsWithEpsilon(stick.rotationQuaternion));
    let lifted = false;
    for(let i=0;i<100;i++){
      arms[1].shoulder.position.z = i<60 ? -.095 : -.005;
      tick(i<40 ? {x:0,z:1.75} : {x:0,z:5},Math.sin(i*.15));
      if(stick.position.y>.32) lifted=true;
    }
    assert.ok(lifted);
    assert.ok(carry.equalsWithEpsilon(stick.rotationQuaternion));
  } finally { engine.dispose(); }
});

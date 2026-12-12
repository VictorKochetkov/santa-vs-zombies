import { test } from "node:test";
import assert from "node:assert/strict";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { createRagdoll } from "../src/ragdoll.ts";

const snow = (x, z) => .18 * x - .12 * z;
function simulate(rate, direction, running = false, speed = running ? 2.6 : 0) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const root = new TransformNode("root", scene);
  root.position.set(6, snow(6, 8), 8);
  root.rotation.y = .3;
  root.scaling.set(1.12, .95, .95);
  const make = (parent, x, y, z) => {
    const node = new TransformNode("joint", scene);
    node.parent = parent;
    node.position.set(x, y, z);
    return node;
  };
  const torso = make(root, 0, .84, 0);
  if (running) torso.rotation.x = .48;
  const head = make(torso, 0, .6, .05);
  const limbs = [-1, 1].map(side => {
    const hip = make(root, side * .1, .82, 0);
    const knee = make(hip, 0, -.39, 0);
    const ankle = make(knee, 0, -.35, 0);
    if (running) {
      hip.rotation.x = side<0 ? .35 : -.91;
      knee.rotation.x = side<0 ? 1.22 : .62;
    }
    const shoulder = make(torso, side * .2, .43, 0);
    const elbow = make(shoulder, 0, -.28, 0);
    shoulder.rotation.x = -.35 * side;
    if (side > 0) elbow.scaling.x = -1;
    return { hip, knee, ankle, shoulder, elbow };
  });
  const position = node => node.computeWorldMatrix(true).getTranslation();
  const joints = root.getDescendants().slice();
  const before = joints.map(position);
  const travel = new Vector3(0,0,speed);
  const impact = typeof direction==="number" ? new Vector3(direction,0,0) : direction;
  const body = createRagdoll(root, torso, head, limbs, travel, impact, .3, snow);
  joints.forEach((joint, i) => assert.ok(Vector3.Distance(before[i], position(joint)) < .00001));
  for (let frame = 1; frame <= 4 * rate; frame++) {
    body.update(frame / rate);
    if (running) assert.ok(Math.hypot(body.pelvis.x-6,body.pelvis.z-8)<1.9,"excessive body travel");
    if (frame/rate < .2) continue;
    const across = limbs[1].hip.position.subtract(limbs[0].hip.position).normalize();
    for (const joint of ["knee","ankle"]) {
      const gap = limbs[1][joint].position.subtract(limbs[0][joint].position);
      assert.ok(Vector3.Dot(across,gap)>.05, joint+"s crossed");
    }
    for (const {hip,knee,ankle} of limbs) {
      const thigh = knee.position.subtract(hip.position).normalize();
      const shin = ankle.position.subtract(knee.position).normalize();
      const signed = Vector3.Dot(Vector3.Cross(thigh,shin),across);
      assert.ok(signed>-.12,"knee bent backwards");
      assert.ok(Vector3.Dot(thigh,shin)>-.35,"leg folded onto itself");
    }
  }
  assert.ok(body.landed);
  assert.ok(body.sleeping);
  const result = joints.map(position);
  assert.ok(result.every(p => p.y >= snow(p.x, p.z) - .001));
  assert.ok(body.neck.y < snow(body.neck.x, body.neck.z) + .36);
  for (const { hip, knee, ankle, shoulder, elbow } of limbs) {
    for (const [a, b] of [[hip, knee], [knee, ankle], [shoulder, elbow]]) {
      const expected = Vector3.Distance(before[joints.indexOf(a)], before[joints.indexOf(b)]);
      assert.ok(Math.abs(Vector3.Distance(position(a), position(b)) - expected) < .02);
    }
  }
  engine.dispose();
  return result;
}

test("a posed body keeps its joints attached and settles on the same slope at 30 and 120 fps", () => {
  const slow = simulate(30, 1), fast = simulate(120, 1);
  slow.forEach((p, i) => assert.ok(Vector3.Distance(p, fast[i]) < .001));
  const opposite = simulate(60, -1);
  assert.ok(slow[1].x - opposite[1].x > .3);
});

test("knees stay aligned through landing from a running stride in multiple directions",()=>{
  for(let i=0; i<8; i++) {
    const angle = i*Math.PI/4;
    simulate(60,new Vector3(Math.sin(angle),0,Math.cos(angle)),true);
  }
});

test("a fast recoil step cannot launch the body on the next hit",()=>{
  simulate(60,new Vector3(0,0,1),true,6);
});

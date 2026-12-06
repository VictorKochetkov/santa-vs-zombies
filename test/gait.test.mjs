import { test } from "node:test";
import assert from "node:assert/strict";
import { createGait, walkingPelvisHeight } from "../src/gait.ts";
import { walkSpeed, runSpeed } from "../src/simulation.ts";

test("the stance boot stays fixed in world coordinates during travel", () => {
  for (const running of [false, true]) {
    for (const angle of [0, Math.PI / 3]) {
      const gait = createGait();
      const point = { x: 0, z: 0 };
      let previous = gait.update(point, angle, 0, running, false).map(foot => ({ ...foot }));
      let plantedFrames = 0;
      let liftedFrames = 0;
      for (let frame = 0; frame < 180; frame++) {
        point.x += Math.sin(angle) * 0.04;
        point.z += Math.cos(angle) * 0.04;
        const feet = gait.update(point, angle, 1 / 60, running, false);
        if (!running) assert.ok(feet.some(foot => foot.planted));
        feet.forEach((foot, index) => {
          if (foot.planted && previous[index].planted) {
            assert.deepEqual([foot.x, foot.z, foot.lift], [previous[index].x, previous[index].z, 0]);
            plantedFrames++;
          }
          if (foot.lift > 0) liftedFrames++;
        });
        previous = feet.map(foot => ({ ...foot }));
      }
      assert.ok(plantedFrames > 100 && liftedFrames > 50);
    }
  }
});

test("the run cycle has longer steps, higher lift and an airborne phase", () => {
  function sample(running) {
    const gait = createGait();
    const point = { x: 0, z: 0 };
    gait.update(point, 0, 0, running, false);
    const landings = [];
    let planted = true;
    let lift = 0;
    let airborneFrames = 0;

    for (let frame = 0; frame < 360; frame++) {
      point.z += 0.045;
      const feet = gait.update(point, 0, 1 / 60, running, false);
      if (frame >= 45) {
        if (!planted && feet[0].planted) landings.push(feet[0].z);
        if (feet.every(foot => !foot.planted && foot.lift > 0)) airborneFrames++;
        lift = Math.max(lift, feet[0].lift);
      }
      planted = feet[0].planted;
    }

    assert.ok(landings.length > 3);
    return { cycle: (landings.at(-1) - landings[0]) / (landings.length - 1), lift, airborneFrames };
  }

  const walk = sample(false);
  const run = sample(true);
  assert.ok(run.cycle > walk.cycle * 1.08);
  assert.ok(run.lift > walk.lift * 2);
  assert.equal(walk.airborneFrames, 0);
  assert.ok(run.airborneFrames > 10);
});

test("footfalls fire on landings and are closer together while running", () => {
  function count(running, speed) {
    const contacts = [];
    const gait = createGait(contact => contacts.push(contact));
    const point = { x: 0, z: 0 };
    let previous = gait.update(point, 0, 0, running, false).map(foot => foot.planted);
    let total = 0;
    for (let frame = 0; frame < 360; frame++) {
      point.z += speed / 60;
      const feet = gait.update(point, 0, 1 / 60, running, false);
      const landings = feet.filter((foot, index) => foot.planted && !previous[index]);
      assert.deepEqual(contacts.map(({ x, z }) => ({ x, z })), landings.map(({ x, z }) => ({ x, z })));
      previous = feet.map(foot => foot.planted);
      if (frame >= 45) total += contacts.length;
      contacts.length = 0;
    }

    gait.update(point, 0, 0.1, running, true);
    gait.update(point, 0, 0.1, running, false);
    assert.equal(contacts.length, 0);
    return total;
  }

  assert.ok(count(true, runSpeed) > count(false, walkSpeed));
});

test("the running pose transitions gradually and needs actual movement", () => {
  const gait = createGait();
  const point = { x: 0, z: 0 };
  gait.update(point, 0, 1, true, false);
  assert.equal(gait.runBlend, 0);

  point.z += 0.045;
  gait.update(point, 0, 1 / 60, true, false);
  assert.ok(gait.runBlend > 0 && gait.runBlend < 0.2);
  for (let frame = 0; frame < 45; frame++) {
    point.z += 0.045;
    gait.update(point, 0, 1 / 60, true, false);
  }
  assert.ok(gait.runBlend > 0.99);

  point.z += 0.045;
  gait.update(point, 0, 1 / 60, false, false);
  assert.ok(gait.runBlend > 0.8 && gait.runBlend < 0.99);
  for (let frame = 0; frame < 45; frame++) {
    point.z += 0.045;
    gait.update(point, 0, 1 / 60, false, false);
  }
  assert.ok(gait.runBlend < 0.01);
});

test("the last step settles after the character stops", () => {
  const gait = createGait();
  gait.update({ x: 0, z: 0 }, 0, 0, false, false);
  const point = { x: 0, z: 0.2 };
  gait.update(point, 0, 1 / 60, false, false);
  const feet = gait.update(point, 0, 1, false, false);
  assert.ok(feet.every(foot => foot.planted && foot.lift < 1e-6));
  assert.ok(feet.every(foot => Math.abs(foot.z - (point.z + 0.035)) < 1e-6));
});

test("a planted boot rolls from heel to toe without twisting during a turn", () => {
  const gait = createGait();
  const point = { x: 0, z: 0 };
  gait.update(point, 0, 0, false, false);
  let heelFirst = false;
  let pushOff = false;
  let previous;
  for (let frame = 0; frame < 180; frame++) {
    const heading = frame / 120;
    point.x += Math.sin(heading) * .025;
    point.z += Math.cos(heading) * .025;
    const foot = gait.update(point, heading, 1 / 60, false, false)[0];
    if (previous?.planted && foot.planted) assert.equal(foot.heading, previous.heading);
    heelFirst ||= foot.planted && foot.pitch < -.09;
    pushOff ||= foot.planted && foot.pitch > .30;
    previous = { ...foot };
  }
  assert.ok(heelFirst && pushOff);
});

test("after a stop only a lifted boot moves toward its resting place", () => {
  const gait = createGait();
  const point = { x: 0, z: 0 };
  gait.update(point, 0, 0, false, false);
  let previous;
  for (let frame = 0; frame < 95; frame++) {
    point.z += .024;
    previous = gait.update(point, 0, 1 / 60, false, false).map(foot => ({ ...foot }));
  }
  for (let frame = 0; frame < 40; frame++) {
    const feet = gait.update(point, 0, 1 / 60, false, false);
    feet.forEach((foot, i) => {
      if (foot.planted && previous[i].planted) assert.equal(foot.z, previous[i].z);
    });
    previous = feet.map(foot => ({ ...foot }));
  }
  assert.ok(previous.every(foot => foot.planted && foot.lift === 0));
});

test("a walking boot passes its support foot smoothly on the way to its next contact", () => {
  const gait = createGait();
  const point = { x: 0, z: 0 };
  gait.update(point, 0, 0, false, false);
  let speed = 0;
  let previousZ = 0;
  for (let frame = 0; frame < 360; frame++) {
    point.z += 1.45 / 120;
    const foot = gait.update(point, 0, 1 / 120, false, false)[0];
    const nextSpeed = (foot.z - previousZ) * 120;
    if (frame > 120) {
      assert.ok(nextSpeed >= -1e-8);
      // A planted foot starts and ends its swing at rest, including the frame that emits a print.
      assert.ok(Math.abs(nextSpeed - speed) < 0.6);
    }
    previousZ = foot.z;
    speed = nextSpeed;
  }
});

test("the pelvis recovers its upright stance after one low foothold while walking continues", () => {
  for (const fps of [30, 60, 120]) {
    const upright = .84;
    let height = walkingPelvisHeight(upright, upright, .75, 1 / fps);
    assert.equal(height, .75);
    for (let frame = 0; frame < fps; frame++) {
      const kneeLimit = upright + .01 * Math.cos(4 * Math.PI * frame / fps);
      const next = walkingPelvisHeight(height, upright, kneeLimit, 1 / fps);
      assert.ok(next <= kneeLimit);
      assert.ok(next - height < .75 / fps);
      height = next;
    }
    assert.ok(height > upright - .012);
  }
});

test("reversing mid-stride does not teleport the swinging foot at high refresh rates", () => {
  for (const fps of [30, 60, 120]) {
    for (let offset = 0; offset < 12; offset++) {
      const gait = createGait();
      const p = { x: 0, z: 0 };
      let previous = gait.update(p, 0, 0, true, false).map(foot => foot.z);
      for (let frame = 0; frame < 2 * fps; frame++) {
        const direction = frame < fps * (.70 + offset / 24) ? 1 : -1;
        p.z += direction * 3.1 / fps;
        const feet = gait.update(p, 0, 1/fps, true, false);
        feet.forEach((foot, i) => assert.ok(Math.abs(foot.z - previous[i]) < 16/fps));
        previous = feet.map(foot => foot.z);
      }
    }
  }
});

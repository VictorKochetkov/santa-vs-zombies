import { test } from "node:test";
import assert from "node:assert/strict";
import { CameraOrbit } from "../src/camera-orbit.ts";
import { cameraView } from "../src/camera-settings.ts";

test("dragging rotates continuously and releases to the closest quarter turn", () => {
  const orbit = new CameraOrbit();
  orbit.begin(0, 0, 600);
  orbit.drag(5, 0);
  assert.equal(orbit.angle, 0);
  orbit.drag(175, 0);
  assert.ok(orbit.angle < 0 && orbit.angle > -Math.PI / 2);
  const dragged = orbit.angle;
  orbit.tick(1, false);
  assert.equal(orbit.angle, dragged);
  orbit.end();
  orbit.tick(1 / 60, false);
  assert.ok(orbit.angle < dragged && orbit.angle > -Math.PI / 2);
  orbit.tick(1, false);
  assert.equal(orbit.angle, -Math.PI / 2);
});

test("quick turns accumulate and reduced motion snaps to the target", () => {
  const orbit = new CameraOrbit();
  orbit.turn(1);
  orbit.turn(1);
  orbit.tick(0, true);
  assert.equal(orbit.angle, Math.PI);
  orbit.turn(-1);
  orbit.tick(0, true);
  assert.equal(orbit.angle, Math.PI / 2);
});

test("a quarter turn rotates the control axes and keeps the camera elevation", () => {
  const start = cameraView(0);
  const turned = cameraView(Math.PI / 2);
  assert.equal(turned.offset.y, start.offset.y);
  assert.ok(Math.abs(Math.hypot(turned.offset.x, turned.offset.z) - Math.hypot(start.offset.x, start.offset.z)) < 1e-10);
  assert.ok(Math.abs(turned.forward.x + start.right.x) < 1e-10);
  assert.ok(Math.abs(turned.forward.z + start.right.z) < 1e-10);
  assert.ok(Math.abs(turned.right.x - start.forward.x) < 1e-10);
  assert.ok(Math.abs(turned.right.z - start.forward.z) < 1e-10);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { transformSync } from "rolldown/utils";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";
import { Scene } from "@babylonjs/core/scene.js";
import { Ray } from "@babylonjs/core/Culling/ray.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { shoveDuration, retreatFraction } from "../src/shove.ts";

// Load the same extensionless modules and texture URL as the game under Node.
const hooks = registerHooks({
  load(url, context, next) {
    if (url.endsWith(".ts")) return {format: "module", source: transformSync(url, readFileSync(new URL(url), "utf8")).code, shortCircuit: true};
    return next(url, context);
  },
  resolve(id, context, next) {
    if (id.endsWith(".jpg")) return { url: "data:text/javascript,export default ''", shortCircuit: true };
    if (!/\.(js|ts|mjs)$/i.test(id)) {
      if (id.startsWith("./")) id += ".ts";
      else if (id.startsWith("@babylonjs/")) id += ".js";
    }
    return next(id, context);
  },
});
const { zombieFactory } = await import("../src/zombie.ts");
hooks.deregister();

test("a runner stays visible and hittable when shoved at every phase of its stride", () => {
  const engine = new NullEngine();
  try {
    const scene = new Scene(engine);
    const spawn = zombieFactory(scene, () => {});
    for (let phase = 0; phase < 30; phase++) {
      const zombie = {id: 2, kind: "runner", x: 0, z: 0, facing: 0, flash: 0};
      const model = spawn(zombie, 1);
      const runFrames = 60 + phase;
      const update = frame => model.update(frame / 60, () => {});
      for (let frame = 0; frame < runFrames; frame++) {
        zombie.z += .055;
        update(frame);
      }
      const start = zombie.z;
      for (let frame = 0; frame < 60; frame++) {
        const age = frame / 60;
        zombie.push = age < shoveDuration ? {x: 0, z: -.42, remaining: shoveDuration - age} : undefined;
        zombie.z = start - .42 * retreatFraction(age);
        update(frame + runFrames);
        for (const mesh of scene.meshes) if (mesh.parent) mesh.computeWorldMatrix(true);
        const chest = model.chestContact(0);
        assert.ok(chest.asArray().every(Number.isFinite), `invalid chest at phase ${phase}, frame ${frame}`);
        const ray = new Ray(chest.add(new Vector3(0,0,-2)), new Vector3(0,0,1), 4);
        assert.equal(model.pick(ray)?.zombie, zombie);
      }
      model.dispose();
    }
  } finally { engine.dispose(); }
});

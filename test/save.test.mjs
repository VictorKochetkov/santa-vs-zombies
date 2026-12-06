import { test } from "node:test";
import assert from "node:assert/strict";
import { createSaveStore, decodeSave, makeSave, saveConflict } from "../src/save.ts";
import { Simulation } from "../src/simulation.ts";
import { cameraAngle, spawn, WinterWorld } from "../src/world.ts";

const still = { x: 0, z: 0 };

test("saves preserve damp clothing and older saves start with dry clothing", () => {
  const game = new Simulation();
  game.vitals.clothingWetness = 42.5;
  const payload = makeSave(game.snapshot(), cameraAngle);
  const wet = decodeSave(JSON.stringify(payload)).save;
  assert.equal(Simulation.fromSnapshot(wet.state).vitals.clothingWetness, 42.5);
  delete payload.state.vitals.clothingWetness;
  assert.equal(decodeSave(JSON.stringify(payload)).save.state.vitals.clothingWetness, 0);
});

test("an older save gains a starter firesteel while explicit inventory is preserved", () => {
  const save = makeSave(new Simulation().snapshot(), cameraAngle);
  delete save.state.inventory.firesteel;
  assert.equal(decodeSave(JSON.stringify(save)).save.state.inventory.firesteel, 1);
  save.state.inventory.firesteel = 0;
  assert.equal(decodeSave(JSON.stringify(save)).save.state.inventory.firesteel, 0);
});

test("a save restores ignition progress and the fuel already laid in the fire", () => {
  const game = new Simulation(undefined, 1);
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  game.step(2, still);
  const save = makeSave(game.snapshot(), cameraAngle);
  const decoded = decodeSave(JSON.stringify(save));
  assert.deepEqual(decoded.save, save);
  const restored = Simulation.fromSnapshot(decoded.save.state);
  assert.equal(restored.ignitionSecondsLeft, game.ignitionSecondsLeft);
  assert.equal(restored.structures[0].preparedFuel, 55);
  restored.step(8, still);
  assert.equal(restored.ignitionFireId, undefined);
  assert.equal(restored.fireState(restored.structures[0]).phase, "flame");
  assert.equal(restored.inventory.fiber, 0);
});

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("a save round-trips the world delta, player state, and an unfinished melt", () => {
  const branch = { id: "origin:branch", kind: "branch", ...spawn };
  const world = {
    get: () => ({ key: "origin", origin: spawn, trees: [], resources: [branch] }),
    treesNear: () => [],
    resourcesNear: (point, radius) => Math.hypot(point.x, point.z) <= radius ? [branch] : [],
  };
  const game = new Simulation(world);
  assert.equal(game.interact().ok, true);
  Object.assign(game.inventory, { branch: 8, stone: 2, fiber: 4 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  game.step(8, { x: 0, z: 0 }, false, 0);
  assert.equal(game.craft("shelter", cameraAngle).ok, true);
  assert.equal(game.hydrateFromSnow().ok, true);
  game.step(120, still);

  const save = makeSave(game.snapshot(), 1.2, 1000);
  assert.deepEqual(save.state.depleted, [[branch.id, null]]);
  const decoded = decodeSave(JSON.stringify(save));
  assert.deepEqual(decoded.save, save);
  const loaded = Simulation.fromSnapshot(decoded.save.state, world);
  assert.deepEqual(loaded.snapshot(), game.snapshot());
  assert.equal(loaded.isAvailable(branch), false);
  assert.equal(loaded.meltingFireId, game.meltingFireId);
  assert.deepEqual(loaded.structuresNear(spawn, 6), game.structuresNear(spawn, 6));

  game.step(480, still);
  loaded.step(480, still);
  assert.equal(loaded.bottleMl, 600);
  assert.deepEqual(loaded.snapshot(), game.snapshot());
});

test("sleep, snow cooldown, exact player location and elapsed time survive a reload", () => {
  const game = new Simulation(new WinterWorld());
  game.step(0.1, { x: 0, z: 1 });
  assert.equal(game.hydrateFromSnow().ok, true);
  assert.equal(game.toggleSleep().ok, true);
  const saved = decodeSave(JSON.stringify(makeSave(game.snapshot(), cameraAngle))).save;
  const loaded = Simulation.fromSnapshot(saved.state);
  assert.deepEqual(loaded.snapshot(), game.snapshot());
  assert.deepEqual(loaded.weather, game.weather);
  assert.equal(loaded.toggleSleep().ok, true);
  assert.equal(loaded.hydrateFromSnow().ok, false);
});

test("autosaves preserve the manual checkpoint and refuse a stale tab's write", () => {
  const store = createSaveStore(storage());
  const game = new Simulation();
  const first = makeSave(game.snapshot(), cameraAngle);
  const active = store.write("active", first, null);
  const manual = store.write("checkpoint", first);
  game.step(2, still);
  const second = makeSave(game.snapshot(), cameraAngle);
  store.write("active", second, active.raw);
  assert.equal(store.write("active", first, active.raw).error, saveConflict);
  assert.deepEqual(store.read("active").save, second);
  assert.equal(store.read("checkpoint").raw, manual.raw);
});

test("corrupt saves, invalid references, and incompatible versions are rejected", () => {
  const save = makeSave(new Simulation().snapshot(), cameraAngle);
  assert.ok(decodeSave("{").error);
  assert.ok(decodeSave(JSON.stringify({ ...save, version: 400 })).error);
  assert.ok(decodeSave(JSON.stringify({ ...save, worldGeneration: 400 })).error);
  save.state.melt = { fireId: 0, until: 5 };
  assert.ok(decodeSave(JSON.stringify(save)).error);

  const blocked = createSaveStore({
    getItem: () => null,
    setItem: () => { throw new Error("quota"); },
  });
  assert.ok(blocked.write("active", save).error);
  assert.equal(blocked.read("active").raw, null);
});

test("starter rations restore satiety one portion at a time and stay spent after loading", () => {
  const game = new Simulation();
  assert.equal(game.inventory.ration, 6);
  game.vitals.food = 100;
  assert.equal(game.eatMeal().ok, false);
  for (let remaining = 5; remaining >= 0; remaining--) {
    game.vitals.food = 45;
    assert.equal(game.eatMeal().ok, true);
    assert.equal(game.vitals.food, 65);
    assert.equal(game.inventory.ration, remaining);
  }
  const payload = makeSave(game.snapshot(), 0);
  assert.equal(decodeSave(JSON.stringify(payload)).save.state.inventory.ration, 0);
  delete payload.state.inventory.ration;
  assert.equal(decodeSave(JSON.stringify(payload)).save.state.inventory.ration, 6);
});

test("legacy lean-to stages stay built and malformed construction progress is rejected", () => {
  const save = makeSave(new Simulation().snapshot(), 0);
  const site = { id: 0, kind: "leanTo", x: 2, z: 0, fueledUntil: 0 };
  save.state.structures = [site];
  for (const stage of [undefined, 0, 1, 2]) {
    site.stage = stage;
    const restored = Simulation.fromSnapshot(decodeSave(JSON.stringify(save)).save.state);
    assert.equal(restored.structures[0].stage, stage);
    assert.equal(restored.workingCamp, undefined);
  }
  for (const [stage, workDone] of [[-1, undefined], [-1, -0.1], [1, 1], [2, 0.1]]) {
    Object.assign(site, { stage, workDone });
    assert.ok(decodeSave(JSON.stringify(save)).error);
  }
  Object.assign(site, { stage: -1, workDone: 0 });
  assert.equal(decodeSave(JSON.stringify(save)).save.state.structures[0].workDone, 0);
});

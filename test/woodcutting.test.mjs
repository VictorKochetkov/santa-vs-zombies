import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeSave, makeSave } from "../src/save.ts";
import { Simulation } from "../src/simulation.ts";
import { cameraAngle, distanceSquared, spawn, WinterWorld } from "../src/world.ts";

const still = { x: 0, z: 0 };
const tree = { id: "tree", x: 1.3, z: 0, size: 1, angle: 0, type: "pine" };
const world = {
  get: () => ({ key: "test", origin: spawn, trees: [tree], resources: [] }),
  treesNear: (point, radius) => distanceSquared(point, tree) <= radius ** 2 ? [{ ...tree }] : [],
  resourcesNear: () => [],
};

function advance(game, seconds) {
  for (let tick = 0; tick < seconds; tick++) game.step(1, still);
}

test("woodcutting preserves progress between stages and pays for completed work only", () => {
  const game = new Simulation(world);
  const rest = new Simulation(world);
  assert.equal(game.inventory.axe, 1);
  assert.match(game.interaction().label, /Срубить сосну · ≈ 5 мин/);
  assert.equal(game.interact().ok, true);
  advance(game, 120);
  const cut = game.snapshot().treeCuts;
  assert.ok(cut[0][1] > 0.39);
  const wetness = game.vitals.clothingWetness;
  assert.ok(wetness > 3);
  assert.equal(game.interact().ok, true);
  advance(game, 2);
  assert.ok(game.vitals.clothingWetness < wetness);
  assert.deepEqual(game.snapshot().treeCuts, cut);
  assert.match(game.interaction().label, /Срубить сосну · (39|40)%/);
  assert.equal(game.interact().ok, true);
  advance(game, 180);
  assert.equal(game.treeStage(tree), 1);
  assert.equal(game.workingTree, undefined);
  assert.equal(game.inventory.log, 0);
  assert.match(game.interaction().label, /Разделать/);

  assert.equal(game.interact().ok, true);
  advance(game, 240);
  advance(rest, 542);
  assert.equal(game.treeStage(tree), 2);
  assert.equal(game.inventory.log, 2);
  assert.equal(game.inventory.branch, 2);
  assert.equal(game.inventory.pole, 2);
  assert.equal(game.inventory.bough, 3);
  assert.equal(game.interact().ok, false);
  assert.ok(Math.abs(game.vitals.fatigue - rest.vitals.fatigue - 12) < 1e-8);
  assert.ok(Math.abs(rest.vitals.food - game.vitals.food - 4) < 1e-8);
  assert.ok(Math.abs(rest.vitals.water - game.vitals.water - 3) < 1e-8);
});

test("movement interrupts work, and reloading preserves work without resuming automatically", () => {
  const game = new Simulation(world);
  assert.equal(game.interact().ok, true);
  advance(game, 3);
  const cut = game.snapshot().treeCuts;
  game.step(1 / 30, { x: -1, z: 0 });
  assert.equal(game.workingTree, undefined);
  assert.deepEqual(game.snapshot().treeCuts, cut);

  const encoded = JSON.stringify(makeSave(game.snapshot(), cameraAngle));
  const decoded = decodeSave(encoded);
  const loaded = Simulation.fromSnapshot(decoded.save.state, world);
  advance(loaded, 2);
  assert.equal(loaded.workingTree, undefined);
  assert.deepEqual(loaded.snapshot().treeCuts, cut);
  assert.equal(loaded.interact().ok, true);
  advance(loaded, 296);
  assert.equal(loaded.treeStage(tree), 0);
  advance(loaded, 1);
  assert.equal(loaded.treeStage(tree), 1);
});

test("the first real minute cuts less of a thicker trunk, harder species or when exhausted", () => {
  function minuteOfWork(size, type, fatigue = 24) {
    const candidate = { ...tree, size, type };
    const game = new Simulation({ ...world, treesNear: () => [candidate] }, 0);
    game.vitals.fatigue = fatigue;
    assert.equal(game.interact().ok, true);
    advance(game, 60);
    assert.equal(game.treeStage(candidate), 0);
    return game.snapshot().treeCuts[0][1];
  }
  const pine = minuteOfWork(1, "pine");
  assert.ok(Math.abs(pine - 0.2) < 1e-8);
  assert.ok(minuteOfWork(0.7, "pine") > pine * 2);
  assert.ok(minuteOfWork(1.4, "pine") < pine * 0.55);
  assert.ok(minuteOfWork(1, "birch") < pine);
  assert.ok(minuteOfWork(1, "pine", 80) < pine);
});

test("legacy saves gain a starter axe and generated tree identifiers survive cache eviction", () => {
  const old = makeSave(new Simulation().snapshot(), cameraAngle);
  delete old.state.treeCuts;
  delete old.state.inventory.axe;
  delete old.state.inventory.log;
  const decoded = decodeSave(JSON.stringify(old));
  assert.equal(decoded.save.state.inventory.axe, 1);
  assert.equal(decoded.save.state.inventory.log, 0);
  assert.deepEqual(decoded.save.state.treeCuts, []);

  const generated = new WinterWorld();
  const chunk = { x: 1, z: 0 };
  const ids = generated.get(chunk).trees.map(tree => tree.id);
  assert.ok(ids.length > 0);
  assert.equal(new Set(ids).size, ids.length);
  for (let x = 2; x < 70; x++) generated.get({ x, z: 0 });
  assert.deepEqual(generated.get(chunk).trees.map(tree => tree.id), ids);
});

test("a log adds three times as much burn time as a branch", () => {
  const game = new Simulation(world);
  Object.assign(game.inventory, { branch: 4, stone: 2, fiber: 1, log: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  game.step(8, { x: 0, z: 0 }, false, 0);
  const fire = game.structures[0];
  const initial = game.remainingFuel(fire);
  assert.equal(game.refuelNearby("branch").ok, true);
  const withBranch = game.remainingFuel(fire);
  assert.equal(game.refuelNearby("log").ok, true);
  assert.ok(Math.abs(withBranch - initial - 22) < 1e-8);
  assert.ok(Math.abs(game.remainingFuel(fire) - withBranch - 66) < 1e-8);
  assert.equal(game.inventory.log, 0);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/simulation.ts";
import { cameraAngle, distanceSquared, spawn, WinterWorld } from "../src/world.ts";

function fixture({ tree, resource }) {
  const trees = tree ? [tree] : [];
  const resources = resource ? [resource] : [];
  const nearby = (objects, point, radius) => objects.filter(object => distanceSquared(point, object) <= radius ** 2);
  return {
    get: () => ({ key: "test", origin: spawn, trees, resources }),
    treesNear: (point, radius) => nearby(trees, point, radius),
    resourcesNear: (point, radius) => nearby(resources, point, radius),
  };
}

test("the woods near the start contain four distinct tree species", () => {
  const world = new WinterWorld();
  const species = new Set(world.treesNear(spawn, 18).map(tree => tree.type));
  assert.deepEqual(species, new Set(["spruce", "pine", "birch", "aspen"]));
});

test("wood objects grant distinct resources and are consumed once", () => {
  const cases = [
    { kind: "branch", branches: 1, logs: 0, food: 79 },
    { kind: "brushwood", branches: 2, logs: 0, food: 79 },
    { kind: "deadwood", branches: 0, logs: 1, food: 79 },
    { kind: "willow", branches: 2, logs: 0, food: 79 },
  ];
  for (const { kind, branches, logs, food } of cases) {
    const resource = { id: kind, kind, x: 0.4, z: 0 };
    const world = fixture({ resource });
    const game = new Simulation(world, 0);
    assert.equal(game.interact().ok, true, kind);
    assert.deepEqual([game.inventory.branch, game.inventory.log, game.vitals.food], [branches, logs, food], kind);
    assert.equal(game.interact().ok, false, kind);
    assert.equal(Simulation.fromSnapshot(game.snapshot(), world).isAvailable(resource), false, kind);
  }
});

test("two felled tree species yield different proportions of fuel", () => {
  for (const [type, logs, branches] of [["aspen", 1, 2], ["spruce", 2, 3], ["birch", 2, 1]]) {
    const tree = { id: type, type, x: 1.3, z: 0, size: 1, angle: cameraAngle };
    const world = fixture({ tree });
    const game = Simulation.fromSnapshot({ ...new Simulation(world, 0).snapshot(), treeCuts: [[tree.id, 1]] }, world);
    assert.equal(game.interact().ok, true, type);
    for (let second = 0; second < 300; second++) game.step(1, { x: 0, z: 0 });
    assert.deepEqual([game.treeStage(tree), game.inventory.log, game.inventory.branch], [2, logs, branches], type);
  }
});

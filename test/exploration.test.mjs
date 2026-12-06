import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeSave, makeSave } from "../src/save.ts";
import { Simulation } from "../src/simulation.ts";
import { cameraAngle } from "../src/world.ts";

function walkWest(game) {
  for (let tick = 0; tick < 900 && game.player.x > -20; tick++) game.step(1 / 30, { x: -1, z: 0 });
}

test("the minimap reveals a corridor along the player's route across tile boundaries", () => {
  const game = new Simulation();
  assert.equal(game.exploration.has(0, 0), true);
  assert.equal(game.exploration.has(-16, 0), false);
  assert.equal(game.exploration.has(0, 15), false);
  const initialRevision = game.exploration.revision;

  walkWest(game);
  assert.ok(game.player.x < -18);
  assert.ok(game.exploration.revision > initialRevision);
  assert.equal(game.exploration.has(game.player.x, game.player.z), true);
  assert.equal(game.exploration.has(0, 0), true);
  assert.equal(game.exploration.has(-16, 0), true);
  assert.equal(game.exploration.has(-16, -15), false);
});

test("saved exploration survives reloading and does not appear in a new game", () => {
  const game = new Simulation();
  walkWest(game);
  const save = makeSave(game.snapshot(), cameraAngle);
  const decoded = decodeSave(JSON.stringify(save));
  assert.deepEqual(decoded.save?.state.explored, save.state.explored);

  const loaded = Simulation.fromSnapshot(decoded.save.state);
  assert.equal(loaded.exploration.has(-16, 0), true);
  assert.equal(loaded.exploration.has(-16, 15), false);
  assert.equal(new Simulation().exploration.has(-16, 0), false);
});

test("an older save only reveals the surroundings of the restored position", () => {
  const game = new Simulation();
  walkWest(game);
  const save = makeSave(game.snapshot(), cameraAngle);
  delete save.state.explored;

  const { save: decoded } = decodeSave(JSON.stringify(save));
  assert.deepEqual(decoded?.state.explored, []);
  const loaded = Simulation.fromSnapshot(decoded.state);
  assert.equal(loaded.exploration.has(loaded.player.x, loaded.player.z), true);
  assert.equal(loaded.exploration.has(0, 0), false);
});

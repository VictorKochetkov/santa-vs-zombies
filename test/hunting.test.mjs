import { test } from "node:test";
import assert from "node:assert/strict";
import { freshTrackMinutes, trapOutcome, trapWaitMinutes, visibleHareTrails } from "../src/hunting.ts";
import { makeSave, decodeSave } from "../src/save.ts";
import { Simulation } from "../src/simulation.ts";
import { cameraAngle } from "../src/world.ts";

const starterTrail = { x: -2.8, z: 17 };
const still = { x: 0, z: 0 };
const huntingSeed = 0;

function nearTrail(elapsed) {
  const game = new Simulation(undefined, huntingSeed);
  Object.assign(game.player, starterTrail);
  Object.assign(game.inventory, { branch: 4, fiber: 2 });
  game.elapsed = elapsed;
  return game;
}

function reload(game) {
  const { save, error } = decodeSave(JSON.stringify(makeSave(game.snapshot(), cameraAngle)));
  assert.equal(error, undefined);
  return Simulation.fromSnapshot(save.state);
}

test("fresh trail permits one trap and an aging trail loses freshness", () => {
  const game = nearTrail(0);
  assert.match(game.interact().message, /Свежие заячьи следы/);
  assert.equal(game.craft("hareTrap", cameraAngle).ok, true);
  assert.match(game.craft("hareTrap", cameraAngle).message, /уже есть/);
  assert.equal(game.inventory.branch, 2);
  assert.equal(game.inventory.fiber, 1);

  const old = nearTrail(freshTrackMinutes);
  assert.match(old.interact().message, /Старые заячьи следы/);
  assert.equal(old.craft("hareTrap", cameraAngle).ok, false);
  assert.equal(old.inventory.branch, 4);
  assert.equal(visibleHareTrails(starterTrail, 1, 150, huntingSeed).length, 0);
});

test("a missed crossing leaves an empty trap that can be reset", () => {
  const game = nearTrail(0);
  assert.equal(game.craft("hareTrap", cameraAngle).ok, true);
  assert.match(game.interact().message, /До полной проверки/);
  game.elapsed = trapWaitMinutes;
  assert.match(reload(game).interact().message, /Ловушка пуста/);
  assert.match(game.interact().message, /поставил её снова/);
  assert.equal(game.structures[0].trapSetAt, game.elapsed);
  assert.equal(game.inventory.rawHare, 0);
});

test("a crossing is rare and depends on the run seed", () => {
  const outcomes = seed => Array.from({ length: 400 }, (_, i) =>
    trapOutcome(starterTrail, i * trapWaitMinutes + 1, (i + 1) * trapWaitMinutes + 1, seed));
  const outcomesFirst = outcomes(huntingSeed);
  const caught = outcomesFirst.filter(outcome => outcome === "caught").length;
  assert.ok(caught > 50 && caught < 110);
  assert.notDeepEqual(outcomesFirst, outcomes(123));
  assert.deepEqual(outcomesFirst, outcomes(huntingSeed));
});

test("returning to a trap after reload pays out a single catch and keeps its cooldown", () => {
  let game = nearTrail(35);
  assert.equal(game.craft("hareTrap", cameraAngle).ok, true);
  const trap = game.structures[0];
  Object.assign(game.player, { x: 110, z: -30 });
  game.elapsed += trapWaitMinutes;
  game = reload(game);
  Object.assign(game.player, trap);
  assert.match(game.interact().message, /В ловушке заяц/);
  assert.equal(game.inventory.rawHare, 1);
  game = reload(game);
  assert.equal(game.interact().ok, false);
  assert.equal(game.inventory.rawHare, 1);
  game.elapsed = game.structures[0].trapSetAt;
  assert.match(game.interact().message, /снова поставил/);
  assert.equal(game.inventory.rawHare, 1);
});

test("raw meat must finish cooking at a lit fire before it satisfies hunger", () => {
  let game = new Simulation(undefined, huntingSeed);
  game.inventory.rawHare = 1;
  game.inventory.ration = 0;
  assert.equal(game.eatMeal().ok, false);
  assert.equal(game.cookHare().ok, false);
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  game.step(8, { x: 0, z: 0 }, false, 0);
  assert.equal(game.cookHare().ok, true);
  assert.equal(game.hydrateFromSnow().ok, false);
  game.step(7 * 60, still);
  game = reload(game);
  assert.equal(game.inventory.rawHare, 1);
  assert.equal(game.inventory.cookedHare, 0);
  game.step(6 * 60, still);
  assert.equal(game.inventory.rawHare, 0);
  assert.equal(game.inventory.cookedHare, 2);
  const food = game.vitals.food;
  assert.equal(game.eatMeal().ok, true);
  assert.equal(game.inventory.cookedHare, 1);
  assert.equal(game.vitals.food, food + 18);
  game.step(5, still);
  assert.equal(game.inventory.cookedHare, 1);
});

test("leaving the fire interrupts cooking without spending the raw meat", () => {
  const game = new Simulation(undefined, huntingSeed);
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1, rawHare: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  game.step(8, { x: 0, z: 0 }, false, 0);
  assert.equal(game.cookHare().ok, true);
  Object.assign(game.player, { x: 5, z: 0 });
  game.step(3, still);
  assert.equal(game.cookTime, 0);
  assert.equal(game.inventory.rawHare, 1);
  assert.equal(game.inventory.cookedHare, 0);
});

test("cooking needs enough remaining burn time even in the wind", () => {
  const game = new Simulation(undefined, huntingSeed);
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1, rawHare: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  game.step(8, { x: 0, z: 0 }, false, 0);
  game.structures[0].fueledUntil = game.elapsed + 11;
  assert.match(game.cookHare().message, /не хватит/);
  assert.equal(game.cookTime, 0);
  assert.equal(game.inventory.rawHare, 1);
});

test("legacy saves load with an empty food inventory and no pending cook", () => {
  const payload = makeSave(new Simulation().snapshot(), cameraAngle);
  delete payload.state.cook;
  delete payload.state.huntingSeed;
  delete payload.state.inventory.rawHare;
  delete payload.state.inventory.cookedHare;
  const { save, error } = decodeSave(JSON.stringify(payload));
  assert.equal(error, undefined);
  assert.equal(save.state.cook, null);
  assert.equal(save.state.huntingSeed, 0);
  assert.equal(save.state.inventory.rawHare, 0);
  assert.equal(save.state.inventory.cookedHare, 0);
});

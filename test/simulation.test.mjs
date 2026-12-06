import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulation, walkSpeed } from "../src/simulation.ts";
import { decodeSave, makeSave } from "../src/save.ts";
import { fireDeadline, fuelUsed, getWeather, newVitals, updateVitals } from "../src/survival.ts";
import { cameraAngle, chunkAt, chunkSize, distanceSquared, forward, heightAt, makeChunk, right, spawn, terrainVertexHeight, WinterWorld } from "../src/world.ts";

const still = { x: 0, z: 0 };
const startingInventory = new Simulation(fixture()).snapshot().inventory;

function fixture(trees = [], resources = []) {
  const within = (objects, point, radius) => objects.filter(object => distanceSquared(object, point) <= radius ** 2);
  return {
    get() { return { key: "test", origin: spawn, trees, resources }; },
    treesNear: (point, radius) => within(trees, point, radius),
    resourcesNear: (point, radius) => within(resources, point, radius),
  };
}

function finishIgnition(game) {
  game.step(8, still, false, 0);
  assert.equal(game.ignitionSecondsLeft, 0);
}

test("a woodland camp gains wind cover and insulated bedding in separate saved stages", () => {
  const world = fixture();
  const game = new Simulation(world, 17);
  Object.assign(game.inventory, { pole: 3, branch: 4, fiber: 2 });
  assert.equal(game.craft("leanTo", 0).ok, true);
  const camp = game.structures[0];
  assert.equal(camp.stage, -1);
  assert.equal(game.workingCamp, camp);
  game.step(480, still);
  assert.equal(camp.stage, 0);
  Object.assign(game.player, { x: camp.x, z: camp.z });
  const sleepSample = state => {
    const copy = Simulation.fromSnapshot(state, world);
    Object.assign(copy.vitals, newVitals());
    copy.elapsed = 800;
    assert.equal(copy.toggleSleep().ok, true);
    copy.step(1, still, false, 10);
    return copy.vitals;
  };
  const frame = sleepSample(game.snapshot());
  const before = { ...game.inventory };
  assert.equal(game.interact().ok, false);
  assert.deepEqual(game.inventory, before);
  game.inventory.bough = 4;
  assert.equal(game.interact().ok, true);
  assert.equal(game.inventory.bough, 1);
  assert.equal(game.inventory.branch, 0);
  game.step(720, still);
  const saved = makeSave(game.snapshot(), 0);
  const decoded = decodeSave(JSON.stringify(saved));
  const restored = Simulation.fromSnapshot(decoded.save.state, world);
  assert.match(restored.interaction().label, /Настелить лежанку.*4 мин/);
  const roof = sleepSample(restored.snapshot());
  assert.ok(roof.bodyTemperature > frame.bodyTemperature);
  assert.equal(restored.interact().ok, true);
  assert.equal(restored.inventory.bough, 0);
  assert.equal(restored.inventory.fiber, 0);
  restored.step(240, still);
  assert.equal(restored.structures[0].stage, 2);
  assert.notEqual(restored.interaction()?.type, "upgrade");
  const bed = sleepSample(restored.snapshot());
  assert.ok(bed.bodyTemperature > roof.bodyTemperature);
  assert.ok(bed.fatigue < roof.fatigue);
  saved.state.structures[0].stage = 3;
  assert.ok(decodeSave(JSON.stringify(saved)).error);
});

test("each paid stage keeps its materials and partial work on pause and reload", () => {
  const world = fixture();
  let game = new Simulation(world, 17);
  Object.assign(game.inventory, { pole: 3, branch: 4, fiber: 2, bough: 4 });
  assert.equal(game.craft("leanTo", 0).ok, true);
  for (const [index, duration] of [480, 720, 240].entries()) {
    if (index) assert.equal(game.interact().ok, true);
    const paidInventory = { ...game.inventory };
    const start = { ...game.vitals };
    game.step(duration / 4, still);
    const site = game.structures[0];
    assert.equal(site.stage, index - 1);
    assert.equal(site.workDone, 0.25);
    assert.ok(game.vitals.fatigue > start.fatigue);
    assert.ok(game.vitals.food < start.food && game.vitals.water < start.water);
    assert.match(game.interaction().label, /25%/);
    if (index === 0) game.step(0.1, { x: 1, z: 0 });
    if (index === 1) assert.equal(game.interact().ok, true);
    if (index < 2) {
      assert.equal(game.workingCamp, undefined);
      game.step(1, still);
      assert.equal(site.workDone, 0.25);
    }
    const saved = decodeSave(JSON.stringify(makeSave(game.snapshot(), 0))).save;
    game = Simulation.fromSnapshot(saved.state, world);
    assert.equal(game.workingCamp, undefined);
    game.step(10, still);
    assert.equal(game.structures[0].workDone, 0.25);
    assert.equal(game.interact().ok, true);
    assert.deepEqual(game.inventory, paidInventory);
    game.step(duration * 0.75, still);
    assert.equal(game.structures[0].stage, index);
    assert.equal(game.structures[0].workDone, undefined);
  }
});

test("exhaustion pauses a construction site and sleeping never advances it", () => {
  const game = new Simulation(fixture(), 17);
  Object.assign(game.inventory, { pole: 3, branch: 2 });
  game.vitals.fatigue = 100;
  assert.equal(game.craft("leanTo", 0).ok, false);
  assert.equal(game.structures.length, 0);
  assert.equal(game.inventory.pole, 3);
  game.vitals.fatigue = 99;
  assert.equal(game.craft("leanTo", 0).ok, true);
  game.step(120, still);
  game.step(1, still);
  assert.equal(game.workingCamp, undefined);
  const progress = game.structures[0].workDone;
  assert.ok(progress > 0 && progress < 0.25);
  assert.equal(game.interact().ok, false);
  assert.equal(game.toggleSleep().ok, true);
  game.step(1, still, false, 5);
  assert.equal(game.structures[0].workDone, progress);
  assert.equal(game.toggleSleep().ok, true);
  assert.equal(game.interact().ok, true);
  assert.equal(game.inventory.pole, 0);
  assert.equal(game.toggleSleep().ok, true);
  assert.equal(game.workingCamp, undefined);
});

function advance(game, seconds, direction = still, running = false) {
  for (let t = 0; t < Math.round(seconds * 30); t++) game.step(1 / 30, direction, running, 1 / 30);
}

test("winter forage stays consumed instead of regrowing during the run", () => {
  const twig = { ...spawn, id: "twig", kind: "branch" };
  const game = new Simulation(fixture([], [twig]));
  assert.equal(game.interact().ok, true);
  assert.equal(game.inventory.branch, 1);
  assert.equal(game.interact().ok, false);
  assert.equal(game.isAvailable(twig), false);
  advance(game, 181);
  assert.equal(game.isAvailable(twig), false);
});

test("eating snow trades body heat for water and takes time between portions", () => {
  const game = new Simulation(fixture());
  assert.equal(game.snowActionLabel, "Съесть снег");
  assert.equal(game.hydrateFromSnow().ok, true);
  assert.equal(game.vitals.water, 80);
  assert.equal(game.vitals.bodyTemperature, 36.82);
  assert.equal(game.hydrateFromSnow().ok, false);
  assert.equal(game.vitals.water, 80);
});

test("melting snow takes time on the fire and fills a drinkable bottle", () => {
  const game = new Simulation(fixture());
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  const fire = game.structures[0];
  assert.equal(game.snowActionLabel, "Растопить снег");
  assert.equal(game.hydrateFromSnow().ok, true);
  assert.equal(game.snowActionLabel, "Снег тает");
  assert.equal(game.bottleMl, 200);
  assert.equal(game.meltingFireId, fire.id);
  advance(game, 8.8);
  assert.equal(game.bottleMl, 200);
  advance(game, 0.3);
  assert.equal(game.bottleMl, 600);
  assert.equal(game.takeNotification(), "Талая вода во фляге");
  assert.ok(Math.abs(game.remainingFuel(fire) - (55 - fuelUsed(0, game.elapsed, fire.windExposure))) < 1e-8);
  const water = game.vitals.water;
  assert.equal(game.drinkWater().ok, true);
  assert.equal(game.bottleMl, 400);
  assert.equal(game.vitals.water, water + 12);
});

test("walking away cancels melting without filling the bottle", () => {
  const game = new Simulation(fixture());
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  assert.equal(game.hydrateFromSnow().ok, true);
  advance(game, 2, right);
  assert.equal(game.meltTime, 0);
  assert.equal(game.bottleMl, 200);
  assert.match(game.takeNotification(), /прервано/);
});

test("crafting pays the recipe once, then fuel can be added, exhausted and relit", () => {
  const game = new Simulation(fixture());
  assert.equal(game.craft("campfire", cameraAngle).ok, false);
  assert.equal(game.structures.length, 0);
  Object.assign(game.inventory, { branch: 5, stone: 2, fiber: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  const fire = game.structures[0];
  assert.deepEqual(game.inventory, { ...startingInventory, branch: 2 });
  assert.ok(Math.abs(game.remainingFuel(fire) - 55) < 1e-8);
  assert.equal(game.interact().ok, true);
  assert.ok(Math.abs(game.remainingFuel(fire) - 77) < 1e-8);
  advance(game, fire.fueledUntil - game.elapsed + 1);
  assert.equal(game.remainingFuel(fire), 0);
  assert.equal(game.interaction().label, "Разжечь от углей");
  assert.equal(game.interact().ok, true);
  assert.ok(Math.abs(game.remainingFuel(fire) - 22) < 1e-8);
  assert.equal(game.inventory.branch, 0);
});

test("failed placement never spends the inventory", () => {
  const trees = Array.from({ length: 8 }, (_, i) => {
    const angle = cameraAngle + i * Math.PI / 4;
    return { x: Math.sin(angle) * 2.45, z: Math.cos(angle) * 2.45, size: 1, angle, type: "pine" };
  });
  const game = new Simulation(fixture(trees));
  Object.assign(game.inventory, { branch: 4, stone: 2, fiber: 3 });
  assert.equal(game.craft("shelter", cameraAngle).ok, false);
  assert.deepEqual(game.inventory, { ...startingInventory, branch: 4, stone: 2, fiber: 3 });
  assert.equal(game.structures.length, 0);
});

test("dry grass fits a nearly full fire and only spends one portion", () => {
  const game = new Simulation(fixture());
  Object.assign(game.inventory, { branch: 4, stone: 2, fiber: 3 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  const fire = game.structures[0];
  fire.fueledUntil = fireDeadline(game.elapsed, 141, fire.windExposure);
  assert.equal(game.interact().ok, false);
  assert.equal(game.refuelNearby("fiber").ok, true);
  assert.ok(Math.abs(game.remainingFuel(fire) - 147) < 1e-8);
  assert.deepEqual(game.inventory, { ...startingInventory, branch: 1, fiber: 1 });
  assert.equal(game.refuelNearby("fiber").ok, false);
  assert.equal(game.inventory.fiber, 1);
});

test("one portion of dry grass relights embers without a firesteel", () => {
  const game = new Simulation(fixture());
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 2 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  const fire = game.structures[0];
  advance(game, fire.fueledUntil - game.elapsed + 1);
  game.inventory.firesteel = 0;
  game.player.x += 8;
  assert.equal(game.refuelNearby("fiber").ok, false);
  assert.equal(game.inventory.fiber, 1);
  game.player.x -= 8;
  assert.equal(game.refuelNearby("fiber").ok, true);
  assert.ok(Math.abs(game.remainingFuel(fire) - 6) < 1e-8);
  assert.equal(game.inventory.fiber, 0);
  assert.equal(game.refuelNearby("fiber").ok, false);
});

test("the first ignition requires the reusable starter firesteel", () => {
  const game = new Simulation(fixture());
  assert.equal(game.inventory.firesteel, 1);
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1, firesteel: 0 });
  const before = { ...game.inventory };
  assert.match(game.craft("campfire", cameraAngle).message, /огниво/);
  assert.deepEqual(game.inventory, before);
  assert.equal(game.structures.length, 0);

  game.inventory.firesteel = 1;
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  assert.ok(game.ignitionSecondsLeft > 4);
  assert.equal(game.fireState(game.structures[0]).phase, "cold");
  assert.equal(game.hydrateFromSnow().message, "Снег утолил часть жажды и отнял тепло");
  finishIgnition(game);
  assert.equal(game.fireState(game.structures[0]).phase, "flame");
  assert.equal(game.inventory.fiber, 0);
  assert.equal(game.inventory.firesteel, 1);
});

test("the same strong wind can spoil ignition in the open but not in the lee of a hill", () => {
  function startFire(across) {
    const game = new Simulation(fixture(), 1);
    game.elapsed = 176;
    game.weather = getWeather(game.elapsed);
    game.player.x = across * right.x - 1.88 * forward.x;
    game.player.z = across * right.z - 1.88 * forward.z;
    Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
    assert.equal(game.craft("campfire", cameraAngle).ok, true);
    return game;
  }
  const open = startFire(0);
  const leeward = startFire(-10);
  assert.ok(leeward.ignitionSecondsLeft < open.ignitionSecondsLeft);
  finishIgnition(open);
  finishIgnition(leeward);
  assert.match(open.takeNotification(), /Ветер сорвал/);
  assert.equal(open.structures[0].preparedFuel, 55);
  assert.equal(open.inventory.fiber, 0);
  assert.equal(open.fireState(open.structures[0]).phase, "cold");
  assert.equal(leeward.fireState(leeward.structures[0]).phase, "flame");
  assert.ok(Math.abs(leeward.remainingFuel(leeward.structures[0]) - 55) < 1e-8);

  const fire = open.structures[0];
  Object.assign(open.inventory, { branch: 4, fiber: 4 });
  Object.assign(open.player, { x: fire.x + 1.05 * forward.x, z: fire.z + 1.05 * forward.z });
  assert.equal(open.craft("shelter", cameraAngle).ok, true);
  assert.equal(open.refuelNearby("branch").ok, true);
  assert.equal(open.inventory.branch, 0);
  assert.equal(open.inventory.fiber, 0);
  finishIgnition(open);
  assert.equal(open.fireState(fire).phase, "flame");
  assert.ok(Math.abs(open.remainingFuel(fire) - 55) < 1e-8);
});

test("the campfire preview compares ignition risk and places the fire exactly where shown", () => {
  const game = new Simulation(fixture(), 1);
  game.elapsed = 176;
  game.weather = getWeather(game.elapsed);
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
  const open = game.campfireSite(cameraAngle);
  assert.ok(open && open.risk > 0.5);
  game.player.x -= 10 * right.x;
  game.player.z -= 10 * right.z;
  const sheltered = game.campfireSite(cameraAngle);
  assert.ok(sheltered && sheltered.exposure < open.exposure);
  assert.equal(sheltered.risk, 0);
  assert.equal(game.structures.length, 0);
  assert.equal(game.inventory.fiber, 1);
  assert.equal(game.craft("campfire", cameraAngle, open.point).ok, false);
  assert.equal(game.structures.length, 0);
  assert.equal(game.inventory.fiber, 1);
  assert.equal(game.craft("campfire", cameraAngle + Math.PI, sheltered.point).ok, true);
  const fire = game.structures[0];
  assert.deepEqual({ x: fire.x, z: fire.z }, sheltered.point);
  assert.equal(fire.windExposure, sheltered.exposure);
});

test("walking out of reach interrupts ignition and leaves the wood in place", () => {
  const game = new Simulation(fixture());
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 2 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  assert.equal(game.refuelNearby("fiber").ok, false);
  assert.equal(game.inventory.fiber, 1);
  game.player.x += 5;
  game.step(1, still);
  assert.equal(game.ignitionFireId, undefined);
  assert.equal(game.structures[0].preparedFuel, 55);
  assert.match(game.takeNotification(), /прерван/);
});

test("a cold fire requires both a firesteel and an extra portion of kindling", () => {
  const game = new Simulation(fixture(), 17);
  Object.assign(game.inventory, { branch: 4, stone: 2, fiber: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  const fire = game.structures[0];
  advance(game, 68);
  assert.equal(game.fireState(fire).phase, "cold");
  assert.equal(game.interact().ok, false);
  assert.equal(game.inventory.branch, 1);
  game.inventory.fiber = 1;
  assert.equal(game.refuelNearby("fiber").ok, false);
  assert.equal(game.inventory.fiber, 1);
  game.inventory.firesteel = 0;
  assert.match(game.interact().message, /огниво/);
  assert.equal(game.inventory.branch, 1);
  assert.equal(game.inventory.fiber, 1);
  game.inventory.firesteel = 1;
  assert.equal(game.interact().ok, true);
  finishIgnition(game);
  assert.deepEqual(game.inventory, startingInventory);
  assert.ok(Math.abs(game.remainingFuel(fire) - 22) < 1e-8);

  advance(game, 35);
  game.inventory.fiber = 2;
  assert.equal(game.refuelNearby("fiber").ok, true);
  finishIgnition(game);
  assert.equal(game.inventory.fiber, 0);
  assert.ok(Math.abs(game.remainingFuel(fire) - 6) < 1e-8);
});

test("fire strength fades into embers and is preserved on reload", () => {
  const game = new Simulation(fixture());
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  const fire = game.structures[0];
  assert.equal(game.fireState(fire).strength, 1);
  game.elapsed = fire.fueledUntil - 2;
  const weak = game.fireState(fire);
  assert.equal(weak.phase, "flame");
  assert.ok(weak.strength < 0.5);
  game.elapsed = fire.fueledUntil;
  const embers = game.fireState(fire);
  assert.equal(embers.phase, "embers");
  assert.equal(embers.remaining, 12);
  assert.ok(embers.strength > 0 && embers.strength < weak.strength);
  const loaded = Simulation.fromSnapshot(game.snapshot(), fixture());
  assert.deepEqual(loaded.fireState(loaded.structures[0]), embers);
  game.elapsed += 11;
  assert.ok(game.fireState(fire).strength < embers.strength);
  game.elapsed += 1;
  assert.deepEqual(game.fireState(fire), { phase: "cold", remaining: 0, strength: 0 });
});

test("weak flames and embers provide progressively less heat to the player", () => {
  function bodyTemperatureWithFuel(deadline) {
    const game = new Simulation(fixture());
    Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
    assert.equal(game.craft("campfire", cameraAngle).ok, true);
    finishIgnition(game);
    game.elapsed = 500;
    game.structures[0].fueledUntil = game.elapsed + deadline;
    advance(game, 5);
    return game.vitals.bodyTemperature;
  }
  const temperatures = [30, 8, -1, -12].map(bodyTemperatureWithFuel);
  assert.ok(temperatures.every((value, i) => i === 0 || value < temperatures[i - 1]));
});

test("the same fuel lasts longer downwind of a hill than in the open", () => {
  function fireAt(across) {
    const game = new Simulation(fixture());
    game.player.x = across * right.x - 1.88 * forward.x;
    game.player.z = across * right.z - 1.88 * forward.z;
    Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
    assert.equal(game.craft("campfire", cameraAngle).ok, true);
    finishIgnition(game);
    return { game, fire: game.structures[0] };
  }
  const open = fireAt(0);
  const sheltered = fireAt(-10);
  assert.ok(open.game.burnRate(open.fire) > sheltered.game.burnRate(sheltered.fire));
  assert.ok(sheltered.fire.fueledUntil - open.fire.fueledUntil > 10);
  advance(open.game, 15);
  advance(sheltered.game, 15);
  assert.ok(sheltered.game.remainingFuel(sheltered.fire) > open.game.remainingFuel(open.fire));
});

test("a new upwind shelter slows an existing fire without adding fuel", () => {
  function addShelter(direction) {
    const game = new Simulation(fixture());
    Object.assign(game.inventory, { branch: 7, stone: 2, fiber: 4 });
    assert.equal(game.craft("campfire", cameraAngle).ok, true);
    finishIgnition(game);
    advance(game, 5);
    const fire = game.structures[0];
    const before = { fuel: game.remainingFuel(fire), deadline: fire.fueledUntil, rate: game.burnRate(fire) };
    game.player.x = fire.x + direction * 1.05 * forward.x;
    game.player.z = fire.z + direction * 1.05 * forward.z;
    assert.equal(game.craft("shelter", direction === 1 ? cameraAngle : cameraAngle + Math.PI).ok, true);
    return { game, fire, before };
  }
  const leeward = addShelter(1);
  assert.ok(leeward.fire.fueledUntil > leeward.before.deadline);
  assert.ok(leeward.game.burnRate(leeward.fire) < leeward.before.rate);
  assert.ok(Math.abs(leeward.game.remainingFuel(leeward.fire) - leeward.before.fuel) < 1e-8);
  const windward = addShelter(-1);
  assert.equal(windward.fire.fueledUntil, windward.before.deadline);
});

test("melt requires forecast burn time and older saves keep their fuel stock", () => {
  const game = new Simulation(fixture());
  Object.assign(game.inventory, { branch: 3, stone: 2, fiber: 1 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  const fire = game.structures[0];
  fire.fueledUntil = fireDeadline(game.elapsed, 10, fire.windExposure);
  assert.ok(game.remainingFuel(fire) > 9);
  assert.equal(game.hydrateFromSnow().ok, false);

  const snapshot = game.snapshot();
  delete snapshot.structures[0].windExposure;
  snapshot.structures[0].fueledUntil = snapshot.elapsed + 10;
  const restored = Simulation.fromSnapshot(snapshot, fixture());
  assert.ok(Math.abs(restored.remainingFuel(restored.structures[0]) - 10) < 1e-8);
  assert.ok(restored.structures[0].fueledUntil < snapshot.structures[0].fueledUntil);
});

test("winter clothing keeps the player out of the cold warning at -6 with wind", () => {
  const air = { ambient: -6, wind: 24, woodland: false, sheltered: false, warmth: 0, effort: 0, sleeping: false };
  const vitals = newVitals();
  for (let i = 0; i < 180; i++) updateVitals(vitals, air, 1);
  assert.ok(vitals.bodyTemperature > 36.1);
  assert.equal(vitals.health, 100);
});

test("sweat builds during prolonged effort, chills the player at rest, and dries by a fire", () => {
  const air = { ambient: -8, wind: 17, woodland: false, sheltered: false, warmth: 0, effort: 0, sleeping: false };
  const walker = newVitals();
  const runner = newVitals();
  for (let i = 0; i < 90; i++) {
    updateVitals(walker, { ...air, effort: 0.95 }, 1);
    updateVitals(runner, { ...air, effort: 2.4 }, 1);
  }
  assert.ok(walker.clothingWetness > 25);
  assert.ok(runner.clothingWetness > walker.clothingWetness);
  assert.ok(runner.clothingWetness <= 100);
  assert.ok(walker.bodyTemperature > 36.1);

  const dry = { ...walker, clothingWetness: 0 };
  const fire = { ...walker };
  for (let i = 0; i < 45; i++) {
    updateVitals(walker, air, 1);
    updateVitals(dry, air, 1);
    updateVitals(fire, { ...air, warmth: 22 }, 1);
  }
  assert.ok(walker.bodyTemperature < 36.1);
  assert.ok(dry.bodyTemperature > 36.1);
  assert.ok(walker.clothingWetness > 0);
  assert.equal(fire.clothingWetness, 0);
});

test("wind exposure, woodland, shelter and fire affect body heat", () => {
  const exposed = newVitals();
  const woodland = newVitals();
  const sheltered = newVitals();
  const fire = newVitals();
  const air = { ambient: -17, wind: 18, woodland: false, sheltered: false, warmth: 0, effort: 0, sleeping: false };
  for (let i = 0; i < 75; i++) {
    updateVitals(exposed, air, 1);
    updateVitals(woodland, { ...air, woodland: true }, 1);
    updateVitals(sheltered, { ...air, sheltered: true }, 1);
    updateVitals(fire, { ...air, warmth: 22 }, 1);
  }
  assert.ok(exposed.health < woodland.health);
  assert.ok(woodland.bodyTemperature < sheltered.bodyTemperature);
  assert.ok(fire.bodyTemperature > sheltered.bodyTemperature);
});

test("active play advances one in-game second per real second", () => {
  const game = new Simulation(fixture());
  game.step(1, still);
  assert.equal(game.elapsed, 1 / 60);
  assert.ok(Math.abs(game.vitals.water - (73 - 0.047 / 60)) < 1e-8);
  game.step(59, still);
  assert.equal(game.elapsed, 1);
  assert.ok(Math.abs(game.weather.hour - getWeather(0).hour - 1 / 60) < 1e-8);

  assert.equal(getWeather(60).hour - getWeather(0).hour, 1);
  assert.equal(getWeather(1440).day, 2);
  assert.ok(getWeather(600).ambient < getWeather(0).ambient);
});

test("the starting clearing stays passable across the first chunk boundary", () => {
  const game = new Simulation();
  const originalHeight = heightAt(game.player.x, game.player.z);
  advance(game, 28 / walkSpeed, forward);
  assert.ok(distanceSquared(game.player, spawn) > 21 ** 2);
  assert.notDeepEqual(chunkAt(game.player), chunkAt(spawn));
  assert.ok(Math.abs(heightAt(game.player.x, game.player.z) - originalHeight) > 0.7);
});

test("walking builds up to a slower pace and stops within a short step", () => {
  const game = new Simulation(fixture());
  const firstStep = game.step(1 / 30, forward);
  advance(game, 1, forward);
  const fullStep = game.step(1 / 30, forward);
  assert.ok(firstStep > 0 && firstStep < fullStep / 2);
  assert.ok(fullStep * 30 > walkSpeed * 0.72 && fullStep * 30 <= walkSpeed);
  const releasePoint = { ...game.player };
  advance(game, 0.3);
  const brakingDistance = Math.sqrt(distanceSquared(game.player, releasePoint));
  assert.ok(brakingDistance > 0 && brakingDistance < 0.3);
  assert.equal(game.step(1 / 30, still), 0);
});

test("the player covers less ground uphill", () => {
  const point = { x: 8 * forward.x + 4 * right.x, z: 8 * forward.z + 4 * right.z };
  const uphill = new Simulation(fixture());
  const downhill = new Simulation(fixture());
  Object.assign(uphill.player, point);
  Object.assign(downhill.player, point);
  advance(uphill, 0.8, right);
  advance(downhill, 0.8, { x: -right.x, z: -right.z });
  assert.ok(heightAt(uphill.player.x, uphill.player.z) > heightAt(point.x, point.z));
  assert.ok(distanceSquared(uphill.player, point) < distanceSquared(downhill.player, point));
});

test("running increases speed and fatigue only when the player moves", () => {
  const walking = new Simulation(fixture());
  const running = new Simulation(fixture());
  const stillHoldingShift = new Simulation(fixture());
  const resting = new Simulation(fixture());
  advance(walking, 2, forward);
  advance(running, 2, forward, true);
  advance(stillHoldingShift, 2, still, true);
  advance(resting, 2);

  assert.ok(distanceSquared(running.player, spawn) > distanceSquared(walking.player, spawn));
  assert.ok(running.vitals.fatigue > walking.vitals.fatigue);
  assert.deepEqual(stillHoldingShift.player, resting.player);
  assert.equal(stillHoldingShift.vitals.fatigue, resting.vitals.fatigue);
});

test("running in deeper snow and uphill costs more fatigue", () => {
  const deepSnow = new Simulation(fixture());
  const exposedGround = new Simulation(fixture());
  Object.assign(deepSnow.player, { x: -11, z: 15 });
  Object.assign(exposedGround.player, { x: 13, z: -13 });
  advance(deepSnow, 0.8, { x: 1, z: 0 }, true);
  advance(exposedGround, 0.8, { x: 1, z: 0 }, true);
  assert.ok(deepSnow.vitals.fatigue > exposedGround.vitals.fatigue);

  const onSlope = { x: 8 * forward.x + 4 * right.x, z: 8 * forward.z + 4 * right.z };
  const uphill = new Simulation(fixture());
  const downhill = new Simulation(fixture());
  Object.assign(uphill.player, onSlope);
  Object.assign(downhill.player, onSlope);
  advance(uphill, 0.8, right, true);
  advance(downhill, 0.8, { x: -right.x, z: -right.z }, true);
  assert.ok(uphill.vitals.fatigue > downhill.vitals.fatigue);
});

test("terrain has visible elevation differences and stays continuous at chunk borders", () => {
  const inView = Array.from({ length: 25 }, (_, index) => {
    const across = (index % 5 - 2) * 6;
    const ahead = Math.floor(index / 5) * 4;
    return heightAt(across * right.x + ahead * forward.x, across * right.z + ahead * forward.z);
  });
  assert.ok(Math.max(...inView) - Math.min(...inView) > 5);
  const border = chunkSize / 2;
  for (const x of [-border - chunkSize, -border, border, border + chunkSize]) {
    assert.ok(Math.abs(heightAt(x - 0.0001, -3.4) - heightAt(x + 0.0001, -3.4)) < 0.001);
  }
});

test("ground height between mesh vertices follows the rendered triangle", () => {
  const west = -8;
  const north = 6;
  const a = terrainVertexHeight(west, north);
  const b = terrainVertexHeight(west + 1, north);
  const d = terrainVertexHeight(west + 1, north + 1);
  assert.equal(heightAt(west + 0.75, north + 0.25), 0.25 * a + 0.5 * b + 0.25 * d);
});

test("trunk collision blocks its centre while leaving space to walk around it", () => {
  const tree = { x: 2 * forward.x, z: 2 * forward.z, type: "pine", angle: 0, size: 1.0 };
  const game = new Simulation(fixture([tree]));
  advance(game, 2, forward);
  const trunkDistance = distanceSquared(game.player, tree);
  assert.ok(trunkDistance >= 0.33 ** 2 && trunkDistance < 0.45 ** 2);
  advance(game, 0.65, right);
  advance(game, 1.3, forward);
  const pastTrunk = (game.player.x - tree.x) * forward.x + (game.player.z - tree.z) * forward.z;
  assert.ok(pastTrunk > 1);
});

test("sleep in shelter restores fatigue over hours and still uses water and fuel", () => {
  const game = new Simulation(fixture());
  Object.assign(game.inventory, { branch: 7, stone: 2, fiber: 4 });
  assert.equal(game.craft("campfire", cameraAngle).ok, true);
  finishIgnition(game);
  assert.equal(game.craft("shelter", cameraAngle).ok, true);
  Object.assign(game.player, game.structures[1]);
  const start = { x: game.player.x, z: game.player.z };
  assert.equal(game.toggleSleep().ok, true);
  advance(game, 45, forward);
  assert.equal(game.player.x, start.x);
  assert.equal(game.player.z, start.z);
  assert.ok(game.vitals.fatigue < 16);
  assert.ok(game.vitals.water < 73);
  assert.ok(game.remainingFuel(game.structures[0]) < 11);
  advance(game, 66);
  assert.equal(game.sleeping, false);
  assert.equal(game.takeNotification(), "Ты выспался");
});

test("fatigue slows walking and unsafe cold wakes a sleeping player", () => {
  const tired = new Simulation(fixture());
  const rested = new Simulation(fixture());
  tired.vitals.fatigue = 95;
  advance(tired, 1, forward);
  advance(rested, 1, forward);
  assert.ok(distanceSquared(tired.player, spawn) < distanceSquared(rested.player, spawn) * 0.65);
  tired.elapsed = 435;
  tired.vitals.bodyTemperature = 36.1;
  assert.equal(tired.toggleSleep().ok, true);
  advance(tired, 15);
  assert.equal(tired.sleeping, false);
  assert.equal(tired.takeNotification(), "Слишком холодно для сна");
});

test("distant chunks are deterministic and picked resources stay picked after cache eviction", () => {
  const world = new WinterWorld();
  const distant = { x: 785, z: -421 };
  assert.deepEqual(makeChunk(distant), world.get(distant));
  assert.ok(world.get(distant).resources.length > 0);
  const game = new Simulation(world);
  const branch = game.interaction()?.target;
  assert.equal(branch.kind, "branch");
  assert.equal(game.interact().ok, true);
  for (let x = 1; x <= 80; x++) world.get({ x, z: 25 });
  const recreated = world.get(chunkAt(branch)).resources.find(resource => resource.id === branch.id);
  assert.deepEqual(recreated, branch);
  assert.equal(game.isAvailable(recreated), false);
  Object.assign(game.player, { x: 19164, z: -10078 });
  const before = { ...game.player };
  advance(game, 4, right);
  assert.ok(distanceSquared(game.player, before) > 25);
});

test("an unprotected winter night ends the run and stops the survival clock", () => {
  const game = new Simulation(fixture());
  advance(game, 800);
  assert.equal(game.alive, false);
  assert.equal(game.vitals.health, 0);
  assert.ok(game.vitals.bodyTemperature < 35.6);
  assert.ok(game.elapsed > 300 && game.elapsed < 800);
  const survived = game.elapsed;
  advance(game, 10, forward);
  assert.equal(game.elapsed, survived);
});

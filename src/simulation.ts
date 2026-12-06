import { campCover, canAfford, constructionStep, costLabel, meals, mealKinds, itemKinds, maxClimateRadius, maxStructureRadius, resourceDefinition, startingItemCount, structureDefinition, treeSpecies, type Cost, type Inventory, type ManualWork, type Item, type StructureKind } from "./catalog.ts";
import { exhaustion, fireBurnRate, fireDeadline, fuelUsed, getWeather, minSleepFatigue, newVitals, snow, unsafeSleep, updateVitals, type Vitals } from "./survival.ts";
import { Exploration, type ExploredTile } from "./exploration.ts";
import { chunkSeed, distanceSquared, groundExposure, heightAt, SpatialIndex, spawn, terrainWindExposure, windFrom, WinterWorld, type Point, type Resource, type Tree, type World } from "./world.ts";

import { freshTrackMinutes, rabbitMeal, territoryRestMinutes, trapOutcome, trapWaitMinutes, visibleHareTrails } from "./hunting.ts";

export type Structure = Point & { id: number; kind: StructureKind; stage?: number; workDone?: number; fueledUntil: number; windExposure?: number; preparedFuel?: number; trapSetAt?: number; trapNeedsReset?: true };
type IgnitionProgress = { secondsLeft: number; duration: number; gustLimit: number };
export type SimulationSnapshot = {
  elapsed: number;
  player: Point;
  explored: ExploredTile[];
  inventory: Inventory;
  huntingSeed: number;
  vitals: Vitals;
  bottleMl: number;
  sleeping: boolean;
  snowCooldownUntil: number;
  melt: { fireId: number; until: number } | null;
  cook: { fireId: number; until: number } | null;
  ignition: (IgnitionProgress & { fireId: number }) | null;
  structures: Structure[];
  depleted: [id: string, availableAt: number | null][];
  treeCuts: [id: string, work: number][];
};
export type Interaction =
  | { type: "resource"; target: Resource; label: string }
  | { type: "tree"; target: Tree; label: string }
  | { type: "fuel"; target: Structure; label: string }
  | { type: "trap"; target: Structure; label: string }
  | { type: "upgrade"; target: Structure; label: string }
  | { type: "track"; target: Point & { age: number }; label: string };
export type CommandResult = { ok: boolean; message?: string };
export type FireState = { phase: "flame" | "embers" | "cold"; remaining: number; strength: number };
export type CampfireSite = { point: Point; exposure: number; wind: number; risk: number };

const maxReach = 2.45;
const windbreakRange = 7;
const vulnerableIgnition = 0.6;
const minimumGustLimit = 20;
const gustLimitRange = 4;
const axeReach = 1.65;
const treeStages = [
  { seconds: 5 * 60, fatigue: 7.5, food: 2.5, water: 1.875 },
  { seconds: 4 * 60, fatigue: 4.5, food: 1.5, water: 1.125 },
] as const;
const emberStrength = 0.2;
const coldFire: FireState = { phase: "cold", remaining: 0, strength: 0 };
const fireInteraction = { flame: "Подложить ветку", embers: "Разжечь от углей", cold: "Разжечь огнивом" };
const placementAngles = [0, 1, -1, 2, -2, 3, -3, 4].map(step => step * Math.PI / 4);
export const walkSpeed = 1.67;
export const runSpeed = 3.7;
const acceleration = 7;
const braking = 12;

function workTimeLabel(seconds: number) {
  const left = Math.ceil(seconds);
  return left >= 60 ? `${Math.floor(left / 60)} мин ${left % 60} с` : `${left} с`;
}

export class Simulation {
  readonly player = { ...spawn };
  readonly exploration = new Exploration();
  readonly inventory = Object.fromEntries(itemKinds.map(item => [item, startingItemCount(item)])) as Inventory;
  readonly vitals = newVitals();
  readonly structures: Structure[] = [];
  readonly world: World;
  readonly huntingSeed: number;
  private readonly availableAt = new Map<string, number>();
  // Work from 0 to 1 fells the tree, and work from 1 to 2 processes the trunk.
  private readonly treeCuts = new Map<string, number>();
  private treeInWork?: Tree;
  private constructionSite?: Structure;
  private readonly buildings = new SpatialIndex<Structure>(8);
  private readonly velocity: Point = { x: 0, z: 0 };
  private asleep = false;
  private notification?: string;
  private snowfallMealUntil = 0;
  private melt?: { fire: Structure; until: number };
  private cook?: { fire: Structure; until: number };
  private ignition?: IgnitionProgress & { fire: Structure };
  bottleMl = 200;
  private nextCleanup = 0;
  elapsed = 0; // In-world minutes since the start of the run, including sleep.
  weather = getWeather(0);

  constructor(world: World = new WinterWorld(), huntingSeed = Math.floor(Math.random() * 2 ** 32)) {
    this.world = world;
    this.huntingSeed = huntingSeed;
    this.exploration.reveal(this.player);
  }

  snapshot(): SimulationSnapshot {
    return {
      elapsed: this.elapsed,
      player: { ...this.player },
      explored: this.exploration.snapshot(),
      inventory: { ...this.inventory },
      huntingSeed: this.huntingSeed,
      vitals: { ...this.vitals },
      bottleMl: this.bottleMl,
      sleeping: this.asleep,
      snowCooldownUntil: this.snowfallMealUntil,
      melt: this.melt ? { fireId: this.melt.fire.id, until: this.melt.until } : null,
      cook: this.cook ? { fireId: this.cook.fire.id, until: this.cook.until } : null,
      ignition: this.ignition ? {
        fireId: this.ignition.fire.id,
        secondsLeft: this.ignition.secondsLeft,
        duration: this.ignition.duration,
        gustLimit: this.ignition.gustLimit,
      } : null,
      structures: this.structures.map(structure => ({ ...structure })),
      depleted: [...this.availableAt].map(([id, available]) => [id, available === Infinity ? null : available]),
      treeCuts: [...this.treeCuts],
    };
  }

  static fromSnapshot(state: SimulationSnapshot, world?: World) {
    const game = new Simulation(world, state.huntingSeed);
    game.elapsed = state.elapsed;
    game.weather = getWeather(state.elapsed);
    Object.assign(game.player, state.player);
    game.exploration.restore(state.explored ?? []);
    game.exploration.reveal(game.player);
    Object.assign(game.inventory, state.inventory);
    Object.assign(game.vitals, state.vitals);
    game.bottleMl = state.bottleMl;
    game.asleep = state.sleeping;
    game.snowfallMealUntil = state.snowCooldownUntil;
    for (const [id, available] of state.depleted) game.availableAt.set(id, available ?? Infinity);
    for (const [id, cut] of state.treeCuts) game.treeCuts.set(id, cut);
    for (const structure of state.structures) {
      const restored = { ...structure };
      game.structures.push(restored);
      game.buildings.add(restored);
    }
    for (const fire of game.structures) {
      if (fire.windExposure === undefined && fire.fueledUntil > game.elapsed && structureDefinition(fire.kind).fuel) {
        game.setFuel(fire, fire.fueledUntil - game.elapsed, game.windExposureAt(fire));
      }
    }
    if (state.melt) {
      const fire = game.structures.find(structure => structure.id === state.melt?.fireId);
      if (fire) game.melt = { fire, until: state.melt.until };
    }
    if (state.cook) {
      const fire = game.structures[state.cook.fireId];
      if (fire) game.cook = { fire, until: state.cook.until };
    }
    if (state.ignition) {
      const { fireId, ...progress } = state.ignition;
      const fire = game.structures[fireId];
      if (fire?.preparedFuel) game.ignition = { fire, ...progress };
    }
    return game;
  }

  get sleeping() { return this.asleep; }

  takeNotification() {
    const message = this.notification;
    this.notification = undefined;
    return message;
  }

  toggleSleep(): CommandResult {
    if (!this.alive) return { ok: false };
    if (this.asleep) {
      this.asleep = false;
      return { ok: true, message: "Ты проснулся" };
    }
    if (this.melt) return { ok: false, message: "Подожди, пока снег растает" };
    if (this.cook) return { ok: false, message: "Подожди, пока мясо приготовится" };
    if (this.ignition) return { ok: false, message: "Сначала закончи розжиг" };
    if (this.vitals.fatigue < minSleepFatigue) return { ok: false, message: "Пока нет необходимости спать" };
    const danger = unsafeSleep(this.vitals);
    if (danger) return { ok: false, message: danger };
    this.stopWalking();
    this.treeInWork = undefined;
    this.constructionSite = undefined;
    this.asleep = true;
    return { ok: true };
  }

  get alive() { return this.vitals.health > 0; }

  isAvailable(resource: Resource) {
    return this.elapsed >= (this.availableAt.get(resource.id) ?? 0);
  }

  treeStage(tree: Tree) {
    return Math.floor(this.treeCuts.get(tree.id) ?? 0);
  }

  get workingTree() {
    return this.alive ? this.treeInWork : undefined;
  }

  get workingCamp() {
    return this.alive ? this.constructionSite : undefined;
  }

  private get workPace() {
    return 1 - 0.4 * exhaustion(this.vitals);
  }

  private treeWorkSeconds(tree: Tree, stage: number) {
    // At a given species and tool, the cut scales with trunk cross-section.
    const workload = tree.size ** 2 * treeSpecies[tree.type].cutTime;
    return treeStages[stage].seconds * workload / this.workPace;
  }

  private treeInteraction(tree: Tree): Interaction {
    const cut = this.treeCuts.get(tree.id) ?? 0;
    const stage = Math.floor(cut);
    const action = stage === 0 ? treeSpecies[tree.type].cutLabel : "Разделать ствол";
    const label = this.treeInWork ? "Прервать работу" : action;
    const percent = Math.floor((cut - stage) * 100);
    const left = Math.ceil((stage + 1 - cut) * this.treeWorkSeconds(tree, stage));
    return { type: "tree", target: tree, label: `${label}${cut > stage ? ` · ${percent}%` : ""} · ≈ ${workTimeLabel(left)}` };
  }

  private workBlock(tool?: Item) {
    if (tool && !this.inventory[tool]) return "Нужен топорик";
    if (this.vitals.fatigue >= 100 - 1e-9) return "Нужно отдохнуть";
    if (this.vitals.water <= 1e-9 || this.vitals.food <= 1e-9) return "Нужно попить или поесть";
  }

  private applyWork(requested: number, cost: ManualWork, scale = 1) {
    const { fatigue, food, water } = this.vitals;
    const work = Math.min(requested, (100 - fatigue) / (cost.fatigue * scale),
      food / (cost.food * scale), water / (cost.water * scale));
    this.vitals.fatigue = Math.min(100, fatigue + work * scale * cost.fatigue);
    this.vitals.food = Math.max(0, food - work * scale * cost.food);
    this.vitals.water = Math.max(0, water - work * scale * cost.water);
    return work;
  }

  private advanceTreeWork(seconds: number) {
    const tree = this.treeInWork;
    if (!tree) return 0;
    const block = this.workBlock("axe");
    if (block || distanceSquared(this.player, tree) >= axeReach ** 2) {
      this.treeInWork = undefined;
      this.notification = block ?? "Работа прервана";
      return 0;
    }

    const cut = this.treeCuts.get(tree.id) ?? 0;
    const stage = Math.floor(cut);
    const species = treeSpecies[tree.type];
    const size = Math.max(0.8, tree.size);
    const stageSeconds = this.treeWorkSeconds(tree, stage);
    const work = this.applyWork(Math.min(stage + 1 - cut, seconds / stageSeconds), treeStages[stage], size);
    const effort = 2.4 * work * stageSeconds / seconds;
    const next = cut + work;
    if (stage + 1 - next > 1e-9) {
      this.treeCuts.set(tree.id, next);
      return effort;
    }

    this.treeCuts.set(tree.id, stage + 1);
    this.treeInWork = undefined;
    if (stage === 0) {
      this.notification = "Дерево повалено. Теперь разделай ствол";
      return effort;
    }
    const logs = species.logs + (tree.size >= 1.15 ? 1 : 0);
    this.inventory.log += logs;
    this.inventory.branch += species.branches;
    this.inventory.pole += 2;
    if (species.conifer) this.inventory.bough += 3;
    this.notification = `Поленья +${logs} · ветки +${species.branches} · жерди +2${species.conifer ? " · лапник +3" : ""}`;
    return effort;
  }

  remainingFuel(structure: Structure) {
    return structure.fueledUntil > this.elapsed
      ? fuelUsed(this.elapsed, structure.fueledUntil, structure.windExposure ?? 0)
      : 0;
  }

  burnRate(fire: Structure) {
    return fireBurnRate(this.elapsed, fire.windExposure ?? 0);
  }

  private windExposureAt(fire: Point) {
    let exposure = terrainWindExposure(fire);
    for (const shelter of this.structuresNear(fire, windbreakRange)) {
      const definition = structureDefinition(shelter.kind);
      if (!campCover(shelter.kind, shelter.stage)) continue;
      const x = shelter.x - fire.x;
      const z = shelter.z - fire.z;
      const upwind = x * windFrom.x + z * windFrom.z;
      if (upwind <= 0 || upwind >= windbreakRange) continue;
      const lateral = Math.abs(x * windFrom.z - z * windFrom.x);
      const width = definition.radius + upwind * 0.25;
      if (lateral >= width) continue;
      const protection = (1 - (upwind / windbreakRange) ** 2) * (1 - (lateral / width) ** 2);
      exposure = Math.min(exposure, 1 - 0.86 * protection);
    }
    return exposure;
  }

  private setFuel(fire: Structure, amount: number, exposure: number) {
    fire.windExposure = exposure;
    fire.fueledUntil = fireDeadline(this.elapsed, amount, exposure);
  }

  fireState(fire: Structure): FireState {
    const fuel = structureDefinition(fire.kind).fuel;
    if (!fuel) return coldFire;
    const timeLeft = fire.fueledUntil - this.elapsed;
    if (timeLeft > 0) {
      const progress = Math.min(1, this.remainingFuel(fire) / fuel.fullFlameAt);
      return { phase: "flame", remaining: timeLeft, strength: emberStrength + (1 - emberStrength) * progress };
    }
    // Both phases follow from the fire's stored burn deadline, even when unloaded.
    const emberTime = fire.fueledUntil + fuel.emberDuration - this.elapsed;
    if (fire.fueledUntil > 0 && emberTime > 0) {
      return { phase: "embers", remaining: emberTime, strength: emberStrength * emberTime / fuel.emberDuration };
    }
    return coldFire;
  }

  closestFire(radius = 42, minimumFuel = 0) {
    let best: Structure | undefined;
    let distance = radius ** 2;
    for (const structure of this.structuresNear(this.player, radius)) {
      if (!structureDefinition(structure.kind).fuel || (minimumFuel > 0 && this.remainingFuel(structure) < minimumFuel)) continue;
      const candidate = distanceSquared(this.player, structure);
      if (candidate < distance) {
        best = structure;
        distance = candidate;
      }
    }
    return best;
  }

  nearbyFire() {
    if (this.alive && !this.asleep) return this.closestFire(maxReach);
  }

  refuelNearby(item: Item): CommandResult {
    const fire = this.nearbyFire();
    return fire ? this.addFuel(fire, item) : { ok: false };
  }

  get ignitionFireId() { return this.ignition?.fire.id; }

  get ignitionSecondsLeft() { return this.ignition?.secondsLeft ?? 0; }

  private ignitionConditions(point: Point) {
    const exposure = this.windExposureAt(point);
    const wind = this.weather.wind * exposure;
    return { exposure, wind, duration: 4 + wind * 0.15 };
  }

  campfireSite(facing: number): CampfireSite | undefined {
    const radius = structureDefinition("campfire").radius;
    const point = this.placementCandidates(facing, radius).find(candidate => this.canPlace(candidate, radius));
    if (!point) return;
    const { exposure, wind, duration } = this.ignitionConditions(point);
    const peak = Math.max(...[vulnerableIgnition, (1 + vulnerableIgnition) / 2, 1]
      .map(fraction => getWeather(this.elapsed + duration * fraction / 60).wind * exposure));
    const risk = Math.max(0, Math.min(1, (peak - minimumGustLimit) / gustLimitRange));
    return { point, exposure, wind, risk };
  }

  private beginIgnition(fire: Structure): CommandResult {
    const { exposure, duration } = this.ignitionConditions(fire);
    fire.windExposure = exposure;
    const roll = chunkSeed(fire.id, Math.floor(this.elapsed * 600), this.huntingSeed ^ 0x37a) / 2 ** 32;
    this.ignition = { fire, secondsLeft: duration, duration, gustLimit: minimumGustLimit + gustLimitRange * roll };
    return { ok: true, message: "Высекаешь искры огнивом" };
  }

  private advanceIgnition(seconds: number) {
    if (!this.ignition) return;
    const { fire, duration, gustLimit } = this.ignition;
    if (distanceSquared(this.player, fire) > maxReach ** 2) {
      this.notification = "Розжиг прерван. Дрова остались в костре";
    } else {
      this.ignition.secondsLeft -= seconds;
      if (this.ignition.secondsLeft > duration * (1 - vulnerableIgnition)) return;
      const exposure = this.windExposureAt(fire);
      if (this.weather.wind * exposure > gustLimit) {
        this.notification = "Ветер сорвал розжиг. Дрова на месте, нужна новая растопка";
      } else if (this.ignition.secondsLeft <= 0) {
        this.setFuel(fire, fire.preparedFuel!, exposure);
        delete fire.preparedFuel;
        this.notification = structureDefinition(fire.kind).builtMessage;
      } else return;
    }
    this.ignition = undefined;
  }

  private addFuel(fire: Structure, item?: Item): CommandResult {
    const fuel = structureDefinition(fire.kind).fuel;
    if (!fuel) return { ok: false };
    const source = item ?? fuel.defaultItem;
    const { phase } = this.fireState(fire);
    if (phase === "cold" && this.constructionSite) return { ok: false, message: "Для розжига прерви работу над навесом" };
    if (phase === "cold" && this.ignition) return { ok: false, message: "Розжиг уже идёт" };
    const prepared = phase === "cold" && fire.preparedFuel;
    const burnTime = prepared || fuel.burnTime[source];
    if (!burnTime) return { ok: false };
    const remaining = this.remainingFuel(fire);
    if (remaining - (fuel.capacity - burnTime) > 1e-8) return { ok: false, message: "Костёр уже почти полон" };
    if (!prepared && this.inventory[source] < 1) return { ok: false, message: "Не хватает топлива" };
    if (phase === "cold") {
      if (!this.inventory[fuel.igniter]) return { ok: false, message: "Для холодного костра нужно огниво" };
      const sameItem = !prepared && source === fuel.kindling;
      if (this.inventory[fuel.kindling] < (sameItem ? 2 : 1)) {
        return { ok: false, message: sameItem
          ? "Для холодного костра нужны две порции сухой травы"
          : "Для холодного костра нужна сухая трава на растопку" };
      }
      this.inventory[fuel.kindling]--;
      if (!prepared) this.inventory[source]--;
      fire.preparedFuel = burnTime;
      return this.beginIgnition(fire);
    }
    this.inventory[source]--;
    const previousEnd = Math.max(this.elapsed, fire.fueledUntil);
    this.setFuel(fire, remaining + burnTime, this.windExposureAt(fire));
    const gain = `+${Math.round(fire.fueledUntil - previousEnd)} мин горения`;
    return { ok: true, message: phase === "flame" ? gain : `Костёр разгорелся от углей · ${gain}` };
  }

  get meltingFireId() { return this.melt?.fire.id; }

  get meltTime() {
    return this.melt ? Math.max(0, this.melt.until - this.elapsed) : 0;
  }

  get snowActionLabel() {
    if (this.melt) return "Снег тает";
    return this.closestFire(maxReach, 0.001) ? "Растопить снег" : "Съесть снег";
  }

  hydrateFromSnow(): CommandResult {
    if (!this.alive || this.asleep || this.melt) return { ok: false };
    const fire = this.closestFire(maxReach, 0.001);
    if (fire) {
      if (this.cook) return { ok: false, message: "На костре уже готовится мясо" };
      if (this.bottleMl >= snow.bottleMl) return { ok: false, message: "Фляга полная" };
      if (fire.fueledUntil < this.elapsed + snow.meltMinutes) return { ok: false, message: "Подложи ветку, чтобы огонь продержался дольше" };
      this.melt = { fire, until: this.elapsed + snow.meltMinutes };
      return { ok: true, message: "Котелок на огне" };
    }
    if (this.elapsed < this.snowfallMealUntil) return { ok: false, message: "Дай снегу растаять во рту" };
    if (this.vitals.water >= 99.5) return { ok: false, message: "Жажда уже утолена" };
    this.snowfallMealUntil = this.elapsed + snow.eatMinutes;
    this.vitals.water = Math.min(100, this.vitals.water + snow.rawWater);
    this.vitals.bodyTemperature -= snow.rawCooling;
    return { ok: true, message: "Снег утолил часть жажды и отнял тепло" };
  }

  drinkWater(): CommandResult {
    if (!this.alive || this.asleep) return { ok: false };
    if (this.vitals.water >= 99.5) return { ok: false, message: "Жажда уже утолена" };
    if (!this.bottleMl) return { ok: false, message: "Фляга пуста" };
    const sip = Math.min(snow.sipMl, this.bottleMl);
    this.bottleMl -= sip;
    this.vitals.water = Math.min(100, this.vitals.water + snow.sipWater * sip / snow.sipMl);
    return { ok: true, message: "Ты выпил воду из фляги" };
  }

  private advanceMelt() {
    if (!this.melt) return;
    if (distanceSquared(this.player, this.melt.fire) > maxReach ** 2) {
      this.melt = undefined;
      this.notification = "Ты отошёл от костра. Таяние прервано";
    } else if (this.melt.fire.fueledUntil < this.melt.until && this.elapsed >= this.melt.fire.fueledUntil) {
      this.melt = undefined;
      this.notification = "Огонь погас. Снег не успел растаять";
    } else if (this.elapsed >= this.melt.until) {
      this.bottleMl = Math.min(snow.bottleMl, this.bottleMl + snow.batchMl);
      this.melt = undefined;
      this.notification = "Талая вода во фляге";
    }
  }

  get cookingFireId() { return this.cook?.fire.id; }

  get cookTime() { return this.cook ? Math.max(0, this.cook.until - this.elapsed) : 0; }

  cookHare(): CommandResult {
    if (!this.alive || this.asleep || this.cook || !this.inventory.rawHare) return { ok: false };
    if (this.melt) return { ok: false, message: "Сначала дождись, пока снег растает" };
    const fire = this.closestFire(maxReach, 0.001);
    if (!fire) return { ok: false, message: "Для готовки нужен горящий костёр" };
    if (fire.fueledUntil < this.elapsed + rabbitMeal.cookMinutes) return { ok: false, message: "Запаса огня на готовку не хватит. Подложи топливо" };
    this.cook = { fire, until: this.elapsed + rabbitMeal.cookMinutes };
    return { ok: true, message: "Зайчатина готовится на костре" };
  }

  private advanceCooking() {
    if (!this.cook) return;
    const { fire, until } = this.cook;
    if (distanceSquared(this.player, fire) > maxReach ** 2) {
      this.notification = "Ты отошёл от костра. Мясо осталось сырым";
    } else if (fire.fueledUntil < until && this.elapsed >= fire.fueledUntil) {
      this.notification = "Костёр погас. Мясо осталось сырым";
    } else if (this.elapsed >= until) {
      this.inventory.rawHare--;
      this.inventory.cookedHare += rabbitMeal.portions;
      this.notification = "Зайчатина готова. Получилось две порции";
    } else return;
    this.cook = undefined;
  }

  get availableMeal() {
    return mealKinds.find(item => this.inventory[item] > 0);
  }

  eatMeal(): CommandResult {
    const item = this.availableMeal;
    if (!this.alive || this.asleep || !item) return { ok: false };
    if (this.vitals.food >= 100) return { ok: false, message: "Ты уже сыт" };
    this.inventory[item]--;
    this.vitals.food = Math.min(100, this.vitals.food + meals[item].food);
    return { ok: true, message: meals[item].message };
  }

  private checkTrap(trap: Structure): CommandResult {
    const start = trap.trapSetAt!;
    if (trap.trapNeedsReset) {
      if (this.elapsed < start) return { ok: false, message: "После поимки дай участку отдохнуть. Ищи другой след" };
      delete trap.trapNeedsReset;
      trap.trapSetAt = this.elapsed;
      return { ok: true, message: "Ты снова поставил ловушку" };
    }
    switch (trapOutcome(trap, start, this.elapsed, this.huntingSeed)) {
      case "caught":
        this.inventory.rawHare++;
        trap.trapSetAt = this.elapsed + territoryRestMinutes;
        trap.trapNeedsReset = true;
        return { ok: true, message: "В ловушке заяц. Мясо нужно приготовить" };
      case "empty":
        trap.trapSetAt = this.elapsed;
        return { ok: true, message: "Ловушка пуста. Ты поставил её снова" };
      case "resting":
        return { ok: false, message: "После поимки дай участку отдохнуть. Ищи другой след" };
      case "waiting":
        return { ok: false, message: `Пока пусто. До полной проверки ${Math.ceil(start + trapWaitMinutes - this.elapsed)} мин` };
    }
  }

  structuresNear(point: Point, radius: number) {
    return this.buildings.nearby(point, radius);
  }

  private walkable(point: Point) {
    return this.world.treesNear(point, 1).every(tree =>
      this.treeStage(tree) > 0 || distanceSquared(point, tree) >= (0.15 + tree.size * 0.18) ** 2)
      && this.structuresNear(point, maxStructureRadius).every(structure => {
        const definition = structureDefinition(structure.kind);
        return definition.walkThrough || distanceSquared(point, structure) >= definition.radius ** 2;
      });
  }

  stopWalking() {
    this.velocity.x = 0;
    this.velocity.z = 0;
  }

  private updateWalkingVelocity(seconds: number, direction: Point, drift: number, running: boolean) {
    const inputLength = Math.hypot(direction.x, direction.z);
    let targetX = 0;
    let targetZ = 0;
    let uphill = 0;
    if (inputLength > 0) {
      const { x, z } = this.player;
      const gradeSample = 0.65;
      const lookAhead = gradeSample / inputLength;
      const grade = (heightAt(x + direction.x * lookAhead, z + direction.z * lookAhead) - heightAt(x, z)) / gradeSample;
      uphill = Math.max(0, grade);
      const slopePenalty = Math.min(0.34, Math.max(uphill * (running ? 0.6 : 0.45), (-grade - 0.22) * 0.35));
      const stressed = this.vitals.bodyTemperature < 35.5 || this.vitals.bodyTemperature > 39.2 || this.vitals.health < 25;
      const speed = (running ? runSpeed : walkSpeed) * (stressed ? 0.72 : 1) * (1 - 0.36 * exhaustion(this.vitals))
        * (1 - drift * (running ? 0.24 : 0.15))
        * (1 - slopePenalty) / Math.max(1, inputLength);
      targetX = direction.x * speed;
      targetZ = direction.z * speed;
    }

    const dx = targetX - this.velocity.x;
    const dz = targetZ - this.velocity.z;
    const change = Math.hypot(dx, dz);
    if (change > 0) {
      const fraction = Math.min(1, (inputLength > 0 ? acceleration : braking) * seconds / change);
      this.velocity.x += dx * fraction;
      this.velocity.z += dz * fraction;
    }
    return uphill;
  }

  step(seconds: number, direction: Point, runRequested = false, worldMinutes = seconds / 60) {
    if (!this.alive || seconds <= 0) return 0;
    if ((this.treeInWork || this.constructionSite) && Math.hypot(direction.x, direction.z) > 0.12) {
      this.treeInWork = undefined;
      this.constructionSite = undefined;
      this.notification = "Работа прервана";
    }
    const before = { ...this.player };
    const drift = 1 - groundExposure(before.x, before.z);
    const canMove = !this.asleep && !this.treeInWork && !this.constructionSite;
    const running = runRequested && canMove && (direction.x !== 0 || direction.z !== 0);
    const uphill = canMove ? this.updateWalkingVelocity(seconds, direction, drift, running) : 0;
    const dx = this.velocity.x * seconds;
    const dz = this.velocity.z * seconds;
    if (dx) {
      if (this.walkable({ x: before.x + dx, z: before.z })) this.player.x += dx;
      else this.velocity.x = 0;
    }
    if (dz) {
      if (this.walkable({ x: this.player.x, z: before.z + dz })) this.player.z += dz;
      else this.velocity.z = 0;
    }
    const distance = Math.sqrt(distanceSquared(before, this.player));
    if (distance > 0) this.exploration.reveal(this.player);
    this.elapsed += worldMinutes;
    this.weather = getWeather(this.elapsed);
    this.advanceIgnition(seconds);
    this.advanceMelt();
    this.advanceCooking();
    const workEffort = Math.max(this.advanceTreeWork(seconds), this.advanceConstruction(seconds));
    if (this.elapsed >= this.nextCleanup) {
      this.nextCleanup = this.elapsed + 15;
      for (const [id, available] of this.availableAt) {
        if (available <= this.elapsed) this.availableAt.delete(id);
      }
    }
    let sheltered = false;
    let bedding = 0;
    let warmth = 0;
    for (const structure of this.structuresNear(this.player, maxClimateRadius)) {
      const definition = structureDefinition(structure.kind);
      const squared = distanceSquared(this.player, structure);
      const cover = campCover(structure.kind, structure.stage);
      if (cover && squared < cover.radius ** 2) {
        sheltered = true;
        bedding = Math.max(bedding, cover.bedding);
      }
      if (definition.warmth && squared < definition.warmth.radius ** 2) {
        const distanceFactor = 1 - squared / definition.warmth.radius ** 2;
        const { strength } = this.fireState(structure);
        warmth = Math.max(warmth, definition.warmth.degrees * distanceFactor * strength);
      }
    }
    const woodland = !sheltered && this.world.treesNear(this.player, 5).filter(tree => this.treeStage(tree) === 0).length >= 3;
    const runEffort = running ? 1.35 + 0.9 * drift + 1.45 * uphill : 0;
    const effortSpeed = running ? runSpeed * 0.55 : walkSpeed;
    const effort = Math.min(1, distance / (seconds * effortSpeed)) * (0.8 + 0.45 * drift + runEffort);
    updateVitals(this.vitals, { ambient: this.weather.ambient, wind: this.weather.wind,
      woodland, sheltered, bedding, warmth, effort, workEffort, sleeping: this.asleep }, worldMinutes);
    if (this.asleep) {
      const wake = unsafeSleep(this.vitals) ?? (this.vitals.fatigue === 0 ? "Ты выспался" : undefined);
      if (wake) {
        this.asleep = false;
        this.notification = wake;
      }
    }
    return distance;
  }

  interaction(): Interaction | undefined {
    if (!this.alive || this.asleep) return;
    if (this.treeInWork) return this.treeInteraction(this.treeInWork);
    if (this.constructionSite) return this.campInteraction(this.constructionSite);
    let best: Interaction | undefined;
    let distance = maxReach ** 2;
    for (const target of this.world.resourcesNear(this.player, maxReach)) {
      const candidate = distanceSquared(this.player, target);
      if (candidate < distance && this.isAvailable(target)) {
        best = { target, label: resourceDefinition(target.kind).label, type: "resource" };
        distance = candidate;
      }
    }
    for (const target of this.structuresNear(this.player, maxReach)) {
      const candidate = distanceSquared(this.player, target);
      if (candidate >= distance) continue;
      const construction = this.campInteraction(target);
      if (construction) {
        best = construction;
        distance = candidate;
      } else if (target.kind === "hareTrap") {
        best = { target, label: "Проверить ловушку", type: "trap" };
        distance = candidate;
      } else if (structureDefinition(target.kind).fuel) {
        const label = this.ignition?.fire === target ? "Розжиг идёт"
          : target.preparedFuel ? "Повторить розжиг" : fireInteraction[this.fireState(target).phase];
        best = { target, label, type: "fuel" };
        distance = candidate;
      }
    }
    for (const target of this.world.treesNear(this.player, axeReach)) {
      const candidate = distanceSquared(this.player, target);
      if (candidate < distance && candidate < axeReach ** 2 && this.treeStage(target) < treeStages.length) {
        best = this.treeInteraction(target);
        distance = candidate;
      }
    }
    const track = visibleHareTrails(this.player, maxReach, this.elapsed, this.huntingSeed)
      .find(candidate => distanceSquared(this.player, candidate) < distance);
    if (track && best?.type !== "trap") return { type: "track", target: track, label: "Осмотреть заячьи следы" };
    return best;
  }

  interact(): CommandResult {
    const interaction = this.interaction();
    if (!interaction) return { ok: false };
    if (interaction.type === "upgrade") return this.workOnCamp(interaction.target);
    if (interaction.type === "fuel") return this.addFuel(interaction.target);
    if (interaction.type === "trap") return this.checkTrap(interaction.target);
    if (interaction.type === "track") {
      return { ok: false, message: interaction.target.age <= freshTrackMinutes
        ? "Свежие заячьи следы. Здесь можно поставить ловушку через крафт"
        : "Старые заячьи следы. Поищи свежие у кромки леса" };
    }
    if (interaction.type === "tree") {
      if (this.treeInWork) {
        this.treeInWork = undefined;
        return { ok: true, message: "Работа прервана" };
      }
      const message = this.workBlock("axe");
      if (message) return { ok: false, message };
      this.stopWalking();
      this.treeInWork = interaction.target;
      return { ok: true };
    }

    const resource = interaction.target;
    const definition = resourceDefinition(resource.kind);
    this.inventory[definition.item] += definition.quantity ?? 1;
    this.availableAt.set(resource.id, this.elapsed + (definition.respawn ?? Infinity));
    return { ok: true };
  }

  craft(kind: StructureKind, facing: number, selectedSite?: Point): CommandResult {
    if (!this.alive || this.asleep) return { ok: false };
    const definition = structureDefinition(kind);
    if (this.constructionSite) return { ok: false, message: "Сначала прерви работу над навесом" };
    if (definition.work) {
      const block = this.constructionBlock();
      if (block) return { ok: false, message: block };
    }
    if (definition.fuel && this.ignition) return { ok: false, message: "Сначала закончи текущий розжиг" };
    if (definition.fuel && !this.inventory[definition.fuel.igniter]) {
      return { ok: false, message: "Для розжига нужно огниво" };
    }
    if (!canAfford(this.inventory, definition.cost)) return { ok: false, message: "Не хватает материалов" };
    let candidates = this.placementCandidates(facing, definition.radius, definition.work ? maxReach - 0.2 : undefined);
    if (kind === "campfire" && selectedSite) {
      candidates = distanceSquared(this.player, selectedSite) < maxReach ** 2 ? [selectedSite] : [];
    }
    if (kind === "hareTrap") {
      const trail = visibleHareTrails(this.player, maxReach, this.elapsed, this.huntingSeed).find(track => track.age <= freshTrackMinutes);
      if (!trail) return { ok: false, message: "Для ловушки нужны свежие заячьи следы рядом" };
      if (this.structuresNear(trail, 4).some(structure => structure.kind === "hareTrap" && distanceSquared(trail, structure) < 9)) {
        return { ok: false, message: "На этой тропе уже есть ловушка" };
      }
      candidates = [0, -0.8, 0.8].map(offset => ({ x: trail.x + Math.sin(trail.angle) * offset, z: trail.z + Math.cos(trail.angle) * offset }));
    }
    const point = candidates.find(candidate => this.canPlace(candidate, definition.radius));
    if (!point) return { ok: false, message: "Ищи свободное место для постройки" };
    this.spend(definition.cost);
    const structure: Structure = { ...point, id: this.structures.length, kind, fueledUntil: this.elapsed };
    if (definition.fuel) {
      structure.fueledUntil = 0;
      structure.preparedFuel = definition.fuel.initial;
    }
    if (kind === "hareTrap") structure.trapSetAt = this.elapsed;
    this.structures.push(structure);
    this.buildings.add(structure);
    if (definition.work) {
      structure.stage = -1;
      structure.workDone = 0;
      this.constructionSite = structure;
      this.stopWalking();
      return { ok: true, message: "Материалы сложены. Началась установка каркаса" };
    }
    if (definition.fuel) return this.beginIgnition(structure);
    if (definition.cover) this.refreshCampWind(structure);
    return { ok: true, message: definition.builtMessage };
  }

  private spend(cost: Cost) {
    for (const item of itemKinds) this.inventory[item] -= cost[item] ?? 0;
  }

  private constructionBlock() {
    if (this.treeInWork || this.ignition) return "Сначала закончи текущую работу";
    return this.workBlock();
  }

  private campInteraction(target: Structure): Interaction | undefined {
    const step = constructionStep(target.kind, target.stage);
    if (!step) return;
    const progress = target.workDone ?? 0;
    const time = workTimeLabel((1 - progress) * step.work.seconds / this.workPace);
    const action = this.constructionSite === target ? "Прервать работу" : step.action;
    return { type: "upgrade", target, label: `${action} · ${Math.floor(progress * 100)}% · ≈ ${time}` };
  }

  private workOnCamp(site: Structure): CommandResult {
    if (site === this.constructionSite) {
      this.constructionSite = undefined;
      return { ok: true, message: "Работа прервана. Материалы остались на месте" };
    }
    const step = constructionStep(site.kind, site.stage);
    if (!step) return { ok: false };
    const block = this.constructionBlock();
    if (block) return { ok: false, message: block };
    // A recorded fraction, including zero, means the stage materials are already on site.
    if (site.workDone === undefined) {
      if (!canAfford(this.inventory, step.cost)) return { ok: false, message: `Для работы нужны ${costLabel(step.cost)}` };
      this.spend(step.cost);
      site.workDone = 0;
    }
    this.stopWalking();
    this.constructionSite = site;
    return { ok: true, message: step.action };
  }

  private advanceConstruction(seconds: number) {
    const site = this.constructionSite;
    if (!site) return 0;
    const block = this.workBlock();
    if (block || distanceSquared(this.player, site) >= maxReach ** 2) {
      this.constructionSite = undefined;
      this.notification = block ?? "Работа прервана";
      return 0;
    }
    const stage = site.stage ?? 0;
    const step = constructionStep(site.kind, stage)!;
    const progress = site.workDone!;
    const stageSeconds = step.work.seconds / this.workPace;
    const work = this.applyWork(Math.min(1 - progress, seconds / stageSeconds), step.work);
    const effort = 1.7 * work * stageSeconds / seconds;
    site.workDone = progress + work;
    if (1 - site.workDone > 1e-9) return effort;
    delete site.workDone;
    site.stage = stage + 1;
    this.constructionSite = undefined;
    this.notification = step.message;
    if (campCover(site.kind, site.stage)) this.refreshCampWind(site);
    return effort;
  }

  private refreshCampWind(structure: Structure) {
    for (const fire of this.structuresNear(structure, windbreakRange)) {
      if (!structureDefinition(fire.kind).fuel || fire.fueledUntil <= this.elapsed) continue;
      const exposure = this.windExposureAt(fire);
      if (exposure < (fire.windExposure ?? 0)) this.setFuel(fire, this.remainingFuel(fire), exposure);
    }
  }

  private placementCandidates(facing: number, radius: number, distance = 1.3 + radius) {
    return placementAngles.map(offset => ({
      x: this.player.x + Math.sin(facing + offset) * distance,
      z: this.player.z + Math.cos(facing + offset) * distance,
    }));
  }

  private canPlace(point: Point, radius: number) {
    return this.world.treesNear(point, radius + 0.65).every(tree =>
      this.treeStage(tree) > 0 || distanceSquared(point, tree) > (radius + 0.65) ** 2)
      && this.world.resourcesNear(point, radius + 0.35).length === 0
      && this.structuresNear(point, radius + maxStructureRadius + 0.5).every(structure =>
        distanceSquared(point, structure) > (radius + structureDefinition(structure.kind).radius + 0.5) ** 2);
  }
}

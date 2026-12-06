import { constructionStep, itemKinds, startingItemCount, structureDefinition, structureKinds, type Inventory, type StructureKind } from "./catalog.ts";
import type { SimulationSnapshot, Structure } from "./simulation.ts";
import { newVitals } from "./survival.ts";
import { maxExploredMask, type ExploredTile } from "./exploration.ts";
import { worldGeneration } from "./world.ts";

const formatVersion = 1;
const slots = {
  active: "winter-survival-active",
  checkpoint: "winter-survival-checkpoint",
};

type Slot = keyof typeof slots;
type StorageAccess = Pick<Storage, "getItem" | "setItem">;
export type GameSave = {
  version: typeof formatVersion;
  worldGeneration: number;
  savedAt: number;
  facing: number;
  state: SimulationSnapshot;
};

export function makeSave(state: SimulationSnapshot, facing: number, savedAt = Date.now()): GameSave {
  return { version: formatVersion, worldGeneration, savedAt, facing, state };
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error();
  return value as Record<string, unknown>;
}

function number(value: unknown, min = -Infinity, max = Infinity) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error();
  return value;
}

function integer(value: unknown) {
  const count = number(value, 0, Number.MAX_SAFE_INTEGER);
  if (!Number.isInteger(count)) throw new Error();
  return count;
}

function point(value: unknown) {
  const { x, z } = object(value);
  return { x: number(x, -1e9, 1e9), z: number(z, -1e9, 1e9) };
}

function parseExploredTiles(value: unknown): ExploredTile[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error();
  return value.map(entry => {
    if (!Array.isArray(entry) || entry.length !== 3) throw new Error();
    const [x, z, rawMask] = entry;
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(z)) throw new Error();
    const mask = integer(rawMask);
    if (mask === 0 || mask > maxExploredMask) throw new Error();
    return [x, z, mask];
  });
}

function parseState(value: unknown): SimulationSnapshot {
  const state = object(value);
  const items = object(state.inventory);
  if (!Array.isArray(state.structures) || !Array.isArray(state.depleted) || typeof state.sleeping !== "boolean") throw new Error();
  const structures = state.structures.map((entry, index): Structure => {
    const { id, kind, stage, workDone, fueledUntil, trapSetAt, trapNeedsReset, windExposure, preparedFuel } = object(entry);
    if (id !== index || !structureKinds.includes(kind as StructureKind)) throw new Error();
    const definition = structureDefinition(kind as StructureKind);
    const builtStage = stage === -1 && definition.work ? -1 : stage === undefined ? undefined : integer(stage);
    if (builtStage !== undefined && builtStage > (definition.upgrades?.length ?? -1)) throw new Error();
    if (builtStage === -1 && workDone === undefined) throw new Error();
    const progress = workDone === undefined ? undefined : number(workDone, 0, 1);
    if (progress !== undefined && (progress >= 1 || !constructionStep(kind as StructureKind, builtStage))) throw new Error();
    const structure = { ...point(entry), id: index, kind: kind as StructureKind, fueledUntil: number(fueledUntil, 0),
      ...(builtStage !== undefined ? { stage: builtStage } : {}),
      ...(progress !== undefined ? { workDone: progress } : {}),
      ...(kind === "campfire" && windExposure !== undefined ? { windExposure: number(windExposure, 0, 1) } : {}),
      ...(kind === "campfire" && preparedFuel !== undefined ? { preparedFuel: number(preparedFuel, 1, 150) } : {}) };
    if (kind !== "hareTrap") return structure;
    if (trapNeedsReset !== undefined && trapNeedsReset !== true) throw new Error();
    return { ...structure, trapSetAt: number(trapSetAt, 0), ...(trapNeedsReset ? { trapNeedsReset } : {}) };
  });
  const depleted: SimulationSnapshot["depleted"] = state.depleted.map(entry => {
    if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || !entry[0]) throw new Error();
    return [entry[0], entry[1] === null ? null : number(entry[1], 0)];
  });
  const elapsed = number(state.elapsed, 0);
  const treeCuts: SimulationSnapshot["treeCuts"] = [];
  if (state.treeCuts !== undefined) {
    if (!Array.isArray(state.treeCuts)) throw new Error();
    const seen = new Set<string>();
    for (const entry of state.treeCuts) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || !entry[0] || seen.has(entry[0])) throw new Error();
      seen.add(entry[0]);
      treeCuts.push([entry[0], number(entry[1], 0, 2)]);
    }
  }
  let melt: SimulationSnapshot["melt"] = null;
  if (state.melt !== null) {
    const { fireId, until } = object(state.melt);
    melt = { fireId: integer(fireId), until: number(until, elapsed) };
    if (structures[melt.fireId]?.kind !== "campfire" || state.sleeping) throw new Error();
  }
  let cook: SimulationSnapshot["cook"] = null;
  if (state.cook !== undefined && state.cook !== null) {
    const { fireId, until } = object(state.cook);
    cook = { fireId: integer(fireId), until: number(until, elapsed) };
    if (structures[cook.fireId]?.kind !== "campfire" || state.sleeping || melt || integer(items.rawHare) === 0) throw new Error();
  }
  let ignition: SimulationSnapshot["ignition"] = null;
  if (state.ignition !== undefined && state.ignition !== null) {
    const { fireId, secondsLeft, duration, gustLimit } = object(state.ignition);
    const id = integer(fireId);
    const total = number(duration, 4, 8);
    const fire = structures[id];
    if (!fire?.preparedFuel || fire.fueledUntil > elapsed || state.sleeping) throw new Error();
    ignition = { fireId: id, duration: total, secondsLeft: number(secondsLeft, 0, total), gustLimit: number(gustLimit, 20, 24) };
  }
  const vitals = object(state.vitals);
  return {
    elapsed,
    player: point(state.player),
    explored: parseExploredTiles(state.explored),
    inventory: Object.fromEntries(itemKinds.map(item => [item, integer(Object.hasOwn(items, item) ? items[item] : startingItemCount(item))])) as Inventory,
    huntingSeed: state.huntingSeed === undefined ? 0 : integer(number(state.huntingSeed, 0, 2 ** 32 - 1)),
    vitals: {
      ...newVitals(),
      water: number(vitals.water, 0, 100),
      food: number(vitals.food, 0, 100),
      health: number(vitals.health, 0, 100),
      bodyTemperature: number(vitals.bodyTemperature),
      fatigue: number(vitals.fatigue, 0, 100),
      clothingWetness: vitals.clothingWetness === undefined ? 0 : number(vitals.clothingWetness, 0, 100),
    },
    bottleMl: number(state.bottleMl, 0),
    sleeping: state.sleeping,
    snowCooldownUntil: number(state.snowCooldownUntil, 0),
    melt,
    cook,
    ignition,
    structures,
    depleted,
    treeCuts,
  };
}

type Decoded = { save: GameSave; error?: never } | { save?: never; error: string };
type SlotContents = { raw: string | null; save?: GameSave; error?: string };
const invalidSave = "Не удалось прочитать сохранение. Проверь файл или выбери другую точку.";
const storageError = "Браузер не смог открыть или записать сохранение.";
export const saveConflict = "Прогресс изменился в другой вкладке. Перезагрузи игру или сохрани отдельную контрольную точку.";

export function decodeSave(raw: string): Decoded {
  try {
    const payload = object(JSON.parse(raw));
    if (payload.version !== formatVersion || payload.worldGeneration !== worldGeneration) {
      return { error: "Сохранение создано в несовместимой версии игры или мира." };
    }
    return {
      save: makeSave(parseState(payload.state), number(payload.facing), number(payload.savedAt, 0, 8.64e15)),
    };
  } catch {
    return { error: invalidSave };
  }
}

export function createSaveStore(storage: StorageAccess | null) {
  return {
    read(slot: Slot): SlotContents {
      try {
        if (!storage) throw new Error();
        const raw = storage.getItem(slots[slot]);
        return raw === null ? { raw } : { raw, ...decodeSave(raw) };
      } catch {
        return { raw: null, error: storageError };
      }
    },
    write(slot: Slot, save: GameSave, expected?: string | null) {
      try {
        if (!storage) throw new Error();
        const key = slots[slot];
        if (expected !== undefined && storage.getItem(key) !== expected) return { error: saveConflict };
        const raw = JSON.stringify(save);
        storage.setItem(key, raw);
        return { raw };
      } catch {
        return { error: storageError };
      }
    },
  };
}

export function openBrowserSaveStore() {
  let storage = null;
  try { storage = window.localStorage; } catch { /* The menu also supports file export. */ }
  return createSaveStore(storage);
}

import { costLabel, itemKinds, items, meals, structureDefinition, structureKinds, type StructureKind } from "./catalog";
import type { CampfireSite, Simulation, Structure } from "./simulation";
import type { CameraView } from "./camera-settings";
import { forestCover, groundExposure, windFrom, type Point } from "./world";
import { hypothermiaTemperature, snow } from "./survival";

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

function clock(hours: number) {
  const seconds = Math.floor(hours * 3600);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
}

function duration(gameTime: number, round = Math.floor) {
  const seconds = round(gameTime * 60);
  const minutes = Math.floor(seconds / 60);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const parts: string[] = [];
  if (days) parts.push(`${days} д`);
  if (hours) parts.push(`${hours} ч`);
  if (minutes) parts.push(`${minutes % 60} мин`);
  if (minutes < 60) parts.push(`${seconds % 60} с`);
  return parts.join(" ");
}

function record(minutes: number) {
  try {
    const key = "winter-survival-best-minutes";
    const saved = localStorage.getItem(key);
    const previous = saved === null ? Number(localStorage.getItem("winter-survival-best")) * 5 : Number(saved);
    const best = Math.max(Number.isFinite(previous) ? previous : 0, minutes);
    localStorage.setItem(key, String(best));
    return best;
  } catch {
    return minutes;
  }
}

export function createHud(game: Simulation, getCameraView: () => CameraView, commands: { restart: () => void; interact: () => void; cancelCampfire: () => void; fuelGrass: () => void; fuelLog: () => void; cookHare: () => void; eatMeal: () => void; toggleSleep: () => void; useSnow: () => void; drink: () => void; craft: (kind: StructureKind) => boolean }) {
  const interaction = element<HTMLButtonElement>("interact");
  const interactionLabel = interaction.querySelector("span")!;
  const fuelGrass = element<HTMLButtonElement>("fuel-grass");
  const fuelGrassLabel = fuelGrass.querySelector("span")!;
  const fuelLog = element<HTMLButtonElement>("fuel-log");
  const cookHare = element<HTMLButtonElement>("cook-hare");
  const cookHareLabel = cookHare.querySelector("span")!;
  const eatMeal = element<HTMLButtonElement>("eat-meal");
  const eatLabel = eatMeal.querySelector("span")!;
  const dialog = element<HTMLDialogElement>("craft-dialog");
  const craftError = element("craft-error");
  const gameOver = element<HTMLDialogElement>("game-over");
  const notice = element("notice");
  const weather = element("weather");
  const survived = element("survived");
  const sleep = element<HTMLButtonElement>("sleep");
  const sleepLabel = sleep.querySelector("span")!;
  const sleepBanner = element("sleep-banner");
  const craft = element<HTMLButtonElement>("craft");
  const drink = element<HTMLButtonElement>("drink");
  const snowAction = element<HTMLButtonElement>("snow-action");
  const snowLabel = snowAction.querySelector("span")!;
  const wind = element("wind");
  const clothingWetness = element("clothing-wetness");
  const bottle = element("bottle");
  const thermalState = element("thermal-state");
  const temperature = element("temperature");
  const location = element("location");
  const fireStatus = element("fire-status");
  const fireTime = element("fire-time");
  const fireWind = element("fire-wind");
  const campfirePlacement = element("campfire-placement");
  const campfireWind = element("campfire-wind");
  const campfireRisk = element("campfire-risk");
  const placeCampfire = element<HTMLButtonElement>("place-campfire");
  const objective = element("objective-detail");
  const vitals = element("vitals");
  const toggleVitals = element<HTMLButtonElement>("toggle-vitals");
  const drawMap = createMap(element<HTMLCanvasElement>("map"), game);
  const numberFormat = new Intl.NumberFormat("ru", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  let noticeTimeout = 0;

  const svgNamespace = "http://www.w3.org/2000/svg";
  const counters = itemKinds.map(kind => {
    const row = document.createElement("span");
    row.className = "inventory-item";
    const item = items[kind];
    const icon = document.createElementNS(svgNamespace, "svg");
    const symbol = document.createElementNS(svgNamespace, "use");
    symbol.setAttribute("href", `#icon-${item.icon}`);
    icon.append(symbol);
    icon.setAttribute("class", `icon resource-icon ${item.icon}`);
    icon.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "sr-only";
    name.textContent = item.name;
    row.title = item.name;
    const count = document.createElement("strong");
    row.append(icon, name, count);
    element("inventory").append(row);
    return { kind, row, count };
  });

  const recipes = structureKinds.map(kind => {
    const definition = structureDefinition(kind);
    const card = document.createElement("article");
    card.className = "recipe";
    const heading = document.createElement("h3");
    heading.textContent = definition.name;
    const hint = document.createElement("p");
    hint.textContent = definition.description;
    const requirements = document.createElement("div");
    requirements.className = "requirements";
    const costs = itemKinds.flatMap(item => {
      const requiredTool = item === definition.fuel?.igniter;
      const needed = requiredTool ? 1 : definition.cost[item];
      if (!needed) return [];
      const row = document.createElement("span");
      requirements.append(row);
      return [{ item, row, needed, requiredTool }];
    });
    const button = document.createElement("button");
    button.className = "recipe-build";
    button.type = "button";
    button.textContent = definition.work ? `${definition.action} · ≈ ${definition.work.seconds / 60} мин`
      : kind === "campfire" ? "Выбрать место" : definition.action;
    button.setAttribute("aria-label", kind === "campfire" ? "Выбрать место для костра"
      : kind === "hareTrap" ? "Поставить ловушку" : `Сделать ${definition.name.toLowerCase()}`);
    button.addEventListener("click", () => { if (commands.craft(kind)) dialog.close(); });
    card.append(heading, hint);
    for (const stage of definition.upgrades ?? []) {
      const step = document.createElement("p");
      step.textContent = `${stage.action} · ≈ ${stage.work.seconds / 60} мин · ${costLabel(stage.cost)}`;
      card.append(step);
    }
    card.append(requirements, button);
    element("recipes").append(card);
    return { button, costs };
  });

  const meters = (["water", "food", "health", "fatigue"] as const).map(key => ({
    key,
    progress: element<HTMLProgressElement>(key),
    label: element(`${key}-value`),
  }));

  function toggleCraft() {
    if (!game.alive || game.sleeping) return;
    if (!campfirePlacement.hidden) {
      commands.cancelCampfire();
      return;
    }
    if (dialog.open) dialog.close();
    else {
      craftError.hidden = true;
      refresh();
      dialog.showModal();
    }
  }

  craft.addEventListener("click", toggleCraft);
  toggleVitals.addEventListener("click", () => {
    const expanded = vitals.classList.toggle("show-labels");
    toggleVitals.setAttribute("aria-expanded", String(expanded));
  });
  sleep.addEventListener("click", commands.toggleSleep);
  drink.addEventListener("click", commands.drink);
  snowAction.addEventListener("click", commands.useSnow);
  element("close-craft").addEventListener("click", () => dialog.close());
  interaction.addEventListener("click", commands.interact);
  placeCampfire.addEventListener("click", commands.interact);
  element("cancel-campfire").addEventListener("click", commands.cancelCampfire);
  fuelGrass.addEventListener("click", commands.fuelGrass);
  fuelLog.addEventListener("click", commands.fuelLog);
  cookHare.addEventListener("click", commands.cookHare);
  eatMeal.addEventListener("click", commands.eatMeal);
  element("restart").addEventListener("click", commands.restart);
  gameOver.addEventListener("cancel", event => event.preventDefault());

  function updateMap() {
    const view = getCameraView();
    drawMap(view);
    const right = -(windFrom.x * view.right.x + windFrom.z * view.right.z);
    const up = -(windFrom.x * view.forward.x + windFrom.z * view.forward.z);
    const bearing = (Math.round(Math.atan2(right, up) / (Math.PI / 4)) + 8) % 8;
    const arrow = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"][bearing];
    wind.textContent = `${Math.round(game.weather.wind)} км/ч ${arrow}`;
  }

  function refresh(site?: CampfireSite | null) {
    const placing = site !== undefined;
    campfirePlacement.hidden = !placing;
    objective.hidden = placing;
    placeCampfire.disabled = !site;
    if (placing) {
      campfireWind.textContent = site ? `Защита ${Math.round((1 - site.exposure) * 100)}% · ветер ${numberFormat.format(site.wind)} км/ч`
        : "Нет свободного места";
      campfireRisk.textContent = site ? (site.risk > 0
        ? `Риск срыва ≈ ${Math.max(1, Math.round(site.risk * 100))}%` : "Сейчас риск срыва низкий") : "";
      campfireRisk.dataset.risk = String(Boolean(site?.risk));
    }
    const target = game.interaction();
    interaction.hidden = placing || !target;
    interaction.disabled = target?.type === "fuel" && target.target.id === game.ignitionFireId;
    if (target) interactionLabel.textContent = target.label;
    for (const { key, progress, label } of meters) {
      const value = Math.ceil(game.vitals[key]);
      progress.value = value;
      label.textContent = `${value}%`;
      progress.dataset.low = String(key === "fatigue" ? value > 74 : value < 24);
    }
    const body = game.vitals.bodyTemperature;
    const dampClothing = game.vitals.clothingWetness >= 25;
    clothingWetness.textContent = `${Math.round(game.vitals.clothingWetness)}%`;
    clothingWetness.dataset.damp = String(dampClothing);
    const heat = body >= 38.15 ? "hot" : body <= 36.1 ? "cold" : "normal";
    temperature.textContent = `${numberFormat.format(body)} °C`;
    thermalState.dataset.heat = heat;
    thermalState.textContent = { hot: "Перегрев", cold: "Холодно", normal: "В норме" }[heat];
    weather.textContent = `День ${game.weather.day} · ${clock(game.weather.hour)} · ${Math.round(game.weather.ambient)} °C`;

    survived.textContent = `Прожито ${duration(game.elapsed)}`;
    location.textContent = forestCover(game.player.x, game.player.z) >= 0.63 ? "Зимний лес" : "Снежная равнина";
    sleepLabel.textContent = game.sleeping ? "Проснуться" : "Спать";
    sleep.disabled = placing;
    sleepBanner.hidden = !game.sleeping;
    craft.disabled = game.sleeping;
    drink.disabled = game.sleeping || !game.bottleMl;
    snowAction.disabled = game.sleeping || game.meltTime > 0;
    snowLabel.textContent = game.meltTime > 0 ? `Тает · ${duration(game.meltTime, Math.ceil)}` : game.snowActionLabel;
    bottle.textContent = `${game.bottleMl} / ${snow.bottleMl} мл`;
    const nearbyFire = placing ? undefined : game.nearbyFire();
    const lighting = nearbyFire !== undefined && nearbyFire.id === game.ignitionFireId;
    cookHare.hidden = !nearbyFire || !game.inventory.rawHare;
    cookHare.disabled = game.cookTime > 0;
    cookHareLabel.textContent = game.cookTime > 0 ? `Готовится · ${duration(game.cookTime, Math.ceil)}` : "Приготовить мясо";
    const meal = game.availableMeal;
    eatMeal.hidden = !meal;
    if (meal) eatLabel.textContent = meals[meal].action;
    eatMeal.disabled = !game.alive || game.sleeping;
    fuelGrass.hidden = !nearbyFire;
    fuelGrass.disabled = lighting;
    fuelLog.hidden = !nearbyFire || Boolean(nearbyFire.preparedFuel) || !game.inventory.log;
    if (nearbyFire) {
      fuelGrassLabel.textContent = lighting ? "Розжиг идёт" : nearbyFire.preparedFuel ? "Повторить розжиг" : {
        flame: "Подложить траву",
        embers: "Разжечь травой от углей",
        cold: "Разжечь огнивом и травой",
      }[game.fireState(nearbyFire).phase];
    }
    const fire = placing ? undefined : nearbyFire ?? game.closestFire();
    fireStatus.hidden = !fire;
    fireWind.hidden = true;
    if (fire) {
      const { phase, remaining, strength } = game.fireState(fire);
      const time = duration(remaining, Math.ceil);
      fireTime.textContent = fire.id === game.ignitionFireId ? `Розжиг · ${Math.ceil(game.ignitionSecondsLeft)} с` : {
        flame: strength < 1 ? `Слабеет · ${time}` : time,
        embers: `Угли · ${time}`,
        cold: fire.preparedFuel ? "Дрова готовы" : "Остыл",
      }[phase];
      if (phase === "flame" || fire.id === game.ignitionFireId) {
        const cover = (fire.windExposure ?? 0) < 0.65 ? "Под защитой" : "На ветру";
        fireWind.textContent = phase === "flame" ? `${cover} · ×${numberFormat.format(game.burnRate(fire))}` : cover;
        fireWind.hidden = false;
      }
    }
    objective.textContent = body < 35.9
      ? "Согрейся у огня."
      : game.vitals.water < 35
        ? "Попей из фляги или растопи снег."
        : dampClothing ? "Подсуши одежду у костра."
          : game.vitals.fatigue > 72
            ? "Найди тёплое место для сна."
            : game.weather.daylight < 0.45
              ? "Поддерживай огонь и держись укрытия."
              : game.structures.length ? "Запасай топливо, еду и воду." : "Собери ветки, камни и сухую траву. Для розжига понадобится огниво.";
    if (game.vitals.food < 50 && body >= 35.9 && game.vitals.water >= 35 && !dampClothing && game.vitals.fatigue <= 72) {
      objective.textContent = meal ? meals[meal].action + "."
        : game.inventory.rawHare ? "Приготовь мясо у горящего костра."
          : "Ищи свежие заячьи следы у кромки леса.";
    }
    for (const { kind, row, count } of counters) {
      row.hidden = ["rawHare", "cookedHare", "bough", "pole"].includes(kind) && !game.inventory[kind];
      count.textContent = String(game.inventory[kind]);
    }
    for (const recipe of recipes) {
      recipe.button.disabled = recipe.costs.some(({ item, needed }) => game.inventory[item] < needed);
      for (const { item, row, needed, requiredTool } of recipe.costs) {
        const ready = game.inventory[item] >= needed;
        row.textContent = requiredTool ? `${items[item].name} · ${ready ? "многоразовое" : "нет в рюкзаке"}`
          : `${items[item].name} ${game.inventory[item]}/${needed}`;
        row.dataset.ready = String(ready);
      }
    }
    updateMap();

    if (!game.alive && !gameOver.open) {
      dialog.close();
      const reason = game.vitals.bodyTemperature <= hypothermiaTemperature ? "Переохлаждение"
        : game.vitals.water <= 0 ? "Обезвоживание" : game.vitals.food <= 0 ? "Голод" : "Истощение";
      element("game-over-detail").textContent = `${reason} · в живых ${duration(game.elapsed)}`;
      element("best-time").textContent = `Личный рекорд · ${duration(record(game.elapsed))}`;
      gameOver.showModal();
    }
  }

  return {
    toggleCraft,
    get crafting() { return dialog.open; },
    refresh,
    updateMap,
    announce(message: string, craftingError = false) {
      if (craftingError && dialog.open) {
        craftError.textContent = message;
        craftError.hidden = false;
        return;
      }
      notice.textContent = message;
      notice.hidden = false;
      window.clearTimeout(noticeTimeout);
      noticeTimeout = window.setTimeout(() => { notice.hidden = true; }, 2450);
    },
  };
}

function createMap(map: HTMLCanvasElement, game: Simulation) {
  const context = map.getContext("2d");
  if (!context) return () => {};
  const center = map.width / 2;
  const radius = 37;
  const scale = center / radius;
  let terrainX = Infinity;
  let terrainZ = Infinity;
  let terrainRevision = -1;
  let terrainAngle = NaN;
  const terrain = document.createElement("canvas");
  terrain.width = map.width;
  terrain.height = map.height;
  const layer = terrain.getContext("2d")!;
  const project = (point: Point, { right, forward }: CameraView) => {
    const x = point.x - game.player.x;
    const z = point.z - game.player.z;
    return [
      center + (x * right.x + z * right.z) * scale,
      center - (x * forward.x + z * forward.z) * scale,
    ] as const;
  };
  const paint = (x: number, y: number, radius: number, color: string) => {
    context!.beginPath();
    context!.arc(x, y, radius, 0, 2 * Math.PI);
    context!.fillStyle = color;
    context!.fill();
    context!.strokeStyle = "#304855";
    context!.lineWidth = 2;
    context!.stroke();
  };
  const fireColor = (fire: Structure) => ({ flame: "#ffc77a", embers: "#e58359", cold: "#b9a998" })[game.fireState(fire).phase];
  const dot = (point: Point, view: CameraView, size: number, color: string) => paint(...project(point, view), size, color);

  return (view: CameraView) => {
    if (terrainAngle !== view.angle || terrainRevision !== game.exploration.revision || Math.hypot(game.player.x - terrainX, game.player.z - terrainZ) > 0.75) {
      terrainX = game.player.x;
      terrainZ = game.player.z;
      terrainRevision = game.exploration.revision;
      terrainAngle = view.angle;
      layer.fillStyle = "#223541";
      layer.fillRect(0, 0, map.width, map.height);
      const cell = 8;
      for (let sy = 0; sy < map.height; sy += cell) {
        for (let sx = 0; sx < map.width; sx += cell) {
          const east = (sx + cell / 2 - center) / scale;
          const north = (center - sy - cell / 2) / scale;
          const x = game.player.x + east * view.right.x + north * view.forward.x;
          const z = game.player.z + east * view.right.z + north * view.forward.z;
          if (!game.exploration.has(x, z)) continue;
          const cover = forestCover(x, z);
          layer.fillStyle = cover > 0.81 ? "#677e7f" : cover > 0.43 ? "#80948f" : groundExposure(x, z) > 0.5 ? "#a6aa98" : "#a8bcc2";
          layer.fillRect(sx, sy, cell, cell);
        }
      }
    }
    context.drawImage(terrain, 0, 0);
    for (const structure of game.structuresNear(game.player, radius)) {
      if (!game.exploration.has(structure.x, structure.z)) continue;
      if (structure.kind === "hareTrap") dot(structure, view, 4, "#d5b9e2");
      else dot(structure, view, 5, structureDefinition(structure.kind).fuel ? fireColor(structure) : "#e1cfa1");
    }
    paint(center, center, 5.5, "#fff5db");
  };
}

export const items = {
  branch: { name: "Ветки", icon: "wood" },
  stone: { name: "Камни", icon: "stone" },
  fiber: { name: "Трава", icon: "fiber" },
  log: { name: "Поленья", icon: "log" },
  pole: { name: "Жерди", icon: "pole" },
  bough: { name: "Лапник", icon: "bough" },
  axe: { name: "Топорик", icon: "axe" },
  firesteel: { name: "Огниво", icon: "firesteel" },
  ration: { name: "Сухпаёк", icon: "ration" },
  rawHare: { name: "Сырое мясо", icon: "raw-meat" },
  cookedHare: { name: "Готовые порции", icon: "cooked-meat" },
} as const;

export type Item = keyof typeof items;
export type Inventory = Record<Item, number>;
export type Cost = Partial<Inventory>;

export const resources = {
  branch: { label: "Подобрать ветку", item: "branch" },
  brushwood: { label: "Собрать хворост", item: "branch", quantity: 2 },
  deadwood: { label: "Подобрать сухое полено", item: "log" },
  stone: { label: "Подобрать камень", item: "stone" },
  fiber: { label: "Собрать сухую траву", item: "fiber" },
  willow: { label: "Собрать веточки ивы", item: "branch", quantity: 2 },
} as const satisfies Record<string, ResourceDefinition>;

type ResourceDefinition = {
  label: string;
  respawn?: number;
  item: Item;
  quantity?: number;
};

export type ResourceKind = keyof typeof resources;

export const treeSpecies = {
  spruce: { cutLabel: "Срубить ель", conifer: true, cutTime: 0.9, logs: 2, branches: 3 },
  pine: { cutLabel: "Срубить сосну", conifer: true, cutTime: 1, logs: 2, branches: 2 },
  birch: { cutLabel: "Срубить берёзу", conifer: false, cutTime: 1.15, logs: 2, branches: 1 },
  aspen: { cutLabel: "Срубить осину", conifer: false, cutTime: 0.85, logs: 1, branches: 2 },
} as const;

export type TreeSpecies = keyof typeof treeSpecies;

export const structures = {
  campfire: {
    name: "Костёр",
    action: "Разжечь огнивом",
    description: "Искры от огнива поджигают сухую траву. В штиль полено горит 66 минут, ветка 22, трава 6.",
    cost: { branch: 3, stone: 2, fiber: 1 },
    radius: 0.58,
    warmth: { degrees: 25, radius: 6 },
    builtMessage: "Костёр разожжён огнивом",
    fuel: {
      initial: 55, capacity: 150, defaultItem: "branch", kindling: "fiber", igniter: "firesteel",
      burnTime: { branch: 22, fiber: 6, log: 66 }, fullFlameAt: 16, emberDuration: 12,
    },
  },
  shelter: {
    name: "Укрытие",
    action: "Построить",
    description: "Стенки прикрывают от ветра, сухая подстилка изолирует от снега.",
    cost: { branch: 4, fiber: 3 },
    radius: 1.15,
    cover: { radius: 2.45, bedding: 1 },
    walkThrough: true,
    builtMessage: "Укрытие готово",
  },
  leanTo: {
    name: "Лесной навес",
    action: "Поставить каркас",
    description: "Разделай поваленное дерево на жерди. С ели и сосны собери лапник при разделке. Поставь каркас, затем подойди, чтобы накрыть скат и настелить лежанку.",
    cost: { pole: 3, branch: 2 },
    work: { seconds: 8 * 60, fatigue: 7, food: 2.4, water: 1.8 },
    radius: 1.65,
    walkThrough: true,
    builtMessage: "Каркас стоит. Принеси лапник для крыши",
    upgrades: [
      { action: "Накрыть лапником", cost: { bough: 3, branch: 2 }, cover: { radius: 1.3, bedding: 0 },
        work: { seconds: 12 * 60, fatigue: 5, food: 1.8, water: 1.4 },
        message: "Крыша прикрывает от ветра. Для ночлега добавь сухую подстилку" },
      { action: "Настелить лежанку", cost: { bough: 1, fiber: 2 }, cover: { radius: 1.3, bedding: 1.6 },
        work: { seconds: 4 * 60, fatigue: 2, food: 0.7, water: 0.5 },
        message: "Лежанка готова. Под навесом можно лечь на сухую подстилку" },
    ],
  },
  hareTrap: {
    name: "Ловушка",
    action: "Поставить",
    description: "Ищи свежие заячьи следы у кромки леса. Поставь ловушку там и проверь через несколько часов.",
    cost: { branch: 2, fiber: 1 },
    radius: 0.38,
    walkThrough: true,
    builtMessage: "Ловушка поставлена. Вернись позже",
  },
} as const satisfies Record<string, StructureDefinition>;

type StructureDefinition = {
  name: string;
  description: string;
  action: string;
  cost: Cost;
  radius: number;
  builtMessage: string;
  work?: ManualWork;
  walkThrough?: boolean;
  warmth?: { degrees: number; radius: number };
  cover?: CampCover;
  upgrades?: readonly CampUpgrade[];
  fuel?: {
    initial: number;
    capacity: number;
    defaultItem: Item;
    kindling: Item;
    igniter: Item;
    burnTime: Partial<Record<Item, number>>;
    fullFlameAt: number;
    emberDuration: number;
  };
};

type CampCover = { radius: number; bedding: number };
export type ManualWork = { seconds: number; fatigue: number; food: number; water: number };
type CampUpgrade = { action: string; cost: Cost; cover: CampCover; message: string; work: ManualWork };

// Old shelters use stage 0 for a finished frame. The new worksite starts one step earlier.
export function constructionStep(kind: StructureKind, stage = 0) {
  const definition = structureDefinition(kind);
  if (stage === -1 && definition.work) {
    return { action: definition.action, cost: definition.cost, work: definition.work, message: definition.builtMessage };
  }
  return definition.upgrades?.[stage];
}

export function campCover(kind: StructureKind, stage = 0) {
  const definition = structureDefinition(kind);
  return definition.upgrades?.[stage - 1]?.cover ?? definition.cover;
}

export function costLabel(cost: Cost) {
  return itemKinds.filter(item => cost[item]).map(item => `${items[item].name.toLowerCase()} ×${cost[item]}`).join(", ");
}

export type StructureKind = keyof typeof structures;
const definitions = Object.values<StructureDefinition>(structures);
export const maxStructureRadius = Math.max(...definitions.map(definition => definition.radius));
export const maxClimateRadius = Math.max(...definitions.flatMap(definition => [
  definition.warmth?.radius ?? 0, definition.cover?.radius ?? 0, ...(definition.upgrades ?? []).map(stage => stage.cover.radius),
]));
export const itemKinds = Object.keys(items) as Item[];
export const structureKinds = Object.keys(structures) as StructureKind[];

const starterInventory: Partial<Inventory> = { axe: 1, firesteel: 1, ration: 6 };

export const meals = {
  cookedHare: { food: 18, action: "Съесть зайчатину", message: "Ты съел порцию зайчатины" },
  ration: { food: 20, action: "Съесть сухпаёк", message: "Ты съел порцию сухпайка" },
} as const satisfies Partial<Record<Item, { food: number; action: string; message: string }>>;
export const mealKinds = Object.keys(meals) as (keyof typeof meals)[];

export function startingItemCount(item: Item) {
  return starterInventory[item] ?? 0;
}

export function resourceDefinition(kind: ResourceKind): ResourceDefinition {
  return resources[kind];
}

export function structureDefinition(kind: StructureKind): StructureDefinition {
  return structures[kind];
}

export function canAfford(inventory: Inventory, cost: Cost) {
  return itemKinds.every(item => inventory[item] >= (cost[item] ?? 0));
}

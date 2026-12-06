const minutesPerDay = 1440;
export const sleepMinutesPerSecond = 24;
export const minSleepFatigue = 18;
export const hypothermiaTemperature = 35;
const startHour = 10.5;
const averageWind = 14;
const windWaves = [[7, 117, 0.5], [3, 23, 0]] as const;
const windFuelFactor = 0.035;
const winterClothingColdLimit = -10;

function windAt(time: number) {
  return averageWind + windWaves.reduce((wind, [amplitude, period, phase]) =>
    wind + amplitude * Math.sin(time / period + phase), 0);
}

export function fireBurnRate(time: number, exposure: number) {
  return 1 + windAt(time) * exposure * windFuelFactor;
}

export function fuelUsed(start: number, end: number, exposure: number) {
  const duration = end - start;
  if (exposure === 0) return duration;
  const wind = averageWind * duration + windWaves.reduce((total, [amplitude, period, phase]) =>
    total + amplitude * period * (Math.cos(start / period + phase) - Math.cos(end / period + phase)), 0);
  return duration + wind * exposure * windFuelFactor;
}

export function fireDeadline(start: number, fuel: number, exposure: number) {
  if (exposure === 0) return start + fuel;
  let low = start;
  let high = start + fuel;
  for (let i = 0; i < 38; i++) {
    const middle = (low + high) / 2;
    if (fuelUsed(start, middle, exposure) < fuel) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export const snow = {
  rawWater: 7,
  rawCooling: 0.18,
  eatMinutes: 1.5,
  meltMinutes: 9,
  batchMl: 400,
  bottleMl: 600,
  sipMl: 200,
  sipWater: 12,
};

export function getWeather(elapsed: number) {
  const hours = startHour + elapsed * 24 / minutesPerDay;
  const hour = hours % 24;
  const sun = Math.sin((hour - 7) * Math.PI / 10);
  const height = hour > 7 && hour < 17 ? sun : 0;
  const twilight = Math.max(0, 1 - Math.min(Math.abs(hour - 7), Math.abs(hour - 17)));
  const daylight = Math.max(twilight * 0.25, Math.min(1, height * 1.5));
  return {
    day: Math.floor(hours / 24) + 1,
    hour,
    daylight,
    ambient: -17 + height * 13 + twilight * 2.5,
    wind: windAt(elapsed),
  };
}

export function newVitals() {
  return { water: 73, food: 79, health: 100, bodyTemperature: 37, fatigue: 24, clothingWetness: 0 };
}

export type Vitals = ReturnType<typeof newVitals>;
type Conditions = {
  ambient: number;
  wind: number;
  woodland: boolean;
  sheltered: boolean;
  bedding?: number;
  warmth: number;
  effort: number;
  workEffort?: number;
  sleeping: boolean;
};
const percent = (value: number) => Math.max(0, Math.min(100, value));

export function updateVitals(vitals: Vitals, conditions: Conditions, minutes: number) {
  const { ambient, wind, woodland, sheltered, warmth, effort, sleeping } = conditions;
  const bedding = conditions.bedding ?? (sheltered ? 1 : 0);
  const exposure = sheltered ? 0.23 : woodland ? 0.6 : 1;
  const windLoss = 0.26 * wind * exposure;
  // Manual work already charges food, water and fatigue based on progress.
  const heatEffort = Math.max(effort, conditions.workEffort ?? 0);
  const activityHeat = heatEffort > 0 ? 3.8 + heatEffort * 1.7 : 0;
  const sweatingResponse = Math.max(0, Math.min(1, (vitals.bodyTemperature - 35.6) / 1.4));
  const sweatRate = Math.max(0, heatEffort - 0.5) * 1.15 * sweatingResponse;
  const dryingRate = 0.13 + (sheltered ? 0.12 : 0) + warmth * 0.11;
  const wetness = percent(vitals.clothingWetness + (sweatRate - dryingRate) * minutes);
  const wetClothingLoss = (vitals.clothingWetness + wetness) / 2 * (0.057 + 0.0025 * wind * exposure);
  vitals.clothingWetness = wetness;
  const energyLoss = Math.max(0, 25 - vitals.food) * 0.09;
  const feelsLike = ambient + warmth + activityHeat + (sheltered ? 6.5 : 0)
    - windLoss - wetClothingLoss - energyLoss - (sleeping ? 4 / (1 + 3 * bedding) : 0);
  const coldStress = Math.max(0, winterClothingColdLimit - feelsLike);
  const target = 37 + Math.max(0, feelsLike - 26) * 0.22 - coldStress * 0.35;
  const temperatureRate = warmth > 0 && target > vitals.bodyTemperature ? 0.039 : 0.024;
  vitals.bodyTemperature += (target - vitals.bodyTemperature) * (1 - Math.exp(-temperatureRate * minutes));
  const overheating = Math.max(0, vitals.bodyTemperature - 37.6);
  vitals.water = percent(vitals.water - (0.047 + 0.019 * overheating + effort * 0.025) * minutes);
  vitals.food = percent(vitals.food - ((sleeping ? 0.024 : 0.035) + effort * 0.023) * minutes);
  const fatigueRate = sleeping ? -(0.14 + 0.08 * bedding)
    : 0.049 + effort * 0.027 + Math.max(0, 36 - vitals.bodyTemperature) * 0.033;
  vitals.fatigue = percent(vitals.fatigue + fatigueRate * minutes);
  const danger = (vitals.water === 0 ? 0.16 : 0) + (vitals.food === 0 ? 0.022 : 0) + (vitals.fatigue === 100 ? 0.055 : 0)
    + Math.max(0, hypothermiaTemperature - vitals.bodyTemperature) * 0.57
    + Math.max(0, vitals.bodyTemperature - 39.25) * 0.7;
  const recovery = vitals.water > 30 && vitals.food > 30 && vitals.bodyTemperature > 36 && vitals.bodyTemperature < 38 ? 0.065 : 0;
  vitals.health = percent(vitals.health + (recovery - danger) * minutes);
}

export function exhaustion(vitals: Vitals) {
  return Math.max(0, (vitals.fatigue - 55) / 45);
}

export function unsafeSleep(vitals: Vitals) {
  if (vitals.bodyTemperature <= 35.6) return "Слишком холодно для сна";
  if (vitals.water < 9 || vitals.food < 9) return "Сначала нужно попить и поесть";
}

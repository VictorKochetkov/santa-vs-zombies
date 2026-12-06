import { parkFixtures, type ParkFixture } from "./park-layout.ts";
import { chunkAt, distanceSquared, type Point } from "./world.ts";

export type ParkAction = Point & {kind: "carousel" | "car"; started: number};
export const carouselDuration = 8;
export function isActive(action: ParkAction, seconds: number) {
  return seconds - action.started < (action.kind === "carousel" ? carouselDuration : 1);
}

export function nearbyParkObject(p: Point, fixtures = parkFixtures(chunkAt(p))) {
  let nearest: ParkFixture | undefined;
  let best = Infinity;
  for (const fixture of fixtures) {
    if (fixture.kind !== "car" && fixture.kind !== "carousel") continue;
    const d = distanceSquared(p,fixture);
    if (d < best && d <= (fixture.kind === "carousel" ? 3.25 : 2.85)**2) {
      nearest = fixture; best = d;
    }
  }
  return nearest;
}

export function activateParkObject(actions: ParkAction[], player: Point, seconds: number) {
  const item = nearbyParkObject(player);
  if (!item || (item.kind !== "carousel" && item.kind !== "car")) return;
  if (actions.some(a => a.x === item.x && a.z === item.z && isActive(a, seconds))) return;
  const action: ParkAction = {x:item.x,z:item.z,kind:item.kind,started:seconds};
  actions.push(action);
  return action;
}

export function carouselAngle(age: number) {
  const t = Math.max(0, Math.min(1, age/carouselDuration));
  return Math.PI * 4 * (1-(1-t)**3);
}

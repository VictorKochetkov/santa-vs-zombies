import { parkFixtures, type ParkFixture } from "./park-layout.ts";
import { chunkAt, distanceSquared, type Point } from "./world.ts";

export type ParkAction = Point & {kind: "car"; started: number};
export function isActive(action: ParkAction, seconds: number) {
  return seconds - action.started < 1;
}

export function nearbyParkObject(p: Point, fixtures = parkFixtures(chunkAt(p))) {
  let nearest: ParkFixture | undefined;
  let best = Infinity;
  for (const fixture of fixtures) {
    if (fixture.kind !== "car") continue;
    const d = distanceSquared(p,fixture);
    if (d < best && d <= 2.85**2) {
      nearest = fixture; best = d;
    }
  }
  return nearest;
}

export function activateParkObject(actions: ParkAction[], player: Point, seconds: number) {
  const item = nearbyParkObject(player);
  if (item?.kind !== "car") return;
  if (actions.some(a => a.x === item.x && a.z === item.z && isActive(a, seconds))) return;
  const action: ParkAction = {x:item.x,z:item.z,kind:item.kind,started:seconds};
  actions.push(action);
  return action;
}

export function carouselAngle(seconds: number) {
  return seconds * Math.PI / 8;
}

import {test} from "node:test";
import assert from "node:assert/strict";
import {activateParkObject, carouselAngle, nearbyParkObject} from "../src/park-actions.ts";
import {parkFixtures} from "../src/park-layout.ts";
import {Match} from "../server/match.mjs";

const carousel=parkFixtures({x:1,z:-1}).find(f=>f.kind==="carousel");
const beside={x:carousel.x+2.6,z:carousel.z};
test("carousel turns continuously and has no interaction prompt",()=>{
  assert.equal(nearbyParkObject(beside),undefined);
  assert.equal(activateParkObject([],beside,1),undefined);
  assert.ok(carouselAngle(1)>0);
  assert.ok(Math.abs(carouselAngle(31)-carouselAngle(30)-carouselAngle(1))<1e-10);
});
test("a park interaction uses the hero position and is shared with the room",()=>{
  const match=new Match();
  match.join("one");match.join("two");
  Object.assign(match.players.get("one").hero.player,{x:0,z:0});
  match.interact("one");
  assert.equal(match.snapshot().parkActions.length,0);
  Object.assign(match.players.get("two").hero.player,beside);
  match.interact("two");match.interact("two");
  assert.equal(match.snapshot().parkActions.length,0);
  const car=parkFixtures({x:1,z:0}).find(f=>f.kind==="car");
  const door={x:car.x+1.35,z:car.z};
  assert.equal(nearbyParkObject(door).kind,"car");
  Object.assign(match.players.get("one").hero.player,door);
  match.interact("one");
  assert.deepEqual(match.snapshot().parkActions.map(a=>a.kind),["car"]);
  match.players.get("one").hero.health=0;
  match.parkActions=[];
  match.interact("one");
  assert.equal(match.snapshot().parkActions.length,0);
});

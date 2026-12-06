import {test} from "node:test";
import assert from "node:assert/strict";
import {activateParkObject, carouselAngle, carouselDuration, nearbyParkObject} from "../src/park-actions.ts";
import {parkFixtures} from "../src/park-layout.ts";
import {Match} from "../server/match.mjs";

const carousel=parkFixtures({x:2,z:0}).find(f=>f.kind==="carousel");
const beside={x:carousel.x+2.6,z:carousel.z};
test("push a nearby carousel, coast to rest, and allow another push",()=>{
  const actions=[];
  assert.equal(activateParkObject(actions,{x:0,z:0},1),undefined);
  assert.equal(activateParkObject(actions,beside,1)?.kind,"carousel");
  assert.equal(activateParkObject(actions,beside,2),undefined);
  assert.ok(carouselAngle(1)>0 && carouselAngle(2)-carouselAngle(1)<carouselAngle(1));
  assert.equal(carouselAngle(carouselDuration+1),Math.PI*4);
  assert.ok(activateParkObject(actions,beside,1+carouselDuration));
});
test("a park interaction uses the hero position and is shared with the room",()=>{
  const match=new Match();
  match.join("one");match.join("two");
  Object.assign(match.players.get("one").hero.player,{x:0,z:0});
  match.interact("one");
  assert.equal(match.snapshot().parkActions.length,0);
  Object.assign(match.players.get("two").hero.player,beside);
  match.interact("two");match.interact("two");
  assert.equal(match.snapshot().parkActions.length,1);
  const car=parkFixtures({x:1,z:0}).find(f=>f.kind==="car");
  const door={x:car.x+1.35,z:car.z};
  assert.equal(nearbyParkObject(door).kind,"car");
  Object.assign(match.players.get("one").hero.player,door);
  match.interact("one");
  assert.deepEqual(match.snapshot().parkActions.map(a=>a.kind),["carousel","car"]);
  match.players.get("one").hero.health=0;
  match.parkActions=[];
  match.interact("one");
  assert.equal(match.snapshot().parkActions.length,0);
});

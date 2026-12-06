import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { Waves } from "../src/waves.ts";
import { randomGenerator } from "../src/world.ts";

test("the second and later waves admit both mounted runners through walkable entrances", () => {
  const waves = new Waves(randomGenerator(41));
  const origin = {x:0,z:0};
  waves.begin(origin);
  const packs = [[],[],[],[]];
  while (waves.number<=3) {
    const wave=waves.number;
    const entry=waves.next(1/60,origin,origin,true,point=>point.x>=-30);
    if(entry?.ride) packs[wave].push(entry.ride);
  }
  assert.deepEqual(packs,[[],[],["skier","cyclist"],["skier","cyclist"]]);
});

function chase(dodge) {
  const game = new Defense(()=>true,randomGenerator(53),()=>false);
  game.start();
  const bike = {kind:"runner",ride:"cyclist",id:5,x:0,z:-5,facing:0,speed:4.65,health:2,maxHealth:2,flash:0};
  game.zombies.push(bike);
  let dodging=false, farthest=0, firstHit, regained=false;
  for(let i=0;i<420;i++) {
    if(bike.z>=-2.55) dodging=true;
    const x=dodge && dodging && game.player.x<2.1 ? 1 : 0;
    game.step(1/60,{move:{x,z:0},fire:false});
    if(game.health<100 && firstHit===undefined) firstHit=i/60;
    farthest=Math.max(farthest,bike.z);
    if(farthest>2 && bike.z<1 && Math.cos(bike.facing)<-.4) regained=true;
  }
  return {firstHit,farthest,regained};
}
test("a cyclist hits on a straight pass, overshoots a sidestep and turns back", () => {
  const straight=chase(false), dodge=chase(true);
  assert.ok(straight.firstHit<2);
  assert.ok(dodge.firstHit===undefined || dodge.firstHit>2.5);
  assert.ok(dodge.farthest>2);
  assert.ok(dodge.regained);
});

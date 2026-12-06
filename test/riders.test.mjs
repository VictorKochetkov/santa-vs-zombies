import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { parkSite } from "../src/park-layout.ts";
import { Waves } from "../src/waves.ts";
import { randomGenerator } from "../src/world.ts";

test("skiers debut in wave five and cyclists in wave eight", () => {
  const waves = new Waves(randomGenerator(41));
  const origin = {x:0,z:0};
  waves.begin(origin);
  const packs = Array.from({length:10}, () => []);
  while (waves.number<=9) {
    const wave=waves.number;
    const entry=waves.next(1/60,origin,origin,true,point=>point.x>=-30);
    if(entry?.ride) packs[wave].push(entry.ride);
  }
  for (let wave=1; wave<=9; wave++) {
    const expected = wave < 5 ? [] : wave < 8 ? ["skier"] : ["skier","cyclist"];
    assert.deepEqual(packs[wave], expected);
  }
});

function chase(dodge) {
  const game = new Defense(()=>true,randomGenerator(53),()=>false);
  game.start();
  const bike = {kind:"runner",ride:"cyclist",id:5,x:0,z:-5,facing:0,speed:4.65,health:2,maxHealth:2,flash:0};
  // Santa spends his shove on a walker just before the rider reaches him.
  const walker = {...bike,id:6,kind:"walker",ride:undefined,x:-.7,z:0,speed:0};
  game.zombies.push(bike);
  let dodging=false, farthest=0, firstHit, regained=false;
  for(let i=0;i<420;i++) {
    if (!dodging && bike.z>=-2.55) {
      dodging=true;
      game.zombies.push(walker);
    }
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

test("a resident skater accelerates past a dodging Santa on round ice", () => {
  const rink = parkSite({x:-3,z:0});
  assert.equal(rink.kind,"roundRink");
  for (const dodge of [false,true]) {
    const game = new Defense(()=>true,randomGenerator(53),()=>false);
    game.start();
    Object.assign(game.player,{x:rink.x,z:rink.z});
    game.shoveAt = 0;
    let initialSpeed;
    for (let frame=0; frame<90; frame++) {
      const sideways = dodge && frame>=30 && frame<61;
      game.step(1/60,{move:{x:sideways ? 1 : 0,z:0},fire:false});
      const skater = game.zombies.find(z=>z.ride==="skater");
      if (frame===0) initialSpeed = Math.hypot(skater.runVelocity.x,skater.runVelocity.z);
      if (frame===40) assert.ok(Math.hypot(skater.runVelocity.x,skater.runVelocity.z)>initialSpeed+2);
    }
    const skaters = game.zombies.filter(z=>z.ride==="skater");
    assert.equal(skaters.length,1);
    assert.ok(skaters[0].z < rink.z-1);
    assert.equal(game.health,dodge ? 100 : 84);
  }
});

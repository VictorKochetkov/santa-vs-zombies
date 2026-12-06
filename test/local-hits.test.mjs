import { test } from "node:test";
import { weapons } from "../src/weapons.ts";
import assert from "node:assert/strict";
import { Defense, stumbleDuration } from "../src/defense.ts";

function encounter(zone) {
  const match = new Defense(() => true, Math.random, () => false);
  match.start();
  const zombie = { kind:"walker", id:5, x:0, z:6, facing:Math.PI, health:3, speed:1, flash:0 };
  match.zombies.push(zombie);
  const point = {x:.1, y:zone.part==="leg" ? .33 : 1.24, z:5.94};
  const move = {x:0,z:0};
  const shot = match.step(1/60,{move,aim:0,fire:true,trace:()=>({to:point,contact:{zombie,zone}})});
  assert.equal(shot.to.y, point.y);
  assert.deepEqual(zombie.hitZone, zone);
  assert.equal(zombie.health,2);
  return {match,zombie,move};
}

test("a leg hit interrupts pursuit for one recovery step and preserves its side", () => {
  for (const side of [-1,1]) {
    const {match,zombie,move} = encounter({part:"leg",side});
    assert.equal(zombie.stumble.side,side);
    const start = zombie.z;
    match.step(1/60,{move,fire:false});
    assert.ok(start - zombie.z < .4 / 60);
    for(let i=0;i<Math.ceil(stumbleDuration*60);i++) match.step(1/60,{move,fire:false});
    assert.equal(zombie.stumble,undefined);
    const recovered = zombie.z;
    match.step(1/60,{move,fire:false});
    assert.ok(Math.abs((recovered - zombie.z)*60 - 1) < .001);
  }
});

test("shoulder hits leave the stride intact and an empty traced shot stays a miss", () => {
  const {match,zombie,move} = encounter({part:"shoulder",side:-1});
  assert.equal(zombie.stumble,undefined);
  for(let i=0;i<=60*weapons.pistol.interval;i++) match.step(1/60,{move,fire:false});
  const shot = match.step(1/60,{move,aim:0,fire:true,trace:()=>({to:{x:0,y:.3,z:17}})});
  assert.equal(shot.hit,false);
  assert.equal(zombie.health,2);
});

test("head recoil follows the traced bullet from the muzzle even when the shooter faces elsewhere", () => {
  const match = new Defense(() => true, Math.random, () => false);
  match.start();
  const zombie = { kind:"walker", id:5, x:1, z:3, facing:0, health:2, speed:0, flash:0 };
  match.zombies.push(zombie);
  const muzzle = {x:-1, y:1, z:3}, to = {x:1, y:1.6, z:3};
  match.step(1/60, {move:{x:0,z:0}, aim:0, fire:true,
    trace:() => ({muzzle, to, contact:{zombie, zone:{part:"head"}}})});
  assert.equal(zombie.hitZone.part, "head");
  assert.equal(zombie.hitAngle, Math.PI/2);
  assert.ok(Math.abs(zombie.hitElevation - Math.atan2(.6, 2)) < 1e-8);
  assert.equal(zombie.health, 1);
  assert.equal(zombie.stumble, undefined);
});

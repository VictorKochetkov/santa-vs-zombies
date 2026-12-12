import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense, santaMaxHealth } from "../src/defense.ts";
import { Hunt, riseDuration, rushWarning } from "../src/zombie-hunt.ts";
import { randomGenerator } from "../src/world.ts";
import { parkFixtures } from "../src/park-layout.ts";
import { fixtureKey } from "../src/snowman-damage.ts";

const still = {move:{x:0,z:0}, fire:false};
const open = () => true;
const dt = 1/60;

function encounter(distance, walkable = open) {
  const game = new Defense(walkable, randomGenerator(32), () => false);
  game.start();
  game.crowdSeed = 32;
  const z = {id:10, kind:"walker", speed:1, biter:true, health:3, maxHealth:3,
    x:0, z:-distance, facing:0, flash:0};
  game.zombies.push(z);
  return {game, z};
}

test("a biter crouches before rushing and a stumble interrupts the charge", () => {
  const {game,z} = encounter(3.5);
  for (let i=0; i<Math.floor(rushWarning/dt); i++) game.step(dt,still);
  assert.equal(z.z,-3.5);
  assert.ok(z.rush>0 && z.rush<rushWarning);
  for (let i=0; i<12; i++) game.step(dt,still);
  assert.ok(z.z > -3.1);
  z.stumble = {side:1,remaining:.2};
  game.step(dt,still);
  assert.equal(z.rush,undefined);
});

test("an injured Santa provokes a rush from farther away", () => {
  const healthy = encounter(4.4), injured = encounter(4.4);
  injured.game.health = santaMaxHealth/3;
  for (const {game} of [healthy,injured]) game.step(dt,still);
  assert.equal(healthy.z.rush,undefined);
  assert.equal(injured.z.rush,0);
});

test("a hidden Santa leaves a last known position, then a noise redirects the search", () => {
  const {z} = encounter(6);
  const hunt = new Hunt();
  const player = {x:0,z:0};
  const wall = p => Math.abs(p.z+3) > .2;
  assert.ok(hunt.track(z,player,0,false,.2,open).visible);
  player.x = 4;
  const trail = hunt.track(z,player,0,false,.2,wall);
  assert.equal(trail.visible,false);
  assert.deepEqual(trail.target,{x:0,z:0});
  for (let i=0; i<180; i++) hunt.track(z,player,0,false,dt,wall);
  assert.ok(z.searching);
  const noise = {x:-3,z:1};
  hunt.hear(noise,[z]);
  assert.deepEqual(hunt.track(z,player,0,false,.2,wall).target,noise);
  assert.equal(z.searching,undefined);
  assert.ok(hunt.track(z,player,0,false,.2,open).visible);
});

test("a lamp exposes Santa from farther away only while it is lit", () => {
  const lamp = parkFixtures({x:0,z:0}).find(f => f.kind==="lamp");
  const target = {x:lamp.x,z:lamp.z+1};
  const {z} = encounter(13);
  z.x = target.x;
  z.z = target.z-13;
  const lights = {broken:new Set()};
  const hunt = new Hunt(lights);
  assert.ok(hunt.track(z,target,0,false,.2,open).visible);
  lights.broken.add(fixtureKey(lamp));
  assert.equal(hunt.track(z,target,0,false,.2,open).visible,false);
  assert.ok(hunt.track(z,target,0,true,.2,open).visible);
});

test("a bite hits once and briefly slows Santa without immobilising him", () => {
  const {game,z} = encounter(.97);
  for (let i=0; i<33; i++) game.step(dt,still);
  assert.equal(game.health,santaMaxHealth-16);
  assert.ok(z.bloodied);
  game.zombies.length = 0;
  const free = encounter(4).game;
  free.zombies.length = 0;
  const run = {move:{x:1,z:0},fire:false};
  for (let i=0; i<10; i++) for (const g of [game,free]) g.step(dt,run);
  assert.ok(game.player.x>0 && game.velocity.x<free.velocity.x*.7);
  for (let i=0; i<40; i++) for (const g of [game,free]) g.step(dt,run);
  assert.ok(Math.abs(game.velocity.x-free.velocity.x)<.01);
});

test("moving behind cover during the grab prevents bite damage", () => {
  let blocked = false;
  const {game,z} = encounter(.97,p => !blocked || Math.abs(p.z+.48)>.17);
  game.step(dt,still);
  assert.ok(z.attack);
  blocked = true;
  for (let i=0; i<40; i++) game.step(dt,still);
  assert.equal(game.health,santaMaxHealth);
  assert.equal(z.bloodied,undefined);
});

test("a sleeper stays still until disturbed and must stand before pursuing", () => {
  const game = new Defense(open, randomGenerator(32));
  game.start();
  game.step(dt,still);
  const z = game.zombies.find(z => z.rising===0);
  assert.ok(z);
  const {x,z:depth} = z;
  for (let i=0; i<30; i++) game.step(dt,still);
  assert.equal(z.rising,0);
  game.player = {x,z:depth+2.6};
  for (let i=0; i<Math.floor(riseDuration/dt); i++) game.step(dt,still);
  assert.ok(z.rising>0);
  assert.deepEqual([z.x,z.z],[x,depth]);
  assert.equal(z.attack,undefined);
  game.step(dt,still);
  assert.equal(z.rising,undefined);
});

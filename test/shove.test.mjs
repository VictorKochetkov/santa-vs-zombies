import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { createGait } from "../src/gait.ts";
import { retreatFraction, retreatSteps, shoveContactAt, shoveDuration } from "../src/shove.ts";
import { Match } from "../server/match.mjs";

const idle = {move:{x:0,z:0}, aim:0, fire:false};
const fire = {...idle, fire:true};
function encounter(walkable = () => true) {
  const game = new Defense(walkable, () => .42, () => false);
  game.start();
  return game;
}
const zombie = (id,x,z) => ({id,x,z,kind:"walker",speed:0,health:3,maxHealth:3,facing:Math.PI,flash:0});

test("Santa pushes the closest attacker even from behind and needs time before a second shove", () => {
  const game = encounter();
  const close = zombie(1,0,-.7), other = zombie(2,.8,0);
  close.attack = {style:"walker",age:.499};
  game.zombies.push(other, close);
  game.step(1/60,idle);
  assert.equal(close.z,-.7);
  assert.equal(game.shoveTargetId,close.id);
  assert.equal(close.attack,undefined);
  assert.equal(other.push,undefined);
  assert.equal(close.health,3);
  assert.equal(game.health,100);
  for(let i=0;i<70;i++) game.step(1/60,idle);
  assert.ok(Math.abs(close.z + 1.12) < .001);
  assert.equal(other.x,.8);
  for(let i=0;i<80;i++) game.step(1/60,idle);
  assert.ok(Math.abs(other.x - 1.22) < .001);
});

test("a point-blank fire request shoves during a reload or with an empty pistol; a loaded gun resumes after the shove", () => {
  for (const mode of ["ready","empty","reloading"]) {
    const game = encounter();
    if (mode === "empty") game.ammo = game.spareMagazines = 0;
    if (mode === "reloading") { game.ammo--; game.reload(); }
    const before = game.ammo;
    const target = zombie(1,0,.92);
    game.zombies.push(target);
    game.step(1/60,idle);
    assert.equal(target.z,.92);
    assert.equal(game.step(1/60,fire),undefined);
    assert.equal(target.z,.92);
    for(let i=0;i<13;i++) game.step(1/60,idle);
    assert.equal(target.z,.92);
    for(let i=0;i<20;i++) game.step(1/60,idle);
    assert.ok(target.z>.92);
    assert.equal(target.health,3);
    assert.equal(game.ammo,before);
    if (mode === "reloading") assert.ok(game.reloadTime>0);
    if (mode === "ready") {
      for(let i=0;i<20;i++) game.step(1/60,idle);
      assert.equal(game.step(1/60,fire)?.weapon,"pistol");
    }
  }
});

test("shoves stop at obstacles and cannot reach through them", () => {
  const game = encounter(p=>p.z<1.1 || p.z>1.2);
  const target = zombie(1,0,.82);
  game.zombies.push(target);
  game.step(.01,idle);
  game.step(shoveDuration,idle);
  assert.ok(target.z>1 && target.z<1.1);
  const blocked = encounter(p=>p.z<.4 || p.z>.65);
  const across = zombie(2,0,.80);
  blocked.zombies.push(across);
  blocked.step(.016,idle);
  assert.equal(across.z,.80);
  assert.equal(across.push,undefined);
});

test("a partner can interrupt a zombie in the shared horde with their own shove", () => {
  const match = new Match();
  match.join("a"); match.join("b");
  const a=match.players.get("a").hero, b=match.players.get("b").hero;
  a.player={x:0,z:0}; b.player={x:4,z:0};
  const target=zombie(42,4,.8);
  match.world.zombies.push(target);
  match.step(1/30);
  const state=match.snapshot();
  assert.equal(state.players.b.shoveTargetId,target.id);
  for(let i=0;i<16;i++) match.step(1/30);
  assert.ok(target.z>.8);
  assert.ok(state.players.b.shoveAt>state.players.a.shoveAt);
  assert.equal(state.shots.length,0);
});


test("the coat takes the weight before the two alternating retreat steps", () => {
  const gait=createGait();
  const origin={x:2,z:5}, push={x:0,z:-.42};
  const initial=gait.update(origin,0,1/60,false,false);
  let previous=initial.map(f=>({...f}));
  const lifted=[], landed=[];
  for(let i=0;i<=Math.ceil(60*shoveDuration);i++) {
    const age=i/60, distance=retreatFraction(age);
    if(age<=retreatSteps.firstPlant) assert.equal(distance,0);
    const feet=gait.retreat({x:origin.x,z:origin.z+push.z*distance},0,age,push,-1);
    assert.ok(feet.some(f=>f.planted));
    feet.forEach((f,j)=>{
      const old=previous[j];
      if (age >= shoveContactAt && age < retreatSteps.firstLift) assert.ok(f.planted);
      if (j === 0 && age >= retreatSteps.firstPlant) assert.ok(f.planted);
      if (j === 1 && age < retreatSteps.secondLift) assert.ok(f.planted);
      if (Math.hypot(f.x-old.x,f.z-old.z)>.002) assert.ok(f.lift>.01);
      if(f.planted && old.planted) assert.ok(Math.hypot(f.x-old.x,f.z-old.z)<.001);
      if(!f.planted && old.planted) lifted.push(j);
      if(f.planted && !old.planted) landed.push(j);
    });
    previous=feet.map(f=>({...f}));
  }
  assert.deepEqual(lifted,[0,1]);
  assert.deepEqual(landed,[0,1]);
  assert.ok(previous.every(f=> f.z<origin.z-.32));
  assert.equal(retreatFraction(shoveDuration),1);
});

test("a heavy zombie takes a shorter step, and firing outside arm’s reach spends a round", () => {
  const game=encounter();
  const heavy={...zombie(1,0,.82),kind:"brute"};
  game.zombies.push(heavy);
  const start={...game.player};
  for(let i=0;i<48;i++) game.step(1/60,idle);
  assert.deepEqual(game.player,start);
  assert.ok(Math.abs(heavy.z-1.07)<.001);
  const ranged=encounter(), distant=zombie(2,0,1.25);
  ranged.zombies.push(distant);
  assert.equal(ranged.step(1/60,fire)?.weapon,"pistol");
  assert.equal(distant.push,undefined);
});

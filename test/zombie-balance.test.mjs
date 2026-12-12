import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { advanceRecoil, landingTime, loseBalance } from "../src/zombie-balance.ts";
import { riseDuration } from "../src/zombie-hunt.ts";
import { randomGenerator } from "../src/world.ts";

const open = () => true;
const still = {move:{x:0,z:0},fire:false};

function encounter(id, walkable = open) {
  const game = new Defense(walkable,randomGenerator(32),()=>false);
  game.start();
  const z = {id,kind:"walker",x:0,z:4,facing:Math.PI,health:3,maxHealth:3,speed:1,flash:0};
  game.zombies.push(z);
  function hit() {
    game.resolveAttack({to:{x:z.x,z:z.z},contact:{zombie:z,zone:{part:"body"}}},0,"pistol");
  }
  return {game,z,hit};
}

test("the impulse moves a survivor along the impact, slows and stops at cover",()=>{
  const {game,z,hit} = encounter(5);
  hit();
  assert.equal(z.reel.downUntil,undefined);
  game.step(.1,still);
  const first = z.z-4;
  game.step(.1,still);
  assert.ok(first>.22 && z.z-4>first && z.z-4<2*first);
  game.step(.1,still);
  assert.equal(z.reel,undefined);
  const blocked = encounter(5,p=>p.z<4.16 || p.z>4.28);
  blocked.hit();
  blocked.game.step(.3,still);
  assert.ok(blocked.z.z>4 && blocked.z.z<4.16);
});

test("a second hit during a recoil step has less travel",()=>{
  const {game,z,hit} = encounter(4);
  hit();
  const initial = z.reel.z;
  game.step(.1,still);
  hit();
  assert.equal(z.reel.downUntil,undefined);
  assert.ok(z.reel.z>0 && z.reel.z<initial*.75);
});

test("a knockdown cancels an attack and only a standing survivor can pursue again",()=>{
  const {game,z,hit} = encounter(1);
  z.attack = {style:"walker",age:.49};
  hit();
  assert.equal(z.attack,undefined);
  const duration = z.reel.downUntil;
  assert.ok(duration>landingTime);
  const tick = () => game.step(1/60,still);
  for(let i=0;i<Math.ceil(landingTime*60);i++) tick();
  const landed = z.z;
  assert.ok(landed>4.55 && landed<4.7);
  for(let i=0;i<Math.floor((duration+riseDuration-landingTime-.06)*60);i++) tick();
  assert.equal(z.z,landed);
  assert.ok(z.rising>0);
  assert.equal(z.attack,undefined);
  assert.equal(game.kills,0);
  for(let i=0;i<15;i++) tick();
  assert.equal(z.rising,undefined);
  assert.ok(z.z<landed);
});

test("subsequent hits never restart the down timer and a dead zombie stays out of the horde",()=>{
  const {game,z,hit} = encounter(1);
  hit();
  game.step(.2,still);
  const reaction = z.reel;
  hit();
  assert.equal(z.reel,reaction);
  game.step(.4,still);
  hit();
  assert.equal(game.kills,1);
  for(let i=0;i<180;i++) game.step(1/60,still);
  assert.equal(game.zombies.includes(z),false);
});

test("a sideways fall pivots continuously and travels the same distance at 30 and 120 Hz",()=>{
  const simulate = rate=>{
    const {z} = encounter(1);
    z.health=2;
    z.hitAngle=Math.PI/2;
    loseBalance(z);
    assert.ok(z.reel.downUntil);
    for(let i=0;i<rate*.6;i++) advanceRecoil(z,1/rate,open);
    assert.ok(z.x>.55 && z.x<.7 && z.facing>Math.PI);
    return z;
  };
  const a=simulate(30),b=simulate(120);
  for(const key of ["x","z","facing"]) assert.ok(Math.abs(a[key]-b[key])<1e-6);
});

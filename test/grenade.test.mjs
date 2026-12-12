import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense, grenadeFlightTime } from "../src/defense.ts";
import { randomGenerator } from "../src/world.ts";
import { finalWave } from "../src/waves.ts";
import { Match } from "../server/match.mjs";

const idle={move:{x:0,z:0},fire:false};
function game(open=()=>true) {
  const game=new Defense(open,randomGenerator(42),()=>false);
  game.start();
  return game;
}
function enemy(id,x,z,waveMember) {
  return {x,z,id,kind:"walker",health:1,maxHealth:1,speed:.7,facing:0,flash:0,waveMember};
}

test("grenades first drop in wave three, only once every four waves across the campaign",()=>{
  const g=game();
  const drops=[];
  for(let wave=1;wave<=finalWave;wave++) {
    for(let n=0;n<2;n++) {
      const z=enemy(-wave*2-n,0,4,wave);
      g.zombies.push(z);
      g.ammo=10;
      const shot=g.step(.55,{...idle,aim:0,fire:true,trace:()=>({to:{x:z.x,z:z.z},contact:{zombie:z,zone:{part:"body"}}})});
      assert.equal(shot?.killed,z);
      if(g.grenadeDrop) {
        drops.push(wave);
        Object.assign(g.player,g.grenadeDrop);
        g.step(0,idle);
        assert.equal(g.grenades,1);
        assert.equal(g.grenadeDrop,undefined);
        g.grenades=0;
        g.player.z=0;
      }
    }
  }
  assert.deepEqual(drops,[3,7,11,15,19]);
});

test("inventory is capped, invalid throws cost nothing and a toss uses exactly one grenade",()=>{
  const g=game();
  g.throwGrenade({x:4,z:1});
  assert.equal(g.grenadeFlights.length,0);
  g.grenadeDrop={...g.player};
  g.grenades=2;
  g.step(0,idle);
  assert.ok(g.grenadeDrop);
  g.throwGrenade({x:NaN,z:1});
  assert.equal(g.grenades,2);
  g.throwGrenade({x:0,z:45});
  assert.equal(g.grenades,1);
  assert.equal(g.grenadeFlights.length,1);
  assert.deepEqual(g.grenadeFlights[0].to,{x:0,z:10});
  g.step(0,idle);
  assert.equal(g.grenades,2);
  assert.equal(g.grenadeDrop,undefined);
});

test("one delayed burst counts multiple kills, respects cover and leaves Santa unharmed",()=>{
  const g=game(p=>p.x<1);
  const a=enemy(-1,0,2),b=enemy(-2,-1,2),far=enemy(-3,0,8),behind=enemy(-4,2,2);
  b.health=4;
  g.zombies.push(a,b,far,behind);
  g.grenades=1;
  const hp=g.health;
  g.throwGrenade({x:0,z:2});
  g.step(grenadeFlightTime-.01,idle);
  assert.equal(g.kills,0);
  g.step(.02,idle);
  assert.equal(g.health,hp);
  assert.equal(g.kills,2);
  assert.deepEqual(g.grenadeBursts[0].killed,[a,b]);
  assert.ok(g.zombies.includes(far) && g.zombies.includes(behind));
  g.step(.1,idle);
  assert.equal(g.grenadeBursts.length,1);
  assert.equal(g.grenadeFlights.length,0);
});

test("co-op shares one pickup and simulates a flight only once for both players",()=>{
  const m=new Match();
  m.join("a"); m.join("b");
  m.world.grenadeDrop={...m.players.get("a").hero.player};
  m.step(1/30);
  const s=m.snapshot();
  assert.equal(s.players.a.grenades,1);
  assert.equal(s.players.b.grenades,0);
  assert.equal(s.drops.grenade,undefined);
  m.throwGrenade("b",s.players.a.player);
  m.throwGrenade("a",{x:Infinity,z:1});
  m.throwGrenade("a",s.players.a.player);
  m.throwGrenade("a",s.players.a.player);
  assert.equal(m.snapshot().grenadeFlights.length,1);
  for(let i=0;i<15;i++)m.step(1/30);
  assert.equal(m.snapshot().grenadeBursts.length,0);
  for(let i=0;i<8;i++)m.step(1/30);
  assert.equal(m.snapshot().grenadeBursts.length,1);
  assert.equal(m.snapshot().grenadeBursts.length,0);
});

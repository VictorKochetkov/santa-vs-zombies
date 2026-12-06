import {test} from "node:test";
import assert from "node:assert/strict";
import {Match,inputFrom} from "../server/match.mjs";

test("four peers share a horde and pickups but keep individual magazines",()=>{
  const m=new Match();
  for(const id of ["a","b","c","d"])assert.ok(m.join(id));
  assert.equal(m.join("e"),false);
  const a=m.players.get("a"),b=m.players.get("b");
  assert.deepEqual(a.hero.player,b.hero.player);
  for (const {hero} of m.players.values()) hero.player={x:0,z:0};
  b.hero.player={x:2,z:0};
  m.world.ammoCrate={...b.hero.player,weapon:"pistol"};
  const reserve=b.hero.reserveRounds;
  a.input={move:{x:0,z:0},aim:0,fire:true};a.last=Date.now();
  m.world.zombies.push({x:0,z:3,id:-42,health:1,kind:"walker",facing:0,speed:.7,flash:0});
  m.step(1/30);
  const s=m.snapshot();
  assert.equal(s.kills,1);
  assert.equal(s.players.a.loaded+1,s.players.b.loaded);
  assert.ok(s.players.b.reserve>reserve);
  assert.equal(s.drops.ammoCrate,undefined);
  assert.equal(s.shots[0].id,"a");
  m.players.delete("a");
  for(let i=0;i<120;i++)m.step(1/30);
  assert.ok(m.snapshot().zombies.length);
  for(const {hero} of m.players.values())hero.health=0;
  m.step(1/30);
  assert.ok(m.over);
  assert.equal(m.join("late"),false);
});

test("network controls accept finite normalized motion",()=>{
  assert.equal(inputFrom({x:null,z:0,aim:0}),undefined);
  assert.equal(inputFrom({x:0,z:0,aim:Infinity}),undefined);
  const p=inputFrom({x:30,z:40,aim:1,fire:true});
  assert.equal(Math.hypot(p.move.x,p.move.z),1);assert.equal(p.fire,true);
});

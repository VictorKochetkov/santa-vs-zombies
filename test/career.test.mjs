import { test } from "node:test";
import assert from "node:assert/strict";
import { Career, careerKey, level, medals, value } from "../src/career.ts";
import { Defense } from "../src/defense.ts";
import { finalWave } from "../src/waves.ts";
import { zombieProfession, zombieVariation } from "../src/zombie-variation.ts";

function storage() {
  const data = new Map();
  return {getItem:key=>data.get(key),setItem:(key,v)=>data.set(key,v)};
}
function run(store=storage()) {
  const career=new Career(store);
  const game={wave:1,health:96,hurt:0,elapsed:0,player:{x:0,z:0},grenadeBursts:[],crowdSeed:9};
  career.start(game);
  const tick=shot=>career.step(game,shot,game.grenadeBursts.length);
  const defeat=(kind="walker",ride)=>tick({killed:{kind,ride}});
  return {career,game,defeat,tick};
}

test("score counts each pellet victim and each explosion exactly once",()=>{
  const {career,game,tick}=run();
  const killed={kind:"brute",id:1};
  tick({killed,pellets:[{killed},{hit:true},{killed:{kind:"runner"}}]});
  game.grenadeBursts.push({killed:[{kind:"walker"},{kind:"runner",ride:"skier"}]});
  career.step(game,undefined,0);
  tick();
  assert.equal(career.score,30+15+10+25);
  assert.equal(career.stats.kills,4);
});

test("streak changes only subsequent rewards and damage cancels it even after healing",()=>{
  const {career,game,defeat}=run();
  for(let i=0;i<11;i++) defeat();
  assert.equal(career.score,5*10+5*20+30);
  game.hurt=.85;
  defeat();
  assert.equal(career.score,190);
  assert.equal(career.stats.streak,11);
});

test("wave bonuses, low health, victory and repeated final screens",()=>{
  const {career,game,tick}=run();
  for(let wave=2;wave<=4;wave++) { game.wave=wave; tick(); }
  assert.equal(career.score,1050);
  game.health=8;tick();
  game.wave=5;tick();
  assert.equal(career.stats.closeCalls,1);
  assert.equal(career.stats.clean,3);
  for(let wave=6;wave<=finalWave;wave++) { game.wave=wave; tick(); }
  career.finish(true);
  career.finish(true);
  assert.equal(career.stats.waves,finalWave);
  assert.equal(career.score,finalWave*350-250+3000);
  assert.equal(career.stats.wins,1);
  assert.ok(career.dates["wins-1"]);
});

test("a loss preserves XP, records, dates and cumulative distance across restarts",()=>{
  const store=storage();
  store.setItem("santa-vs-zombie.best-kills.v1","84");
  const {career,game,defeat}=run(store);
  game.player={x:60,z:80};
  defeat();defeat();
  career.finish(false);
  const second=run(store);
  assert.equal(second.career.score,0);
  assert.equal(second.career.startXP,20);
  assert.equal(second.career.stats.metres,100);
  assert.equal(second.career.stats.waves,0);
  second.defeat();
  second.career.finish(false);
  assert.deepEqual(second.career.earned,[]);
  assert.equal(second.career.stats.xp,30);
  assert.equal(second.career.stats.kills,3);
  assert.equal(second.career.record,false);
  assert.equal(second.career.stats.best,20);
  assert.deepEqual(second.career.dates,career.dates);
  assert.equal(store.getItem("santa-vs-zombie.best-kills.v1"),"84");
});

test("sports collection needs all four disciplines, repeated hits on a car count once",()=>{
  const {career,game,defeat,tick}=run();
  for (const ride of ["skier","skier","cyclist","skater"]) defeat("runner",ride);
  const sports=medals.find(m=>m.metric==="sports");
  assert.equal(value(career.stats,sports),3);
  const id=Array.from({length:300},(_,i)=>i).find(i=>zombieProfession("brute",zombieVariation(i,game.crowdSeed),8)==="hockeyPlayer");
  assert.ok(id!==undefined);
  tick({killed:{kind:"brute",id,spawnWave:8}});
  assert.equal(value(career.stats,sports),4);
  tick({carHit:{key:"one"}}); tick({carHit:{key:"one"}});
  assert.equal(career.stats.cars,1);
  for(let i=0;i<20;i++) career.broken("lamp");
  career.finish(false);
  assert.ok(career.dates["lamps-20"]);
});

test("profile handles corrupted or unavailable storage, including level thresholds",()=>{
  const store=storage();
  store.setItem(careerKey,"{");
  const {career,defeat}=run(store);
  defeat();
  store.setItem=()=>{throw new Error("quota")};
  career.finish(false);
  assert.equal(career.saved,false);
  assert.equal(career.stats.xp,10);
  assert.deepEqual(level(499),{number:1,progress:499,cost:500});
  assert.deepEqual(level(500),{number:2,progress:0,cost:750});
  assert.deepEqual(level(1250),{number:3,progress:0,cost:1000});
  assert.equal(medals.length,32);
  assert.equal(new Set(medals.map(m=>m.id)).size,medals.length);
});

test("real game scoring tracks a defeat without crediting an unfinished wave",()=>{
  const game=new Defense();
  const career=new Career(storage());
  game.start();
  career.start(game);
  const zombie={x:1,z:1,kind:"walker",id:100,health:1,maxHealth:1,speed:0,facing:0,flash:0};
  game.zombies.push(zombie);
  const shot=game.step(1/60,{move:{x:0,z:0},fire:true,trace:()=>({to:zombie,contact:{zombie,zone:{part:"body"}}})});
  career.step(game,shot,0);
  career.finish(false);
  assert.equal(career.stats.kills,game.kills);
  assert.equal(career.score,10);
});

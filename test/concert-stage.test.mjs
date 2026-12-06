import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksPassage, fixtureSearchRadius, heightAt, parkFixtures, parkTree, stageHalfDepth, stageHalfWidth } from "../src/park-layout.ts";

test("the bandstand is level, clear of trees, and solid up to all four corners", () => {
  const fixtures = parkFixtures({x:0,z:0});
  const stage = fixtures.find(f => f.kind === "bandstand");
  assert.ok(stage);
  assert.ok(fixtures.some(f => f.kind === "kiosk" && f.x < stage.x));
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    const corner = {x:stage.x+sx*stageHalfDepth,z:stage.z+sz*stageHalfWidth};
    assert.ok(blocksPassage(corner,stage));
    assert.ok(Math.hypot(stageHalfDepth+.19,stageHalfWidth+.19)<fixtureSearchRadius);
    assert.ok(Math.abs(heightAt(corner.x,corner.z)-heightAt(stage.x,stage.z))<.035);
    assert.equal(parkTree(corner),false);
    assert.equal(blocksPassage({...corner,x:corner.x+sx*.4},stage),false);
    assert.equal(blocksPassage({...corner,z:corner.z+sz*.4},stage),false);
  }
});

import { Defense } from "../src/defense.ts";
import { bandMembers, landing, landsAt } from "../src/band-encounter.ts";
import { bandstand } from "../src/park-layout.ts";
import { Match } from "../server/match.mjs";

test("the band waits for Santa and each musician joins the chase once, on landing",()=>{
  for(const direction of [1,-1]) {
    const fixtures=parkFixtures({x:0,z:0});
    const game=new Defense(p=>fixtures.every(f=>!blocksPassage(p,f)),()=>.43,()=>false);
    game.start();
    game.advanceHorde(.1,{x:0,z:0},[game]);
    assert.equal(game.band,undefined);
    game.player={x:bandstand.x-direction*4.75,z:bandstand.z};
    const arrived=new Set();
    for(let i=0;i<120;i++){
      game.advanceHorde(1/60,{x:0,z:0},[game]);
      for(const member of bandMembers) {
        const runner=game.zombies.find(z=>z.musician===member.role);
        assert.equal(!!runner,game.band.age>=landsAt(member));
        if(!runner || arrived.has(member.role))continue;
        assert.ok(!blocksPassage(runner,bandstand));
        const spot=landing(member,direction);
        assert.ok(Math.hypot(runner.x-spot.x,runner.z-spot.z)<.1);
        assert.equal(runner.kind,"runner");
        arrived.add(member.role);
      }
    }
    assert.equal(arrived.size,3);
    const runner=game.zombies.find(z=>z.musician==="guitar");
    const distance=()=>Math.hypot(game.player.x-runner.x,game.player.z-runner.z);
    const start=distance();
    for(let i=0;i<20;i++) game.advanceHorde(1/60,{x:0,z:0},[game]);
    assert.ok(distance()<start);
    game.zombies.length=0;
    game.player={x:40,z:40};
    game.advanceHorde(.2,{x:0,z:0},[game]);
    game.player={...bandstand};
    game.advanceHorde(2,{x:0,z:0},[game]);
    assert.ok(game.zombies.every(z=>!z.musician));
  }
});

test("a second co-op Santa can alert the band and late joiners see the cleared stage",()=>{
  const room=new Match();
  room.join("far");room.join("near");
  room.players.get("far").hero.player={x:32,z:0};
  room.players.get("near").hero.player={x:bandstand.x-4,z:bandstand.z};
  for(let i=0;i<65;i++)room.step(1/30);
  room.join("late");
  const state=room.snapshot();
  assert.ok(state.band.age>=landsAt(bandMembers[2]));
  assert.equal(state.zombies.filter(z=>z.musician).length,3);
});

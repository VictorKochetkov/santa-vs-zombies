import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { parkSite, blocksPassage, parkFixtures, isRinkIce, rinkHalfWidth } from "../src/park-layout.ts";
import { randomGenerator } from "../src/world.ts";
import { zombieTraits } from "../src/zombie-types.ts";

const cell = {x:-1,z:0};
const ice = parkSite(cell);
const snow = {x:0,z:0};
const dt = 1/60;
function game(position) {
  const fixtures = parkFixtures(cell);
  const match = new Defense(p => fixtures.every(f => !blocksPassage(p,f)), randomGenerator(11), () => false);
  Object.assign(match.player,position);
  match.start();
  return match;
}
function advance(match, x, z, ticks) {
  for (let i=0;i<ticks;i++) match.step(dt, {move:{x,z}, fire:false});
}

test("the rink boundary matches the ice, even through an open gate", () => {
  assert.ok(isRinkIce({x:ice.x+rinkHalfWidth-.01,z:ice.z}));
  assert.ok(!isRinkIce({x:ice.x+rinkHalfWidth+.01,z:ice.z}));
  assert.ok(!isRinkIce(snow));
  assert.ok(!isRinkIce(parkSite({x:1,z:0})));
});

test("Santa carries a short glide through a right angle and stops against the boards", () => {
  function turn(start) {
    const m=game(start);
    advance(m,0,1,44);
    const before = {...m.player};
    advance(m,1,0,24);
    return {forward:m.player.z-before.z, side:m.player.x-before.x};
  }
  const frozen=turn(ice), dry=turn(snow);
  assert.ok(frozen.forward > dry.forward + .13);
  assert.ok(frozen.side < dry.side);
  const m=game({x:ice.x,z:ice.z+3});
  advance(m,1,0,150);
  assert.ok(m.player.x > ice.x+2.6 && m.player.x < ice.x+rinkHalfWidth);
  const before=m.player.x;
  advance(m,-1,0,2);
  assert.ok(m.player.x < before);
});

test("on exiting through a gate, Santa recovers ground braking", () => {
  const m=game({x:ice.x+1.9,z:ice.z});
  advance(m,1,0,47);
  assert.ok(!isRinkIce(m.player));
  const before=m.player.x;
  advance(m,0,0,60);
  assert.ok(m.player.x-before < .27);
});

for (const kind of ["runner","walker","brute"]) {
  test(kind+" slides wider on a sudden pursuit turn on ice", () => {
    function turn(start) {
      const m=game({x:start.x,z:start.z+12});
      const z={x:start.x,z:start.z-1,kind,id:5,health:3,speed:zombieTraits[kind].speed,facing:0,flash:0};
      m.zombies.push(z);
      advance(m,0,0,50);
      Object.assign(m.player,{x:z.x+11,z:z.z});
      const before={x:z.x,z:z.z};
      advance(m,0,0,24);
      return {ahead:z.z-before.z,side:z.x-before.x};
    }
    const a=turn(ice), b=turn(snow);
    assert.ok(a.ahead > b.ahead && a.side < b.side*.8);
  });
}

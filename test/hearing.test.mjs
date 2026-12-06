import { test } from "node:test";
import { weapons } from "../src/weapons.ts";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { hearingRadius } from "../src/forest-groups.ts";
import { distanceSquared, randomGenerator } from "../src/world.ts";

const quiet = {move:{x:0,z:0},fire:false};
function forest() {
  const match = new Defense(() => true, randomGenerator(32));
  match.start();
  match.step(1/60, quiet);
  const first = match.zombies[0];
  const pack = match.zombies.filter(z => z.restingGroup === first.restingGroup);
  const farPack = match.zombies.filter(z => z.restingGroup !== first.restingGroup);
  assert.ok(pack.length >= 2 && farPack.length >= 2);
  return {match, pack, farPack};
}
function miss(match, muzzle = {...match.player}) {
  return match.step(1/60,{...quiet,aim:0,fire:true,
    trace:() => ({muzzle:{...muzzle,y:1},to:{x:muzzle.x+15,z:muzzle.z+2}})});
}

test("a missed shot wakes only groups within earshot and repeated reports update the remembered origin", () => {
  const {match,pack,farPack} = forest();
  const edge = pack.reduce((left,z) => z.x < left.x ? z : left);
  match.player = {x:edge.x-hearingRadius-.5,z:edge.z};
  assert.ok(miss(match));
  assert.ok(pack.every(z => !z.soundTarget));
  for (let i=0;i<=60*weapons.pistol.interval;i++) match.step(1/60,quiet);
  const muzzle = {x:edge.x-hearingRadius+.1,z:edge.z};
  assert.equal(miss(match,muzzle).hit,false);
  assert.ok(pack.every(z => distanceSquared(z.soundTarget,muzzle) === 0));
  assert.ok(farPack.every(z => !z.soundTarget));
  match.player = {x:muzzle.x+4,z:muzzle.z+3};
  assert.equal(miss(match),undefined); // Still inside the firing interval.
  assert.ok(pack.every(z => distanceSquared(z.soundTarget,muzzle) === 0));
  for (let i=0;i<=60*weapons.pistol.interval;i++) match.step(1/60,quiet);
  match.reload();
  assert.equal(miss(match),undefined);
  assert.ok(pack.every(z => distanceSquared(z.soundTarget,muzzle) === 0));
  for (let i=0;i<82;i++) match.step(1/60,quiet);
  assert.ok(miss(match));
  assert.ok(pack.every(z => distanceSquared(z.soundTarget,match.player) === 0));
});

test("listeners stop at the sound after Santa leaves, and recognize Santa again at close range", () => {
  const {match,pack} = forest();
  const origin = {x:pack[0].x,z:pack[0].z+12};
  match.player = {...origin};
  miss(match);
  match.player.z += 13;
  for (let i=0;i<2400 && pack.some(z=>z.soundTarget);i++) {
    match.health=100;
    match.step(1/60,quiet);
  }
  assert.ok(pack.every(z=>z.restingGroup && !z.soundTarget && distanceSquared(z,origin) <= 3.7**2));

  for(let i=0;i<120;i++) {match.health=100;match.step(1/60,quiet);}
  assert.ok(pack.every(z=>distanceSquared(z,origin) <= 3.7**2));
  const settled = pack.map(z=>[z.x,z.z]);
  match.player = {x:origin.x+110,z:origin.z};
  match.step(1/60,quiet);
  assert.ok(pack.every(z=>!match.zombies.includes(z)));
  match.player = {x:origin.x,z:origin.z+12};
  match.step(1/60,quiet);
  assert.ok(pack.every(z=>match.zombies.includes(z)));
  assert.ok(pack.every((z,i)=>Math.hypot(z.x-settled[i][0], z.z-settled[i][1]) < .05));
  match.player = {...origin};
  match.step(1/60,quiet);
  assert.ok(pack.every(z=>!z.restingGroup && !z.soundTarget));
});

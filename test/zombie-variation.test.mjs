import { test } from "node:test";
import assert from "node:assert/strict";
import { Waves } from "../src/waves.ts";
import { chunkSeed, randomGenerator } from "../src/world.ts";
import { groundskeeperStyle, zombieProfession, zombieVariation } from "../src/zombie-variation.ts";

test("about one in five groundskeepers carries a shovel without changing who bites", () => {
  let total = 0, shovels = 0;
  for (const seed of [21, 4103, 872]) {
    for (let id = 1; id <= 3000; id++) {
      if (zombieProfession("walker", zombieVariation(id, seed), 14)) continue;
      const style = groundskeeperStyle(id, seed);
      assert.equal(style === "biter", chunkSeed(id, seed, 527) % 3 !== 0);
      total++;
      if (style === "shovel") shovels++;
    }
  }
  assert.ok(Math.abs(shovels / total - .2) < .02);
});

test("appearance and stride survive recreating a model and mix independently", () => {
  const appearance = id => zombieVariation(id, 4103);
  const pairs = new Set(), strides = new Set();
  for (let id=0; id<90; id+=3) {
    const group = [id,id+1,id+2].map(appearance);
    assert.equal(group.filter(v => v.uniform).length, 1);
    assert.deepEqual(group,[id,id+1,id+2].map(appearance));
    for (const feature of ["jacket","head","dip"]) assert.equal(new Set(group.map(v=>v[feature])).size,3);
    group.forEach(v=>{ pairs.add(v.jacket+"/"+v.head); strides.add(v.jacket+"/"+v.dip); });
  }
  assert.equal(pairs.size,9);
  assert.equal(strides.size,9);
});

test("all costume choices recur for each uniformed zombie kind in actual wave order", () => {
  const origin = {x:0,z:0};
  const waves = new Waves(randomGenerator(872));
  waves.begin(origin);
  const seen = {runner:new Set(), walker:new Set(), brute:new Set()};
  let id = 0;
  while (!waves.finished) {
    const arrival = waves.next(1/60, origin, origin, true, () => true);
    if (!arrival) continue;
    const look = zombieVariation(++id,4103);
    if (look.uniform && arrival.kind in seen) {
      assert.ok(look.uniformRoll >= 0 && look.uniformRoll < 1);
      const role = zombieProfession(arrival.kind,look,waves.number);
      if (role === "bearMascot") assert.ok(waves.number >= 12);
      if (role === "welder") assert.ok(waves.number >= 14);
      if (role === "swat") assert.ok(waves.number >= 13);
      if (role === "firefighter" || role === "hockeyPlayer") assert.ok(waves.number >= 7);
      if (role) seen[arrival.kind].add(role);
    }
  }
  assert.deepEqual(seen.runner, new Set(["chef","soldier"]));
  assert.deepEqual(seen.walker, new Set(["police","clown","welder"]));
  assert.deepEqual(seen.brute, new Set(["firefighter","hockeyPlayer","bearMascot","swat"]));
});

test("costume unlocks take effect on their first eligible wave", () => {
  const look = {...zombieVariation(1,10), uniform:true, uniformRoll:.99};
  for (const [kind,wave,role] of [["brute",7,"hockeyPlayer"],["brute",12,"bearMascot"],["brute",13,"swat"],["walker",14,"welder"]]) {
    assert.notEqual(zombieProfession(kind,look,wave-1),role);
    assert.equal(zombieProfession(kind,look,wave),role);
  }
});


test("firefighters unlock alongside hockey players on wave seven", () => {
  const look = {...zombieVariation(1,10), uniform:true, uniformRoll:0};
  for(let wave=1;wave<7;wave++) assert.equal(zombieProfession("brute",look,wave),undefined);
  assert.equal(zombieProfession("brute",look,7),"firefighter");
});

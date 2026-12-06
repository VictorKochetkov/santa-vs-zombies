import { test } from "node:test";
import assert from "node:assert/strict";
import { Waves } from "../src/waves.ts";
import { randomGenerator } from "../src/world.ts";
import { zombieProfession, zombieVariation } from "../src/zombie-variation.ts";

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
  while (waves.number <= 30) {
    const arrival = waves.next(1/60, origin, origin, true, () => true);
    if (!arrival) continue;
    const look = zombieVariation(++id,4103);
    if (look.uniform && arrival.kind in seen) {
      assert.ok(look.uniformRoll >= 0 && look.uniformRoll < 1);
      seen[arrival.kind].add(zombieProfession(arrival.kind,look));
    }
  }
  assert.deepEqual(seen.runner, new Set(["chef","soldier"]));
  assert.deepEqual(seen.walker, new Set(["police","doctor","clown"]));
  assert.deepEqual(seen.brute, new Set(["firefighter","hockeyPlayer","bearMascot"]));
});

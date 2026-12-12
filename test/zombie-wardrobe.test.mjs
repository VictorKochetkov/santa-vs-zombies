import { test } from "node:test";
import assert from "node:assert/strict";
import { zombieWardrobe } from "../src/zombie-wardrobe.ts";
import { zombieVariation } from "../src/zombie-variation.ts";

test("zombie clothing is stable across rebuilds and independent of spawn order", () => {
  const ids = [7, 32, -13, 0, 148];
  const outfits = ids.map(id => zombieWardrobe(id,4103));
  assert.deepEqual(ids.toReversed().map(id => zombieWardrobe(id,4103)).reverse(),outfits);
  assert.notDeepEqual(ids.map(id => zombieWardrobe(id,4104)),outfits);
});

test("a repeated jacket and head can have different clothing, snow and accessories", () => {
  const outfits = [];
  for (let id=1;id<=1200;id++) {
    const look = zombieVariation(id,4103);
    if (!look.uniform && look.jacket===0 && look.head===0) outfits.push(zombieWardrobe(id,4103));
  }
  for (const key of ["jacket","trousers","headwear"]) {
    assert.ok(new Set(outfits.map(o=>o[key].join())).size>=3);
    assert.ok(outfits.some(o=>o[key].every(c=>c===1)));
  }
  assert.ok(outfits.some(o=>!o.scarf && !o.bandage && !o.snow));
  assert.ok(outfits.some(o=>o.scarf));
  assert.ok(outfits.some(o=>o.bandage));
  assert.ok(outfits.some(o=>o.snow>.3));
});

test("light fabrics stay near neutral without changing the other choices", () => {
  for (let id=0;id<100;id++) {
    const {jacket, ...other}=zombieWardrobe(id,77,true);
    assert.ok(Math.max(...jacket)-Math.min(...jacket)<.17);
    assert.deepEqual({...other,jacket:zombieWardrobe(id,77).jacket},zombieWardrobe(id,77));
  }
});

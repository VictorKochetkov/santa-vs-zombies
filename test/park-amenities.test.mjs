import { test } from "node:test";
import assert from "node:assert/strict";
import { avenueBend, blocksPassage, crossOffset, fixtureSearchRadius, heightAt, parkFixtures, parkSite, parkTree, plazaCenter, rinkHalfLength, rinkHalfWidth, isRinkIce, roundRinkRadius } from "../src/park-layout.ts";
import { chunkSize, SpatialIndex, WinterWorld } from "../src/world.ts";

test("park amenities leave alleys and Christmas squares open", () => {
  const world = new WinterWorld(parkTree);
  const kinds = new Set();
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
    const cell = {x, z};
    const site = parkSite(cell);
    if (!site) continue;
    kinds.add(site.kind);
    assert.equal(plazaCenter(cell), undefined);
    const fixtures = parkFixtures(cell);
    for (let offset = -chunkSize/2; offset < chunkSize/2; offset += .5) {
      const row = z * chunkSize + offset;
      const avenue = {x: x * chunkSize + avenueBend(row), z: row};
      const crossing = {x: x * chunkSize + offset, z: z * chunkSize + crossOffset};
      assert.ok(fixtures.every(f => !blocksPassage(avenue, f) && !blocksPassage(crossing, f)));
    }
    const index = new SpatialIndex(3);
    for (const f of fixtures) index.add(f);
    for (const f of fixtures) {
      for (const p of [{x:f.x+.02,z:f.z+2.28}, {x:f.x+1.4,z:f.z}, f]) {
        if (blocksPassage(p, f)) assert.ok(index.nearby(p, fixtureSearchRadius).includes(f));
      }
    }
    for (const tree of world.get(cell).trees) assert.ok(!fixtures.some(f => blocksPassage(tree, f)));
  }
  assert.deepEqual(kinds, new Set(["kiosk","rink","roundRink","parking"]));
});

test("open skating ice has a circular edge and no boards", () => {
  const cell = {x:-1,z:-1};
  const site = parkSite(cell);
  assert.equal(site.kind,"roundRink");
  assert.ok(isRinkIce({x:site.x+roundRinkRadius-.01,z:site.z}));
  assert.ok(!isRinkIce({x:site.x+roundRinkRadius*.8,z:site.z+roundRinkRadius*.8}));
  assert.ok(parkFixtures(cell).every(f=>f.kind!=="board"));
});

test("rink has level ice, solid boards, and four open entrances", () => {
  const cell = {x: -1, z: 0};
  const site = parkSite(cell);
  assert.equal(site.kind, "rink");
  const fixtures = parkFixtures(cell);
  const clear = (dx, dz) => fixtures.every(f => !blocksPassage({x:site.x+dx, z:site.z+dz}, f));
  for (let d = -rinkHalfWidth-1; d <= rinkHalfWidth+1; d += .1) assert.ok(clear(d,0));
  for (let d = -rinkHalfLength-1; d <= rinkHalfLength+1; d += .1) assert.ok(clear(0,d));
  for (const sign of [-1,1]) {
    assert.equal(clear(sign * rinkHalfWidth, 3.2), false);
    assert.equal(clear(2.1, sign * rinkHalfLength), false);
  }
  for (const dx of [-2.5, 0, 2.5]) for (const dz of [-5, 0, 5]) {
    assert.ok(Math.abs(heightAt(site.x + dx, site.z + dz) - heightAt(site.x, site.z)) < .003);
  }
});

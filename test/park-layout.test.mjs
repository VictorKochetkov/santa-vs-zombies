import { test } from "node:test";
import assert from "node:assert/strict";
import { avenueBend, blocksPassage, crossOffset, parkFixtures, parkTree, pathEdge, plazaCenter, plazaRadius } from "../src/park-layout.ts";
import { chunkSize, WinterWorld } from "../src/world.ts";

test("park paths continue across all cell boundaries and stay clear of furniture and trunks", () => {
  const park = new WinterWorld(parkTree);
  for (const cell of [{x:0,z:0},{x:-1,z:0},{x:1,z:0}]) {
    const fixtures = parkFixtures(cell);
    for (let i=-chunkSize/2;i<chunkSize/2;i+=.25) {
      const z=cell.z*chunkSize+i;
      const avenue={x:cell.x*chunkSize+avenueBend(z),z};
      const crossing={x:cell.x*chunkSize+i,z:cell.z*chunkSize+crossOffset};
      for (const p of [avenue,crossing]) {
        assert.ok(pathEdge(p.x,p.z)<-1.6);
        assert.ok(fixtures.every(f=>!blocksPassage(p,f)));
      }
    }
    assert.ok(park.get(cell).trees.every(tree=>pathEdge(tree.x,tree.z)>2.1));
    assert.ok(fixtures.every(f=>blocksPassage(f,f)));
  }
});

test("square approaches connect with a clear loop around a solid central tree", () => {
  const park = new WinterWorld(parkTree);
  const cell = {x: 0, z: 1};
  const center = plazaCenter(cell);
  assert.ok(center);
  const fixtures = parkFixtures(cell);
  assert.equal(fixtures.filter(f => f.kind === "spruce").length, 1);
  assert.ok(fixtures.some(f => blocksPassage(center, f)));
  function clear(x, z) {
    assert.ok(pathEdge(x, z) < 0);
    assert.ok(fixtures.every(f => !blocksPassage({x, z}, f)));
  }
  for (let i = 0; i < 80; i++) {
    const a = i * 2 * Math.PI / 80;
    for (const r of [2.4, 4.5, 5.6]) clear(center.x + r * Math.cos(a), center.z + r * Math.sin(a));
  }
  for (const sign of [-1, 1]) {
    for (let d = 3; d < chunkSize/2; d += .25) {
      clear(center.x + sign * d, cell.z * chunkSize + crossOffset);
      const z = center.z + sign * d;
      if (z >= (cell.z + .5) * chunkSize) continue;
      clear(center.x + avenueBend(z), z);
    }
  }
  assert.ok(park.get(cell).trees.every(t => Math.hypot(center.x - t.x, center.z - t.z) > plazaRadius));
});

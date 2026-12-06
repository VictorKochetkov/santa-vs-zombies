import { test } from "node:test";
import assert from "node:assert/strict";
import { avenueBend, blocksPassage, crossOffset, parkFixtures } from "../src/park-layout.ts";
import { chunkSize } from "../src/world.ts";

test("winter landmarks leave through routes open and the carousel has a solid platform", () => {
  const seen = new Set();
  for (let x=-4;x<=4;x++) for (let z=-4;z<=4;z++) {
    const details=parkFixtures({x,z}).filter(f=>["berries","snowman","postbox","carousel"].includes(f.kind));
    for (const f of details) {
      seen.add(f.kind);
      assert.ok(blocksPassage(f,f));
      if (f.kind==="carousel") assert.ok(blocksPassage({x:f.x+1.9,z:f.z},f));
      for (let offset=-chunkSize/2;offset<=chunkSize/2;offset+=.4) {
        const row=z*chunkSize+offset;
        assert.ok(!blocksPassage({x:x*chunkSize+avenueBend(row),z:row},f));
        assert.ok(!blocksPassage({x:x*chunkSize+offset,z:z*chunkSize+crossOffset},f));
      }
    }
  }
  assert.equal(seen.size,4);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksPassage, parkDistrict, parkFixtures, pathEdge, plazaCenter } from "../src/park-layout.ts";
const sampleRadius = 6;

test("holiday displays leave routes and neighbouring fixtures clear throughout the park", () => {
  const kinds = new Set();
  for(let x=-sampleRadius;x<=sampleRadius;x++) for(let z=-sampleRadius;z<=sampleRadius;z++) {
    const cell={x,z}, fixtures=parkFixtures(cell);
    const ornaments=fixtures.filter(f=>["reindeer","sleigh","fawn"].includes(f.kind));
    if(plazaCenter(cell)) assert.ok(ornaments.some(f=>f.kind==="sleigh") && ornaments.some(f=>f.kind==="reindeer"));
    if(parkDistrict(cell)==="woodland" && ornaments.length) assert.deepEqual(ornaments.map(f=>f.kind),["reindeer","fawn"]);
    for(const f of ornaments) {
      kinds.add(f.kind);
      assert.ok(pathEdge(f.x,f.z)>1.3);
      assert.ok(blocksPassage(f,f));
      assert.ok(fixtures.every(other=>other===f || !blocksPassage(f,other)));
      assert.ok(!blocksPassage({x:f.x+1.15,z:f.z},f));
    }
  }
  assert.equal(kinds.size,3);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksPassage, heightAt, parkDistrict, parkFixtures, parkTree, pathEdge } from "../src/park-layout.ts";
import { WinterWorld } from "../src/world.ts";
const sampleRadius = 6;

test("both woodland hot dog trailers have a level pitch and an accessible serving window", () => {
  const woods = c => parkDistrict(c) === "woodland";
  const world = new WinterWorld(parkTree, woods);
  let count = 0;
  for (let x = -sampleRadius; x <= sampleRadius; x++) {
    for (let z = -sampleRadius; z <= sampleRadius; z++) {
      const cell = {x, z}, fixtures = parkFixtures(cell);
      for (const trailer of fixtures.filter(f => f.kind === "hotdogTrailer")) {
        count++;
        assert.ok(woods(cell));
        assert.ok(blocksPassage(trailer, trailer));
        assert.ok(blocksPassage({x:trailer.x, z:trailer.z+2.55}, trailer));
        for (const dz of [-1.5, 0, 1.5]) {
          const window = {x:trailer.x-trailer.side*1.72, z:trailer.z+dz};
          assert.ok(fixtures.every(f => !blocksPassage(window, f)));
          assert.ok(pathEdge(window.x, window.z) < 0);
          assert.ok(world.get(cell).trees.every(p => Math.hypot(p.x-window.x, p.z-window.z) > 1.0));
          assert.ok(Math.abs(heightAt(window.x, window.z)-heightAt(trailer.x, trailer.z)) < .055);
        }
      }
    }
  }
  assert.equal(count, 2);
});

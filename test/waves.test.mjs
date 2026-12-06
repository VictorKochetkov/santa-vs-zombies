import { test } from "node:test";
import assert from "node:assert/strict";
import { Waves } from "../src/waves.ts";
import { randomGenerator } from "../src/world.ts";

const origin = { x: 0, z: 0 };

test("a wave has nearby scouts, a denser main group, then a gap before the next wave", () => {
  for (const seed of [13, 61, 255]) {
    const waves = new Waves(randomGenerator(seed));
    waves.begin(origin);
    const entries = [];
    let time = 0;
    while (waves.number === 1 && time < 40) {
      time += 1/60;
      const point = waves.next(1/60, origin, origin, true, () => true);
      if (point) entries.push({ ...point, time });
    }
    assert.equal(waves.number, 2);
    assert.equal(entries.length, 4);
    const [first, second] = entries;
    assert.ok(Math.hypot(first.x - second.x, first.z - second.z) < 2);
    assert.ok(second.time - first.time > .7);
    assert.ok(entries[3].time - entries[2].time < .5);
    assert.ok(time - entries.at(-1).time >= 6);
    assert.ok(entries.every(p => Math.hypot(p.x, p.z) >= 12));
  }
});

test("blocked entrances do not stall waves or build up a backlog", () => {
  const waves = new Waves(randomGenerator(19));
  waves.begin(origin);
  for (let frame=0; frame<3000; frame++) {
    assert.equal(waves.next(1/60, origin, origin, true, () => false), undefined);
  }
  assert.ok(waves.number >= 3);
  const arrivals = [];
  for (let frame=0; frame<1200; frame++) {
    const entry = waves.next(1/60, origin, origin, true, point => point.x > 3);
    if (entry) {
      assert.ok(entry.x > 3);
      arrivals.push(frame);
    }
  }
  assert.ok(arrivals.length > 3);
  assert.ok(arrivals.slice(1).every((time,i) => time - arrivals[i] >= 10));
});


test("a full crowd holds its next arrival until a place opens", () => {
  const waves = new Waves(randomGenerator(19));
  waves.begin(origin);
  for (let i=0; i<1800; i++) waves.next(1/60, origin, origin, false, () => true);
  assert.equal(waves.pending, 4);
  let arrivals = 0;
  for (let i=0; i<30; i++) if (waves.next(1/60, origin, origin, true, () => true)) arrivals++;
  assert.equal(arrivals, 1);
});

test("later waves reach both sides of a retreating Santa", () => {
  const waves = new Waves(randomGenerator(41));
  const move = {x:0,z:1};
  waves.begin(move);
  let front=false, rear=false;
  while (waves.number<=8) {
    const number=waves.number;
    const entry=waves.next(.1,origin,move,true,()=>true);
    if(number!==8 || !entry) continue;
    if(entry.z>9) front=true;
    if(entry.z < -9) rear=true;
  }
  assert.ok(front && rear);
});

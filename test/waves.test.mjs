import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignTotal, Waves } from "../src/waves.ts";
import { randomGenerator } from "../src/world.ts";

const origin = { x: 0, z: 0 };

test("two introductory waves give way to larger, more closely spaced groups", () => {
  const waves = new Waves(() => .5);
  waves.begin(origin);
  const sizes = [], limits = [], scoutGaps = [];
  let arrivals = 0, firstScout = 0;
  for (let frame = 0; !waves.finished && frame < 60 * 900; frame++) {
    if (sizes.length < waves.number) {
      sizes.push(waves.pending);
      limits.push(waves.pursuitLimit);
    }
    const entry = waves.next(1/60, origin, origin, true, () => true);
    if (!entry) continue;
    arrivals++;
    const member = sizes.at(-1) - waves.pending;
    if (member === 1) firstScout = frame;
    if (member === 2) scoutGaps.push(frame - firstScout);
  }
  assert.deepEqual(sizes.slice(0, 6), [3, 5, 11, 16, 21, 26]);
  assert.deepEqual(limits.slice(0, 6), [8, 9, 11, 14, 16, 18]);
  assert.equal(scoutGaps[0], scoutGaps[1]);
  for (let i = 2; i < 6; i++) assert.ok(scoutGaps[i] < scoutGaps[i-1]);
  assert.equal(sizes.at(-1), 112);
  assert.equal(campaignTotal, 1000);
  assert.equal(arrivals, campaignTotal);
  assert.equal(waves.remainingArrivals, 0);
});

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
    assert.equal(entries.length, 3);
    const [first, second] = entries;
    assert.ok(Math.hypot(first.x - second.x, first.z - second.z) < 2);
    assert.ok(second.time - first.time > .7);
    assert.ok(entries[2].time > second.time);
    assert.ok(time - entries.at(-1).time >= 6);
    assert.ok(entries.every(p => Math.hypot(p.x, p.z) >= 12));
  }
});

test("blocked entrances preserve all 1,000 arrivals without a burst when they reopen", () => {
  const waves = new Waves(randomGenerator(19));
  waves.begin(origin);
  for (let frame=0; frame<3000; frame++) {
    assert.equal(waves.next(1/60, origin, origin, true, () => false), undefined);
  }
  assert.ok(waves.number >= 3);
  assert.equal(waves.remainingArrivals, 1000);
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
  let total = arrivals.length;
  let blockedLast = false;
  for (let tick=0; !waves.finished && tick<20000; tick++) {
    const block = total === 999 && !blockedLast;
    if (waves.next(.1, origin, origin, true, () => {
      if (block) blockedLast = true;
      return !block;
    })) total++;
    assert.equal(waves.remainingArrivals, 1000-total);
  }
  assert.ok(blockedLast && waves.finished);
  assert.equal(total, 1000);
});


test("a full crowd holds its next arrival until a place opens", () => {
  const waves = new Waves(randomGenerator(19));
  waves.begin(origin);
  for (let i=0; i<1800; i++) waves.next(1/60, origin, origin, false, () => true);
  assert.equal(waves.pending, 3);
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

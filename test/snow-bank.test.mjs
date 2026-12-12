import test from "node:test";
import assert from "node:assert/strict";
import { bankShape, SnowBank, row } from "../src/snow-bank.ts";
import { heightAt, pathEdge } from "../src/park-layout.ts";

test("drifts follow the terrain and stay clear of paths and ice", () => {
  assert.equal(bankShape(0,0),undefined);
  let tested=0;
  for(let col=-2;col<=2;col++) for(let line=-2;line<=2;line++) {
    const shape=bankShape(col,line);
    if (!shape) continue;
    const bank=new SnowBank(shape);
    for(let i=0;i<bank.depth.length;i++) {
      const x=bank.positions[i*3],z=bank.positions[i*3+2];
      assert.ok(Math.abs(bank.floor[i]-heightAt(x,z)) < .00001);
      if (pathEdge(x,z)<-.13) assert.equal(bank.depth[i],0);
      if (i%row===0 || i%row===row-1) assert.equal(bank.depth[i],0);
      if (bank.depth[i]>.1) tested++;
    }
  }
  assert.ok(tested>100);
});

test("a boot cuts a groove with raised edges and snowfall restores the original profile", () => {
  const bank=new SnowBank(bankShape(-2,-2));
  const positions=bank.positions.slice();
  const peak=bank.depth.indexOf(Math.max(...bank.depth));
  const x=positions[3*peak], z=positions[3*peak+2];
  bank.press(x,z,.5);
  assert.equal(bank.disturbed,false);
  bank.press(x,z,.12);
  const shallow=bank.powderAt(x,z);
  for(let pass=0;pass<3;pass++)
    for(let step=-5;step<=5;step++) bank.press(x+step*.09,z,0);
  assert.ok(shallow>bank.powderAt(x,z));
  assert.ok(bank.rim.some(h=>h>.01));
  assert.ok(bank.cut.every((h,i)=>h<=bank.depth[i]));
  for(let i=-2;i<=2;i++) assert.ok(bank.cut[peak+i]>.05);
  const before=bank.cut[peak];
  bank.fill(.03);
  assert.ok(bank.cut[peak]<before && bank.cut[peak]>0);
  bank.fill(.5);
  assert.equal(bank.disturbed,false);
  assert.deepEqual(bank.positions,positions);
});

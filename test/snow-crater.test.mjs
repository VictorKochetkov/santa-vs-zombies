import test from "node:test";
import assert from "node:assert/strict";
import { bankShape, SnowBank } from "../src/snow-bank.ts";
import { craterSurface } from "../src/snow-crater.ts";
import { heightAt, parkSite } from "../src/park-layout.ts";

test("a crater displaces powder permanently through footstep refill and streaming",()=>{
  const shape=bankShape(-2,-2);
  const bank=new SnowBank(shape);
  const peak=bank.depth.indexOf(Math.max(...bank.depth));
  const at={x:bank.positions[3*peak],z:bank.positions[3*peak+2]};
  const original=bank.depth.slice();
  bank.press(at.x,at.z,0);
  bank.crater(at);
  assert.equal(bank.powderAt(at.x,at.z),0);
  assert.ok(bank.depth.some((d,i)=>d===original[i] && d>.04));
  bank.press(at.x+.64,at.z,0);
  bank.fill(1);
  const rebuilt=new SnowBank(shape);
  rebuilt.crater(at);
  assert.deepEqual(bank.positions,rebuilt.positions);
  assert.ok(bank.cut.every((cut,i)=>cut<=bank.depth[i]));
});

test("soot follows the slope and only snow has a raised edge",()=>{
  for(const [at,snow] of [[{x:-4.6,z:-2},true],[{x:0,z:0},false],[parkSite({x:-1,z:0}),false]]) {
    const {positions,colors}=craterSurface(at);
    const lift=[];
    for(let j=0;j<positions.length;j+=3) {
      const x=positions[j], z=positions[j+2];
      lift.push(positions[j+1]-heightAt(x,z));
    }
    assert.ok(Math.min(...lift)>.005);
    assert.ok(snow ? Math.max(...lift)>.08 : Math.max(...lift)<.007);
    const center=(lift.length-1)/2;
    assert.ok(colors[center*4]<.2 && colors[center*4+3]>.9);
    assert.equal(colors[3],0);
  }
});

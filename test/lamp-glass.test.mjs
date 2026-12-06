import test from "node:test";
import assert from "node:assert/strict";
import { FixtureDamage,fixtureKey } from "../src/snowman-damage.ts";
import { paneDistance,paneCenter } from "../src/lamp-glass.ts";
import { heightAt,parkFixtures } from "../src/park-layout.ts";

test("only glass hits extinguish a lantern, once, without removing its post",()=>{
  const [lamp,neighbor]=parkFixtures({x:0,z:0}).filter(f=>f.kind==="lamp");
  const y=heightAt(lamp.x,lamp.z), damage=new FixtureDamage(), events=[];
  damage.changed=(key,dir)=>events.push([key,dir]);
  function shoot(h,offset=0,end=1){
    damage.shoot({x:lamp.x-1,y:y+h,z:lamp.z+offset},{x:lamp.x+end,y:y+h,z:lamp.z+offset});
  }
  shoot(1.7); shoot(3.69); shoot(paneCenter,.23); shoot(paneCenter,0,-.4);
  assert.equal(events.length,0);
  assert.equal(paneDistance(lamp,{...lamp,y:y+4},{x:0,y:-1,z:0},2),undefined);
  shoot(paneCenter); shoot(paneCenter);
  assert.deepEqual(events,[[fixtureKey(lamp),{x:1,y:0,z:0}]]);
  assert.equal(damage.cleared(lamp),false);
  assert.equal(damage.broken.has(fixtureKey(neighbor)),false);
  const lateJoin=new FixtureDamage(); lateJoin.reset([...damage.broken]);
  assert.ok(lateJoin.broken.has(fixtureKey(lamp)));
  damage.reset(); assert.equal(damage.broken.size,0);
});

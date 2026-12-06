import {test} from "node:test";
import assert from "node:assert/strict";
import {parkDistrict, parkFixtures, parkTree, pathEdge, trailBend, avenueBend, heightAt, blocksPassage} from "../src/park-layout.ts";
import {WinterWorld} from "../src/world.ts";

test("the woodland trail curves between clear entrances and supports a denser grove",()=>{
  const cell={x:-1,z:1}, cx=-24,cz=24;
  assert.equal(parkDistrict(cell),"woodland");
  const world = new WinterWorld(parkTree,c=>parkDistrict(c)==="woodland");
  assert.ok(world.get(cell).trees.length>=10);
  let min=Infinity,max=-Infinity;
  for(let w=-12;w<=12;w+=.25) {
    const z=cz+w,x=cx+avenueBend(z)+6.4*trailBend(w);
    assert.ok(pathEdge(x,z)<-1.6);
    const h=heightAt(x,z);min=Math.min(h,min);max=Math.max(h,max);
  }
  assert.ok(max-min>.65 && max-min<4.2);
  assert.ok(Math.abs(trailBend(-12))+Math.abs(trailBend(12))<1e-8);
  assert.ok(world.get(cell).trees.every(p=>pathEdge(p.x,p.z)>=2.15));
});
test("large parking has two level rows and unobstructed through lanes",()=>{
  const c={x:0,z:-1},items=parkFixtures(c),cars=items.filter(f=>f.kind==="car");
  assert.equal(parkDistrict(c),"lot");assert.ok(cars.length>=6);
  assert.equal(new Set(cars.map(p=>p.z)).size,2);
  for(let u=-10;u<=10;u+=.25) {
    assert.ok(items.every(f=>!blocksPassage({x:u,z:-24},f)&&!blocksPassage({x:0,z:-24+u},f)));
  }
  const h=heightAt(0,-24);
  for(const car of cars)assert.ok(Math.abs(heightAt(car.x,car.z)-h)<.01);
});

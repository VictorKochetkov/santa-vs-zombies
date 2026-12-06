import {test} from "node:test";
import assert from "node:assert/strict";
import {parkDistrict, parkFixtures, parkTree, pathEdge, trailBend, avenueBend, heightAt, blocksPassage, carYaw, parkingRow, baySpacing} from "../src/park-layout.ts";
import {chunkSize, WinterWorld} from "../src/world.ts";

test("the woodland trail curves between clear entrances and supports a denser grove",()=>{
  const cell={x:-1,z:1}, cx=-chunkSize,cz=chunkSize;
  assert.equal(parkDistrict(cell),"woodland");
  const world = new WinterWorld(parkTree,c=>parkDistrict(c)==="woodland");
  assert.ok(world.get(cell).trees.length>=10);
  let min=Infinity,max=-Infinity;
  for(let w=-chunkSize/2;w<=chunkSize/2;w+=.25) {
    const z=cz+w,x=cx+avenueBend(z)+6.4*trailBend(w);
    assert.ok(pathEdge(x,z)<-1.6);
    const h=heightAt(x,z);min=Math.min(h,min);max=Math.max(h,max);
  }
  assert.ok(max-min>.65 && max-min<4.2);
  assert.ok(Math.abs(trailBend(-chunkSize/2))+Math.abs(trailBend(chunkSize/2))<1e-8);
  assert.ok(world.get(cell).trees.every(p=>pathEdge(p.x,p.z)>=2.15));
});
test("large parking has two level rows and unobstructed through lanes",()=>{
  const c={x:0,z:-1},items=parkFixtures(c),cars=items.filter(f=>f.kind==="car");
  assert.equal(parkDistrict(c),"lot");assert.ok(cars.length>=6);
  assert.deepEqual(cars,parkFixtures(c).filter(f=>f.kind==="car"));
  for (const row of [-1,1]) {
    const parked=cars.filter(car=>Math.sign(car.z+chunkSize)===row);
    assert.ok(new Set(parked.map(p=>p.z)).size>1);
    assert.ok(parked.some(p=>Math.abs(p.tilt)>.035));
    for (const car of parked) {
      assert.ok(Math.abs(car.z+chunkSize-row*parkingRow)<=.28);
      assert.ok(Math.abs(car.x-Math.round(car.x/baySpacing)*baySpacing)<=.17);
      const yaw=carYaw(car), x=car.x+2.25*Math.sin(yaw), z=car.z+2.25*Math.cos(yaw);
      assert.ok(blocksPassage({x,z},car));
    }
  }
  for(let u=-10;u<=10;u+=.25) {
    assert.ok(items.every(f=>!blocksPassage({x:u,z:-chunkSize},f)&&!blocksPassage({x:0,z:-chunkSize+u},f)));
  }
  const h=heightAt(0,-chunkSize);
  for(const car of cars)assert.ok(Math.abs(heightAt(car.x,car.z)-h)<.01);
});

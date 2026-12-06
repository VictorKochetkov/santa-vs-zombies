import test from "node:test";
import assert from "node:assert/strict";
import { FixtureDamage } from "../src/snowman-damage.ts";
import { heightAt,parkFixtures } from "../src/park-layout.ts";

for(const [kind,height,count] of [["bench",.73,3],["parkingSign",2,2],["postbox",1,2]]) {
  test(kind+" breaks once after direct hits and reappears after reset",()=>{
    let item;
    for(let x=-9;x<=9 && !item;x++) for(let z=-9;z<=9 && !item;z++)
      item=parkFixtures({x,z}).find(f=>f.kind===kind);
    assert.ok(item);
    const state=new FixtureDamage(), events=[];
    state.changed=(key,dir)=>events.push(dir);
    const shoot=(h,offset=0)=>state.shoot({x:item.x-1,z:item.z+offset,y:heightAt(item.x,item.z)+h},
      {x:item.x+1,z:item.z+offset,y:heightAt(item.x,item.z)+h});
    for(let i=0;i<count;i++){shoot(3);shoot(height,1.4);}
    for(let i=1;i<count;i++)shoot(height);
    assert.equal(state.cleared(item),false);
    shoot(height); shoot(height);
    assert.deepEqual(events,[{x:1,y:0,z:0}]);
    assert.ok(state.cleared(item));
    state.reset(); assert.equal(state.cleared(item),false);
  });
}

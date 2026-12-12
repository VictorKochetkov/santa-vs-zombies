import {test} from "node:test";
import assert from "node:assert/strict";
import {Defense} from "../src/defense.ts";
import {chunkSize} from "../src/world.ts";
import {parkDistrict,parkFixtures,parkSite,santaStart,pathEdge,plazaCenter,woodedCell} from "../src/park-layout.ts";
import {outerParkCell,parkHalfSize,fenceEdges,insideFence} from "../src/park-perimeter.ts";

test("the fence makes a single closed loop, bordering forest on every side",()=>{
  const ends=new Map();
  for(let x=-outerParkCell;x<=outerParkCell;x++) for(let z=-outerParkCell;z<=outerParkCell;z++) {
    for(const edge of fenceEdges({x,z})){
      const start=edge.x+":"+edge.z;
      assert.ok(!ends.has(start));
      ends.set(start,(edge.x+chunkSize*edge.dx)+":"+(edge.z+chunkSize*edge.dz));
      const outside={x:x+edge.dz,z:z-edge.dx};
      assert.equal(parkDistrict(outside),"forest");
      assert.ok(woodedCell(outside));
      assert.deepEqual(parkFixtures(outside),[]);
      assert.equal(parkSite(outside),undefined);
      assert.equal(plazaCenter(outside),undefined);
      assert.equal(pathEdge(outside.x*chunkSize,outside.z*chunkSize),Infinity);
    }
  }
  const n=4*(2*outerParkCell+1);
  assert.equal(ends.size,n);
  const first=ends.keys().next().value;
  let p=first;
  for(let i=0;i<n;i++){const next=ends.get(p);assert.ok(next);ends.delete(p);p=next;}
  assert.equal(p,first);
});

test("Santa, supplies and the horde stay inside when running into a corner",()=>{
  const game=new Defense();
  game.player={x:parkHalfSize-1,z:parkHalfSize-1};
  game.start();
  for(let i=0;i<180;i++) {
    game.step(1/60,{move:{x:.707,z:.707},fire:false});
    assert.ok(insideFence(game.player));
    for(const p of [...game.zombies,game.weaponDrop,game.ammoCrate].filter(Boolean)) assert.ok(insideFence(p));
  }
  assert.ok(game.player.x>parkHalfSize-.5 && game.player.z>parkHalfSize-.5);
});

test("each destination occurs exactly once inside the fence",()=>{
  const destinations = [];
  for(let x=-outerParkCell;x<=outerParkCell;x++) for(let z=-outerParkCell;z<=outerParkCell;z++){
    const cell={x,z};
    const fixtures=parkFixtures(cell);
    const landmark=fixtures.find(f=>["carousel","hotdogTrailer","fawn"].includes(f.kind));
    destinations.push(parkSite(cell)?.kind ?? (plazaCenter(cell) ? "plaza" : landmark?.kind ?? parkDistrict(cell)));
  }
  assert.deepEqual(destinations.sort(),["carousel","fawn","hotdogTrailer","kiosk","lot","parking","plaza","rink","roundRink"]);
});

test("Santa can start inside the perimeter even at the ends of each spawn list",()=>{
  for(const group of [.01,.26,.51,.76]){
    for(const index of [0,.999999]){
      const rolls=[group,index];
      assert.ok(insideFence(santaStart(undefined,()=>rolls.shift())));
    }
  }
});

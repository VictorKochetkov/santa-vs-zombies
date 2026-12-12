import {test} from "node:test";
import assert from "node:assert/strict";
import {FixtureDamage,fixtureKey} from "../src/snowman-damage.ts";
import {blackoutKey,structureDistance} from "../src/structure-hit.ts";
import {CarDamage,litHeadlights} from "../src/car-damage.ts";
import {heightAt,parkFixtures} from "../src/park-layout.ts";
import {Match} from "../server/match.mjs";

const center=parkFixtures({x:0,z:0});
const kiosk=center.find(f=>f.kind==="kiosk");
const ride=parkFixtures({x:1,z:-1}).find(f=>f.kind==="carousel");
const across={x:-1,y:0,z:0};
const start=(f,h=1.4)=>({x:f.x+4,y:heightAt(f.x,f.z)+h,z:f.z});

for(const f of [kiosk,ride]) {
  test(f.kind+" loses power, stays solid, then collapses and resets",()=>{
    const damage=new FixtureDamage(), a=start(f);
    const target=damage.pickStructure([f],a,across,8);
    assert.ok(target.distance>0);
    assert.equal(damage.pickStructure([f],a,across,target.distance-.001),undefined);
    const shoot=()=>damage.shoot(a,target.point);
    shoot();
    assert.equal(damage.broken.has(blackoutKey(f)),false);
    shoot();
    assert.ok(damage.broken.has(blackoutKey(f)));
    damage.reset([...damage.broken]);
    for(let i=0;i<5;i++)shoot();
    assert.equal(damage.cleared(f),false);
    shoot();
    assert.ok(damage.broken.has(fixtureKey(f)));
    assert.ok(damage.cleared(f));
    assert.equal(damage.pickStructure([f],a,across,8),undefined);
    damage.reset();
    assert.equal(damage.cleared(f),false);
    assert.ok(damage.pickStructure([f],a,across,8));
  });

  test("co-op stops at the "+f.kind+" before a zombie and reports power loss once",()=>{
    const m=new Match();
    m.join("tester");
    const p=m.players.get("tester");
    p.hero.player={x:f.x+4,z:f.z};
    const zombie={x:f.x-3,z:f.z,id:-7,health:1,kind:"walker",facing:0,speed:.7,flash:0};
    m.world.zombies.push(zombie);
    p.input={move:{x:0,z:0},aim:-Math.PI/2,fire:true};
    p.last=Date.now();
    const breaks=[];
    for(let i=0;i<24;i++){
      m.step(1/30);
      const s=m.snapshot();
      for(const {shot} of s.shots) {
        assert.equal(shot.hit,false);
        assert.ok(shot.to.x>f.x-1.1);
      }
      breaks.push(...s.breaks);
      if(breaks.length)break;
    }
    assert.equal(zombie.health,1);
    assert.deepEqual(breaks.map(([key])=>key),[blackoutKey(f)]);
    assert.deepEqual(m.snapshot().breaks,[]);
  });
}

test("openings between the canopy and deck stay clear of the central column",()=>{
  const a={...start(ride),z:ride.z+1.7};
  assert.equal(structureDistance(ride,a,across,8),undefined);
  assert.ok(structureDistance(ride,{...a,y:a.y+1.3},across,8)>0);
  assert.ok(structureDistance(kiosk,start(kiosk),across,8)>4);
});

test("map board and posts break together, hits below the panel miss",()=>{
  const map=center.find(f=>f.kind==="map"), damage=new FixtureDamage();
  for(const h of [.28,.28,1.4,1.4,.28]){
    const p=start(map,h);
    damage.shoot(p,{...p,x:map.x-1});
  }
  assert.equal(damage.cleared(map),false);
  const post={...start(map,.28),z:map.z+.60};
  damage.shoot(post,{...post,x:map.x-1});
  assert.ok(damage.cleared(map));
});

test("only distinct body marks count towards a stalled engine",()=>{
  const damage=new CarDamage(),key="test";
  const hit=x=>({key,point:{x,y:.65,z:0},normal:across});
  damage.record({...hit(0),pane:0});
  damage.record({...hit(0),headlight:"left"});
  for(let i=0;i<7;i++) {
    damage.record(hit(i*.1));
    damage.record(hit(i*.1));
  }
  const state=damage.byCar.get(key);
  assert.equal(litHeadlights(true,state),2);
  damage.record(hit(.7));
  assert.ok(state.stalled);
  assert.equal(litHeadlights(true,state),0);
  damage.clear();
  assert.equal(litHeadlights(true,damage.byCar.get(key)),3);
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {CarDamage,litHeadlights} from "../src/car-damage.ts";
import {heightAt,parkFixtures} from "../src/park-layout.ts";
import {Match} from "../server/match.mjs";

for(const side of [-1,1])test("independent glass, persistent holes and finite shot range, orientation "+side,()=>{
  const damage=new CarDamage(), car={x:7,z:-3,side,kind:"car"}, floor=heightAt(car.x,car.z);
  const from=(y,z)=>({x:car.x+side*4,y:floor+y,z:car.z+side*z});
  const ray=(y,z,range=10)=>damage.pick([car],from(y,z),{x:-side,y:0,z:0},range);
  assert.equal(ray(1.2,.3,2),undefined);
  const front=ray(1.2,.3).hit, rear=ray(1.2,-.55).hit;
  assert.notEqual(front.pane,undefined);
  assert.notEqual(front.pane,rear.pane);
  damage.record(front);
  const opposite=ray(1.2,.3).hit;
  assert.notEqual(opposite.pane,front.pane);
  damage.record(opposite);
  assert.equal(ray(1.2,.3),undefined);
  assert.equal(ray(1.2,-.55).hit.pane,rear.pane);
  const metal=ray(.72,.3).hit;
  assert.equal(metal.pane,undefined);
  assert.ok(metal.normal.x*side>.9);
  damage.record(metal);damage.record(metal);
  assert.equal(damage.byCar.get(front.key).holes.length,1);
  damage.clear();
  assert.equal(ray(1.2,.3).hit.pane,front.pane);
});

test("in co-op a closer car receives the shot before the zombie",()=>{
  const m=new Match();
  m.join("driver");
  const car=parkFixtures({x:1,z:0}).find(f=>f.kind==="car");
  const p=m.players.get("driver"), z=car.z+car.side*.3;
  p.hero.player={x:car.x+4,z};
  const zombie={x:car.x-2,z,id:-7,health:1,kind:"walker",facing:0,speed:.7,flash:0};
  m.world.zombies.push(zombie);
  p.input={move:{x:0,z:0},aim:-Math.PI/2,fire:true};
  p.last=Date.now();
  m.step(1/30);
  const shot=m.snapshot().shots[0].shot;
  assert.ok(shot.carHit);
  assert.equal(shot.hit,false);
  assert.equal(zombie.health,1);
  assert.equal(m.carDamage.byCar.get(shot.carHit.key).panes.length,1);
});

for(const side of [-1,1])test("a shot takes out just the lens it hits, orientation "+side,()=>{
  const damage=new CarDamage(), car={x:4,z:9,side,kind:"car",running:true};
  const floor=heightAt(car.x,car.z);
  const aim=(x,zSign=1)=>damage.pick([car],{x:car.x+x*side,y:floor+.70,z:car.z+4*side*zSign},
    {x:0,y:0,z:-side*zSign},7).hit;
  const left=aim(-.54),right=aim(.54);
  assert.equal(left.headlight,"left");
  assert.equal(right.headlight,"right");
  assert.equal(aim(.54,-1).headlight,undefined);
  assert.equal(aim(0).headlight,undefined);
  damage.record(left);damage.record(left);
  const state=damage.byCar.get(left.key);
  assert.deepEqual(state.brokenLights,["left"]);
  assert.equal(litHeadlights(true,state),2);
  assert.equal(aim(-.54).headlight,undefined);
  assert.equal(aim(.54).headlight,"right");
  damage.record(right);
  assert.equal(litHeadlights(true,state),0);
  assert.equal(state.holes.length,0);
  damage.clear();
  assert.equal(litHeadlights(true),3);
  assert.equal(litHeadlights(false),0);
  assert.equal(aim(-.54).headlight,"left");
});

test("small and large parking lots regenerate the same mix of running and stopped cars",()=>{
  for(const cell of [{x:1,z:0},{x:0,z:-1}]) {
    const cars=()=>parkFixtures(cell).filter(f=>f.kind==="car");
    assert.ok(cars().some(c=>c.running));
    assert.ok(cars().some(c=>!c.running));
    assert.deepEqual(cars(),cars());
  }
});

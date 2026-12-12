import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense, pursuitRadius } from "../src/defense.ts";
import { zombieGun, zombieProfession, zombieVariation } from "../src/zombie-variation.ts";
import { weapons } from "../src/weapons.ts";
import { parkHalfSize } from "../src/park-perimeter.ts";
import { randomGenerator } from "../src/world.ts";

const standing = {move:{x:0,z:0},fire:false};
function game() {
  const match = new Defense(()=>true,randomGenerator(32));
  match.start();
  return match;
}
test("the next attack counts down and starts while the previous wave is still alive",()=>{
  const match = game();
  const shown = [];
  for (let frame=0; frame<60*30 && !match.zombies.some(z=>z.waveMember===2); frame++) {
    match.health = 96;
    match.step(1/60,standing);
    if (match.wave===1 && match.breakSeconds!==undefined) {
      assert.equal(match.zombies.filter(z=>z.waveMember===1).length,3);
      if (shown.at(-1)!==match.breakSeconds) shown.push(match.breakSeconds);
    }
  }
  assert.ok(shown[0]>=6 && shown[0]<=9);
  assert.ok(shown.every((n,i)=>!i || shown[i-1]===n+1));
  assert.equal(shown.at(-1),1);
  assert.equal(match.breakSeconds,undefined);
  assert.ok(match.zombies.some(z=>z.waveMember===1));
  assert.ok(match.zombies.some(z=>z.waveMember===2));
});
test("Santa can run sideways, shoot where aimed and reload",()=>{
  const match = game();
  match.zombies.push({kind:"walker",id:900,x:0,z:3,health:2,speed:1,facing:0,flash:0});
  const shot = match.step(1/60,{move:{x:1,z:0},aim:0,fire:true});
  assert.equal(shot.hit,true);
  assert.ok(match.player.x>0 && Math.abs(match.facing)<.1);
  assert.equal(match.kills,0);
  assert.equal(match.ammo,weapons.pistol.capacity-1);
  for (let frame=0;frame<=60*weapons.pistol.interval;frame++) {
    const target = match.zombies.find(z => z.id === 900);
    const aim = Math.atan2(target.x-match.player.x, target.z-match.player.z);
    match.step(1/60,{move:{x:1,z:0},aim,fire:true});
  }
  assert.equal(match.kills,1);
  assert.equal(match.ammo,weapons.pistol.capacity-2);
  match.reload();
  for (let frame=0;frame<86;frame++) match.step(1/60,standing);
  assert.equal(match.ammo,weapons.pistol.capacity);
});
test("contact ends the run and state stops advancing",()=>{
  const match = game();
  for(let i=0;i<1800;i++) match.step(1/60,standing);
  assert.equal(match.phase,"lost");
  const seconds = match.elapsed;
  match.step(1,standing);
  assert.equal(match.elapsed,seconds);
});
test("the horde follows Santa far beyond the starting clearing in all directions",()=>{
  for (const move of [{x:1,z:0},{x:-1,z:0},{x:0,z:1},{x:0,z:-1}]) {
    const match = game();
    for(let i=0;i<2400;i++) {
      match.health = 96;
      match.step(1/60,{move,fire:false});
    }
    assert.ok(match.player.x*move.x + match.player.z*move.z > parkHalfSize - 1);
    // Santa may cross this distance during the break between two waves.
    let metHorde = false;
    for (let frame=0; frame<60*45 && !metHorde; frame++) {
      match.health = 96;
      match.step(1/60,{move,fire:false});
      metHorde = match.zombies.some(z=>z.waveMember && Math.hypot(z.x-match.player.x,z.z-match.player.z)<14);
    }
    assert.ok(metHorde);
    assert.ok(match.zombies.filter(z => z.restingGroup === undefined).every(z=> Math.hypot(z.x-match.player.x,z.z-match.player.z)<pursuitRadius+.1));
    assert.equal(match.kills,0);
  }
});

test("an empty magazine starts one timed reload, including while fire stays held", () => {
  const match = game();
  match.ammo = 1;
  const fire = {...standing, fire:true};
  assert.ok(match.step(1/60, fire));
  assert.equal(match.ammo, 0);
  assert.equal(match.reloadProgress, 0);
  assert.equal(match.step(.5, fire), undefined);
  const halfway = match.reloadProgress;
  assert.ok(halfway > 0 && halfway < 1);
  match.reload();
  assert.equal(match.reloadProgress, halfway);
  assert.equal(match.step(.5, fire), undefined);
  assert.ok(match.step(.36, fire));
  assert.equal(match.reloadProgress, undefined);
  assert.equal(match.ammo, weapons.pistol.capacity-1);
});

test("the first wave introduces walkers and runners with distinct speeds and hit counts", () => {
  const match = game();
  const byId = new Map();
  for (let frame=0; frame<2400 && match.wave===1; frame++) {
    match.health = 96;
    match.step(1/60, standing);
    for (const z of match.zombies) if (z.restingGroup === undefined) byId.set(z.id, z);
  }
  const arrivals = [...byId.values()];
  assert.deepEqual(arrivals.slice(0,2).map(z => z.kind), ["walker","runner"]);
  assert.deepEqual([...new Set(arrivals.map(z => z.kind))].sort(), ["runner","walker"]);
  for (const z of arrivals) {
    const target = new Defense(() => true, Math.random, () => false);
    target.start();
    target.zombies.push({...z, x:0, z:4, speed:0});
    let hits = 0;
    for (let frame=0; frame<240 && !target.kills; frame++) {
      if (target.step(1/60, {...standing,aim:0,fire:true})?.hit) hits++;
    }
    assert.equal(target.kills,1);
    assert.equal(hits, {runner:2,walker:3,brute:14}[z.kind]);
  }
  const speeds = kind => arrivals.filter(z => z.kind===kind).map(z => z.speed);
  assert.ok(Math.max(...speeds("walker")) < Math.min(...speeds("runner")));
});

test("Santa can aim before firing while running, with mouse or touch", () => {
  const match = game();
  const zombie = {kind: "walker", id: 901, x: 1.5, z: 4, speed: 0, health: 2, facing: 0, flash: 0};
  match.zombies.push(zombie);
  const aim = -1.2;
  const move = {x: 1, z: 0};
  assert.equal(match.step(1/60, {move, aim, fire:false}), undefined);
  assert.equal(match.facing, aim);
  assert.equal(match.ammo, weapons.pistol.capacity);
  const miss = match.step(1/60, {...standing, fire:true});
  assert.equal(match.facing, aim);
  assert.equal(miss.hit, false);
  assert.equal(zombie.health, 2);
  const angle = Math.atan2(zombie.x-match.player.x, zombie.z-match.player.z);
  for (let frame=0; frame<=60*weapons.pistol.interval; frame++) match.step(1/60, {...standing, aim:angle});
  assert.equal(match.step(1/60, {...standing, aim:angle, fire:true}).hit, true);
});

test("Santa accelerates, reverses and brakes over several steps", () => {
  const match = new Defense(() => true, Math.random, () => false);
  match.start();
  function stride(x) {
    const before = match.player.x;
    match.step(1/60, {move:{x,z:0},fire:false});
    return match.player.x-before;
  }
  const first = stride(1);
  for (let i=0; i<20; i++) stride(1);
  const cruising = stride(1);
  assert.ok(first > 0 && first < cruising/4);
  assert.ok(stride(-1) > 0);
  for (let i=0; i<30; i++) stride(-1);
  const braking = stride(0);
  assert.ok(braking < 0 && -braking < cruising);
  for (let i=0; i<12; i++) stride(0);
  assert.equal(stride(0),0);
});

test("a runner builds speed and redirects without snapping its velocity", () => {
  // Keep this runner unarmed so aiming cannot interrupt the measured stride.
  const match = new Defense(()=>true, ()=>.42, ()=>false);
  match.start();
  const runner = {kind:"runner",id:2,x:0,z:-14,speed:3.17,health:2,facing:0,flash:0};
  match.zombies.push(runner);
  let vx=0, vz=0, peak=0;
  for (let i=0;i<200;i++) {
    if (i===70) match.player.x=9;
    const {x,z}=runner;
    match.step(1/60,standing);
    const nextX=(runner.x-x)*60, nextZ=(runner.z-z)*60;
    assert.ok(Math.hypot(nextX-vx,nextZ-vz)<=7.5/60+1e-8);
    vx=nextX; vz=nextZ;
    peak=Math.max(peak,Math.hypot(vx,vz));
  }
  assert.ok(peak>3.1 && runner.x>0);
});

test("aim feedback picks the first hittable zombie along the shot", () => {
  const match = game();
  const enemy = (id,x,z) => ({id,kind:"walker",x,z,health:1,speed:0,facing:0,flash:0});
  const near = enemy(101,.12,3), far = enemy(102,0,6);
  match.zombies.push(far,enemy(103,1,2),enemy(104,0,1000),near);
  assert.equal(match.traceShot(0).victim,near);
  assert.equal(match.traceShot(Math.PI).victim,undefined);
  assert.equal(match.step(1/60,{...standing,aim:0,fire:true}).killed,near);
  assert.equal(match.traceShot(0).victim,far);
  match.zombies.shift();
  assert.equal(match.traceShot(0).victim,undefined);
});

test("idle groups wander near their site, can be bypassed and wake together only at close range", () => {
  const match = game();
  match.step(1/60, standing);
  const key = match.zombies.find(z => z.restingGroup)?.restingGroup;
  assert.ok(key);
  const pack = match.zombies.filter(z => z.restingGroup === key);
  assert.ok(pack.length === 2 || pack.length === 3);
  const initial = pack.map(z => [z.x,z.z,z.facing]);
  const closest = pack.reduce((a,b) => a.x > b.x ? a : b);
  for (let frame=0;frame<180;frame++) {
    match.player.x = closest.x + 6;
    match.player.z = closest.z + 6 - frame/15;
    match.step(1/60, standing);
  }
  assert.ok(pack.every((z,i) => z.restingGroup === key && Math.hypot(z.x-initial[i][0],z.z-initial[i][1]) < 2.3));
  assert.ok(pack.some((z,i) => Math.hypot(z.x-initial[i][0],z.z-initial[i][1]) > .1));
  match.player.x = closest.x + 4.9;
  match.player.z = closest.z;
  match.step(1/60,standing);
  assert.ok(pack.every(z => z.restingGroup === undefined));
  assert.ok(match.zombies.some(z => z.restingGroup !== undefined));
  match.player.x += 8;
  for (let frame=0;frame<60;frame++) match.step(1/60, standing);
  assert.ok(pack.every((z,i) => Math.hypot(z.x-initial[i][0],z.z-initial[i][1]) > .1));
});

test("cleared forest sites stay empty and bypassed groups return at the same spot", () => {
  const match = game();
  match.step(1/60, standing);
  const a = match.zombies[0];
  const b = match.zombies.find(z => z.restingGroup !== a.restingGroup);
  const site = a.restingGroup, other = b.restingGroup;
  const position = {x:b.x,z:b.z};
  match.player = {x:a.x,z:a.z};
  match.step(1/60, standing);
  match.player = {x:150,z:150};
  match.step(1/60, standing);
  match.player = {x:0,z:0};
  match.step(1/60, standing);
  assert.ok(!match.zombies.some(z => z.restingGroup === site));
  assert.ok(match.zombies.some(z => z.restingGroup === other && z.x === position.x && z.z === position.z));
});

test("runners starting single-file fan out on both sides during a straight chase", () => {
  const match = new Defense(()=>true,randomGenerator(32),()=>false);
  match.start();
  for (let i=0;i<5;i++) {
    match.zombies.push({kind:"runner",id:10+i,x:0,z:-9-i*.7,facing:0,health:2,speed:3.1,flash:0});
  }
  for (let i=0;i<480;i++) match.step(1/60,{move:{x:0,z:1},fire:false});
  const xs = match.zombies.map(z => z.x);
  assert.ok(Math.min(...xs) < -2.5 && Math.max(...xs) > 2.5);
  assert.ok(Math.abs(xs[0]) < .3);
  assert.ok(match.zombies.every(z=>z.z>10));
});

test("reload consumes one spare and an empty rifle can recover from a crate", () => {
  const match = game();
  match.ammo = 1;
  match.spareMagazines = 1;
  match.reload();
  match.reload();
  assert.equal(match.spareMagazines, 0);
  match.step(1.5, standing);
  assert.equal(match.ammo, weapons.pistol.capacity);
  match.ammo = 1;
  match.step(1/60, {...standing, fire:true});
  assert.equal(match.ammo, 0);
  assert.equal(match.reloadProgress, undefined);
  Object.assign(match.player, match.ammoCrate);
  match.step(1/60, standing);
  assert.equal(match.ammoCrate, undefined);
  assert.equal(match.spareMagazines, 0);
  assert.equal(match.reloadProgress, 0);
  match.step(1.5, standing);
  assert.equal(match.ammo, weapons.pistol.capacity);
  match.step(4, standing);
  assert.ok(match.ammoCrate);
  Object.assign(match.player, match.ammoCrate);
  match.step(1/60, standing);
  assert.equal(match.spareMagazines, 1);
});

test("field weapons equip on contact and keep their own magazines when cycled", () => {
  const match = game();
  assert.equal(match.weapon,"pistol");
  assert.equal(match.ammo,15);
  match.step(1/60,{...standing,fire:true});
  match.reload();
  assert.equal(match.spareMagazines,2);
  assert.equal(match.weaponDrop.weapon,"ak");
  Object.assign(match.player, { x:match.weaponDrop.x, z:match.weaponDrop.z });
  match.step(1/60,standing);
  assert.equal(match.weapon,"ak");
  assert.equal(match.ammo,30);
  assert.equal(match.reloadProgress,undefined);
  assert.equal(match.weaponDrop,undefined);
  match.cycleWeapon();
  assert.equal(match.ammo,14);
  assert.equal(match.spareMagazines,3);
  for (let i=0;i<850;i++) { match.health=96; match.step(1/60,standing); }
  assert.equal(match.weaponDrop.weapon,"mp5");
  Object.assign(match.player, { x:match.weaponDrop.x, z:match.weaponDrop.z });
  match.step(1/60,standing);
  assert.equal(match.weapon,"mp5");
  assert.equal(match.ammo,35);
  for (const id of ["ak","pistol","mp5"]) {
    match.cycleWeapon();
    assert.equal(match.weapon,id);
    match.ammo--;
    const reserve = match.spareMagazines;
    match.reload();
    match.reload();
    assert.equal(match.reloadProgress,0);
    for(let i=0;i<=Math.ceil(60*weapons[id].reload);i++) match.step(1/60,standing);
    assert.equal(match.ammo,weapons[id].capacity);
    assert.equal(match.spareMagazines,reserve-1);
  }
  assert.equal(game().weapon,"pistol");
});

test("profession-specific drops can be collected once", async () => {
  const { zombieProfession, zombieVariation } = await import("../src/zombie-variation.ts");
  const outcomes = new Map();
  const medkitDrops = new Set();
  for (let id = 100; id < 280; id++) {
    for (const kind of ["runner", "walker", "brute"]) {
      const match = game();
      const profession = zombieProfession(kind, zombieVariation(id, match.crowdSeed),14);
      match.health = 33;
      const target = { id, kind, spawnWave:14, x:0, z:3, health:1, speed:0, facing:0, flash:0 };
      match.zombies = [target];
      match.step(.15, {...standing, aim:0, fire:true});
      assert.equal(target.health, 0);
      const [kit] = match.droppedMedkits;
      if (kind === "walker" && !profession && zombieVariation(id, match.crowdSeed).uniform) medkitDrops.add(!!kit);
      else assert.equal(kit, undefined);
      if (kit) {
        match.health = 96;
        Object.assign(match.player, kit);
        match.step(.01, standing);
        assert.ok(match.droppedMedkits.has(kit));
        match.health = id % 2 ? 31 : 90;
        const expected = Math.min(96, match.health + 28);
        match.step(.01, standing);
        match.step(.01, standing);
        assert.equal(match.health, expected);
        assert.equal(match.droppedMedkits.size, 0);
      }
      const dropped = match.droppedMagazines.size > 0;
      if (!outcomes.has(profession)) outcomes.set(profession, new Set());
      outcomes.get(profession).add(dropped);
      if (dropped) {
        const [drop] = match.droppedMagazines;
        const before = match.spareMagazines;
        Object.assign(match.player, drop);
        match.step(.01, standing);
        match.step(.01, standing);
        assert.equal(drop.weapon,zombieGun(profession,id,match.crowdSeed));
        assert.equal(match.spareMagazines, before + Number(drop.weapon === "pistol"));
        assert.equal(match.droppedMagazines.size, 0);
        Object.assign(match.player, {x:0,z:0});
      }
    }
  }
  assert.deepEqual(medkitDrops, new Set([true,false]));
  for (const profession of ["police","soldier","swat"]) assert.deepEqual(outcomes.get(profession), new Set([true,false]));
  for (const other of [undefined,"chef","firefighter","hockeyPlayer"]) assert.deepEqual(outcomes.get(other), new Set([false]));
});

test("shot spread follows actual travel and settles after braking", () => {
  const match = new Defense(() => true, () => .125, () => false);
  match.start();
  const aim = .8;
  const moving = {move:{x:1,z:0}, aim, fire:false};
  function fire(input) {
    let offsets;
    match.step(1/60, {...input, aim, fire:true, trace:(origin, facing, range, yaw, pitch) => {
      assert.equal(facing, aim);
      offsets = [yaw, pitch];
      return {to:origin};
    }});
    return offsets;
  }
  assert.deepEqual(fire(standing), [0,0]);
  for (let i=0; i<30; i++) match.step(1/60, moving);
  const [yaw,pitch] = fire(moving);
  assert.ok(yaw > .02 && pitch > .02);
  for (let i=0; i<16; i++) match.step(1/60, standing);
  const settling = fire(standing);
  assert.ok(settling[0] > 0 && settling[0] < yaw);
  for (let i=0; i<40; i++) match.step(1/60, standing);
  assert.deepEqual(fire(standing), [0,0]);
});

test("MPX fires 14 rounds in the first second at 60 Hz", () => {
  const match = game();
  match.weaponDrop = {...match.player, weapon:"mp5"};
  match.step(1/60,standing);
  for (let frame=0; frame<60; frame++) match.step(1/60,{...standing,fire:true});
  assert.equal(match.ammo,21);
});

test("each weapon builds burst spread and settles during a pause", () => {
  for (const id of ["pistol","ak","mp5"]) {
    const match = game();
    if (id !== "pistol") {
      match.weaponDrop = {...match.player, weapon:id};
      match.step(1/60,standing);
    }
    const fire = {...standing, fire:true};
    assert.ok(match.step(1/60,fire));
    assert.equal(match.spreadDegrees,weapons[id].bloom);
    const shot = match.step(weapons[id].interval,fire);
    assert.equal(shot.weapon,id);
    assert.equal(match.spreadDegrees,2 * weapons[id].bloom);
    match.step(1,standing);
    assert.equal(match.spreadDegrees,0);
  }
});

test("dry weapons fall back in priority order, and resupply restores the MPX", () => {
  const match = game();
  for (const weapon of ["mp5","shotgun","ak"]) {
    match.weaponDrop = {...match.player,weapon};
    match.step(1/60,standing);
  }
  for (const [current,next] of [["mp5","ak"],["ak","shotgun"],["shotgun","pistol"]]) {
    match.ammo = 1;
    match.spareMagazines = 0;
    assert.equal(match.step(.3,{...standing,fire:true}).weapon,current);
    assert.equal(match.weapon,next);
  }
  match.ammoCrate = {...match.player,weapon:"mp5"};
  match.step(1/60,standing);
  assert.equal(match.weapon,"mp5");
  assert.equal(match.reloadProgress,0);
  match.step(weapons.mp5.reload,standing);
  assert.equal(match.ammo,weapons.mp5.capacity);
});

test("an empty firearm stays equipped and cannot damage a nearby zombie", () => {
  const match = game();
  match.ammo = match.spareMagazines = 0;
  const target = {id:700,kind:"walker",x:0,z:1.2,health:1,speed:0,facing:0,flash:0};
  match.zombies = [target];
  match.cycleWeapon();
  assert.equal(match.step(.01,{...standing,aim:0,fire:true}),undefined);
  assert.equal(target.health,1);
  assert.equal(match.weapon,"pistol");
});

test("the park shotgun fires a single shell across several targets, then cycles its pump", () => {
  const match = new Defense(()=>true, randomGenerator(39), ()=>false);
  match.start();
  for (const expected of ["ak","mp5","shotgun"]) {
    assert.equal(match.weaponDrop.weapon, expected);
    Object.assign(match.player, { x:match.weaponDrop.x, z:match.weaponDrop.z });
    match.step(.01,standing);
    if(expected !== "shotgun") match.step(14.1,standing);
  }
  assert.equal(match.weapon, "mp5");
  for (const id of ["ak","shotgun","pistol","mp5","ak","shotgun"]) {
    match.cycleWeapon();
    assert.equal(match.weapon,id);
  }
  assert.equal(match.ammo,8);
  const targets = [0,1].map(i=>({ kind:"walker",id:600+i,x:match.player.x+i,z:match.player.z+4,health:1,speed:0,facing:0,flash:0 }));
  match.zombies = targets.slice();
  const rays=[];
  const blast = match.step(.01,{...standing,fire:true,trace:(origin,angle,range,yaw,pitch)=>{
    const zombie = targets[rays.length % 2];
    rays.push([yaw,pitch]);
    return { to:zombie, contact:{zombie,zone:{part:"body"}} };
  }});
  assert.equal(blast.weapon,"shotgun");
  assert.equal(new Set(rays.map(String)).size,6);
  assert.ok(rays.every(([yaw,pitch]) => Math.hypot(yaw-rays[0][0],pitch-rays[0][1]) <= .052));
  assert.equal(blast.pellets.filter(p=>p.killed).length,2);
  assert.equal(match.kills,2);
  assert.equal(match.ammo,7);
  assert.equal(match.step(.36,{...standing,fire:true}),undefined);
  assert.equal(match.pump,1);
  match.step(.24,standing);
  assert.equal(match.pump,0);
  assert.equal(match.step(.26,{...standing,fire:true}).weapon,"shotgun");
});

test("marked ammo stays with its weapon before pickup and while carrying another gun",()=>{
  const match=game();
  match.droppedMagazines.add({...match.player,weapon:"ak"});
  match.step(.01,standing);
  assert.equal(match.reserveRounds,45);
  match.cycleWeapon();
  assert.equal(match.weapon,"pistol");
  match.weaponDrop={...match.player,weapon:"ak"};
  match.step(.01,standing);
  assert.equal(match.reserveRounds,90);
  match.ammoCrate={...match.player,weapon:"pistol"};
  match.step(.01,standing);
  assert.equal(match.reserveRounds,90);
  match.cycleWeapon();
  assert.equal(match.reserveRounds,60);
});

test("armed zombies telegraph infrequent shots that can miss or hit cover", () => {
  function simulate(role, weapon, roll, cover, burstSize=1) {
    const match = new Defense(p => !cover || Math.abs(p.z-3)>.32, () => roll, () => false);
    match.start();
    match.crowdSeed = 21;
    const kind = role === "swat" ? "brute" : role === "police" ? "walker" : "runner";
    const spawnWave = role === "swat" ? 13 : 1;
    let id = 1;
    while (id < 1000 && (zombieProfession(kind,zombieVariation(id,21),spawnWave) !== role ||
      zombieGun(role,id,21) !== weapon)) id++;
    assert.ok(id < 1000);
    const zombie = {id,kind,spawnWave,x:0,z:6,health:3,maxHealth:3,speed:0,facing:Math.PI,flash:0};
    match.zombies = [zombie];
    let aimingFrames = 0;
    const frames = [];
    for (let frame=0; frame<900; frame++) {
      match.step(1/60,standing);
      if (zombie.gunAim !== undefined) aimingFrames++;
      for (const shot of match.enemyShots.splice(0)) {
        assert.equal(shot.weapon,weapon);
        if (frames.length % burstSize === 0) assert.ok(aimingFrames >= 49);
        aimingFrames = 0;
        frames.push(frame);
      }
    }
    assert.ok(frames.length >= burstSize*2);
    for (let i=1;i<frames.length;i++) {
      const seconds = (frames[i]-frames[i-1])/60;
      const expected = i % burstSize === 0 ? 3 + 2*roll + .85 : .18;
      assert.ok(Math.abs(seconds - expected) < .05);
    }
    return match.health;
  }
  assert.equal(simulate("police","pistol",.5,false),72);
  assert.equal(simulate("soldier","ak",.98,false),96);
  assert.equal(simulate("soldier","ak",.22,false,2),96);
  assert.equal(simulate("soldier","ak",.08,false,3),96);
  assert.equal(simulate("soldier","pistol",.5,true),96);
  assert.equal(simulate("swat","ak",.5,false),72);
  assert.equal(simulate("swat","ak",.22,true,2),96);
});

test("Santa keeps his running speed after sustained movement", () => {
  const match = new Defense(()=>true,()=>.5,()=>false);
  match.start();
  match.player = {x:-30,z:6};
  const run = {move:{x:1,z:0},fire:false};
  for(let i=0;i<60;i++) match.step(1/60,run);
  const start = match.player.x;
  for(let i=0;i<60*15;i++) match.step(1/60,run);
  assert.ok(Math.abs(match.player.x-start-15*3.65)<.01);
});

test("the minigun requires manual selection and spin-up, even after picking up a belt",()=>{
  const match=game();
  match.weaponDrop={...match.player,weapon:"minigun"};
  match.step(1/60,standing);
  assert.equal(match.weapon,"pistol");
  match.ammo=1;
  match.spareMagazines=0;
  match.step(1/60,{...standing,fire:true});
  assert.equal(match.weapon,"pistol");
  match.droppedMagazines.add({...match.player,weapon:"minigun"});
  match.step(1/60,standing);
  assert.equal(match.weapon,"pistol");
  match.cycleWeapon();
  assert.equal(match.weapon,"minigun");
  assert.equal(match.ammo,90);
  assert.equal(match.spareMagazines,1);
  const fire={...standing,fire:true};
  for(let i=0;i<29;i++) assert.equal(match.step(1/60,fire),undefined);
  for(let i=0;i<12;i++) match.step(1/60,fire);
  assert.ok(match.ammo<=88);
  for(let i=0;i<25;i++) match.step(1/60,standing);
  assert.equal(match.barrelSpin,0);
});

test("belt drops start three waves after collection and ignore overlapping older waves",()=>{
  const match=game();
  for(const [index,wave] of [3,10,12,12,14,15,15,14,18].entries()) {
    match.applyWave(wave,1,1);
    if(index===3) {
      match.weaponDrop={...match.player,weapon:"minigun"};
      match.step(.01,standing);
    }
    const zombie={kind:"walker",waveMember:wave,id:500+index,x:0,z:5,health:1,speed:0,facing:0,flash:0};
    match.zombies.push(zombie);
    match.step(.26,{...standing,fire:true,trace:()=>({to:zombie,contact:{zombie,zone:{part:"body"}}})});
    const belts=[...match.droppedMagazines].filter(drop=>drop.weapon==="minigun");
    assert.equal(belts.length,index<5 ? 0 : index<8 ? 1 : 2);
  }
});

test("minigun first becomes available in wave ten in solo and shared rooms",()=>{
  for (const shared of [false,true]) {
    const hero=game(), world=shared ? game() : hero;
    for(const weapon of ["ak","mp5","shotgun"]) {
      world.weaponDrop={...hero.player,weapon};
      hero.step(.01,standing,shared ? world : undefined);
      if(shared) world.copyRoom(hero);
    }
    world.applyWave(9,1,1);
    hero.elapsed+=15;
    hero.step(.01,standing,shared ? world : undefined);
    assert.equal(hero.weaponDrop,undefined);
    world.applyWave(10,1,1);
    hero.step(.01,standing,shared ? world : undefined);
    assert.equal(hero.weaponDrop?.weapon,"minigun");
  }
});

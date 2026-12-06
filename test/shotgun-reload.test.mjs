import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { weapons, shellSeatProgress } from "../src/weapons.ts";
import { createReloadAudio } from "../src/reload-audio.ts";

const idle = { move:{x:0,z:0}, fire:false };
const fire = { ...idle, fire:true };
const cycle = weapons.shotgun.reload;
const seat = cycle * shellSeatProgress;

function withShotgun(loaded) {
  const match = new Defense(()=>true, ()=>.5, ()=>false);
  match.start();
  match.weaponDrop = { ...match.player, weapon:"shotgun" };
  match.step(.01,idle);
  match.ammo = loaded;
  return match;
}

test("each insertion commits one shell, including the final one, and ends at capacity",()=>{
  const match = withShotgun(1);
  match.reload();
  for(let n=1;n<8;n++) {
    match.reload();
    match.step(seat-.01,idle);
    assert.deepEqual([match.ammo,match.shellsInserted],[n,n-1]);
    match.step(.02,idle);
    assert.deepEqual([match.ammo,match.reserveRounds,match.shellsInserted],[n+1,16-n,n]);
    match.step(cycle-seat-.01+.000001,idle);
  }
  assert.equal(match.reloadProgress,undefined);
  match.reload();
  assert.equal(match.reloadProgress,undefined);
});

test("fire immediately interrupts even just before seating, preserving the loose shell",()=>{
  const match = withShotgun(3);
  match.reload();
  match.step(seat-.01,idle);
  assert.equal(match.step(.02,fire)?.weapon,"shotgun");
  assert.deepEqual([match.ammo,match.reserveRounds,match.shellsInserted],[2,16,0]);
  assert.equal(match.reloadProgress,undefined);
  match.step(2,idle);
  assert.equal(match.ammo,2);
});

test("held fire from empty fires the first inserted shell, and a short tap during pumping is remembered",()=>{
  const match = withShotgun(0);
  match.reload();
  assert.equal(match.step(seat-.01,fire),undefined);
  assert.equal(match.step(.02,fire)?.weapon,"shotgun");
  assert.deepEqual([match.ammo,match.reserveRounds],[0,15]);
  match.step(1.82,idle);
  assert.ok(match.ammo>0);
  assert.equal(match.step(.01,fire)?.weapon,"shotgun");
  match.reload();
  match.step(.01,fire);
  assert.equal(match.reloadProgress,undefined);
  assert.equal(match.step(.85,idle)?.weapon,"shotgun");
});

test("switching away keeps seated shells, drops add eight, and the final loose shells can be loaded",()=>{
  const match = withShotgun(0);
  match.spareMagazines=1;
  match.reload();
  match.step(6*cycle+.02,idle);
  assert.deepEqual([match.ammo,match.reserveRounds],[6,2]);
  match.cycleWeapon();
  match.cycleWeapon();
  assert.equal(match.reloadProgress,undefined);
  match.ammo=0;
  match.reload();
  match.step(4*cycle,idle);
  assert.deepEqual([match.ammo,match.reserveRounds,match.reloadProgress],[2,0,undefined]);
  match.ammoCrate={...match.player,weapon:"shotgun"};
  match.step(.01,idle);
  assert.equal(match.reserveRounds,8);
});

test("each seated shell has its own sound, with no magazine cues during the arm motion",()=>{
  const sound=createReloadAudio();
  const starts=[];
  const audio={state:"running",sampleRate:24000,createBuffer(_,n){const pcm=new Float32Array(n);return {getChannelData:()=>pcm};},
    createBufferSource(){return {playbackRate:{},connect(){return {connect(){}};},start(){starts.push(this.buffer);}};},
    createGain(){return {gain:{}};}};
  for(let i=0;i<3;i++){
    for(const progress of [0,.16,.45,.82])sound.update(audio,progress,"shotgun");
    assert.equal(starts.length,i);
    sound.shell(audio);
  }
  assert.equal(starts.length,3);
  assert.ok(starts[0].getChannelData(0).some(x=>Math.abs(x)>.3));
});

test("recorded shell handling follows the hand and only committed shells make the seating sound", async t => {
  const starts = [], stops = [];
  let loads = 0;
  t.mock.method(globalThis, "fetch", async () => ({ok:true, arrayBuffer:async()=>new ArrayBuffer(8)}));
  const decoded = {};
  const audio = {state:"running", decodeAudioData:async()=>{loads++; return decoded;},
    createBufferSource(){return {connect(){return {connect(){}};}, disconnect(){},
      start(_,offset,length){assert.equal(this.buffer,decoded); starts.push({offset,length});},
      stop(){stops.push(this);}};},
    createGain(){return {gain:{},disconnect(){}};}};
  const sound = createReloadAudio();
  await Promise.all([sound.prepare(audio),sound.prepare(audio)]);
  assert.equal(loads,2); // One decode per shared recording bank, even with concurrent prepare calls.
  sound.update(audio,.56,"shotgun");
  sound.update(audio,.61,"shotgun");
  assert.equal(starts.length,1);
  sound.update(audio,undefined,"shotgun");
  assert.equal(stops.length,1);
  assert.equal(starts.length,1);
  for(let i=0;i<2;i++){
    sound.update(audio,.56,"shotgun");
    sound.shell(audio);
    sound.update(audio,.76,"shotgun");
  }
  assert.equal(starts.length,5);
  assert.ok(Math.abs(starts[1].offset + starts[1].length - starts[2].offset)<1e-8);
  assert.notEqual(starts[2].offset, starts[4].offset);
});

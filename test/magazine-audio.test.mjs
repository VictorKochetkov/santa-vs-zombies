import { test } from "node:test";
import assert from "node:assert/strict";
import { createReloadAudio } from "../src/reload-audio.ts";

test("each magazine has separate withdrawal and insertion takes, and cancelling stops playback", async t => {
  const starts=[], stops=[];
  t.mock.method(globalThis,"fetch",async url=>({ok:true,arrayBuffer:async()=>url.pathname}));
  const audio={state:"running", decodeAudioData:async path=>({path}),
    createBufferSource(){return {connect(){return {connect(){}};},disconnect(){},
      start(_,offset,length){assert.ok(this.buffer.path.endsWith("magazine-reloads.wav")); starts.push([offset,length]);},
      stop(){stops.push(this);}};},createGain(){return {gain:{},disconnect(){}};}};
  const sound=createReloadAudio();
  await sound.prepare(audio);
  for(const [index,id] of ["pistol","ak","mp5"].entries()){
    const n=starts.length;
    for(const progress of [0,.16,.3,.5])sound.update(audio,progress,id);
    assert.equal(starts.length,n+1);
    assert.ok(Math.abs(starts[n][0]-index*.84)<1e-6);
    sound.update(audio,undefined,id);
    assert.equal(stops.length,index*2+1);
    for(let i=0;i<100;i++)sound.update(audio,i/100,id);
    assert.equal(starts.length,n+3);
    assert.ok(starts[n+2][0]>=index*.84+.42 && starts[n+2][0]<index*.84+.44);
    sound.update(audio,undefined,id);
  }
});

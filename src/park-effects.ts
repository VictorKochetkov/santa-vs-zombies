import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { carouselAngle } from "./park-actions";
import { carYaw, heightAt, type ParkedCar } from "./park-layout";
import type { Point } from "./world";

import { CarDamage, carKey, headlights, lensParts, litHeadlights } from "./car-damage";

export type RunningCar=ParkedCar & {litMask:number};
export const visibleCars = 12;
const spritesPerCar = 7;

import { FixtureDamage, fixtureKey } from "./snowman-damage";

export function createParkEffects(scene: Scene, snowmen: FixtureDamage) {
  type Direction=Point & {y:number};
  const figures=new Map<string,(animate:boolean)=>void>();
  const directions=new Map<string,Direction>();
  const flights=new Map<string,(seconds:number)=>boolean>();
  let now=0;
  snowmen.changed=(key,direction)=>{
    if(direction)directions.set(key,direction);
    else directions.delete(key);
    figures.get(key)?.(!!direction);
  };
  const damage=new CarDamage();
  const refreshCars=new Map<string,()=>void>(), dirty=new Set<string>();
  damage.changed=key=>dirty.add(key);
  const rides = new Set<Mesh>();
  const beacons=new Set<(seconds:number)=>void>();
  const runningCars: RunningCar[] = [];
  const count = visibleCars*spritesPerCar;
  const mesh = new Mesh("headlamp glow and exhaust",scene);
  const positions=new Float32Array(count*12), state=new Float32Array(count*16);
  const uv:number[]=[], indices:number[]=[];
  for(let i=0;i<count;i++) {
    const j=i*4;
    uv.push(-1,-1,1,-1,1,1,-1,1);
    indices.push(j,j+1,j+2,j,j+2,j+3);
  }
  const data = new VertexData();
  Object.assign(data,{positions,uvs:uv,indices}); data.applyToMesh(mesh,true);
  mesh.setVerticesData("emitter",state,true,4);
  const shader=new ShaderMaterial("winter exhaust",scene,{
    vertexSource:`
      attribute vec3 position; attribute vec4 emitter; attribute vec2 uv;
      uniform mat4 view, projection; uniform float seconds;
      varying vec2 coord; varying float alpha, lamp;
      void main() {
        vec3 p=position; coord=uv; lamp=emitter.z;
        float age=fract(seconds*.67+emitter.w);
        float radius=.24; alpha=.52;
        if(lamp<.5) {
          p.xz-=emitter.xy*(.09+age*1.18); p.y+=age*(.13+.73*age);
          p.x+=age*(.22+.12*sin(6.28*(age+emitter.w)));
          radius=.055+.32*age; alpha=.27*sin(age*3.14159);
        }
        vec4 eye=view*vec4(p,1.); eye.xy+=uv*radius;
        gl_Position=projection*eye;
        if(dot(emitter.xy,emitter.xy)<.5) gl_Position=vec4(2.,2.,2.,1.);
      }`,
    fragmentSource:`
      precision highp float; varying vec2 coord; varying float alpha,lamp;
      void main() {
        float r=length(coord);
        float density = lamp>.5 ? pow(max(0.,1.-r),2.) : 1.-smoothstep(.18,1.,r+.07*sin(coord.x*8.+coord.y*5.));
        gl_FragColor=vec4(lamp>.5 ? vec3(1.,.90,.62) : vec3(.79,.84,.86),alpha*density);
      }`
  },{attributes:["position","uv","emitter"],uniforms:["view","projection","seconds"],needAlphaBlending:true});
  shader.backFaceCulling=false; mesh.material=shader; mesh.isPickable=false;
  mesh.alwaysSelectAsActiveMesh=true;
  function refreshEmitters() {
    state.fill(0);
    runningCars.forEach((car,i)=>{
      const h=heightAt(car.x,car.z), yaw=carYaw(car), sin=Math.sin(yaw), cos=Math.cos(yaw);
      car.litMask=litHeadlights(car.running,damage.byCar.get(carKey(car)));
      for(let j=0;j<spritesPerCar;j++) {
        const lamp=j<2;
        if(lamp && !(car.litMask & (1<<j)))continue;
        const localX=lamp ? headlights[j].side*lensParts[0].x : .59;
        const localZ=lamp ? 2.155 : -2.17;
        const x=car.x+cos*localX+sin*localZ, z=car.z-sin*localX+cos*localZ;
        const vertex=(i*spritesPerCar+j)*4;
        for(let k=vertex;k<vertex+4;k++) {
          positions.set([x,h+(lamp ? .70 : .28),z],k*3);
          state.set([sin,cos,Number(lamp),j/5+Math.sin(car.x*2.7+car.z)],k*4);
        }
      }
    });
    mesh.isVisible=runningCars.length>0;
    mesh.updateVerticesData("position",positions); mesh.updateVerticesData("emitter",state);
  }
  return {
    runningCars, damage,
    trackBreakable(p:Point, intact:Mesh, create:(direction:Direction)=>{pose:(age:number)=>boolean;dispose:()=>void}) {
      const key=fixtureKey(p);
      let debris:ReturnType<typeof create> | undefined;
      const refresh=(animate:boolean)=>{
        flights.delete(key);
        debris?.dispose();
        debris=undefined;
        intact.setEnabled(!snowmen.broken.has(key));
        if(intact.isEnabled())return;
        debris=create(directions.get(key) ?? {x:0,y:0,z:1});
        const start=now, pose=debris.pose;
        pose(animate ? 0 : Infinity);
        if(animate) flights.set(key,t=>pose(t-start));
      };
      figures.set(key,refresh); refresh(false);
      intact.onDisposeObservable.addOnce(()=>{figures.delete(key); flights.delete(key);});
    },
    trackCar(key:Point,car:{refresh:()=>void; flash?: (seconds:number)=>void},root:TransformNode) {
      const id=carKey(key);
      refreshCars.set(id,car.refresh);
      if(car.flash)beacons.add(car.flash);
      root.onDisposeObservable.addOnce(()=>{refreshCars.delete(id);dirty.delete(id);if(car.flash)beacons.delete(car.flash);});
    },
    track(mesh:Mesh) {
      rides.add(mesh); mesh.onDisposeObservable.addOnce(()=>rides.delete(mesh));
    },
    setCars(nearest: ParkedCar[]) {
      runningCars.splice(0,runningCars.length,...nearest.filter(car=>car.running).slice(0,visibleCars).map(car=>({...car,litMask:0})));
      refreshEmitters();
    },
    update(seconds:number) {
      now=seconds;
      for(const [key,pose] of flights)if(!pose(now))flights.delete(key);
      for(const key of dirty)refreshCars.get(key)?.();
      if(dirty.size && runningCars.some(car=>dirty.has(carKey(car))))refreshEmitters();
      dirty.clear();
      for(const flash of beacons)flash(seconds);
      shader.setFloat("seconds",seconds);
      for(const mesh of rides) mesh.rotation.y=carouselAngle(seconds);
    },
  };
}

export function honk(audio: AudioContext, volume:number) {
  if (volume<=0) return;
  const now=audio.currentTime;
  const gain=audio.createGain(); gain.connect(audio.destination);
  gain.gain.setValueAtTime(.0001,now);
  gain.gain.exponentialRampToValueAtTime(.032*volume+.0001,now+.03);
  gain.gain.exponentialRampToValueAtTime(.0001,now+.39);
  for(const frequency of [349,440]) {
    const tone=audio.createOscillator(); tone.type="triangle"; tone.frequency.value=frequency;
    tone.connect(gain); tone.start(now); tone.stop(now+.40);
    tone.onended=()=>{tone.disconnect(); if(frequency===440)gain.disconnect();};
  }
}

// A single quiet loop represents the nearest idling engine. Fade it out past the lot.
export function engineIdle() {
  let source: AudioBufferSourceNode | undefined;
  let gain: GainNode | undefined;
  let sample: AudioBuffer | undefined;
  function stop() {
    if (!source || !gain) return;
    const now=source.context.currentTime, fading=gain, ending=source;
    fading.gain.setTargetAtTime(0,now,.05);
    ending.onended=()=>{ending.disconnect(); fading.disconnect();};
    ending.stop(now+.24);
    source=undefined; gain=undefined;
  }
  return {
    stop,
    update(audio: AudioContext | undefined, distance: number) {
      if (!audio || audio.state!=="running" || distance>=13) { stop(); return; }
      if (!sample) {
        const rate=12000;
        sample=audio.createBuffer(1,rate*2,rate);
        const waveform=sample.getChannelData(0);
        for(let i=0;i<waveform.length;i++) {
          const t=2*Math.PI*i/rate, phase=29*t+.12*Math.sin(2*t);
          const pulse=.68+.32*Math.sin(phase);
          waveform[i]=pulse*(.42*Math.sin(2*phase)+.27*Math.sin(4*phase)+.15*Math.sin(6*phase)+.12*Math.sin(9*phase));
        }
      }
      if (!source) {
        source=audio.createBufferSource(); gain=audio.createGain(); gain.gain.value=0;
        source.buffer=sample;source.loop=true;source.connect(gain);gain.connect(audio.destination);source.start();
      }
      gain!.gain.setTargetAtTime(.052*(1-distance/13)**2,audio.currentTime,.12);
    },
  };
}

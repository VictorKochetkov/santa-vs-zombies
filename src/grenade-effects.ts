import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { material } from "./materials";
import { heightAt } from "./park-layout";
import { grenadeFlightTime, type GrenadeFlight } from "./defense";
import type { Point } from "./world";
import { createGrenadeBurst } from "./grenade-burst";

function grenadeModel(scene: Scene) {
  const root = new TransformNode("winter grenade",scene);
  root.rotation.z = -.48;
  root.scaling.setAll(.83);
  const body = new Mesh("scuffed field enamel",scene);
  const paint = [.36,.4,.23], shade = [.12,.14,.11], rim = [.53,.56,.49];
  const color = [.93,.63,.17], metal = [.26,.28,.29];
  const profile: [number,number,number[]][] = [
    [-.24,0,shade],[-.24,.105,shade],[-.215,.14,rim],[-.19,.16,paint],
    [-.13,.187,paint],[-.12,.187,shade],[-.11,.193,paint],[-.02,.207,paint],
    [-.01,.198,shade],[0,.207,rim],[.012,.207,paint],[.08,.199,paint],
    [.086,.198,color],[.117,.19,color],[.121,.189,paint],[.16,.171,paint],
    [.2,.133,rim],[.205,.098,shade],[.22,.088,metal],[.26,.088,rim],
    [.265,.074,metal],[.3,.074,metal],[.307,.068,rim],[.307,0,metal],
  ];
  const positions:number[]=[], indices:number[]=[], colors:number[]=[], normals:number[]=[];
  const segments=60;
  for(const [y,r,tint] of profile) {
    for(let j=0;j<segments;j++) {
      const a=j*2*Math.PI/segments, index=positions.length/3;
      const seam=r>.13 && j%5===0;
      const radius=seam ? r*.936 : r;
      positions.push(Math.cos(a)*radius,y,Math.sin(a)*radius);
      const wear=Math.abs(Math.sin(index*748.12)*314.71)%1;
      const base=wear>.94 && tint===paint ? rim : tint;
      const value=seam ? .38 : .77+.32*wear;
      colors.push(base[0]*value,base[1]*value,base[2]*value,1);
      if(index>=segments) {
        const next=j===segments-1 ? index-j : index+1;
        indices.push(index-segments,next-segments,index, index,next-segments,next);
      }
    }
  }
  VertexData.ComputeNormals(positions,indices,normals);
  const data=new VertexData();
  Object.assign(data,{positions,indices,colors,normals});
  data.applyToMesh(body);
  const enamel=material(scene,"#ffffff","aged olive finish");
  enamel.specularColor.set(.52,.5,.43);
  enamel.specularPower=22;
  enamel.emissiveColor.set(.35,.37,.4);
  body.material=enamel;
  const trim=CreateTorus("offset silver eye",{diameter:.135,thickness:.023,tessellation:16},scene);
  trim.position.set(-.097,.276,0);
  trim.rotation.set(Math.PI/2,.32,0);
  const silver=material(scene,"#aeb1ab","frosted steel");
  silver.emissiveColor.set(.21,.23,.25);
  silver.specularColor.set(.72,.74,.77);
  trim.material=silver;
  for(const part of [trim,body]) {
    part.parent=root;
    part.isPickable=false;
  }
  root.setEnabled(false);
  return root;
}

function boom(audio: AudioContext, volume: number) {
  const now=audio.currentTime;
  const tone=audio.createOscillator(), gain=audio.createGain();
  tone.frequency.setValueAtTime(118,now);
  tone.frequency.exponentialRampToValueAtTime(36,now+.24);
  gain.gain.setValueAtTime(volume*.46,now);
  gain.gain.exponentialRampToValueAtTime(.001,now+.67);
  tone.connect(gain).connect(audio.destination);
  tone.start(now);
  tone.stop(now+.68);

  const noise=audio.createBuffer(1,Math.floor(audio.sampleRate*1.45),audio.sampleRate);
  const samples=noise.getChannelData(0);
  let low=0;
  for(let i=0;i<samples.length;i++) {
    const t=i/audio.sampleRate, white=Math.random()*2-1;
    low=.935*low+.065*white;
    samples[i]=volume*(.45*white*Math.exp(-42*t)+low*(1.4*Math.exp(-8*t)+.54*Math.exp(-3*t)));
  }
  const crack=audio.createBufferSource();
  crack.buffer=noise;
  crack.connect(audio.destination);
  crack.start();
}

export function createGrenadeEffects(scene:Scene) {
  const pickup=grenadeModel(scene);
  const flying:TransformNode[]=[];
  const waves=[createGrenadeBurst(scene)];
  return {
    pickup,
    update(flights:GrenadeFlight[],time:number,ahead:number) {
      for(let i=0;i<flights.length;i++) {
        const {from,to,age}=flights[i];
        const t=Math.min(1,(age+ahead)/grenadeFlightTime);
        const model=flying[i]??=pickup.clone("airborne grenade",null)!;
        model.setEnabled(true);
        model.scaling.setAll(pickup.scaling.x*.69);
        model.rotation.x=t*Math.PI*3;
        model.position.set(from.x+(to.x-from.x)*t,
          (heightAt(from.x,from.z)+1.25)*(1-t)+(heightAt(to.x,to.z)+.16)*t+7*t*(1-t),
          from.z+(to.z-from.z)*t);
      }
      for(let i=flights.length;i<flying.length;i++) flying[i].setEnabled(false);
      for(const wave of waves) wave.update(time);
    },
    burst(at:Point,time:number,audio:AudioContext|undefined,volume:number) {
      let wave=waves.find(w=>!w.active);
      if(!wave) {
        wave=createGrenadeBurst(scene);
        waves.push(wave);
      }
      wave.start(at,time);
      if(audio && volume>0) boom(audio,volume);
    },
    clear() {
      for(const wave of waves) wave.clear();
      for(const model of flying) model.setEnabled(false);
      pickup.setEnabled(false);
    },
  };
}

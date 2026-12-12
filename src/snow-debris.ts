import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Batch, sphere, v } from "./park-batch";
import { snowmanHat } from "./park-details";
import { heightAt } from "./park-layout";
import { chunkSeed, randomGenerator, type Point } from "./world";
import type { CastShadow } from "./winter-light";

export function createSnowDebris(p:Point, dir:Point & {y:number},root:TransformNode,paint:StandardMaterial,cast:CastShadow) {
  const seed=chunkSeed(Math.floor(p.x),Math.floor(p.z),719), random=randomGenerator(seed);
  const ground=heightAt(p.x,p.z);
  const pieces=Array.from({length:13},(_,i)=>{
    const hat=i===12, batch=new Batch(), size=.16+.18*random();
    if(hat) snowmanHat(batch,v(-.045,-1.85,.015),seed);
    else batch.add(sphere,v(0,0,0),v(size,size*.85,size*.9),i%2 ? "#e5eceb" : "#dce6e6");
    const mesh=batch.build(root,hat ? "fallen snowman hat" : "flying snow",paint);
    mesh.unfreezeWorldMatrix(); cast(mesh);
    const origin=hat ? v(p.x+.045,ground+1.85,p.z-.015)
      : v(p.x+(random()-.5)*.4,ground+.23+i*.11,p.z+(random()-.5)*.4);
    const speed=hat ? 1.65 : 1.6+random()*2.9;
    const velocity=v(dir.x*speed+(random()-.5)*1.3,1.8+random()*2+dir.y*1.6,dir.z*speed+(random()-.5)*1.3);
    const spin=(random()<.5 ? -1 : 1)*(hat ? 1.6 : 4);
    const clearance=hat ? .27 : size*.44;
    return {mesh,origin,velocity,spin,clearance};
  });
  return flyDebris(pieces);
}

export function flyDebris(parts:{
  mesh:ReturnType<Batch["build"]>;origin:ReturnType<typeof v>;velocity:ReturnType<typeof v>;
  spin:number;clearance:number;restRoll?:number; initialYaw?:number; initialRoll?:number; delay?:number; rebound?:number;
}[]) {
  const pieces=parts.map(part=>{
    const {origin,velocity,clearance}=part;
    // Find the contact time on the same terrain used to render the park.
    let low=0, high=2;
    for(let n=0;n<16;n++) {
      const t=(low+high)*.5;
      if(origin.y+velocity.y*t-6*t*t > heightAt(origin.x+velocity.x*t,origin.z+velocity.z*t)+clearance)low=t;
      else high=t;
    }
    const hop=(part.rebound??0)*(12*high-velocity.y)/6;
    return {...part,land:high,hop};
  });
  const end=Math.max(...pieces.map(piece=>piece.land+piece.hop+(piece.delay??0)));
  return {
    pose(age:number) {
      for(const {mesh,origin,velocity,spin,land,hop,restRoll,initialYaw=0,initialRoll=0,delay=0,clearance} of pieces) {
        const t=Math.max(0,Math.min(age-delay,land));
        mesh.position.set(origin.x+velocity.x*t,origin.y+velocity.y*t-6*t*t,origin.z+velocity.z*t);
        if(restRoll===undefined)mesh.rotation.set(spin*t,.45*spin*t,.23*spin*t);
        else {
          const phase=t/land;
          mesh.rotation.set(Math.sin(Math.PI*phase)*spin*.35,initialYaw+spin*t,initialRoll*(1-phase)+restRoll*phase);
        }
        if(hop>0 && t===land) {
          const u=Math.min(hop,age-delay-land);
          const slide=.42*u*(1-.5*u/hop);
          mesh.position.x+=velocity.x*slide;
          mesh.position.z+=velocity.z*slide;
          mesh.position.y=heightAt(mesh.position.x,mesh.position.z)+clearance+6*u*(hop-u);
          mesh.rotation.y+=spin*slide;
        }
      }
      return age<end;
    },
    dispose() { for(const {mesh} of pieces)mesh.dispose(); },
  };
}

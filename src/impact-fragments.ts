import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { heightAt } from "./park-layout";
import { material } from "./materials";
import type { Position } from "./snowman-damage";
import { randomGenerator } from "./world";

type Finish="glass"|"wood"|"metal";
const tones={glass:[.65,.89,1],wood:[.84,.52,.26],metal:[.95,.83,.63]};

// All airborne splinters share one buffer, including overlapping impacts.
export function createFragments(scene:Scene) {
  const mesh=new Mesh("impact splinters",scene);
  const capacity=180;
  const positions=new Float32Array(capacity*9),colors=new Float32Array(capacity*12);
  const indices=Array.from({length:capacity*3},(_,i)=>i);
  const data=new VertexData();
  Object.assign(data,{positions,colors,indices});
  data.applyToMesh(mesh,true);
  const surface=material(scene,"#ffffff","glints on broken edges");
  surface.disableLighting=true;
  surface.emissiveColor.set(1,1,1);
  surface.backFaceCulling=false;
  mesh.material=surface;
  mesh.isPickable=false;
  mesh.isVisible=false;
  mesh.alwaysSelectAsActiveMesh=true;
  const random=randomGenerator(923);
  const shards=Array.from({length:capacity},()=>({
    time:-Infinity,x:0,y:0,z:0,vx:0,vy:0,vz:0,floor:0,size:0,aspect:0,spin:0,tone:tones.glass
  }));
  let next=0,until=-Infinity;
  return {
    burst(point:Position,normal:Position,finish:Finish,seconds:number) {
      const count=finish==="glass" ? 21 : finish==="wood" ? 10 : 6;
      const height=Math.max(0,point.y-heightAt(point.x,point.z));
      for(let i=0;i<count;i++) {
        const piece=shards[next++%capacity];
        const speed=.45+random()*1.9;
        const vx=normal.x*speed+(random()-.5)*3, vz=normal.z*speed+(random()-.5)*3;
        const vy=.55+random()*2.2+normal.y*.7;
        const land=(vy+Math.sqrt(vy*vy+19.62*height))/9.81;
        Object.assign(piece,{x:point.x,y:point.y,z:point.z,time:seconds,vx,vy,vz,spin:random()*25-12,
          floor:heightAt(point.x+vx*land,point.z+vz*land)+.015,
          size:(.027+.055*random())*(finish==="metal" ? .55 : 1),
          aspect:finish==="wood" ? .22 : .62,tone:tones[finish]});
      }
      until=seconds+1.6;
    },
    update(seconds:number) {
      mesh.isVisible=seconds<until;
      if(!mesh.isVisible)return;
      positions.fill(0);
      for(let i=0;i<capacity;i++) {
        const p=shards[i],age=seconds-p.time;
        if(age<0 || age>=1.6)continue;
        const y=p.y+p.vy*age-4.905*age*age;
        if(y<p.floor)continue;
        const x=p.x+p.vx*age,z=p.z+p.vz*age;
        const turn=i+age*p.spin,s=Math.sin(turn),c=Math.cos(turn);
        const a=p.size,b=a*p.aspect;
        const offset=i*9;
        positions.set([x-a*c,y-a*s,z, x+a*c,y+a*s,z, x-b*s,y+b*c,z+b],offset);
        const glint=.28+.72*c*c;
        for(let j=i*12;j<i*12+12;j+=4) {
          colors[j]=p.tone[0]*glint; colors[j+1]=p.tone[1]*glint;
          colors[j+2]=p.tone[2]*glint; colors[j+3]=1;
        }
      }
      mesh.updateVerticesData("position",positions);
      mesh.updateVerticesData("color",colors);
    },
    clear() {
      until=-Infinity;
      for(const piece of shards)piece.time=-Infinity;
    },
  };
}

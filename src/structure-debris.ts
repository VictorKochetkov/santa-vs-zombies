import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Batch, box, sphere, v } from "./park-batch";
import { heightAt, type ParkFixture } from "./park-layout";
import { flyDebris } from "./snow-debris";
import type { Position } from "./snowman-damage";
import { chunkAt, chunkSeed, randomGenerator } from "./world";
import type { CastShadow } from "./winter-light";

export function collapse(item:ParkFixture,dir:Position,root:TransformNode,paint:StandardMaterial,cast:CastShadow,angle:number) {
  const floor=heightAt(item.x,item.z);
  const random=randomGenerator(chunkSeed(Math.round(item.x*10),Math.round(item.z*10),826));
  const pieces:Parameters<typeof flyDebris>[0]=[];
  const timber="#94603d", brass="#c5995e";
  function fall(part:Batch,dx:number,h:number,dz:number,clearance:number,roll=0,yaw=0,initialRoll=0) {
    const mesh=part.build(root,"collapsed "+item.kind,paint);
    mesh.unfreezeWorldMatrix(); cast(mesh);
    const speed=.35+random()*.82, spread=.13+random()*.41;
    const origin=v(item.x+dx,floor+h,item.z+dz);
    const velocity=v(dir.x*speed+dx*spread,.15+random()*.68,dir.z*speed+dz*spread);
    pieces.push({mesh,origin,velocity,clearance,spin:(random()-.5)*2.6,initialYaw:yaw,restRoll:roll,
      initialRoll,delay:.035*h+random()*.12,rebound:.08+random()*.11});
  }
  if(item.kind==="kiosk") {
    const cell=chunkAt(item);
    const siding=chunkSeed(cell.x,cell.z,713)%2 ? "#377567" : "#ad423d";
    for(const side of [-1,1]) {
      for(let i=0;i<3;i++) {
        const roof=new Batch();
        roof.add(box,v(0,0,0),v(1.38,.11,1.12),timber);
        roof.add(box,v(0,.081,0),v(1.35,.062,1.10),"#d3dfe4");
        fall(roof,side*.68,2.62,(i-1)*1.18,.065,0,0,-side*.37);
        const wall=new Batch();
        const height=side===-item.side ? .74 : 1.76;
        for(let j=0;j<5;j++)
          wall.add(box,v(0,0,(j-2)*.19),v(.082,height-random()*.22,.18),j===0 ? timber : siding);
        wall.add(box,v(.054,0,0),v(.045,.12,1.02),"#c08c58");
        fall(wall,side,.34+height/2,(i-1)*1.06,.08,side*Math.PI/2);
      }
      for(const edge of [-1,1]) {
        const post=new Batch();
        post.add(box,v(0,0,0),v(.13,2,.13),timber);
        post.add(box,v(0,.8,0),v(.15,.08,.15),brass);
        fall(post,side,1.15,edge*1.55,.08,edge*Math.PI/2);
      }
    }
    for(let i=0;i<8;i++) {
      const brick=new Batch();
      brick.add(box,v(0,0,0),v(.19,.095,.135),i%2 ? "#984f43" : "#bc7859");
      fall(brick,.54*item.side,2.91+i*.06,-1.02,.05);
    }
  } else {
    // Leave the broken rim and boards in the snow beneath the falling canopy.
    const deck=new Batch();
    for(let i=0;i<24;i++) {
      const a=i*Math.PI/12, b=a+Math.PI/12;
      const edge=(angle:number)=>v(1.98*Math.cos(angle),.045,1.98*Math.sin(angle));
      if(i%6!==0)deck.rod(edge(a),edge(b),.079,brass);
      if(i%5!==0)deck.panel([v(.27*Math.cos(a),.024,.27*Math.sin(a)),edge(a),edge(b)],v(0,1,0),i%2 ? "#785235" : "#986344");
    }
    const base=deck.build(root,"broken carousel deck",paint);
    base.unfreezeWorldMatrix();
    base.position.set(item.x,floor,item.z);
    base.freezeWorldMatrix();
    // Retain the last orientation of the fabric sectors and the animal mounts.
    for(let i=0;i<16;i++) {
      const a=i*Math.PI/8-angle, c=Math.cos(a), s=Math.sin(a);
      const part=new Batch();
      part.panel([v(-.89,0,0),v(.91,.017,-.39),v(.74,.058,.01),v(.92,0,.38)],
        v(0,1,0),["#a63839","#f0dfb8","#438278","#efdbb3"][i%4]);
      part.rod(v(-.9,0,0),v(.9,0,-.38),.036,brass);
      fall(part,1.08*c,2.98,1.08*s,.075,0,-a,-.29);
      if(i%4)continue;
      const pole=new Batch(),horse=new Batch();
      pole.rod(v(0,-1.14,0),v(0,1.14,0),.062,brass);
      fall(pole,1.17*c,1.6,1.17*s,.036,Math.PI/2,-a);
      const coat=["#e8cda1","#955944","#d1d6ca","#c08a5c"][i/4];
      horse.add(sphere,v(0,0,0),v(.34,.38,.8),coat);
      horse.rod(v(0,.02,.19),v(0,.36,.33),.19,coat);
      horse.add(sphere,v(0,.37,.39),v(.19,.21,.33),coat);
      horse.add(sphere,v(0,.16,0),v(.38,.12,.34),"#9b4843");
      for(const leg of [-1,1])horse.rod(v(0,0,leg*.22),v(0,-.32,leg*.34),.08,timber);
      fall(horse,1.17*c,1.12,1.17*s,.19,Math.PI/2,-a);
    }
    const flight=flyDebris(pieces);
    return {pose:flight.pose,dispose(){base.dispose();flight.dispose();}};
  }
  return flyDebris(pieces);
}

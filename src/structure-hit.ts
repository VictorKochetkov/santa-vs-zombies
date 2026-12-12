import { heightAt, type ParkFixture } from "./park-layout.ts";
import type { Point } from "./world.ts";

type Position = Point & {y:number};
export const isStructure=(f:ParkFixture)=>f.kind==="kiosk" || f.kind==="carousel";
export const blackoutKey=(p:Point)=>p.x+":"+p.z+":blackout";

// Shared by cursor picking, local play and the authoritative room. Keep the
// open hatch and the space around the carousel's central spindle traversable.
export function structureDistance(item:ParkFixture, from:Position, dir:Position, limit:number) {
  if(!isStructure(item)) return;
  const x=from.x-item.x,z=from.z-item.z;
  const t=Math.max(0,Math.min(limit,-(x*dir.x+z*dir.z)/(dir.x**2+dir.z**2 || 1)));
  if((x+dir.x*t)**2+(z+dir.z*t)**2>2.65**2) return;
  const y=from.y-heightAt(item.x,item.z);
  let best=Infinity;
  function shape(cx:number,cy:number,cz:number,rx:number,ry:number,rz:number,round=false) {
    let enter=0,exit=Math.min(best,limit);
    function slab(p:number,d:number,r:number) {
      if(Math.abs(d)<1e-10) return Math.abs(p)<=r;
      const a=(-r-p)/d,b=(r-p)/d;
      enter=Math.max(enter,Math.min(a,b)); exit=Math.min(exit,Math.max(a,b));
      return enter<=exit;
    }
    if(!slab(y-cy,dir.y,ry)) return;
    if(round) {
      const a=dir.x**2+dir.z**2,b=x*dir.x+z*dir.z,c=x*x+z*z-rx*rx;
      if(a<1e-12) { if(c>0) return; }
      else {
        const disc=b*b-a*c;
        if(disc<0)return;
        enter=Math.max(enter,(-b-Math.sqrt(disc))/a);
        exit=Math.min(exit,(-b+Math.sqrt(disc))/a);
      }
    } else if(!slab(x-cx,dir.x,rx) || !slab(z-cz,dir.z,rz))return;
    if(enter<=exit) best=enter;
  }
  if(item.kind==="kiosk") {
    const front=-item.side;
    shape(0,.54,0,1.08,.55,1.63);
    shape(-front*.98,1.68,0,.1,.66,1.62);
    for(const side of [-1,1])shape(0,1.68,side*1.55,1.07,.66,.1);
    shape(front*1.23,1.04,0,.23,.06,1.57);
    shape(front*1.3,2.08,0,.35,.12,1.64);
    shape(front*1.4,2.48,0,.06,.28,1.27);
    for(let i=0;i<6;i++) shape(0,2.36+i*.1,0,1.42-i*.218,.055,1.9);
  } else {
    shape(0,.22,0,2.05,.22,0,true);
    shape(0,1.55,0,.355,1.15,0,true);
    shape(0,2.72,0,2.1,.12,0,true);
    for(let i=0;i<6;i++) shape(0,2.89+i*.1,0,2.04-i*.35,.05,0,true);
  }
  return Number.isFinite(best) ? best : undefined;
}

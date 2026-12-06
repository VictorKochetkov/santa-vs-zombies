import { heightAt } from "./park-layout.ts";
import type { Point } from "./world.ts";

type Position=Point & {y:number};
export const paneHeight=.49, paneCenter=3.32, topRadius=.26, bottomRadius=.169;
const bottom=paneCenter-paneHeight/2, apothem=Math.cos(Math.PI/6);
const taper=(topRadius-bottomRadius)*apothem/paneHeight;
const normals=Array.from({length:6},(_,i)=>{
  const angle=(i+.5)*Math.PI/3;
  return {x:Math.cos(angle),z:Math.sin(angle)};
});

// Clip the ray against the six sloping panes and the two metal rims.
export function paneDistance(lamp:Point,from:Position,dir:Position,limit:number) {
  const x=from.x-lamp.x,z=from.z-lamp.z;
  const horizontal=dir.x*dir.x+dir.z*dir.z;
  const t=horizontal ? Math.max(0,Math.min(limit,-(x*dir.x+z*dir.z)/horizontal)) : 0;
  if((x+t*dir.x)**2+(z+t*dir.z)**2>topRadius**2)return;
  const h=from.y-heightAt(lamp.x,lamp.z)-bottom;
  let enter=0,exit=limit,side=false;
  function clip(offset:number,rate:number,pane:boolean) {
    if(Math.abs(rate)<1e-10)return offset<=0;
    const t=-offset/rate;
    if(rate<0 && t>=enter){enter=t;side=pane;}
    if(rate>0)exit=Math.min(exit,t);
    return enter<=exit;
  }
  for(const n of normals) {
    if(!clip(n.x*x+n.z*z-bottomRadius*apothem-taper*h,n.x*dir.x+n.z*dir.z-taper*dir.y,true))return;
  }
  if(!clip(-h,-dir.y,false) || !clip(h-paneHeight,dir.y,false))return;
  return side ? enter : undefined;
}

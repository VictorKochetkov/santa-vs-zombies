import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Batch, box, cylinder, sphere, v } from "./park-batch";
import { heightAt, type ParkFixture } from "./park-layout";

const axle=Quaternion.RotationYawPitchRoll(0,0,Math.PI/2);
const metal="#b9c9c7", ivory="#f1dfb6", dark="#404c49";

export function hotdogTrailer(site:ParkFixture, solid:Batch, lit:Batch, sign:StandardMaterial, root:TransformNode) {
  const {x,z,side}=site, floor=heightAt(x,z), retro=x<0;
  const color=retro ? "#ad4237" : "#33746a";
  const accent=retro ? "#e4ae53" : "#d59b72";
  const at=(front:number,h:number,along:number)=>v(x-side*front,floor+h,z+along);
  function piece(front:number,h:number,along:number,w:number,t:number,l:number,hex:string) {
    solid.add(box,at(front,h,along),v(w,t,l),hex);
  }
  piece(0,.41,0,1.67,.17,3.98,dark);
  solid.rod(at(-.76,.41,1.6),at(0,.4,2.64),.084,metal);
  solid.rod(at(.76,.41,1.6),at(0,.4,2.64),.084,metal);
  solid.rod(at(0,.4,2.50),at(0,.06,2.50),.06,dark);
  for (const f of [-1,1]) {
    solid.add(cylinder,at(f*.89,.41,-.49),v(.78,.22,.78),"#292d32",axle);
    solid.add(cylinder,at(f*1.012,.41,-.49),v(.46,.036,.46),metal,axle);
    solid.add(cylinder,at(f*1.033,.41,-.49),v(.20,.05,.20),color,axle);
    for(const a of [-1.57,1.46])
      solid.rod(at(f*.73,.43,a),at(f*.84,.03,a+.09),.072,dark);
  }
  piece(0,.91,0,1.86,.84,3.92,color);
  piece(0,1.24,0,1.91,.068,3.97,ivory);
  piece(-.89,1.77,0,.085,1.04,3.90,metal);
  for (const end of [-1,1]) {
    piece(0,1.77,end*1.9,1.85,1.05,.10,ivory);
    piece(0,1.77,end*1.963,.90,.63,.03,dark);
    lit.add(box,at(0,1.78,end*1.986),v(.79,.52,.025),"#f3c080");
    piece(0,1.78,end*2.00,.05,.52,.02,metal);
    piece(.89,1.79,end*1.7,.11,1.03,.47,metal);
  }
  // An arched sheet-metal roof and matching end caps give the trailer its profile.
  const roof=(a:number,end:number)=>at(.98*Math.cos(a),2.27+.38*Math.sin(a),end);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
    const tint=i<2 || i>9 ? metal : "#dee5e1";
    solid.panel([roof(a,-2),roof(a,2),roof(b,2),roof(b,-2)],v(-side*Math.cos(a),Math.sin(a),0),tint);
    for (const end of [-2,2])
      solid.panel([at(0,2.27,end),roof(a,end),roof(b,end)],v(0,0,end),metal);
  }
  for(let i=0;i<10;i++) {
    const dz=(i-4.5)*.367;
    piece(.947,.91,dz,.028,.13,.36,i%2 ? ivory : accent);
    piece(.947,.786,dz,.028,.12,.36,i%2 ? accent : ivory);
  }
  piece(1.02,1.31,0,.55,.095,3.12,metal);
  lit.add(box,at(-.829,1.78,0),v(.028,.86,3.60),"#edb36f");
  piece(-.50,1.54,0,.59,.056,3.41,dark);
  // Grill rollers, sausages and ketchup/mustard bottles in the serving hatch.
  piece(.57,1.39,-.45,.64,.12,1.08,dark);
  for(let i=0;i<6;i++) {
    const dz=-.86+i*.16;
    solid.rod(at(.3,1.47,dz),at(.83,1.47,dz),.073,metal);
    if(i%2===0) solid.rod(at(.35,1.53,dz),at(.72,1.53,dz),.083,"#ad5634");
  }
  for(const [dz,tint] of [[.66,"#b84235"],[.87,"#eab843"]] as const) {
    solid.add(cylinder,at(1.07,1.47,dz),v(.12,.22,.12),tint);
    solid.add(cylinder,at(1.07,1.612,dz),v(.056,.076,.056),ivory);
  }
  for(let i=0;i<13;i++) {
    const dz=(i-6)*.245;
    const stripe=i%2 ? ivory : color;
    solid.add(box,at(1.17,2.24,dz),v(.68,.08,.249),stripe,Quaternion.RotationYawPitchRoll(0,0,.17*side));
    piece(1.49,2.11,dz,.05,.14,.245,stripe);
    if(i%2===0) lit.add(sphere,at(1.50,2.02,dz),v(.065,.067,.065),"#ffe1a3");
  }
  if (!retro) {
    // A fluted exhaust stack above the grill on the green trailer.
    solid.add(cylinder,at(-.46,2.77,-1.55),v(.22,.57,.22),dark);
    for(const h of [2.91,2.99,3.07])
      solid.add(cylinder,at(-.46,h,-1.55),v(.35,.035,.35),metal);
  }
  // A three-dimensional hot dog is visible from either approach through the trees.
  for(const dz of [-.68,.68]) piece(0,2.76,dz,.11,.32,.11,dark);
  for(const f of [-1,1]) solid.add(sphere,at(f*.255,3.04,-.05),v(.46,.48,2.38),"#e6a14e");
  solid.add(sphere,at(0,3.14,-.05),v(.39,.36,2.60),"#ad4e32");
  let prev=at(0,3.27,-1.05);
  for(let i=1;i<=16;i++) {
    const t=i/16, along=-1.05+2*t, cross=.078*Math.sin(t*Math.PI*5);
    const h=3.14+.18*Math.sqrt(Math.max(.02,1-(cross/.195)**2-((along+.05)/1.30)**2))+.02;
    const next=at(cross,h,along); solid.rod(prev,next,.054,"#ffd149"); prev=next;
  }
  for(const face of [-1,1]) {
    const plate=CreatePlane("trailer hot dog sign",{width:2.59,height:.49},root.getScene());
    plate.position.copyFrom(at(face*.988,2.48,0));
    plate.rotation.y=face*side*Math.PI/2; plate.material=sign;plate.parent=root;plate.isPickable=false;
    piece(face*.965,2.48,0,.041,.53,2.64,dark);
  }
}

import { parkModel } from "./park-models";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Batch, box, cylinder, sphere, v } from "./park-batch";
import { heightAt } from "./park-layout";
import type { Point } from "./world";

const platter = CreateCylinderVertexData({diameter: 1,height: 1,tessellation: 32});
const brass = "#d7aa69";

export function carousel(center: Point, fixed: Batch, bulbs: Batch, root: TransformNode, paint: StandardMaterial) {
  const {x,z} = center, floor = heightAt(x,z);
  fixed.add(platter,v(x,floor+.06,z),v(4.10,.33,4.10),"#4c605a");
  fixed.add(platter,v(x,floor+.22,z),v(3.92,.09,3.92),brass);
  const model=parkModel("Carousel",root,v(x,floor,z));
  if(model) return model;
  const ride = new Batch();
  ride.add(platter,v(0,.32,0),v(3.85,.18,3.85),"#9c4940");
  ride.add(platter,v(0,.42,0),v(3.73,.039,3.73),"#cdab7d");
  ride.add(cylinder,v(0,1.63,0),v(.39,2.4,.39),"#527e72");
  for (const h of [.53,.69,2.46,2.6]) ride.add(cylinder,v(0,h,0),v(.52,.09,.52),brass);
  for (let i=0;i<4;i++) {
    const a=i*Math.PI/2, c=Math.cos(a), s=Math.sin(a);
    const at=(along:number,h:number,radial=0) => v((1.17+radial)*c-along*s,h,(1.17+radial)*s+along*c);
    const turn=Quaternion.RotationYawPitchRoll(-a,0,0);
    const coat=["#e8cda1","#955944","#d1d6ca","#c08a5c"][i];
    ride.rod(at(0,.44),at(0,2.74),.063,brass);
    ride.add(sphere,at(0,1.12),v(.34,.38,.80),coat,turn);
    ride.rod(at(.19,1.14),at(.33,1.48),.19,coat);
    ride.add(sphere,at(.39,1.49),v(.19,.21,.33),coat,turn);
    ride.add(sphere,at(.27,1.44),v(.20,.29,.15),"#694839",turn);
    for (const r of [-.066,.066]) {
      ride.add(sphere,at(.30,1.62,r),v(.054,.14,.064),coat,turn);
      ride.add(sphere,at(.40,1.52,r*1.43),v(.032,.038,.035),"#403832");
    }
    for (const leg of [-1,1]) for (const r of [-.095,.095]) {
      const knee=at(leg*.29,.94,r);
      ride.rod(at(leg*.22,1.04,r),knee,.071,coat);
      ride.rod(knee,at(leg*.37,.82,r),.058,"#725646");
    }
    ride.rod(at(-.32,1.19),at(-.52,1.00),.093,"#765442");
    ride.add(sphere,at(-.035,1.27),v(.39,.13,.34),"#9b4843",turn);
  }
  const striped=["#a63839","#f0dfb8","#438278","#efdbb3"];
  const polar=(r:number,h:number,a:number)=>v(r*Math.cos(a),h,r*Math.sin(a));
  for (let i=0;i<16;i++) {
    const a=2*Math.PI*i/16, b=2*Math.PI*(i+1)/16;
    const tint=striped[i%4];
    ride.panel([polar(.12,3.34,a),polar(1.46,2.99,a),polar(1.46,2.99,b),polar(.12,3.34,b)],v(0,1,0),tint);
    ride.panel([polar(1.46,2.99,a),polar(2.07,2.81,a),polar(2.07,2.81,b),polar(1.46,2.99,b)],v(0,1,0),tint);
    ride.panel([polar(2.07,2.81,a),polar(2.07,2.68,a),polar(2.07,2.61,(a+b)/2),polar(2.07,2.68,b),polar(2.07,2.81,b)],polar(1,0,(a+b)/2),tint);
    const p=polar(2.035,2.65,(a+b)/2);
    bulbs.add(sphere,v(x+p.x,floor+p.y,z+p.z),v(.095,.095,.095),"#ffda8b");
  }
  ride.add(sphere,v(0,3.38,0),v(.23,.28,.23),brass);
  ride.add(box,v(0,3.66,0),v(.035,.48,.035),brass);
  ride.panel([v(0,3.88,0),v(.40,3.76,.08),v(0,3.63,0)],v(0,0,1),"#b33e3e");
  const mesh=ride.build(root,"rotating carousel",paint);
  mesh.unfreezeWorldMatrix();
  mesh.position.set(x,floor,z);
  return mesh;
}

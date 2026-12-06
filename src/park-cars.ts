import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Batch, box, v } from "./park-batch";
import { heightAt, type ParkedCar } from "./park-layout";
import { carKey, carSurfaces, headlights, lensParts, litHeadlights, type CarDamage, type Coord } from "./car-damage";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { chunkSeed } from "./world";

const wheel = CreateCylinderVertexData({diameter: 1, height: 1, tessellation: 18});
const axle = Quaternion.RotationYawPitchRoll(0, 0, Math.PI / 2);
const paintwork = [
  ["#a54243","#d97769"], ["#376772","#73999f"],
  ["#af8f54","#d6bc8b"], ["#526c85","#99aaba"],
];
const rubber = "#273035", chrome = "#bac6c7", snow = "#e6edea";


export function parkedCar(item: ParkedCar, solid: Batch, lit: Batch, root:TransformNode, paintSurface:StandardMaterial, glowSurface:StandardMaterial, damage:CarDamage) {
  const {x,z,side} = item;
  const floor = heightAt(x,z);
  const wagon = side > 0;
  const [paint, highlight] = paintwork[chunkSeed(Math.round(x),Math.round(z),63) % paintwork.length];
  const at = (dx: number,h: number,dz: number) => v(x+side*dx,floor+h,z+side*dz);
  const panel = (coords: Coord[], dir: Coord, color: string | string[]) =>
    solid.panel(coords.map(p => at(...p)), v(side*dir[0],dir[1],side*dir[2]),color);
  const block = (dx: number,h: number,dz: number,w: number,t: number,l: number,color: string) =>
    solid.add(box,at(dx,h,dz),v(w,t,l),color);
  const rod = (a: Coord,b: Coord,width: number,color: string) => solid.rod(at(...a),at(...b),width,color);

  const surfaces=carSurfaces(side);
  for(const f of surfaces) {
    if(f.finish==="paint" || f.finish==="side")
      panel(f.points,f.dir,f.finish==="paint"?paint:[paint,paint,highlight,highlight]);
  }
  for(const end of [-1,1]) {
    block(0,.395,end*2.091,1.56,.14,.085,rubber);
    block(0,.465,end*2.12,1.39,.036,.044,chrome);
    block(0,.53,end*2.113,.42,.12,.028,"#e4dfc9");
    block(-.17,.53,end*2.13,.052,.10,.01,"#537894");
  }
  block(0,.685,2.097,.78,.18,.04,rubber);
  for (const h of [.635,.696,.759]) block(0,h,2.129,.73,.021,.022,chrome);

  rod([.59,.28,-1.98],[.59,.28,-2.16],.087,"#737f80");
  const belt = wagon ? .98 : .93, roof = wagon ? 1.64 : 1.53;
  const tail = wagon ? -1.88 : -1.49, rearRoof = wagon ? -1.61 : -.73;
  const frontRoof = .41, cowl = 1.12;
  // Glazing uses a sky-to-trees gradient and inset frames with real thickness.
  for (const sx of [-1,1]) {
    for (const [bottom,top,width] of [[tail,rearRoof,.12],[-.12,-.17,.094],[cowl,frontRoof,.092]]) {
      rod([sx*.815,belt,bottom],[sx*.65,roof,top],width,top===-.17 ? rubber : paint);
    }
    if (wagon) rod([sx*.812,belt,-1.10],[sx*.656,roof,-1.07],.058,rubber);
    rod([sx*.823,belt+.015,tail],[sx*.823,belt+.015,cowl],.047,chrome);
    for (const dz of [-.87,.12]) block(sx*.89,belt-.155,dz,.064,.045,.18,chrome);
    rod([sx*.89,belt-.10,-.12],[sx*.872,.40,-.15],.019,rubber);
    block(sx*.87,.405,0,.061,.084,1.66,rubber);
    solid.add(box,at(sx*.944,belt+.13,.64),v(.23,.135,.21),paint);
    block(sx*.947,belt+.13,.529,.167,.09,.014,"#a2b1b8");
    for (const dz of [-1.30,1.30]) {
      const hub = at(sx*.839,.347,dz);
      solid.add(wheel,hub,v(.685,.21,.685),rubber,axle);
      solid.add(wheel,at(sx*.949,.347,dz),v(.485,.021,.485),chrome,axle);
      solid.add(wheel,at(sx*.963,.347,dz),v(.39,.012,.39),"#404c55",axle);
      for (let spoke=0;spoke<5;spoke++) {
        const angle=spoke*2*Math.PI/5;
        rod([sx*.974,.347,dz],[sx*.974,.347+.193*Math.cos(angle),dz+.193*Math.sin(angle)],.044,chrome);
      }
    }
    for (const end of [-1,1]) {
      block(sx*.574,.686,end*2.09,.40,.175,.057,rubber);
      if(end===-1) {
        const rear=item.running ? lit : solid;
        rear.add(box,at(sx*.54,.70,-2.125),v(.25,.113,.025),item.running?"#ec6860":"#853e40");
        rear.add(box,at(sx*.704,.70,-2.124),v(.066,.10,.019),item.running?"#d98a50":"#865c42");
      }
    }
  }
  for (const bottom of [cowl,tail])
    rod([-.78,belt+.018,bottom],[.78,belt+.018,bottom],.038,rubber);
  // Seats and headrests become visible through the broken windows.
  block(0,belt+.022,(tail+cowl)/2,1.51,.036,cowl-tail-.12,"#303a40");
  block(0,belt+.105,.77,1.43,.17,.32,"#414e55");
  for(let i=0;i<8;i++) {
    const rim=(angle:number):Coord=>[-.39+.142*Math.cos(angle),belt+.22+.103*Math.sin(angle),.54+.055*Math.sin(angle)];
    rod(rim(i*Math.PI/4),rim((i+1)*Math.PI/4),.032,rubber);
  }
  rod([-.51,belt+.22,.54],[-.27,belt+.22,.54],.029,rubber);
  for(const dx of [-.40,.40]) {
    block(dx,belt+.19,.01,.51,.37,.17,"#39424a");
    block(dx,belt+.42,.01,.28,.18,.13,"#444e54");
  }
  block(0,belt+.15,-.61,1.21,.29,.17,"#393e45");
  for (const sx of [-1,1]) {
    rod([sx*.39,belt+.015,cowl+.014],[sx*.25,belt+.09,cowl-.066],.026,rubber);
    rod([sx*.25-.21,belt+.09,cowl-.066],[sx*.25+.21,belt+.125,cowl-.102],.038,rubber);
  }
  const roofMid=(frontRoof+rearRoof)/2;
  block(0,roof+.015,roofMid,1.34,.073,frontRoof-rearRoof+.04,paint);
  // Uneven snow leaves a painted strip at the perimeter and some bare bonnet.
  panel([[-.625,roof+.056,rearRoof+.10],[-.29,roof+.061,rearRoof+.045],[.58,roof+.056,rearRoof+.09],
    [.627,roof+.056,frontRoof-.13],[.37,roof+.064,frontRoof-.06],[-.51,roof+.061,frontRoof-.032],[-.62,roof+.056,frontRoof-.18]],[0,1,0],snow);
  panel([[-.69,belt+.01,1.16],[.73,belt+.014,1.16],[.65,belt+.012,1.48],
    [.13,belt+.009,1.57],[-.62,belt+.01,1.43]],[0,1,0],"#dce4e1");
  if (wagon) {
    for (const sx of [-1,1]) {
      for (const dz of [-1.35,.17]) block(sx*.53,roof+.10,dz,.085,.136,.14,rubber);
      rod([sx*.53,roof+.16,-1.39],[sx*.53,roof+.16,.23],.065,chrome);
    }
    for (const dz of [-1.12,-.02]) block(0,roof+.19,dz,1.31,.063,.078,rubber);
    for (const dx of [-.20,.12]) {
      block(dx,roof+.252,-.48,.13,.048,2.33,"#9f4d43");
      rod([dx,roof+.25,.68],[dx,roof+.34,.84],.088,"#af6552");
      block(dx,roof+.30,-.45,.14,.09,.24,"#354655");
    }
  }

  const key=carKey(item), windows=surfaces.filter(f=>f.pane!==undefined);
  let lightMesh:ReturnType<Batch["build"]>|undefined;
  let previousMask=-1;
  let glassMesh:ReturnType<Batch["build"]>|undefined;
  const refresh=()=>{
    glassMesh?.dispose();
    const batch=new Batch(), state=damage.byCar.get(key);
    const broken=state?.brokenLights;
    const mask=litHeadlights(item.running,state);
    const rebuildLights=item.running && mask!==previousMask;
    const bulbs=rebuildLights && mask!==0 ? new Batch() : undefined;
    for(const {id,side:sx} of headlights) {
      if(broken?.includes(id)) {
        // Leave the reflector exposed, with a few bright slivers on its lower lip.
        batch.add(box,at(sx*.565,.697,2.12),v(.345,.117,.008),"#1c252b");
        for(const [x,w,h] of [[.43,.052,.044],[.50,.033,.019],[.62,.043,.031]]) {
          batch.panel([at(sx*x,.646,2.126),at(sx*(x+w),.646,2.126),at(sx*(x+w*.76),.646+h,2.126)],
            v(0,0,side),["#637783","#93a6ac","#c1d9db"]);
        }
      } else {
        const lenses=item.running ? bulbs : batch;
        for(const lens of lensParts)lenses?.add(box,at(sx*lens.x,lens.y,lens.z),
          v(lens.width,lens.height,lens.depth),item.running?lens.lit:lens.unlit);
      }
    }
    if(rebuildLights) {
      lightMesh?.dispose();
      lightMesh=bulbs?.build(root,"lit headlights",glowSurface);
      previousMask=mask;
    }
    for(const f of windows) {
      const corners=f.points.map(p=>at(...p)), normal=v(side*f.dir[0],f.dir[1],side*f.dir[2]);
      if(!state?.panes.includes(f.pane!)) {
        batch.panel(corners,normal,f.dir[0] ? ["#354a55","#405763","#9aafb3","#748e98"] : ["#344958","#465a69","#93a9b5","#aec2c5"]);
        continue;
      }
      // A few uneven teeth catch the light along the bottom of the empty frame.
      for(const [a,b,h] of [[.06,.22,.21],[.21,.31,.09],[.69,.86,.14],[.87,.95,.23]]) {
        const mid=(a+b)/2;
        batch.panel([Vector3.Lerp(corners[0],corners[1],a),Vector3.Lerp(corners[0],corners[1],b),
          Vector3.Lerp(Vector3.Lerp(corners[0],corners[1],mid),Vector3.Lerp(corners[3],corners[2],mid),h)],
          normal,["#64838c","#a7c7cd","#dcf3ed"]);
      }
    }
    for(const {point,normal} of state?.holes??[]) {
      const n=v(normal.x,normal.y,normal.z);
      const u=Vector3.Cross(n,Math.abs(n.y)>.9?Vector3.Right():Vector3.UpReadOnly).normalize();
      const w=Vector3.Cross(n,u);
      const center=v(point.x,point.y,point.z);
      const phase=point.x*31+point.z*17;
      for(const [radius,lift,color] of [[.072,.020,"#a8a39b"],[.050,.022,"#29292d"]] as const) {
        const ring=Array.from({length:8},(_,i)=>{
          const a=i*Math.PI/4+phase, r=radius*(.89+.12*Math.sin(phase+2*i));
          return center.add(n.scale(lift)).addInPlace(u.scale(r*Math.cos(a))).addInPlace(w.scale(r*Math.sin(a)));
        });
        batch.panel(ring,n,color);
      }
    }
    glassMesh=batch.build(root,"car windows and impacts",paintSurface);
  };
  refresh();
  return refresh;
}

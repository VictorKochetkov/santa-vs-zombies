import { carModel, carProfiles } from "./car-models";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Batch, box, v } from "./park-batch";
import { carYaw, heightAt, type ParkedCar } from "./park-layout";
import { carKey, carSurfaces, headlights, lensParts, litHeadlights, type CarDamage, type Coord } from "./car-damage";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { chunkSeed, randomGenerator } from "./world";

const wheel = CreateCylinderVertexData({diameter: 1, height: 1, tessellation: 18});
const axle = Quaternion.RotationYawPitchRoll(0, 0, Math.PI / 2);
const paintwork = [
  ["#a54243","#d97769"], ["#376772","#73999f"],
  ["#af8f54","#d6bc8b"], ["#526c85","#99aaba"],
  ["#425447","#8c9c87"], ["#635c64","#a39aa2"], ["#677077","#acb9bf"], ["#c2c1b6","#e3e1cf"],
];
const rubber = "#273035", chrome = "#bac6c7", snow = "#e6edea";


export function parkedCar(item: ParkedCar, solid: Batch, lit: Batch, root:TransformNode, paintSurface:StandardMaterial, glowSurface:StandardMaterial, damage:CarDamage) {
  const {x,z} = item;
  const floor = heightAt(x,z);
  const model=carModel(item), suv=model==="suv", van=model==="van";
  const {belt,roof,tail,rearRoof,frontRoof,cowl,topWidth,pillar,wheelRadius}=carProfiles[model];
  const yaw=carYaw(item), sin=Math.sin(yaw), cos=Math.cos(yaw);
  const rotation=Quaternion.RotationYawPitchRoll(yaw,0,0), wheelRotation=rotation.multiply(axle);
  const random=randomGenerator(chunkSeed(Math.round(x*10),Math.round(z*10),754));
  const spokes=random()<.5 ? 5 : 8, salted=random()<.55;
  const roofRack=model==="wagon" && random()<.7, skis=roofRack && random()<.45;
  const coverage=.43+random()*.55;
  const fire=item.service==="fire";
  const palette=fire ? [["#bb292d","#e65546"]] : item.service ? [["#d9e1df","#f4f4e9"]] : van ? [["#dedbd0","#f1eee3"],["#afbabd","#e2e8e8"],["#698796","#acc0c6"]] : paintwork;
  const [paint,highlight]=palette[chunkSeed(Math.round(x),Math.round(z),63)%palette.length];
  const direction = (dx:number,h:number,dz:number) => v(cos*dx+sin*dz,h,cos*dz-sin*dx);
  const at = (dx: number,h: number,dz: number) => v(x+cos*dx+sin*dz,floor+h,z+cos*dz-sin*dx);
  const panel = (coords: Coord[], dir: Coord, color: string | string[]) =>
    solid.panel(coords.map(p => at(...p)), direction(...dir),color);
  const block = (dx: number,h: number,dz: number,w: number,t: number,l: number,color: string) =>
    solid.add(box,at(dx,h,dz),v(w,t,l),color,rotation);
  const rod = (a: Coord,b: Coord,width: number,color: string) => solid.rod(at(...a),at(...b),width,color);

  const surfaces=carSurfaces(model);
  for(const f of surfaces) {
    if(f.finish==="rubber" || f.finish==="metal") panel(f.points,f.dir,f.finish==="rubber" ? rubber : chrome);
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
  // Glazing uses a sky-to-trees gradient and inset frames with real thickness.
  for (const sx of [-1,1]) {
    for (const [bottom,top,width] of [[tail,rearRoof,.12],[pillar,pillar-.05,.094],[cowl,frontRoof,.092]]) {
      rod([sx*.815,belt,bottom],[sx*topWidth,roof,top],width,bottom===pillar && !van ? rubber : paint);
    }
    if (model==="wagon" || suv) rod([sx*.812,belt,-1.10],[sx*(topWidth+.006),roof,-1.07],.058,rubber);
    rod([sx*.823,belt+.015,tail],[sx*.823,belt+.015,cowl],.047,chrome);
    for (const dz of (van ? [.36] : [-.87,.12])) block(sx*.89,belt-.155,dz,.064,.045,.18,chrome);
    rod([sx*.89,belt-.10,pillar],[sx*.872,.40,pillar-.03],.019,rubber);
    block(sx*.87,.405,0,.061,.084,1.66,rubber);
    solid.add(box,at(sx*.944,belt+.13,.64),v(.23,.135,.21),paint,rotation);
    block(sx*.947,belt+.13,.529,.167,.09,.014,"#a2b1b8");
    for (const dz of [-1.30,1.30]) {
      const hub = at(sx*.839,wheelRadius,dz);
      if(suv) {
        for(let i=0;i<8;i++){
          const flare=(step:number):Coord=>[sx*.885,wheelRadius+.46*Math.sin(step*Math.PI/8),dz+.46*Math.cos(step*Math.PI/8)];
          rod(flare(i),flare(i+1),.072,rubber);
        }
      }
      solid.add(wheel,hub,v(2*wheelRadius,.21,2*wheelRadius),rubber,wheelRotation);
      solid.add(wheel,at(sx*.949,wheelRadius,dz),v(.485,.021,.485),chrome,wheelRotation);
      solid.add(wheel,at(sx*.963,wheelRadius,dz),v(.39,.012,.39),"#404c55",wheelRotation);
      for (let spoke=0;spoke<spokes;spoke++) {
        const angle=spoke*2*Math.PI/spokes;
        rod([sx*.974,wheelRadius,dz],[sx*.974,wheelRadius+.193*Math.cos(angle),dz+.193*Math.sin(angle)],spokes===5 ? .048 : .034,chrome);
      }
    }
    if (suv) block(sx*.98,.35,0,.19,.09,1.56,rubber);
    if (van && !fire) {
      // Pressed horizontal flutes break up the windowless cargo side.
      for(const h of [1.32,1.44,1.56]) {
        const skin=.81+(topWidth-.81)*(h-belt)/(roof-belt);
        rod([sx*(skin+.006),h,-1.81],[sx*(skin+.006),h,-.22],.018,highlight);
      }
      if(sx===1) {
        rod([.818,belt,-1.54],[topWidth+.007,roof-.09,-1.50],.017,rubber);
        block(.825,belt+.15,-.04,.04,.055,.15,rubber);
      }
    }
    if(fire) {
      // Recessed roller shutters on each side of the equipment compartment.
      const shutter=(z0:number,z1:number,low:number,high:number,offset:number,color:string)=>{
        const corner=(y:number,z:number):Coord=>[sx*(.81+(topWidth-.81)*(y-belt)/(roof-belt)+offset),y,z];
        panel([corner(low,z0),corner(low,z1),corner(high,z1),corner(high,z0)],[sx,0,0],color);
      };
      for(const start of [-1.90,-.92]) {
        shutter(start,start+.86,1.14,2.14,.008,rubber);
        shutter(start+.038,start+.822,1.19,2.10,.011,"#9ba6ab");
        for(let i=1;i<=7;i++) {
          const y=1.19+.108*i;
          shutter(start+.038,start+.822,y,y+.015,.014,"#707d82");
        }
        shutter(start+.30,start+.56,1.23,1.28,.018,rubber);
      }
      block(sx*.885,belt-.19,0,.026,.13,1.74,"#eee6cc");
    } else if (item.service) {
      // The stripe sits on the door skin, clear of the wheel arches.
      const stripe=item.service==="police" ? "#174a9e" : "#c33237";
      block(sx*.885,belt-.19,0,.026,.172,1.73,stripe);
      if(item.service==="police") {
        for(let tile=0;tile<10;tile++)
          block(sx*.903,belt-.175+(tile%2)*.047,(tile-4.5)*.151,.011,.047,.145,"#e7eef0");
      } else {
        const crossX=sx*.802;
        block(crossX,1.76,-.88,.038,.155,.61,stripe);
        block(crossX,1.76,-.88,.041,.59,.16,stripe);
        block(sx*.815,1.19,-.93,.032,.13,1.77,stripe);
      }
    }
    if (salted) {
      // Road spray accumulates low on the doors and rises just behind each wheel.
      panel([[sx*.865,.39,-.87],[sx*.865,.39,.87],[sx*.871,.49,.79],
        [sx*.868,.425,.17],[sx*.869,.45,-.66],[sx*.871,.47,-.84]],[sx,0,0],"#8b8880");
    }
    // Panel gaps follow the stamped edge of the bonnet as it drops to the nose.
    if(!van) rod([sx*.625,belt+.008,1.14],[sx*.646,belt+.008,1.61],.012,rubber);
    if(!van) rod([sx*.646,belt+.008,1.61],[sx*.58,belt-.132,2.035],.012,rubber);
    for (const end of [-1,1]) {
      block(sx*.574,.686,end*2.09,.40,.175,.057,rubber);
      if(end===-1) {
        const rear=item.running ? lit : solid;
        rear.add(box,at(sx*.54,.70,-2.125),v(.25,.113,.025),item.running?"#ec6860":"#853e40",rotation);
        rear.add(box,at(sx*.704,.70,-2.124),v(.066,.10,.019),item.running?"#d98a50":"#865c42",rotation);
      }
    }
  }
  if(van) {
    rod([0,belt,tail-.008],[0,roof,rearRoof-.008],.023,rubber);
    rod([0,.55,-2.10],[0,belt,-2.09],.023,rubber);
    rod([-.20,1.19,tail-.014],[-.045,1.19,tail-.014],.048,rubber);
    for(const sx of [-1,1]) for(const h of [1.29,1.97]) {
      const dz=tail+(rearRoof-tail)*(h-belt)/(roof-belt);
      block(sx*.705,h,dz-.012,.16,.053,.041,chrome);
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
    const glassZ=(h:number)=>cowl+(frontRoof-cowl)*h/(roof-belt)+.016;
    rod([sx*.39,belt+.015,glassZ(.015)],[sx*.25,belt+.09,glassZ(.09)],.026,rubber);
    rod([sx*.25-.21,belt+.09,glassZ(.09)],[sx*.25+.21,belt+.125,glassZ(.125)],.038,rubber);
  }
  const roofMid=(frontRoof+rearRoof)/2;
  // The roof skin rolls over at the edges and meets the coloured pillars.
  const roofHalf=(frontRoof-rearRoof)/2+.02;
  const rim:Coord[]=[[-.61,roof-.008,rearRoof-.02],[.61,roof-.008,rearRoof-.02],
    [.67,roof-.008,rearRoof+.05],[.67,roof-.008,frontRoof-.05],[.61,roof-.008,frontRoof+.02],
    [-.61,roof-.008,frontRoof+.02],[-.67,roof-.008,frontRoof-.05],[-.67,roof-.008,rearRoof+.05]];
  for(const p of rim) p[0]*=(topWidth+.02)/.67;
  const crown:Coord[]=rim.map(([dx,,dz])=>[dx*.93,roof+.047,roofMid+(dz-roofMid)*.93]);
  for(let i=0;i<rim.length;i++) {
    const j=(i+1)%rim.length;
    panel([rim[i],rim[j],crown[j],crown[i]],[0,1,0],paint);
  }
  panel(crown,[0,1,0],paint);

  // A thin grey melt line gives way to deeper snow inside each irregular patch.
  function snowPatch(cx:number,cz:number,h:number,halfX:number,halfZ:number) {
    const outline:Coord[]=[], interior:Coord[]=[];
    const phase=random()*Math.PI*2;
    for(let i=0;i<24;i++) {
      const angle=i*Math.PI/12, u=Math.cos(angle), w=Math.sin(angle);
      const drift=.93+.04*Math.sin(3*angle+phase)+.03*random();
      const dx=halfX*Math.sign(u)*Math.sqrt(Math.abs(u))*drift;
      const dz=halfZ*Math.sign(w)*Math.sqrt(Math.abs(w))*drift;
      outline.push([cx+dx,h,cz+dz]);
      interior.push([cx+.91*dx,h+.018,cz+.86*dz]);
    }
    for(let i=0;i<outline.length;i++) {
      const j=(i+1)%outline.length;
      panel([outline[i],outline[j],interior[j],interior[i]],[0,1,0],["#aab9bd","#aab9bd",snow,snow]);
    }
    panel(interior,[0,1,0],snow);
  }
  if(item.service==="ambulance" || fire) snowPatch(.04,rearRoof+.28,roof+.049,.48,.16);
  else snowPatch((random()-.5)*.11,roofMid+(1-coverage)*roofHalf*.32,roof+.049,.60,roofHalf*coverage*.9);
  if(van && !item.service) {
    for(const dx of [-.53,-.26,0,.26,.53])
      rod([dx,roof+.060,rearRoof+.21],[dx,roof+.060,frontRoof-.22],.033,highlight);
  } else if(!item.service) snowPatch((random()-.5)*.17,1.30,belt+.008,.68,.07+.11*coverage);
  if (roofRack) {
    for (const sx of [-1,1]) {
      for (const dz of [-1.35,.17]) block(sx*.53,roof+.10,dz,.085,.136,.14,rubber);
      rod([sx*.53,roof+.16,-1.39],[sx*.53,roof+.16,.23],.065,chrome);
    }
    for (const dz of [-1.12,-.02]) block(0,roof+.19,dz,1.31,.063,.078,rubber);
  }
  if (skis) {
    for (const dx of [-.20,.12]) {
      block(dx,roof+.252,-.48,.13,.048,2.33,"#9f4d43");
      rod([dx,roof+.25,.68],[dx,roof+.34,.84],.088,"#af6552");
      block(dx,roof+.30,-.45,.14,.09,.24,"#354655");
    }
  }

  let flash:((seconds:number)=>void) | undefined;
  if(item.service) {
    const police=item.service==="police";
    const blue="#1858b3", red="#c92d3b", barZ=police ? .02 : .70;
    if(police) {
      // Split the two bonnet stripes at the crease so they follow the nose.
      for(const sx of [-1,1]) {
        for(const [z0,z1,h0,h1] of [[1.14,1.61,belt,belt],[1.61,2.035,belt,belt-.142]]) {
          panel([[sx*.15,h0+.012,z0],[sx*.36,h0+.012,z0],[sx*.36,h1+.012,z1],[sx*.15,h1+.012,z1]],[0,1,0],blue);
        }
      }
    } else if(fire) {
      // Stow the ladder behind the lightbar, raised clear of the roof on two saddles.
      for(const dz of [-1.46,.14]) {
        for(const sx of [-1,1])block(sx*.37,roof+.105,dz,.11,.11,.16,rubber);
        block(0,roof+.16,dz,.90,.075,.15,"#465359");
      }
      for(const sx of [-1,1]) {
        block(sx*.335,roof+.212,-.76,.068,.084,2.61,"#88979e");
        block(sx*.335,roof+.36,-.76,.076,.082,2.61,"#d4dfe3");
        for(let i=0;i<8;i++){
          const dz=-1.98+i*.31;
          rod([sx*.335,roof+.22,dz],[sx*.335,roof+.35,dz+.21],.036,chrome);
        }
      }
      for(let i=0;i<9;i++)
        block(0,roof+.352,-1.98+i*.303,.65,.054,.072,"#cedbde");
    } else {
      block(0,roof+.058,-.65,.83,.018,.235,red);
      block(0,roof+.059,-.65,.235,.018,.83,red);
      block(.38,1.69,tail+.012,.44,.114,.038,red);
      block(.38,1.69,tail+.011,.114,.44,.040,red);
    }
    block(0,roof+.112,barZ,1.22,.080,.285,"#303a43");
    const banks=[-1,1].map(sx=>{
      const lights=new Batch(), isRed=police && sx>0;
      const lens=isRed ? "#a82434" : "#244d9c", bright=isRed ? "#ff5860" : "#428dff";
      block(sx*.36,roof+.215,barZ,.48,.15,.25,lens);
      lights.add(box,at(sx*.36,roof+.215,barZ),v(.487,.157,.257),bright,rotation);
      for(const dz of [-.132,.132])
        lights.add(box,at(sx*.36,roof+.218,barZ+dz),v(.34,.044,.014),"#dfedff",rotation);
      return lights.build(root,"roof beacon",glowSurface);
    });
    const offset=random();
    let last=-1;
    flash=seconds=>{
      const phase=(seconds*.95+offset)%1;
      const active=phase<.38 ? 0 : phase>=.50 && phase<.88 ? 1 : -1;
      if(active===last)return;
      last=active;
      banks.forEach((mesh,i)=>mesh.setEnabled(i===active));
    };
    banks.forEach(mesh=>mesh.setEnabled(false));
    flash(0);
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
        batch.add(box,at(sx*.565,.697,2.12),v(.345,.117,.008),"#1c252b",rotation);
        for(const [x,w,h] of [[.43,.052,.044],[.50,.033,.019],[.62,.043,.031]]) {
          batch.panel([at(sx*x,.646,2.126),at(sx*(x+w),.646,2.126),at(sx*(x+w*.76),.646+h,2.126)],
            direction(0,0,1),["#637783","#93a6ac","#c1d9db"]);
        }
      } else {
        const lenses=item.running ? bulbs : batch;
        for(const lens of lensParts)lenses?.add(box,at(sx*lens.x,lens.y,lens.z),
          v(lens.width,lens.height,lens.depth),item.running?lens.lit:lens.unlit,rotation);
      }
    }
    if(rebuildLights) {
      lightMesh?.dispose();
      lightMesh=bulbs?.build(root,"lit headlights",glowSurface);
      previousMask=mask;
    }
    for(const f of windows) {
      const corners=f.points.map(p=>at(...p)), normal=direction(...f.dir);
      if(!state?.panes.includes(f.pane!)) {
        batch.panel(corners,normal,f.dir[0] ? ["#354a55","#405763","#9aafb3","#748e98"] : ["#344958","#465a69","#93a9b5","#aec2c5"]);
        if(f.dir[2]===-1) {
          // The heater traces follow the slope of the rear glass and vanish with the pane.
          for(const t of [.22,.35,.48,.61,.74]) {
            const dz=tail+(rearRoof-tail)*t-.009, h=belt+(roof-belt)*t+.007, span=.72-.16*t;
            batch.rod(at(-span,h,dz),at(span,h,dz),.009,"#677777");
          }
        }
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
  return {refresh,flash};
}

import { fleetFor } from "./car-fleet";
import { carModel, carProfiles } from "./car-models";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Batch, box, sphere, v } from "./park-batch";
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

// Bake a continuous sky reflection into the intact pane. The frost is anchored
// to the frame so a refresh after an impact cannot change its pattern.
function winterGlass(batch:Batch, corners:Vector3[], normal:Vector3, front:boolean, frost:number, phase:number) {
  const cols=front ? 12 : 6;
  const rows=[0,.055,.34,.43,.57,.86,.95,1];
  const sky=Color3.FromHexString("#839aaf"), trees=Color3.FromHexString("#0d1821");
  const ice=Color3.FromHexString("#dae5eb");
  const points=rows.map(t=>{
    const left=Vector3.Lerp(corners[0],corners[3],t), right=Vector3.Lerp(corners[1],corners[2],t);
    return Array.from({length:cols+1},(_,i)=>{
      const u=i/cols, p=Vector3.Lerp(left,right,u);
      const k=p.x*3.8+p.z*2.9+phase;
      const horizon=.45+.065*Math.sin(k)+.045*Math.cos(2.7*k);
      const reflection=.14+.42*t+.19*Math.tanh((t-horizon)*14)+.045*Math.sin(k+2*t);
      const reflected=reflection+.19*Math.exp(-((t-.71+.16*u)**2)/.009);
      const tint=Color3.Lerp(trees,sky,Math.max(.04,reflected));
      const edge=Math.min(u,1-u,t,1-t);
      const rim=Math.max(0,1-edge/(.105+.055*Math.sin(4*k)));
      const clear=front && t>.08 && t<.83-1.6*(u-.5)**2;
      const haze=frost*(clear ? .035 : .11+.52*rim)*(.83+.17*Math.sin(9*k));
      // Black ceramic border and a narrow sky glint along the top seal.
      const finish=Color3.Lerp(tint,ice,haze);
      if(edge===0) finish.scaleInPlace(.28);
      else if(t===.95) finish.scaleInPlace(.66);
      return {p,color:finish.toHexString()};
    });
  });
  for(let j=1;j<rows.length;j++) for(let i=1;i<=cols;i++) {
    const quad=[points[j-1][i-1],points[j-1][i],points[j][i],points[j][i-1]];
    batch.panel(quad.map(q=>q.p),normal,quad.map(q=>q.color));
  }
}

// One conforming shadow mesh for the whole parking area. The large soft
// footprint blocks skylight, with smaller, denser patches under the tyres.
export function carContactShadows(cars:ParkedCar[],root:TransformNode,surface:StandardMaterial) {
  if(!cars.length) return;
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  for(const car of cars) {
    const yaw=carYaw(car),sin=Math.sin(yaw),cos=Math.cos(yaw);
    function footprint(x:number,z:number,w:number,l:number,opacity:number) {
      const start=positions.length/3;
      const steps=[-1,-.78,-.53,0,.53,.78,1];
      const fade=[0,.38,.88,1,.88,.38,0];
      for(const [j,t] of steps.entries()) for(const [i,u] of steps.entries()) {
        const dx=x+u*w,dz=z+t*l;
        const px=car.x+cos*dx+sin*dz,pz=car.z+cos*dz-sin*dx;
        positions.push(px,heightAt(px,pz)+.012,pz);
        colors.push(1,1,1,opacity*fade[i]*fade[j]);
        if(i && j) {
          const k=start+j*steps.length+i,above=k-steps.length;
          indices.push(above-1,above,k,above-1,k,k-1);
        }
      }
    }
    footprint(0,0,1.37,2.51,.72);
    for(const side of [-1,1]) for(const axle of [-1.30,1.30]) footprint(side*.79,axle,.34,.43,.7);
  }
  const mesh=new Mesh("vehicle contact shadows",root.getScene());
  const data=new VertexData();
  Object.assign(data,{positions,colors,indices});
  data.applyToMesh(mesh);
  mesh.parent=root;
  mesh.hasVertexAlpha=true;
  mesh.material=surface;
  mesh.isPickable=false;
  mesh.freezeWorldMatrix();
}

export function parkedCar(item: ParkedCar, solid: Batch, root:TransformNode, paintSurface:StandardMaterial, glowSurface:StandardMaterial, damage:CarDamage) {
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
  // Round the corners in plan view. Keep the bumper centre and lamp positions fixed.
  const endInset=(dx:number,dz:number)=>Math.max(0,Math.abs(dx)-.39)**2
    * Math.max(0,Math.min(1,(Math.abs(dz)-1.63)/.46))*(van ? .23 : suv ? .32 : .52);
  const at = (dx: number,h: number,dz: number) => {
    const longitudinal=dz-Math.sign(dz)*endInset(dx,dz);
    return v(x+cos*dx+sin*longitudinal,floor+h,z+cos*longitudinal-sin*dx);
  };
  const panel = (coords: Coord[], dir: Coord, color: string | string[]) =>
    solid.panel(coords.map(p => at(...p)), direction(...dir),color);
  const block = (dx: number,h: number,dz: number,w: number,t: number,l: number,color: string) =>
    solid.add(box,at(dx,h,dz),v(w,t,l),color,rotation);
  const rod = (a: Coord,b: Coord,width: number,color: string) => solid.rod(at(...a),at(...b),width,color);

  const fleet=fleetFor(root.getScene());
  fleet?.(model,root,at(0,0,0),yaw,paint);
  const surfaces=carSurfaces(model);
  const base=Color3.FromHexString(paint);
  const lower=base.scale(.55).toHexString();
  const shoulder=Color3.Lerp(base,Color3.FromHexString(highlight),.47).toHexString();
  const crease=base.scale(.76).toHexString();
  const mix=(a:Coord,b:Coord,t:number):Coord=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
  function strip(left:Coord[],right:Coord[],dir:Coord,tones:string[]) {
    for(let i=1;i<left.length;i++)
      panel([left[i-1],right[i-1],right[i],left[i]],dir,[tones[i-1],tones[i-1],tones[i],tones[i]]);
  }
  // Blend the rolled sill into the door skin and the shoulder above the wheels.
  function flank(a:Coord,b:Coord):Coord[] {
    const profile=(t:number,bow:number)=>{
      const p=mix(a,b,t);
      p[0]+=Math.sign(a[0])*bow*Math.min(1,(b[1]-a[1])/.32);
      return p;
    };
    return [a,profile(.18,.009),profile(.64,.006),profile(.84,.013),b];
  }
  const bonnet=(a:Coord,b:Coord):Coord[]=>{
    const raised=(t:number,lift:number)=>{
      const p=mix(a,b,t);
      p[1]+=lift*Math.min(1,Math.max(0,(Math.abs(p[2])-1.1)*3),Math.max(0,(2.09-Math.abs(p[2]))*7));
      return p;
    };
    return [a,raised(.10,.007),raised(.18,.035),raised(.5,.045),raised(.82,.035),raised(.9,.007),b];
  };
  for(const f of surfaces) {
    // The cab panels above the van waist remain part of the service livery.
    if(fleet && f.finish!=="metal" && f.finish!=="rubber" &&
      !(van && f.finish==="paint" && f.points.every(p=>p[1]>=belt))) continue;
    const [a,b,c,d]=f.points;
    if(f.finish==="rubber" || f.finish==="metal") panel(f.points,f.dir,f.finish==="rubber" ? rubber : chrome);
    if(f.finish==="side") strip(flank(a,d),flank(b,c),f.dir,[lower,crease,paint,shoulder,paint]);
    if(f.finish!=="paint") continue;
    if(f.dir[0] && f.dir[1]) {
      const roll=(p:Coord,q:Coord):Coord[]=>[p,[p[0]-.017*Math.sign(p[0]),q[1]-.026,p[2]],q];
      strip(roll(a,d),roll(b,c),f.dir,[paint,highlight,shoulder]);
    } else if(f.dir[1] && !f.dir[2] && !f.dir[0] && !van && !item.service &&
      (d[2]>1.1 || a[2]<-1.1)) {
      strip(bonnet(a,b),bonnet(d,c),f.dir,[paint,crease,shoulder,paint,shoulder,crease,paint]);
    } else panel(f.points,f.dir,paint);
  }
  block(0,.303,0,1.55,.105,3.77,"#19232c");
  for(const end of [-1,1]) {
    // Wrap the valance around the corners and recess the lower air intake.
    const bumper=(u:number):Coord[]=>{
      const p=(h:number,z:number):Coord=>[u,h,end*z];
      return [p(.258,2.045),p(.32,2.14),p(.405,2.155),p(.438,2.16),p(.48,2.135),p(.588,2.095)];
    };
    const widths=[-.82,-.69,-.46,0,.46,.69,.82];
    for(let i=1;i<widths.length;i++)
      strip(bumper(widths[i-1]),bumper(widths[i]),[0,0,end],
        [rubber,lower,van || suv ? rubber : paint,shoulder,crease,paint]);
    for(const sx of [-1,1]) {
      const wrap=bumper(sx*.82);
      strip(wrap,wrap.map(([,h])=>[sx*.84,h,end*1.86]),[sx,0,0],
        [rubber,lower,van || suv ? rubber : paint,shoulder,crease,paint]);
    }
    if(end===1) {
      block(0,.358,2.154,.88,.082,.014,"#10171d");
      for(const side of [-1,1]) {
        block(side*.58,.365,2.137,.186,.089,.022,rubber);
        block(side*.58,.367,2.15,.121,.051,.011,"#93a4aa");
      }
    }
    block(0,.53,end*2.14,.42,.12,.028,"#e4dfc9");
    block(-.17,.53,end*2.157,.052,.10,.01,"#537894");
    for(let i=0;i<6;i++) {
      const dx=-.104+i*.05+(i>=3 ? .022 : 0);
      block(dx,.532,end*2.159,i%3===1 ? .014 : .026,.062,.008,"#35404a");
    }
  }
  const grilleTop=van ? .87 : suv ? .855 : .751;
  const grilleBottom=suv ? .592 : .605;
  const grilleWidth=van ? .34 : suv ? .38 : .32;
  for(const inset of [0,.022]) {
    const w=grilleWidth-inset, z=2.109+inset*.4;
    panel([[-w+.04,grilleBottom+inset,z],[w-.04,grilleBottom+inset,z],
      [w+.04,grilleTop-inset,z],[-w-.04,grilleTop-inset,z]],[0,0,1],inset ? "#111c25" : chrome);
  }
  const grille=van ? 4 : suv ? 7 : 2;
  for(let i=0;i<grille;i++) {
    const t=i/(grille-1)-.5;
    if(suv) block(.65*t,.69,2.129,.021,.228,.022,chrome);
    else block(0,(grilleTop+grilleBottom)*.5+(grilleTop-grilleBottom)*.45*t,2.129,grilleWidth*1.82,.012,.014,"#697c86");
  }
  block(0,.692,2.146,.118,.078,.018,"#576574");
  block(0,.698,2.158,.082,.033,.01,chrome);

  rod([.59,.28,-1.98],[.59,.28,-2.16],.087,"#737f80");
  // Glazing uses a sky-to-trees gradient and inset frames with real thickness.
  for (const sx of [-1,1]) {
    for (const [bottom,top,width] of [[tail,rearRoof,.12],[pillar,pillar-.05,.094],[cowl,frontRoof,.092]]) {
      const middle=bottom===pillar;
      const back=bottom===tail;
      const edge=(h:number,offset:number):Coord=>[sx*(.824+(topWidth-.808)*h),belt+(roof-belt)*h,bottom+(top-bottom)*h+offset];
      const frontLip=back ? (suv || van ? .19 : .125) : width*.46;
      const rearLip=back ? .066 : width*.48;
      panel([edge(0,-rearLip),edge(0,frontLip),edge(1,frontLip+.023),edge(1,-rearLip-.023)],
        [sx,.2,0],middle ? rubber : [paint,crease,shoulder,highlight]);
      if(!middle) rod(edge(0,back ? -.034 : .014),edge(.974,back ? -.034 : .014),.054,paint);
      if(back && !van) {
        // A solid sail panel sweeps from the rear window into the shoulder.
        strip([edge(0,.055),edge(.23,.055),edge(.86,.055),edge(1,.055)],
          [edge(0,.36),edge(.23,.196),edge(.86,.146),edge(1,.31)],
          [sx,.2,0],[highlight,shoulder,paint,shoulder]);
      }
    }
    const sill=(t:number,h:number):Coord=>[sx*(.834+(topWidth-.81)*h),belt+(roof-belt)*h,
      (tail+(cowl-tail)*t)*(1-h)+(rearRoof+(frontRoof-rearRoof)*t)*h];
    if(!van) {
      panel([sill(0,0),sill(1,0),sill(1,.035),sill(.44,.049),sill(0,.135)],[sx,.2,0],
        [paint,paint,highlight,shoulder,shoulder]);
      panel([sill(0,.87),sill(.42,.932),sill(.88,.923),sill(1,.83),sill(1,1),sill(0,1)],
        [sx,.2,0],[rubber,crease,rubber,crease,paint,shoulder]);
      rod(sill(.065,.105),sill(.44,.053),.018,chrome);
      rod(sill(.44,.053),sill(.99,.04),.018,chrome);
    }
    if (model==="wagon" || suv) rod([sx*.812,belt,-1.10],[sx*(topWidth+.006),roof,-1.07],.058,rubber);
    if(van) rod([sx*.823,belt+.015,pillar],[sx*.823,belt+.015,cowl],.028,"#889797");
    for (const dz of (van ? [.36] : [-.87,.12])) block(sx*.89,belt-.155,dz,.064,.045,.18,chrome);
    rod([sx*.89,belt-.10,pillar],[sx*.872,.40,pillar-.03],.019,rubber);
    block(sx*.87,.405,0,.047,.054,1.66,lower);
    rod([sx*.896,belt-.102,.91],[sx*.896,belt-.102,-1.02],.014,shoulder);
    for(const side of [-1,1]) {
      rod([sx*.898,belt-.085,side*1.03],[sx*.887,.735,side*.89],.013,lower);
      rod([sx*.887,.735,side*.89],[sx*.873,.416,side*.777],.013,lower);
    }
    rod([sx*.809,belt+.052,.64],[sx*.946,belt+.124,.64],.047,rubber);
    solid.add(sphere,at(sx*.96,belt+.13,.64),v(.245,.149,.196),paint,rotation);
    block(sx*.96,belt+.13,.575,.16,.083,.018,"#a2b1b8");
    for (const dz of [-1.30,1.30]) {
      const hub = at(sx*.785,wheelRadius,dz);
      solid.add(wheel,at(sx*.74,wheelRadius+.038,dz),v(2*wheelRadius+.068,.14,2*wheelRadius+.068),"#10161a",wheelRotation);
      // Rolled wheel arch, narrowing towards the corners of the bumper.
      const lip=(i:number,r:number,offset:number):Coord=>{
        const a=i*Math.PI/12, z=dz+r*Math.cos(a);
        return [sx*(.886+offset-.25*Math.max(0,Math.abs(z)-1.61)),wheelRadius+r*Math.sin(a),z];
      };
      for(let i=0;i<12;i++) {
        const r=wheelRadius+.056, outer=r+(suv ? .066 : .034);
        panel([lip(i,r,.011),lip(i+1,r,.011),lip(i+1,outer,.002),lip(i,outer,.002)],
          [sx,0,0],[rubber,rubber,suv ? "#566267" : highlight,suv ? "#566267" : highlight]);
      }
      if(fleet) continue;
      solid.add(wheel,hub,v(2*wheelRadius,.21,2*wheelRadius),rubber,wheelRotation);
      solid.add(wheel,at(sx*.891,wheelRadius,dz),v(.438,.021,.438),chrome,wheelRotation);
      solid.add(wheel,at(sx*.903,wheelRadius,dz),v(.355,.012,.355),"#404c55",wheelRotation);
      for (let spoke=0;spoke<spokes;spoke++) {
        const angle=spoke*2*Math.PI/spokes;
        const spokePoint=(r:number,a:number):Coord=>[sx*.912,wheelRadius+r*Math.cos(a),dz+r*Math.sin(a)];
        const width=spokes===5 ? .145 : .09;
        panel([spokePoint(.038,angle-.4),spokePoint(.038,angle+.4),spokePoint(.178,angle+width),spokePoint(.178,angle-width)],
          [sx,0,0],["#73818b",chrome,"#dbe0df","#8d9ca5"]);
      }
      solid.add(wheel,at(sx*.918,wheelRadius,dz),v(.115,.022,.115),chrome,wheelRotation);
    }
    if (suv) block(sx*.98,.35,0,.19,.09,1.56,rubber);
    if(van && sx===1) {
      // Pressed cab header above the windscreen.
      const brow=(u:number,t:number):Coord=>[u*(.81+(topWidth-.81)*t),belt+(roof-belt)*t,cowl+(frontRoof-cowl)*t+.008];
      strip([brow(-1,.71),brow(-1,.758),brow(-1,.934),brow(-1,1)],
        [brow(1,.71),brow(1,.758),brow(1,.934),brow(1,1)],[0,.5,1],[crease,paint,paint,shoulder]);
    }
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
      const spray=(i:number):Coord=>{
        const dz=-.78+i*.13;
        const h=.48+.105*Math.abs(dz)**3+.034*Math.sin(i*4.7+x);
        return [sx*(.86+.036*(h-.32)/(belt-.4)),h,dz];
      };
      for(let i=0;i<12;i++) {
        const a=spray(i),b=spray(i+1);
        panel([[sx*.865,.38,a[2]],[sx*.865,.38,b[2]],b,a],[sx,0,0],["#948d80","#aca699",paint,paint]);
      }
    }
    // Panel gaps follow the stamped edge of the bonnet as it drops to the nose.
    if(!van) rod([sx*.625,belt+.008,1.14],[sx*.646,belt+.008,1.61],.012,rubber);
    if(!van) rod([sx*.646,belt+.008,1.61],[sx*.58,belt-.132,2.035],.012,rubber);
    for (const end of [-1,1]) {
      const lensEdge=(u:number,h:number):Coord=>[sx*u,h,end*2.114];
      panel([lensEdge(.367,.597),lensEdge(.751,.606),lensEdge(.782,.762),lensEdge(.398,.786)],
        [0,0,end],"#121a22");
      const corner=(u:number,h:number,d:number):Coord=>[sx*u,h,end*d];
      const lensTint=end===1 ? "#929c9d" : "#973537";
      panel([corner(.728,.63,2.12),corner(.794,.636,2.053),corner(.846,.67,1.872),
        corner(.846,.737,1.872),corner(.794,.767,2.053),corner(.728,.752,2.12)],
        [sx,0,end],[rubber,lensTint,lensTint,lensTint,chrome,chrome]);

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
  if(!fleet) {
    const rim:Coord[]=[[-.61,roof-.008,rearRoof-.02],[.61,roof-.008,rearRoof-.02],
      [.67,roof-.008,rearRoof+.05],[.67,roof-.008,frontRoof-.05],[.61,roof-.008,frontRoof+.02],
      [-.61,roof-.008,frontRoof+.02],[-.67,roof-.008,frontRoof-.05],[-.67,roof-.008,rearRoof+.05]];
    for(const p of rim) p[0]*=(topWidth+.02)/.67;
    const roofRing=(width:number,length:number,h:number):Coord[] =>
      rim.map(([dx,,dz])=>[dx*width,roof+h,roofMid+(dz-roofMid)*length]);
    const rings=[rim,roofRing(.972,.985,.024),roofRing(.895,.924,.045),roofRing(.63,.72,.058)];
    const tones=[crease,highlight,shoulder,paint];
    for(let i=0;i<rim.length;i++) {
      const j=(i+1)%rim.length;
      strip(rings.map(r=>r[i]),rings.map(r=>r[j]),[0,1,0],tones);
    }
    panel(rings[3],[0,1,0],paint);
  }
  if(suv) for(const side of [-1,1]) {
    for(const dz of [rearRoof+.28,frontRoof-.28]) block(side*.593,roof+.076,dz,.065,.083,.21,rubber);
    rod([side*.593,roof+.112,rearRoof+.19],[side*.593,roof+.112,frontRoof-.19],.052,"#64717a");
  }

  // Round off the windward edge and build a thicker ridge on the lee side.
  function snowPatch(cx:number,cz:number,h:number,halfX:number,halfZ:number) {
    const outline:Coord[]=[], interior:Coord[]=[], ridge:Coord[]=[];
    const phase=random()*Math.PI*2;
    const depth=Math.min(halfZ*.28,item.running ? .017 : .045)*coverage;
    for(let i=0;i<24;i++) {
      const angle=i*Math.PI/12, u=Math.cos(angle), w=Math.sin(angle);
      const drift=.88+.095*Math.sin(3*angle+phase)+.049*Math.cos(7*angle)+.052*random();
      const dx=halfX*Math.sign(u)*Math.sqrt(Math.abs(u))*drift;
      const dz=halfZ*Math.sign(w)*Math.sqrt(Math.abs(w))*drift;
      outline.push([cx+dx,h-.013,cz+dz]);
      interior.push([cx+.87*dx,h+.012+depth*(.43+.21*u),cz+.83*dz]);
      ridge.push([cx+.48*dx+halfX*.095,h+.014+depth*(.89+.11*w),cz+.48*dz]);
    }
    for(let i=0;i<outline.length;i++) {
      const j=(i+1)%outline.length;
      panel([outline[i],outline[j],interior[j],interior[i]],[0,1,0],["#aab9bd","#aab9bd",snow,snow]);
      panel([interior[i],interior[j],ridge[j],ridge[i]],[0,1,0],[snow,snow,"#f2f6f5","#f2f6f5"]);
    }
    panel(ridge,[0,1,0],"#f2f6f5");
  }
  if(item.service==="ambulance" || fire) snowPatch(.04,rearRoof+.28,roof+.049,.48,.16);
  else snowPatch((random()-.5)*.11,roofMid+(1-coverage)*roofHalf*.32,roof+.056,topWidth*.97,roofHalf*coverage*.96);
  if(van && !item.service) {
    for(const dx of [-.53,-.26,0,.26,.53])
      rod([dx,roof+.060,rearRoof+.21],[dx,roof+.060,frontRoof-.22],.033,highlight);
  } else if(!item.service) {
    // Snow trapped at the foot of the windscreen melts away on warm bonnets.
    const length=item.running ? .072 : .14;
    snowPatch((random()-.5)*.22,cowl+length*.74,belt+.024,.59,length);
  }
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

  if(model==="sedan" && !item.service) snowPatch(.025,-1.55,belt+.038,.62,.066);
  let flash:((seconds:number)=>void) | undefined;
  if(item.service) {
    const police=item.service==="police";
    const blue="#1858b3", red="#c92d3b", barZ=police ? .02 : .70;
    if(police) {
      // Follow the crown and the front roll of the pressed bonnet.
      const stripe=(dx:number,z:number):Coord=>{
        const end=Math.max(0,z-1.61)/.48;
        const u=dx/(.799-.12*end);
        const rise=fleet ? .042*(1-u*u)*Math.min(1,Math.max(0,z-cowl)*3.4,(2.09-z)*8) : 0;
        return [dx,belt-.16*end+rise+.009,z];
      };
      for(const sx of [-1,1]) {
        const cuts=[1.14,1.42,1.61,1.82,1.965,2.035];
        for(let i=1;i<cuts.length;i++) {
          const z0=cuts[i-1],z1=cuts[i];
          panel([stripe(sx*.15,z0),stripe(sx*.36,z0),stripe(sx*.36,z1),stripe(sx*.15,z1)],[0,1,0],blue);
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
      block(0,roof+.066,-.65,.83,.018,.235,red);
      block(0,roof+.067,-.65,.235,.018,.83,red);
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
      const active=damage.byCar.get(carKey(item))?.stalled ? -1 : phase<.38 ? 0 : phase>=.50 && phase<.88 ? 1 : -1;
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
    const powered=item.running && !state?.stalled;
    const lights=powered ? mask : -1;
    const rebuildLights=lights!==previousMask;
    const bulbs=rebuildLights && powered ? new Batch() : undefined;
    for(const {id,side:sx} of headlights) {
      const rear=powered ? bulbs : batch;
      rear?.add(box,at(sx*.54,.70,-2.125),v(.25,.113,.025),powered?"#ec6860":"#853e40",rotation);
      rear?.add(box,at(sx*.704,.70,-2.124),v(.066,.10,.019),powered?"#d98a50":"#865c42",rotation);
      if(broken?.includes(id)) {
        // Leave the reflector exposed, with a few bright slivers on its lower lip.
        batch.add(box,at(sx*.565,.697,2.12),v(.345,.117,.008),"#1c252b",rotation);
        for(const [x,w,h] of [[.43,.052,.044],[.50,.033,.019],[.62,.043,.031]]) {
          batch.panel([at(sx*x,.646,2.126),at(sx*(x+w),.646,2.126),at(sx*(x+w*.76),.646+h,2.126)],
            direction(0,0,1),["#637783","#93a6ac","#c1d9db"]);
        }
      } else {
        const lenses=powered ? bulbs : batch;
        for(const lens of lensParts) {
          const x0=lens.x-lens.width/2,x1=lens.x+lens.width/2;
          const y0=lens.y-lens.height/2,y1=lens.y+lens.height/2;
          const point=(u:number,h:number)=>at(sx*u,h,lens.z+.009);
          const amber=lens.x>.67;
          const color=powered ? lens.lit : lens.unlit;
          lenses?.panel([point(x0,y0),point(x1,y0+.007),point(x1,y1),point(x0,y1-.01)],
            direction(0,0,1),[powered ? "#deb881" : "#455967",color,color,amber ? color : "#f1f5ed"]);
          if(!amber) for(const center of [.477,.598]) {
            const reflector=Array.from({length:10},(_,i)=>{
              const a=i*Math.PI/5;
              return at(sx*(center+.051*Math.cos(a)),.698+.042*Math.sin(a),lens.z+.017);
            });
            lenses?.panel(reflector,direction(0,0,1),powered ? "#fffde8" : "#d8e0e0");
          }
        }
      }
    }
    if(rebuildLights) {
      lightMesh?.dispose();
      lightMesh=bulbs?.build(root,"lit headlights",glowSurface);
      previousMask=lights;
    }
    for(const f of windows) {
      const corners=f.points.map(p=>at(...p)), normal=direction(...f.dir);
      if(!state?.panes.includes(f.pane!)) {
        winterGlass(batch,corners,normal,f.dir[2]===1,coverage*(item.running ? .46 : 1),yaw);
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
      // A raised lip and a recessed, uneven core pick up light from different angles.
      const ring=(radius:number,lift:number)=>Array.from({length:9},(_,i)=>{
        const a=i*2*Math.PI/9+phase, r=radius*(.93+.15*Math.sin(phase+2*i));
        return center.add(n.scale(lift)).addInPlace(u.scale(r*Math.cos(a))).addInPlace(w.scale(r*Math.sin(a)));
      });
      const outside=ring(.108,.006),lip=ring(.063,.032),core=ring(.036,.014);
      for(let i=0;i<lip.length;i++) {
        const j=(i+1)%lip.length;
        batch.panel([outside[i],outside[j],lip[j],lip[i]],n,[paint,paint,"#b1a89b","#847e76"]);
        batch.panel([lip[i],lip[j],core[j],core[i]],n,["#878889","#b4ada2","#27272b","#27272b"]);
      }
      batch.panel(core,n,"#15181c");
    }
    glassMesh=batch.build(root,"car windows and impacts",paintSurface);
    glassMesh.receiveShadows=true;
  };
  refresh();
  return {refresh,flash};
}

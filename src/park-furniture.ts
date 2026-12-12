import { parkModel } from "./park-models";
import { tr } from "./locale.ts";
import { paneCenter,paneHeight,topRadius,bottomRadius } from "./lamp-glass";
import { parkFence } from "./park-fence";
import { flyDebris, createSnowDebris } from "./snow-debris";
import { hotdogTrailer } from "./hotdog-trailer";
import { lightReindeer, holidaySleigh, lanternDecoration } from "./holiday-decor";
import { carousel } from "./carousel";
import type { createParkEffects } from "./park-effects";
import { drawParkDetail, postboxSign } from "./park-details";
import { Batch, box, cylinder, sphere, v } from "./park-batch";
import { carContactShadows, parkedCar } from "./park-cars";
import { kiosk, rinkBoard, kioskSigns } from "./park-amenities";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { collapse } from "./structure-debris";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { heightAt, parkDistrict, parkSite, plazaCenter, parkFixtures, type ParkFixture } from "./park-layout";
import { chunkSeed, randomGenerator, chunkAt, type Point } from "./world";
import { ParkFrost, applyCameraCutout, material } from "./materials";
import type { CastShadow } from "./winter-light";

const glass = CreateCylinderVertexData({diameterTop:1,diameterBottom:.65,height:1,tessellation:6});
const cap = CreateCylinderVertexData({diameterBottom:1,diameterTop:.18,height:1,tessellation:6});
const flag = new VertexData();
flag.positions = [-.5,0,0,.5,0,0,.09,-1,.12];
flag.indices = [0,1,2];
const iron = "#294543", brass = "#bd975c", snow = "#e9eff1";

function lamp(item: ParkFixture, solid: Batch, lit: Batch) {
  const {x,z}=item, y=heightAt(x,z);
  const piece = (shape:VertexData,h:number,w:number,t:number,color:string,target=solid)=>
    target.add(shape,v(x,y+h,z),v(w,t,w),color);
  piece(cylinder,.10,.46,.25,iron); piece(cap,.32,.38,.28,iron);
  piece(cylinder,.51,.21,.23,iron); piece(cylinder,1.71,.105,2.4,iron);
  for (const h of [.48,.64,2.73,2.84]) piece(cylinder,h,.178,.055,brass);
  for (let i=0;i<6;i++) {
    const a=i*Math.PI/3, dx=Math.cos(a), dz=Math.sin(a);
    solid.rod(v(x+dx*.069,y+.59,z+dz*.069),v(x+dx*.055,y+1.35,z+dz*.055),.030,"#4f6962");
    solid.rod(v(x+dx*.095,y+2.89,z+dz*.095),v(x+dx*.19,y+3.035,z+dz*.19),.040,brass);
  }
  piece(glass,2.99,.53,.21,iron);
  piece(glass,paneCenter,topRadius*2,paneHeight,"#ffdd9b",lit);
  for (let n=0;n<6;n++) {
    // Radial frame surrounding the amber panes.
    const a=2*Math.PI*n/6, dx=Math.cos(a), dz=Math.sin(a);
    solid.rod(v(x+dx*.17,y+3.075,z+dz*.17),v(x+dx*.26,y+3.565,z+dz*.26),.032,iron);
  }
  piece(cylinder,3.56,.54,.04,brass);
  piece(cap,3.67,.66,.23,iron); piece(cap,3.72,.52,.18,snow);
  piece(sphere,3.845,.11,.14,brass);
}

function shatterLamp(item:ParkFixture,dir:Point & {y:number},root:TransformNode,paint:ReturnType<typeof material>) {
  const random=randomGenerator(chunkSeed(Math.floor(item.x),Math.floor(item.z),847));
  const parts:Parameters<typeof flyDebris>[0]=[];
  const y=heightAt(item.x,item.z)+paneCenter;
  for(let face=0;face<6;face++) {
    const angle=(face+.5)*Math.PI/3, nx=Math.cos(angle), nz=Math.sin(angle);
    const lo=bottomRadius/2, hi=topRadius/2, h=paneHeight/2;
    const corners=[[-lo,-h],[lo,-h],[hi,h],[-hi,h]];
    for(let i=0;i<4;i++) {
      const [a,b]=corners[i], [c,d]=corners[(i+1)%4];
      const u=(a+c)/3, vCenter=(b+d)/3;
      const batch=new Batch();
      batch.panel([v(0,-vCenter,-u),v(0,b-vCenter,a-u),v(0,d-vCenter,c-u)],v(1,0,0),
        ["#b6dadd","#e1e6d9","#95c2c9"]);
      const mesh=batch.build(root,"lantern glass shard",paint);
      mesh.unfreezeWorldMatrix();
      const r=(bottomRadius+(topRadius-bottomRadius)*(vCenter+h)/paneHeight)*Math.cos(Math.PI/6);
      const origin=v(item.x+r*nx-u*nz,y+vCenter,item.z+r*nz+u*nx);
      const speed=1+random()*2, outward=.7+random();
      parts.push({mesh,origin,velocity:v(dir.x*speed+nx*outward,.6+random()*1.7+dir.y*.8,dir.z*speed+nz*outward),
        spin:(random()-.5)*8,clearance:.009,initialYaw:-angle,restRoll:Math.PI/2});
    }
  }
  return flyDebris(parts);
}

const benchWoods=["#a7673e","#ab7047","#89563a","#a86b40"];

function bench(item: ParkFixture, batch: Batch) {
  const {x,z,side}=item, floor=heightAt(x,z);
  const at=(d:number,h:number,l:number)=>v(x+side*d,floor+h,z+l);
  for (const l of [-.67,.67]) {
    for (const d of [-.19,.20]) {
      const foot=at(d,0,l);
      foot.y=heightAt(foot.x,foot.z)-.04;
      batch.rod(foot,at(d,.51,l),.08,iron);
    }
    batch.rod(at(.19,.28,l),at(.29,.97,l),.065,iron);
    batch.rod(at(-.23,.42,l),at(-.23,.69,l),.045,iron);
    batch.rod(at(-.23,.69,l),at(.24,.69,l),.05,brass);
    batch.rod(at(-.18,.18,l),at(.16,.41,l),.042,iron);
    batch.rod(at(.19,.18,l),at(-.16,.41,l),.042,iron);
  }
  for (let i=0;i<4;i++) {
    const d=-.21+i*.13;
    batch.add(box,at(d,.48,0),v(.114,.077,1.97),benchWoods[i]);
  }
  for (let i=0;i<2;i++) {
    const d=.239+.029*i;
    batch.add(box,at(d,.73+.159*i,0),v(.072,.127,2.03),benchWoods[i]);
  }
  // Snow collects against the back slats and at the sheltered ends of the seat.
  batch.add(sphere,at(.14,.525,0),v(.27,.114,1.98),snow);
  for (const end of [-1,1]) {
    const depth=.12+.04*Math.sin(x+end*z);
    batch.add(sphere,at(-.05,.524,end*.71),v(.45,depth,.55),snow);
    batch.add(sphere,at(.09,.018,end*.67),v(.78,.24,.54),"#becacf");
  }
  for (const l of [-.67,.67])
    for (const h of [.73,.889]) batch.add(sphere,at(.19,h,l),v(.035,.048,.048),brass);
  batch.add(box,at(.268,.965,0),v(.094,.031,2.01),snow);
  batch.add(sphere,at(.268,.979,-.18),v(.112,.057,1.65),snow);
}

function parkingPanel(solid:Batch,x:number,y:number,z:number) {
  solid.add(box,v(x,y,z),v(.085,.84,.72),"#e6e9e3");
  solid.add(box,v(x,y,z),v(.097,.75,.63),"#3571a4");
  for (const face of [-1,1]) {
    const stroke=(dy:number,dz:number,h:number,w:number)=>solid.add(box,v(x+face*.054,y+dy,z+dz*face),v(.018,h,w),"#fff5de");
    stroke(0,-.12,.51,.069); stroke(.22,0,.065,.26); stroke(-.012,0,.059,.26); stroke(.104,.12,.23,.06);
  }
}

function furnitureDebris(item:ParkFixture,dir:Point & {y:number},root:TransformNode,paint:ReturnType<typeof material>,cast:CastShadow) {
  const random=randomGenerator(chunkSeed(Math.floor(item.x),Math.floor(item.z),719));
  const ground=heightAt(item.x,item.z), pieces:Parameters<typeof flyDebris>[0]=[];
  function toss(batch:Batch,d:number,h:number,l:number,clearance:number,restRoll:number) {
    const mesh=batch.build(root,item.kind+" fragment",paint);
    mesh.unfreezeWorldMatrix(); cast(mesh);
    const speed=.9+random()*1.8;
    pieces.push({mesh,origin:v(item.x+d*item.side,ground+h,item.z+l),
      velocity:v(dir.x*speed+(random()-.5)*.8,1+random()*1.7+dir.y*.6,dir.z*speed+(random()-.5)*.8),
      spin:(random()-.5)*5,clearance,restRoll});
  }
  if(item.kind==="map") {
    for(const side of [-1,1]) {
      const post=new Batch(), panel=new Batch();
      post.rod(v(0,-1,0),v(0,1,0),.089,iron);
      toss(post,0,1,side*.60,.045,Math.PI/2);
      panel.add(box,v(0,0,0),v(.113,1.33,.70),iron);
      for(const face of [-1,1]) {
        panel.add(box,v(face*.06,0,-side*.035),v(.01,1.18,.63),"#698b76");
        panel.add(box,v(face*.067,0,-side*.23),v(.01,1.18,.05),"#e5dcc1");
      }
      toss(panel,0,1.40,side*.35,.073,side*Math.PI/2);
    }
  } else if(item.kind==="parkingSign") {
    const panel=new Batch(), post=new Batch();
    parkingPanel(panel,0,0,0);
    toss(panel,0,2,0,.059,Math.PI/2);
    post.rod(v(0,-1.07,0),v(0,1.07,0),.075,"#829093");
    toss(post,0,1.15,0,.038,Math.PI/2);
  } else if(item.kind==="postbox") {
    const lid=new Batch();
    lid.add(box,v(0,0,0),v(.68,.13,.90),"#772f32");
    lid.add(box,v(0,.08,0),v(.70,.07,.92),snow);
    toss(lid,0,1.62,0,.065,0);
    for(const side of [-1,1]) {
      const wall=new Batch();
      wall.add(box,v(0,0,0),v(.045,1.42,.77),"#a43e3b");
      toss(wall,side*.245,.92,0,.023,Math.PI/2);
      const end=new Batch();
      end.add(box,v(0,0,0),v(.49,.045,1.42),"#984844",Quaternion.RotationAxis(v(1,0,0),Math.PI/2));
      toss(end,0,.92,side*.36,.245,Math.PI/2);
    }
    const base=new Batch();
    base.add(box,v(0,0,0),v(.65,.30,.87),"#485451");
    toss(base,0,.14,0,.15,0);
  } else {
    for(let i=0;i<6;i++) {
      const back=i>=4, width=back ? .072 : .114, thick=back ? .127 : .077;
      const half=back ? 1.015 : .985, split=(random()-.5)*.42;
      for(const [a,b] of [[-half,split],[split,half]]) {
        const wood=new Batch();
        wood.add(box,v(0,0,0),v(width,thick,b-a),benchWoods[i%4]);
        toss(wood,back ? .239+.029*(i-4) : -.21+.13*i,back ? .73+.159*(i-4) : .48,(a+b)/2,thick/2,0);
      }
    }
    for(const l of [-.67,.67]) for(const d of [-.19,.2]) {
      const leg=new Batch();
      leg.rod(v(0,-.25,0),v(0,.25,0),.08,iron);
      toss(leg,d,.25,l,.04,Math.PI/2);
    }
  }
  return flyDebris(pieces);
}

function festoon(a: ParkFixture,b: ParkFixture,solid: Batch,lit: Batch,parity: number) {
  const point=(t:number)=>v(a.x+(b.x-a.x)*t,
    2.92+heightAt(a.x,a.z)*(1-t)+heightAt(b.x,b.z)*t-.59*4*t*(1-t), a.z+(b.z-a.z)*t);
  const palette=["#ffbc69","#f88e83","#96d8cb","#ffe1a3"];
  const flags=["#b94740","#2e7b6c","#dca750"];
  for (let i=1;i<=16;i++) {
    const p=point(i/16);
    solid.rod(point((i-1)/16),p,.015,iron);
    if (i===16) continue;
    if (i%2===0) {
      solid.add(flag,p,v(.39,.42,.3),flags[(i/2+parity)%3]);
    } else {
      const paper = i===5 || i===11;
      const radius = paper ? .25 : .107;
      solid.rod(p,p.add(v(0,-.09,0)),.019,iron);
      lit.add(sphere,p.add(v(0,-.09-radius/2,0)),v(radius,radius*(paper?1.26:1),radius),palette[((i-1)/2+parity)%4]);
      if (paper) {
        for (const h of [.22,.64,.90])
          solid.add(cylinder,p.add(v(0,-.09-radius*h,0)),v(radius*.94,.016,radius*.94),"#b88160");
        solid.add(cylinder,p.add(v(0,-.09-radius*1.12,0)),v(.08,.035,.08),brass);
      }
    }
  }
}

function decorateSpruce(center: Point, solid: Batch, lit: Batch) {
  const {x, z} = center;
  const floor = heightAt(x, z);
  const piece = (shape: VertexData, h: number, width: number, depth: number, color: string) =>
    solid.add(shape, v(x, floor + h, z), v(width, depth, width), color);
  piece(cylinder, .13, 2.03, .34, "#574846");
  piece(cylinder, .36, 1.94, .18, "#983a37");
  piece(cylinder, .45, 1.99, .045, brass);
  piece(cylinder, .49, 1.89, .055, snow);

  // The garland follows the taper of the spruce sprays with scallops between boughs.
  function onGarland(t: number) {
    const angle = t * Math.PI * 9;
    const radius = 2.42 * (1 - t) ** .91 + .09;
    const sag = .12 * (1 - t) * (1 - Math.cos(angle * 4));
    return v(x + radius * Math.cos(angle), floor + 1.36 + 4.77 * t - sag, z + radius * Math.sin(angle));
  }
  const baubles = ["#e44442", "#ecc065", "#409d9b", "#bb2b3f"];
  let prev = onGarland(0);
  for (let i = 1; i <= 108; i++) {
    const p = onGarland(i / 108);
    solid.rod(prev, p, .026, brass);
    if (i % 2 === 0) {
      lit.add(sphere, p, v(.083, .10, .083), i % 6 === 0 ? "#fff2bc" : "#ffd186");
    }
    if (i % 4 === 1) {
      const size = .30 - .14 * i / 108;
      const hook = p.add(v(0, -.05, 0));
      solid.rod(p, hook, .035, brass);
      solid.add(cylinder,hook,v(size*.30,.055,size*.30),brass);
      solid.add(sphere, hook.add(v(0, -size / 2, 0)), v(size, size, size), baubles[((i - 1) / 4) % baubles.length]);
    }
    prev = p;
  }

  // Each ray has two faces meeting at a raised ridge.
  const crown = v(x, floor + 6.72, z);
  const turn = Quaternion.RotationYawPitchRoll(2 * Math.PI / 3, 0, 0);
  for (let i = 0; i < 10; i++) {
    const edge = (j: number) => {
      const angle = Math.PI / 2 + j * Math.PI / 5;
      const radius = j % 2 === 0 ? .59 : .265;
      return [radius * Math.cos(angle), radius * Math.sin(angle), 0];
    };
    const facet = new VertexData();
    facet.positions = [0, 0, .15, ...edge(i), ...edge(i + 1)];
    facet.indices = [0, 1, 2];
    lit.add(facet, crown, v(1, 1, 1), i % 2 ? "#ffc55d" : "#fff3b3", turn);
  }
}

function parkMap(scene:Scene) {
  const surface=material(scene,"#ffffff","enamel park guide");
  const texture=new DynamicTexture("avenue guide",{width:512,height:480},scene,false);
  const g=texture.getContext() as CanvasRenderingContext2D;
  g.fillStyle="#174641"; g.fillRect(0,0,512,480);
  g.strokeStyle="#c8b17f";g.lineWidth=7;g.strokeRect(12,12,488,456);
  g.textAlign="center";g.fillStyle="#fff0cf";g.font="bold 44px sans-serif";
  g.fillText(tr("ГОРОДСКОЙ", "CITY"),256,79);g.fillText(tr("ПАРК", "PARK"),256,131);
  g.fillStyle="#a6c4ac";g.fillRect(43,160,426,258);
  g.strokeStyle="#fcf1d8";g.lineWidth=17;
  for(const z of [226,359]){g.beginPath();g.moveTo(44,z);g.lineTo(467,z);g.stroke();}
  for(const x of [132,358]){g.beginPath();g.moveTo(x,161);g.lineTo(x,417);g.stroke();}
  g.beginPath();g.arc(251,291,56,0,Math.PI*2);g.stroke();
  g.fillStyle="#b3463c";g.beginPath();g.arc(132,226,15,0,Math.PI*2);g.fill();
  texture.update();surface.diffuseTexture=texture;surface.emissiveColor.set(.12,.12,.1);
  return surface;
}

// One enamel fingerboard per crossing. Both faces read upright as the camera turns.
function wayfinding(scene: Scene) {
  const labels = new Map<string, ReturnType<typeof material>>();
  return (lamp: ParkFixture, target: Point, label: string, solid: Batch, root: TransformNode) => {
    let enamel = labels.get(label);
    if (!enamel) {
      enamel = material(scene,"#ffffff","wayfinding " + label);
      const texture = new DynamicTexture(label,{width:256,height:64},scene,true);
      const g = texture.getContext() as CanvasRenderingContext2D;
      g.fillStyle="#204a43"; g.fillRect(0,0,256,64);
      g.fillStyle="#fff1d2"; g.textAlign="center"; g.textBaseline="middle";
      g.font="bold 44px sans-serif"; g.fillText(label,128,33,240);
      texture.update(); enamel.diffuseTexture=texture;
      enamel.emissiveColor.set(.19,.19,.16);
      labels.set(label,enamel);
    }
    const a=Math.atan2(target.z-lamp.z,target.x-lamp.x), dx=Math.cos(a), dz=Math.sin(a);
    const y=heightAt(lamp.x,lamp.z)+2.23;
    const at=(along:number,h:number,across:number)=>v(lamp.x+dx*along-dz*across,y+h,lamp.z+dz*along+dx*across);
    const outline=[[0,-.17],[1.28,-.17],[1.48,0],[1.28,.17],[0,.17]];
    for (const face of [-1,1]) {
      solid.panel(outline.map(([d,h])=>at(d,h,face*.034)),v(-dz*face,0,dx*face),"#204a43");
      const plate=CreatePlane("direction to "+label,{width:1.16,height:.30},scene);
      plate.position.copyFrom(at(.66,0,face*.036));
      plate.rotation.y=-a+(face===1 ? Math.PI : 0);
      plate.material=enamel; plate.parent=root; plate.isPickable=false;
    }
    for (let i=0;i<outline.length;i++) {
      const [d,h]=outline[i], [e,j]=outline[(i+1)%outline.length];
      solid.panel([at(d,h,-.034),at(e,j,-.034),at(e,j,.034),at(d,h,.034)],v(0,1,0),"#b9a375");
    }
  };
}

export function createParkFurniture(scene: Scene, cast: CastShadow, player: Vector3, cameraAxis: Vector3, effects: ReturnType<typeof createParkEffects>) {
  const paint=material(scene,"#ffffff","painted iron and wood");
  new ParkFrost(paint);
  paint.specularColor.set(.065,.077,.09);
  paint.specularPower=30;
  const contact=material(scene,"#000000","vehicle occlusion");
  contact.disableLighting=true;
  contact.emissiveColor.set(.028,.038,.058);
  const glow=material(scene,"#ffffff","festive lights");
  glow.disableLighting=true; glow.emissiveColor.set(1,1,1);
  // StandardMaterial modulates its emissive contribution by the vertex colors.
  glow.backFaceCulling=false;paint.backFaceCulling=false;
  applyCameraCutout(player, cameraAxis, paint, glow);
  const guide=parkMap(scene);
  const pointTo=wayfinding(scene);
  const signs = kioskSigns(scene);
  const postal = postboxSign(scene);
  function castFixture(model:Mesh) {
    cast(model);
    for(const part of model.getChildMeshes()) if(part.material?.name!=="Bulbs") cast(part);
  }
  return (origin:Point,root:TransformNode) => {
    const cell=chunkAt(origin),items=parkFixtures(cell);
    if (!items.length) return;
    const solid=new Batch(),lit=new Batch();
    carContactShadows(items.filter(item=>item.kind==="car"),root,contact);
    parkFence(cell,solid);
    for(const item of items) {
      if(item.kind==="lamp") {
        const panes=new Batch();
        lamp(item,solid,panes);
        const shade=panes.build(root,"lantern glass",glow);
        effects.trackBreakable(item,shade,dir=>shatterLamp(item,dir,root,paint));
        lanternDecoration(item,solid,lit,cell);
      }
      else if (item.kind==="reindeer" || item.kind==="fawn") lightReindeer(item,solid,lit);
      else if (item.kind==="sleigh") holidaySleigh(item,solid,lit);
      else if (item.kind === "hotdogTrailer") hotdogTrailer(item,solid,lit,signs[2],root);
      else if (item.kind==="kiosk" || item.kind==="carousel") {
        const whole=new TransformNode(item.kind+" structure",scene);
        whole.parent=root;
        const frame=new Batch(),lamps=new Batch();
        let ride:Mesh|undefined, fascia:Mesh|undefined;
        if(item.kind==="kiosk") {
          const stall=kiosk(item,frame,lamps,signs,whole);
          if(stall.model)castFixture(stall.model);
          fascia=stall.fascia.build(whole,"hanging fascia",paint);
          fascia.unfreezeWorldMatrix();
          fascia.position.copyFrom(stall.position);
          stall.sign.position.subtractInPlace(stall.position);
          stall.sign.parent=fascia;
          cast(fascia);
        } else {
          ride=carousel(item,frame,lamps,whole,paint);
          castFixture(ride);
        }
        cast(frame.build(whole,item.kind+" fittings",paint));
        if(lamps.hasGeometry)lamps.build(whole,"Bulbs",glow);
        effects.trackPower(item,whole,ride,fascia);
        effects.trackBreakable(item,whole,dir=>collapse(item,dir,root,paint,cast,ride?.rotation.y??0));
      }
      else if (item.kind === "car") effects.trackCar(item,parkedCar(item,solid,root,paint,glow,effects.damage),root);
      else if (item.kind === "board") rinkBoard(item, solid);
      else if (item.kind === "spruce") decorateSpruce(item, solid, lit);
      else if (item.kind === "map") {
        const {x,z}=item, y=heightAt(x,z);
        const stand=new Batch();
        for(const offset of [-.6,.6]) stand.rod(v(x,heightAt(x,z+offset)-.02,z+offset),v(x,y+2.03,z+offset),.089,iron);
        stand.add(box,v(x,y+1.4,z),v(.113,1.33,1.41),iron);
        stand.add(box,v(x,y+2.09,z),v(.23,.071,1.55),snow);
        const intact=stand.build(root,"map stand",paint);
        cast(intact);
        for (const face of [-1, 1]) {
          const panel = CreatePlane("park map", {width: 1.26, height: 1.18}, scene);
          panel.position.set(x - face * .067, y + 1.41, z);
          panel.rotation.y = face * Math.PI / 2;
          panel.material = guide;
          panel.parent = intact;
          panel.isPickable = false;
        }
        effects.trackBreakable(item,intact,dir=>furnitureDebris(item,dir,root,paint,cast));
      } else if (item.kind==="postbox") {
        const body=new Batch(), trim=new Batch();
        const plaque=drawParkDetail(item,body,trim,root,postal);
        const intact=body.build(root,"postbox",paint);
        if(plaque)plaque.parent=intact;
        trim.build(intact,"postbox trim",glow);
        cast(intact);
        effects.trackBreakable(item,intact,dir=>furnitureDebris(item,dir,root,paint,cast));
      } else if (item.kind==="snowman" || item.kind==="bench" || item.kind==="parkingSign") {
        const figure=new Batch();
        const model=item.kind==="bench"
          ? parkModel("Bench",root,v(item.x,heightAt(item.x,item.z),item.z),item.side)
          : undefined;
        if(item.kind==="bench") {
          if(!model)bench(item,figure);
        }
        else if(item.kind==="parkingSign") {
          const y=heightAt(item.x,item.z);
          figure.rod(v(item.x,y-.05,item.z),v(item.x,y+2.25,item.z),.075,"#829093");
          parkingPanel(figure,item.x,y+2,item.z);
        } else drawParkDetail(item,figure,lit,root,postal);
        const intact=model ?? figure.build(root,item.kind,paint);
        castFixture(intact);
        effects.trackBreakable(item,intact,direction=>item.kind==="snowman"
          ? createSnowDebris(item,direction,root,paint,cast)
          : furnitureDebris(item,direction,root,paint,cast));
      } else drawParkDetail(item, solid, lit, root, postal);
    }
    const district=parkDistrict(cell);
    if (district==="garden") {
      const site=parkSite(cell), plaza=plazaCenter(cell);
      const target=site ?? plaza ?? items.find(item=>item.kind==="carousel");
      if (target) {
        const label=site ? {kiosk:tr("Киоск", "Kiosk"),parking:tr("Парковка", "Parking"),rink:tr("Хоккейная коробка", "Hockey rink"),roundRink:tr("Круглый каток", "Round rink")}[site.kind] : plaza ? tr("Площадь", "Plaza") : tr("Карусель", "Carousel");
        const post=target.x < origin.x ? items[1] : items[0];
        pointTo(post,target,label,solid,root);
      }
    }
    if (district==="garden") festoon(items[0],items[1],solid,lit,Math.abs(cell.x+cell.z)%4);
    cast(solid.build(root,"avenue fittings",paint));
    if (district!=="woodland" || items.some(f=>f.kind==="reindeer" || f.kind==="hotdogTrailer")) lit.build(root,"lit lanterns and garland",glow);
  };
}

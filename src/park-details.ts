import { tr } from "./locale.ts";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateIcoSphereVertexData } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { material } from "./materials";
import { Batch, box, cylinder, sphere, v } from "./park-batch";
import { heightAt, type ParkFixture } from "./park-layout";
import { chunkSeed, randomGenerator } from "./world";

const point = CreateCylinderVertexData({diameterTop: 0, diameterBottom: 1, height: 1, tessellation: 7});
const fruit = CreateIcoSphereVertexData({radius:.5,subdivisions:1,flat:true});
const snow = "#ecefeb";

export function postboxSign(scene: Scene) {
  const sign = material(scene, "#ffffff", "holiday post");
  const tex = new DynamicTexture("letters to Santa", {width: 256, height: 256}, scene, true);
  const g = tex.getContext() as CanvasRenderingContext2D;
  g.fillStyle = "#923e3b"; g.fillRect(0,0,256,256);
  g.strokeStyle = g.fillStyle = "#ffe5b1"; g.lineWidth = 6;
  g.strokeRect(7,7,242,242);
  g.strokeRect(75,38,106,65);
  g.beginPath(); g.moveTo(75,39); g.lineTo(128,78); g.lineTo(181,39); g.stroke();
  g.textAlign = "center"; g.font = "bold 46px Georgia, serif"; g.fillText(tr("ПОЧТА", "SANTA’S"),128,169);
  g.font = "bold 29px sans-serif"; g.fillText(tr("САНТЫ", "MAIL"),128,213);
  tex.update(); sign.diffuseTexture = tex; sign.emissiveColor.set(.19,.16,.12);
  return sign;
}

export function snowmanHat(b:Batch,base:Vector3,seed:number) {
  const at=(x:number,y:number,z:number)=>base.add(v(x,y,z));
  const scarf=seed%2 ? "#b8433c" : "#358579";
  if (seed % 3 === 0) {
    b.add(sphere,at(.05,1.78,-.01),v(.60,.43,.58),scarf);
    b.add(cylinder,at(.05,1.74,-.01),v(.62,.085,.60),"#edd9af");
    b.add(sphere,at(.055,2.01,-.02),v(.17,.17,.17),"#efe7d5");
  } else {
    b.add(cylinder, at(.045,1.76,-.015), v(.64,.065,.63), "#384953");
    b.add(cylinder, at(.045,1.90,-.015), v(.42,.27,.42), "#30414e");
    b.add(cylinder, at(.045,1.81,-.015), v(.43,.055,.43), scarf);
    b.add(sphere,at(.015,2.037,-.06),v(.30,.033,.29),snow);
  }
}

function snowman(base: Vector3, b: Batch, seed: number) {
  const at = (x: number,y: number,z: number) => base.add(v(x,y,z));
  const scarf = seed % 2 ? "#b8433c" : "#358579";
  b.add(sphere, at(0,.39,0), v(1.02,.92,1.02), "#dce6e6");
  b.add(sphere, at(.025,.99,-.015), v(.77,.75,.73), snow);
  b.add(sphere, at(.04,1.51,-.015), v(.59,.59,.56), "#f2f1e9");
  b.add(cylinder, at(.035,1.28,-.015), v(.55,.14,.53), scarf);
  b.add(box, at(.31,1.12,-.14), v(.08,.38,.14), scarf, Quaternion.RotationYawPitchRoll(.40,0,-.17));
  for (const h of [1.01,1.09,1.24])
    b.add(box,at(.358,h,-.14),v(.035,.035,.15),"#efc88e",Quaternion.RotationYawPitchRoll(.40,0,-.17));
  snowmanHat(b,base,seed);
  const face = v(.82,0,-.57), across = v(.57,0,.82);
  for (const side of [-1,1]) {
    const eye = at(.04,1.56,-.015).add(face.scale(.253)).add(across.scale(side*.092));
    b.add(sphere,eye,v(.064,.066,.059),"#3b3733");
    const start=at(0,1.06,0).add(across.scale(side*.29));
    const elbow=start.add(across.scale(side*.25)).add(v(0,.14,0));
    const tip=elbow.add(across.scale(side*.22)).add(v(0,.17,0));
    b.rod(start,elbow,.045,"#74563a"); b.rod(elbow,tip,.037,"#74563a");
    b.rod(elbow,elbow.add(v(.06,.14,-.04)),.031,"#74563a");
  }
  for (let i=-2;i<=2;i++) {
    const coal=at(.04,1.407+.009*i*i,-.015).add(face.scale(.251-.012*Math.abs(i))).add(across.scale(i*.050));
    b.add(fruit,coal,v(.043,.047,.045),"#554a41");
  }
  const nose = at(.04,1.49,-.015).add(face.scale(.38));
  b.add(point,nose,v(.13,.31,.13),"#ec8e3b",Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly,face,new Quaternion()));
  for (const h of [.88,1.06]) b.add(sphere,at(0,h,0).add(face.scale(.39)),v(.08,.08,.08),"#343536");
}

function berryBush(base: Vector3, b: Batch, seed: number) {
  const rng = randomGenerator(seed);
  for (let i=0;i<8;i++) {
    const a=2*Math.PI*(i+rng()*.55)/8, reach=.42+rng()*.46;
    const rise=.55+rng()*.46, dx=Math.cos(a), dz=Math.sin(a);
    const fork=base.add(v(dx*reach*.58,rise*.55,dz*reach*.58));
    b.rod(base,fork,.052,"#715444");
    for (const side of [-1,1]) {
      const tip=base.add(v(dx*reach-side*dz*.12,rise,dz*reach+side*dx*.12));
      b.rod(fork,tip,.032,"#846451");
      const spur=Vector3.Lerp(fork,tip,.63);
      const leaf=spur.add(v(-dz*side*.17,.08,dx*side*.17));
      b.rod(spur,leaf,.020,"#976e54");
      b.panel([leaf,leaf.add(v(.048,.06,-.035)),leaf.add(v(.10,.12,.02)),leaf.add(v(-.01,.06,.040))],
        v(0,1,0),i%2 ? "#946840" : "#796447");
      b.add(fruit,tip.add(v(0,.018,0)),v(.19,.065,.13),snow);
      for (let j=0;j<3;j++) b.add(fruit,tip.add(v((rng()-.5)*.24,-.05-rng()*.085,(rng()-.5)*.18)),v(.093,.1,.09),"#cb5045");
    }
  }
}

export function drawParkDetail(item: ParkFixture, b: Batch, lit: Batch, root: TransformNode, sign: ReturnType<typeof postboxSign>) {
  const base = v(item.x,heightAt(item.x,item.z),item.z);
  const seed = chunkSeed(Math.floor(item.x),Math.floor(item.z),719);
  if (item.kind === "snowman") snowman(base,b,seed);
  if (item.kind === "berries") berryBush(base,b,seed);
  if (item.kind !== "postbox") return;
  const at = (x: number,y: number,z: number) => base.add(v(x,y,z));
  b.add(box,at(0,.14,0),v(.65,.30,.87),"#485451");
  b.add(box,at(0,.92,0),v(.53,1.42,.77),"#a43e3b");
  b.add(box,at(0,1.62,0),v(.68,.13,.90),"#772f32");
  b.add(box,at(0,1.70,0),v(.70,.07,.92),snow);
  b.add(box,at(.28,1.40,0),v(.038,.095,.46),"#322e32");
  lit.add(box,at(.31,1.47,0),v(.065,.033,.52),"#e0c480");
  b.add(box,at(.275,.52,0),v(.025,.43,.64),"#703938");
  b.add(box,at(.291,.52,0),v(.025,.385,.595),"#984844");
  for (const z of [-.24,.24]) b.add(box,at(.312,.37,z),v(.04,.074,.11),"#c39e65");
  b.add(sphere,at(.318,.64,.19),v(.035,.074,.068),"#ceab69");
  b.add(box,at(.32,1.382,-.055),v(.16,.024,.285),"#ede6d3",Quaternion.RotationYawPitchRoll(.09,0,-.24));
  b.add(box,at(0,1.57,0),v(.55,.035,.79),"#be9362");
  const plaque = CreatePlane("Santa post plaque",{width:.54,height:.54},root.getScene());
  plaque.position.copyFrom(at(.272,1.01,0)); plaque.rotation.y = -Math.PI/2;
  plaque.material = sign; plaque.parent = root; plaque.isPickable = false;
  return plaque;
}

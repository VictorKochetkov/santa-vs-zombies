import { parkModel } from "./park-models";
import { tr } from "./locale.ts";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { material } from "./materials";
import { Batch, box, cylinder, sphere, v } from "./park-batch";
import { heightAt, type ParkFixture } from "./park-layout";
import { chunkAt, chunkSeed } from "./world";

const snow = "#ebf2ed";
const timber = "#654630";

export function kioskSigns(scene: Scene) {
  return [tr("КАКАО", "COCOA"), tr("ВЫПЕЧКА", "BAKERY"), tr("ХОТ-ДОГИ", "HOT DOGS")].map((label, index) => {
    const sign = material(scene, "#ffffff", label);
    const texture = new DynamicTexture(label, {width: 512, height: 128}, scene, true);
    const g = texture.getContext() as CanvasRenderingContext2D;
    g.fillStyle = index === 1 ? "#28514c" : "#973e39";
    g.fillRect(0, 0, 512, 128);
    g.strokeStyle = "#ebc68c";
    g.lineWidth = 4;
    g.strokeRect(7, 7, 498, 114);
    g.fillStyle = "#fff2cc";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold 84px Georgia, serif";
    g.fillText(label, 256, 69, 465);
    texture.update();
    sign.diffuseTexture = texture;
    sign.emissiveColor.set(.36, .32, .25);
    return sign;
  });
}

export function kiosk(item: ParkFixture, solid: Batch, lit: Batch, signs: ReturnType<typeof kioskSigns>, root: TransformNode) {
  const {x, z, side} = item;
  const cell = chunkAt(item);
  const style = chunkSeed(cell.x, cell.z, 713) % 2;
  const accent = style ? "#377567" : "#ad423d";
  const floor = heightAt(x, z);
  const at = (front: number, y: number, along: number) => v(x - front * side, floor + y, z + along);
  function plank(front: number, y: number, along: number, width: number, height: number, length: number, color: string) {
    solid.add(box, at(front, y, along), v(width, height, length), color);
  }
  const model=parkModel("Kiosk",root,at(0,0,0),-side,accent);
  if (!model) {
    plank(0, .15, 0, 2.27, .38, 3.36, timber);
    plank(0,.63,0,2.1,.94,3.22,accent);
    plank(-.99,1.66,0,.14,1.31,3.22,accent);
    for (const end of [-1,1]) plank(0,1.66,end*1.55,2.07,1.3,.14,accent);
  }
  // A recessed serving hatch, shelves and stock give the counter depth.
  lit.add(box,at(-.895,1.65,0),v(.025,1.18,2.91),"#d39b62");
  for (const y of [1.32,1.72]) {
    plank(-.59,y,0,.54,.07,2.82,timber);
    for (let i=0;i<6;i++) {
      const along=-1.12+i*.43;
      const h=.16+(i%3)*.035;
      if (style) solid.add(sphere,at(-.46,y+.10,along),v(.26,.17,.32),"#c6864d");
      else {
        solid.add(cylinder,at(-.46,y+.04+h/2,along),v(.16,h,.16),i%2 ? "#ac5846" : "#6f8d84");
        solid.add(cylinder,at(-.46,y+.055+h,along),v(.17,.032,.17),"#bda270");
      }
    }
  }
  if (!model) for (let i=0;i<8;i++) {
    const along=-1.38+i*.395;
    plank(1.055,.565,along,.026,.81,.027,timber);
    plank(-1.064,1.35,along,.023,1.85,.029,timber);
  }
  for (const end of [-1, 1]) {
    if (!model) for (const front of [-1, 1]) plank(front, 1.24, end * 1.58, .12, 2.20, .12, "#d0a575");
    // Warm side windows with thin sash bars.
    lit.add(box, at(0, 1.53, end * 1.62), v(1.34, .68, .035), "#e8ac69");
    plank(0, 1.53, end * 1.65, .063, .72, .038, timber);
    plank(0, 1.18, end * 1.65, 1.45, .075, .12, "#ecc389");
  }
  if (!model) plank(.98,2.14,0,.19,.30,3.19,timber);
  plank(1.04,1.25,1.37,.19,.51,.23,accent);
  if (!style) {
    solid.add(cylinder,at(.85,1.30,-1.03),v(.32,.33,.32),"#b29975");
    solid.add(sphere,at(.85,1.49,-1.03),v(.36,.14,.36),"#d4b992");
    plank(1.05,1.22,-1.03,.22,.07,.07,"#534c47");
  }
  for (const end of [-1,1]) {
    for (const s of [-1,1]) {
      plank(s*.85,1.56,end*1.636,.24,.81,.06,timber);
      for (let i=0;i<4;i++) plank(s*.85,1.30+i*.16,end*1.676,.21,.048,.045,accent);
    }
  }
  for (const bar of [-1.4, -.52, .52, 1.4]) plank(1.10, 1.52, bar, .08, .95, .065, timber);
  plank(1.17, 1.04, 0, .56, .11, 3.13, "#e4b580");
  for (const along of [-.88, -.6, .76]) {
    if (style) {
      solid.add(sphere, at(1.28, 1.15, along), v(.16,.11,.24), "#c88a4a");
      solid.add(sphere, at(1.32, 1.13, along + .08), v(.12,.08,.14), "#e2af6c");
      continue;
    }
    solid.add(cylinder, at(1.27, 1.177, along), v(.105,.15,.105), "#f9e5be");
    solid.add(cylinder, at(1.27, 1.25, along), v(.086,.012,.086), "#704736");
  }

  if (!model) {
    for (const slope of [-1, 1]) {
      const pitch = Quaternion.RotationYawPitchRoll(0, 0, slope * side * .36);
      solid.add(box, at(slope * .66, 2.60, 0), v(1.49,.16,3.75), timber, pitch);
      solid.add(box, at(slope * .66, 2.71, 0), v(1.51,.10,3.79), snow, pitch);
    }
    const chimney = at(-.54,2.99,-1.02);
    solid.add(box,chimney,v(.36,.78,.40),"#985c4d");
    for (const h of [2.78,2.96,3.14]) plank(-.54,h,-1.02,.37,.025,.41,"#c9a58b");
    plank(-.54,3.37,-1.02,.46,.085,.49,timber);
    plank(-.54,3.42,-1.02,.46,.036,.49,snow);
    plank(-.54,3.446,-1.02,.21,.018,.23,"#494a47");
  }
  for (const along of [-1.57,-.6,.6,1.57])
    solid.rod(at(1.02,1.73,along),at(1.57,2.05,along),.065,timber);
  if (!model) {
    for (let i = 0; i < 13; i++) {
      const along = (i - 6) * .25;
      const stripe = i % 2 ? "#f3deb1" : accent;
      solid.add(box, at(1.31, 2.12, along), v(.66,.09,.252), stripe, Quaternion.RotationYawPitchRoll(0, 0, side * .23));
      plank(1.62, 1.97, along, .055, .15, .252, stripe);
      if (i % 2 === 0) lit.add(sphere, at(1.62, 1.88, along), v(.064,.07,.064), "#ffe19c");
    }
  }
  const fascia=new Batch();
  fascia.add(box,v(0,0,0),v(.085,.56,2.53),timber);
  const sign = CreatePlane("kiosk fascia", {width: 2.42, height: .49}, root.getScene());
  sign.position.copyFrom(at(1.453, 2.48, 0));
  sign.rotation.y = side * Math.PI / 2;
  sign.material = signs[style];
  sign.parent = root;
  sign.isPickable = false;
  return {model,sign,fascia,position:at(1.405,2.48,0)};
}

export function rinkBoard(board: Extract<ParkFixture,{kind:"board"}>, solid: Batch) {
  const {x,z,halfX,halfZ} = board;
  const longX = halfX > halfZ;
  // Follow the local grade at each end so the kick plates meet the ice.
  const dx = longX ? halfX : 0, dz = longX ? 0 : halfZ;
  const start = heightAt(x-dx,z-dz), end = heightAt(x+dx,z+dz);
  const pitch = Math.atan2(end-start, 2*(dx+dz));
  const rotation = Quaternion.RotationYawPitchRoll(0, longX ? 0 : -pitch, longX ? pitch : 0);
  for (const [h, thick, color] of [[.28,.56,"#dbe6dd"], [.08,.12,"#e8ae47"], [.575,.07,"#4f89a1"]] as const) {
    const lip = h === .28 ? 0 : .025;
    solid.add(box, v(x,(start+end)/2+h,z), v(2*halfX+lip,thick,2*halfZ+lip), color, rotation);
  }
  const length = 2*(dx+dz);
  const count = Math.ceil(length/1.05);
  for (let i=0;i<=count;i++) {
    const t = .024+.952*i/count;
    const px=x+dx*(2*t-1), pz=z+dz*(2*t-1), floor=start+(end-start)*t;
    solid.add(box,v(px,floor+.29,pz),v(longX ? .037:.165,.48,longX ? .165:.037),"#adbfc1",rotation);
    for (const y of [.15,.41])
      solid.add(box,v(px,floor+y,pz),v(longX ? .059:.173,.036,longX ? .173:.059),"#829298",rotation);
  }
  const drift = .52 * length;
  solid.add(box,v(x,(start+end)/2+.625,z),v(longX?drift:.116,.034,longX ? .116:drift),snow,rotation);

}

import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateRibbon } from "@babylonjs/core/Meshes/Builders/ribbonBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { WeaponId } from "./weapons";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { material } from "./materials";

export function createAmmoCrate(scene: Scene) {
  const crate = CreateBox("open ammo tray", {width:.86, height:.09, depth:1.04}, scene);
  crate.material = material(scene, "#607052", "olive ammunition case");
  for (const side of [-1,1]) {
    const rim = CreateBox("low case rim", {width:.043, height:.12, depth:1.04}, scene);
    rim.parent = crate;
    rim.position.set(side*.41,.035,0);
    rim.material = crate.material;
  }
  crate.setEnabled(false);
  return crate;
}

export function createAmmoModel(scene: Scene, weapon: WeaponId) {
  const brass = material(scene,"#e1aa57","cartridge brass");
  const parts: Mesh[] = [];
  if (weapon === "shotgun") {
    const red = material(scene,"#cf332b","red shell hull");
    for (const [x,z,angle] of [[-.17,.04,-.24],[0,-.055,-.05],[.16,.06,.24]]) {
      for (const [name, length, diameter, shift, finish] of [
        ["shell hull",.39,.14,0,red], ["brass head",.095,.148,-.212,brass],
        ["brass rim",.018,.164,-.258,brass],
      ] as const) {
        const part = CreateCylinder(name,{height:length,diameter,tessellation:12},scene);
        part.rotation.set(Math.PI/2,angle,0);
        part.position.set(x+shift*Math.sin(angle),.082,z+shift*Math.cos(angle));
        part.material=finish;
        parts.push(part);
      }
    }
  } else {
    const steel = material(scene,weapon === "mp5" ? "#455562" : "#374248","magazine steel");
    const detail = material(scene,"#788288","stamped steel");
    const ak = weapon === "ak", compact = weapon === "pistol";
    const length = ak ? .90 : compact ? .41 : .83;
    const width = ak ? .26 : compact ? .185 : .14;
    // Bend the broad face in the ground plane so the AK curve reads from above.
    function rail(t: number, across: number, y: number) {
      const angle = ak ? (t-.5)*1.95 : 0;
      const x = ak ? length/1.95*(1-Math.cos(angle))-.09 : 0;
      const z = ak ? length/1.95*Math.sin(angle) : length*(t-.5);
      return new Vector3(x+across*Math.cos(angle),y,z-across*Math.sin(angle));
    }
    function strip(name: string, start: number, end: number, center: number, breadth: number, bottom: number, top: number, finish: typeof steel) {
      const paths: Vector3[][] = [];
      const steps = ak ? 12 : 1;
      for (let i=0;i<=steps;i++) {
        const t=start+(end-start)*i/steps, half=breadth/2;
        paths.push([rail(t,center-half,bottom),rail(t,center-half,top-.009),
          rail(t,center-half+.008,top),rail(t,center+half-.008,top),
          rail(t,center+half,top-.009),rail(t,center+half,bottom)]);
      }
      // Flatten an extra ring at each end to cap the solid silhouette.
      paths.unshift(paths[0].map(p=>new Vector3(p.x,bottom,p.z)));
      paths.push(paths[paths.length-1].map(p=>new Vector3(p.x,bottom,p.z)));
      const part = CreateRibbon(name,{pathArray:paths,closePath:true,sideOrientation:Mesh.DOUBLESIDE},scene);
      part.material=finish;
      parts.push(part);
    }
    strip("magazine body",0,1,0,width,0,.088,steel);
    strip("floor plate",-.015,.06,0,width+.035,0,.104,detail);
    strip("top cartridge",.94,1.015,0,width*.78,.03,.093,brass);
    for(const offset of (ak ? [-.065,0,.065] : [0])) {
      strip("pressed rib",.14,.86,offset,.02,.081,.103,detail);
    }
  }
  const mesh = Mesh.MergeMeshes(parts,true,false,undefined,false,true)!;
  mesh.name = weapon+" ammo pickup";
  mesh.isPickable=false;
  mesh.setEnabled(false);
  return mesh;
}

export function createDroppedMedkit(scene: Scene) {
  const kit = CreateBox("first aid case", {width:.59, height:.24, depth:.45}, scene);
  kit.material = material(scene, "#216e58", "green first aid case");
  const white = material(scene, "#fffae9", "first aid marking");
  for (const [width, depth] of [[.28,.085],[.085,.28]]) {
    const stripe = CreateBox("first aid cross", {width, height:.012, depth}, scene);
    stripe.parent = kit;
    stripe.position.y = depth * .01 + .123;
    stripe.material = white;
  }
  kit.setEnabled(false);
  return kit;
}

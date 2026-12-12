import "@babylonjs/loaders/glTF/2.0/glTFLoader";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { configureParkPBR } from "./park-pbr";

const models=["Carousel","Kiosk","Bench"] as const;
type Model=typeof models[number];
type Library={
  parts:Map<Model,Mesh[]>;
  paint:(source:PBRMaterial,accent:string)=>PBRMaterial;
};
const templates=new WeakMap<Scene,Library>();

export async function prepareParkModels(scene:Scene,url:string,player:Vector3,axis:Vector3) {
  const container=await LoadAssetContainerAsync(url,scene,{pluginExtension:".glb"});
  const parts=new Map<Model,Mesh[]>();
  for(const name of models) {
    const meshes=container.meshes.filter((m):m is Mesh=>m instanceof Mesh && m.parent?.name===name);
    if(!meshes.length || meshes.some(mesh=>!(mesh.material instanceof PBRMaterial))) {
      container.dispose();
      throw new Error("Missing park geometry: "+name);
    }
    parts.set(name,meshes);
  }
  for(const material of container.materials) {
    if(material instanceof PBRMaterial && material.name!=="Kiosk paint")
      configureParkPBR(material,scene,player,axis,material.name==="Brass" ? 1.3 : .7);
  }
  const paints=new Map<string,PBRMaterial>();
  templates.set(scene,{parts,paint(source,accent) {
    let paint=paints.get(accent);
    if(!paint) {
      paint=new PBRMaterial("Kiosk paint "+accent,scene);
      paint.metallic=source.metallic;
      paint.roughness=source.roughness;
      paint.albedoColor=Color3.FromHexString(accent).toLinearSpace();
      configureParkPBR(paint,scene,player,axis,.7);
      paints.set(accent,paint);
    }
    return paint;
  }});
  scene.onDisposeObservable.addOnce(()=>container.dispose());
}

// Keep one mesh as the handle for the existing rotation and breakage logic.
// The geometry and PBR materials stay shared between streamed cells.
export function parkModel(name:Model,root:TransformNode,at:Vector3,side=-1,accent?:string) {
  const library=templates.get(root.getScene());
  if(!library) return;
  const parts=library.parts.get(name)!;
  const model=parts[0].clone(name,root,true);
  model.position.copyFrom(at);
  model.scaling.x=side;
  model.isPickable=false;
  if(name!=="Carousel") model.freezeWorldMatrix();
  for(const source of parts.slice(1)) {
    const part=source.clone(name+" "+source.material!.name,model,true);
    part.isPickable=false;
    if(accent && part.material instanceof PBRMaterial && part.material.name==="Kiosk paint") {
      part.material=library.paint(part.material,accent);
    }
    if(name!=="Carousel") part.freezeWorldMatrix();
  }
  return model;
}

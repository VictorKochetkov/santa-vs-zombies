import "@babylonjs/loaders/glTF/2.0/glTFLoader";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { carProfiles, type CarModel } from "./car-models";
import type { CastShadow } from "./winter-light";
import { configureParkPBR } from "./park-pbr";

type PlaceCar=(model:CarModel,root:TransformNode,position:Vector3,yaw:number,paint:string)=>void;
const fleets=new WeakMap<Scene,PlaceCar>();
export function fleetFor(scene:Scene) { return fleets.get(scene); }

export async function prepareFleet(scene:Scene,url:string,player:Vector3,axis:Vector3,cast:CastShadow) {
  const container=await LoadAssetContainerAsync(url,scene,{pluginExtension:".glb"});
  const templates=new Map<CarModel,Mesh[]>();
  for(const model of Object.keys(carProfiles) as CarModel[]) {
    const parts=container.meshes.filter((m):m is Mesh=>m instanceof Mesh && m.parent?.name===model);
    if(!parts.length || !parts.some(m=>m.material?.name==="Enamel")) {
      container.dispose();
      throw new Error("Missing vehicle geometry: "+model);
    }
    templates.set(model,parts);
  }
  const paints=new Map<string,PBRMaterial>();
  function configure(material:PBRMaterial) {
    configureParkPBR(material,scene,player,axis,material.name==="Alloy" ? 1.5 : material.name==="Tyre" ? .21 : .8);
  }
  for(const surface of container.materials) {
    if(surface instanceof PBRMaterial && surface.name!=="Enamel") configure(surface);
  }
  fleets.set(scene,(model,root,position,yaw,paint)=>{
    const pivot=new TransformNode(model+" chassis",scene);
    pivot.parent=root;
    pivot.position.copyFrom(position);
    pivot.rotation.y=yaw;
    // Match the glTF loader's right-to-left-handed root transform.
    pivot.scaling.x=-1;
    pivot.freezeWorldMatrix();
    for(const source of templates.get(model)!) {
      const part=source.clone(model+" "+source.material!.name,pivot,true);
      if(source.material?.name==="Enamel") {
        let enamel=paints.get(paint);
        if(!enamel) {
          enamel=new PBRMaterial("automotive enamel "+paint,scene);
          const base=source.material as PBRMaterial;
          enamel.metallic=base.metallic;
          enamel.roughness=base.roughness;
          enamel.albedoColor=Color3.FromHexString(paint).toLinearSpace();
          enamel.clearCoat.isEnabled=true;
          enamel.clearCoat.intensity=.8;
          enamel.clearCoat.roughness=.21;
          configure(enamel);
          paints.set(paint,enamel);
        }
        part.material=enamel;
      }
      part.isPickable=false;
      part.freezeWorldMatrix();
      cast(part);
    }
  });
  scene.onDisposeObservable.addOnce(()=>container.dispose());
}

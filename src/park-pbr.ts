import "@babylonjs/core/Engines/Extensions/engine.rawTexture";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { applyCameraCutout } from "./materials";

// A small, shared reflection probe for the park at dusk. The horizon alternates
// between tree silhouettes and open sky.
function winterProbe(scene:Scene) {
  const size=64;
  const faces=Array.from({length:6},(_,face)=>{
    const bytes=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const u=(2*x+1)/size-1, v=(2*y+1)/size-1;
      const [dx,dy,dz]=[[1,-v,-u],[-1,-v,u],[u,1,v],[u,-1,-v],[u,-v,1],[-u,-v,-1]][face];
      const h=dy/Math.hypot(dx,dy,dz),a=Math.atan2(dz,dx);
      const trees=.13+.09*Math.sin(11*a)+.06*Math.cos(33*a)+.045*Math.sin(107*a);
      const light=h<-.1 ? .22 : h<trees ? .055 : .32+.4*Math.exp(-((h-.32)**2)/.046);
      bytes.set([light*182,light*208,light*255,255],4*(y*size+x));
    }
    return bytes;
  });
  const probe=new RawCubeTexture(scene,faces,size,5,0,true);
  probe.gammaSpace=true;
  return probe;
}

// StandardMaterial blends the park fog in display space. Do the same after
// the PBR colour conversion so imported models blend into their surroundings.
class ParkFog extends MaterialPluginBase {
  constructor(material:PBRMaterial,private readonly park:Scene) {
    super(material,"ParkFog",132);
    material.fogEnabled=false;
    this._enable(true);
  }
  override getUniforms() {
    return {
      ubo:[{name:"parkFog",size:4,type:"vec4"},{name:"parkEye",size:4,type:"vec4"}],
      fragment:"uniform vec4 parkFog; uniform vec4 parkEye;",
    };
  }
  override bindForSubMesh(buffer:UniformBuffer) {
    const scene=this.park,eye=scene.activeCamera!.globalPosition,c=scene.fogColor;
    buffer.updateFloat4("parkFog",c.r,c.g,c.b,scene.fogStart);
    buffer.updateFloat4("parkEye",eye.x,eye.y,eye.z,scene.fogEnabled ? 1/Math.max(.01,scene.fogEnd-scene.fogStart) : 0);
  }
  override getCustomCode(stage:string) {
    if(stage!=="fragment") return null;
    return {CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:`
      float haze=clamp((distance(parkEye.xyz,vPositionW)-parkFog.w)*parkEye.w,0.,1.);
      finalColor.rgb=mix(finalColor.rgb,parkFog.rgb,haze);
    `};
  }
}

const probes=new WeakMap<Scene,RawCubeTexture>();

export function configureParkPBR(material:PBRMaterial,scene:Scene,player:Vector3,axis:Vector3,intensity=.8) {
  let probe=probes.get(scene);
  if(!probe) {
    probe=winterProbe(scene);
    probes.set(scene,probe);
  }
  material.reflectionTexture=probe;
  material.environmentIntensity=intensity;
  material.directIntensity=1.26;
  new ParkFog(material,scene);
  material.maxSimultaneousLights=5;
  material.usePhysicalLightFalloff=false;
  applyCameraCutout(player,axis,material);
}

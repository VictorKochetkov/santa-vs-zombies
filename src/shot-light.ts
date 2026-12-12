import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { WeaponId } from "./weapons";

const power: Record<WeaponId, number> = { pistol: .86, ak: 1.1, mp5: .78, shotgun: 1.32, minigun: 1 };
const slots = 16;
const lifetime = .44;

// One billboard per discharge. Orient the hot core along the projected shot,
// then let the smoke separate from the moving character.
const vertexSource = `
attribute vec3 position, aim;
attribute vec2 uv;
attribute vec4 state;
uniform mat4 view, projection;
uniform float seconds;
varying vec2 coord;
varying float age, seed;
void main() {
  age=seconds-state.x;
  seed=state.z;
  coord=uv;
  if (state.y==0. || age<0. || age>=.44) {
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float drift=1.-exp(-age*6.);
  vec3 p=position+aim*(.08+.34*drift)+vec3(.13,.42,-.08)*age;
  vec4 eye=view*vec4(p,1.);
  vec2 axis=(view*vec4(aim,0.)).xy;
  float projected=length(axis);
  vec2 dir=projected>.001 ? axis/projected : vec2(1.,0.);
  float size=state.y*(.67+.25*drift);
  eye.xy+=size*(dir*uv.x+vec2(-dir.y,dir.x)*uv.y);
  coord.x/=.6+.4*projected;
  gl_Position=projection*eye;
}`;
const fragmentSource = `
precision highp float;
varying vec2 coord;
varying float age, seed;
void main() {
  float pulse=pow(max(0.,1.-age/.095),2.);
  vec2 p=coord;
  float r2=dot(p,p);
  float streaks=.5+.5*cos(5.*atan(p.y,p.x+.00001)+seed);
  vec2 jet=vec2((p.x-.095)*.55,p.y);
  float flame=exp(-dot(jet,jet)*(62.+70.*streaks));
  float core=exp(-r2*140.)+.8*flame;
  float haze=exp(-r2*5.)*.55;
  float hot=clamp((core*1.9+haze)*pulse,0.,1.);
  vec2 curl=p+vec2(sin(p.y*13.+seed+age*8.),cos(p.x*11.+seed))*.064;
  float smoke=.24*exp(-dot(curl,curl)*9.)*smoothstep(0.,.09,age)*(1.-smoothstep(.1,.44,age));
  vec3 fire=mix(vec3(1.,.4,.085),vec3(1.,.99,.86),smoothstep(.04,.78,core));
  gl_FragColor=vec4(mix(vec3(.62,.68,.76),fire,hot/max(.001,hot+smoke)),hot+smoke);
}`;

export function createShotLight(scene: Scene, casters: () => readonly AbstractMesh[], focus: Vector3) {
  const light = new PointLight("flash reflected by snow",Vector3.Zero(),scene);
  light.diffuse.set(1,.48,.18);
  light.specular.set(1,.82,.53);
  light.intensity=0;
  light.shadowMinZ=.075;
  light.shadowMaxZ=7;
  const shadow=new ShadowGenerator(matchMedia("(pointer: coarse)").matches ? 256 : 512,light);
  shadow.usePoissonSampling=true;
  shadow.bias=.0016;
  shadow.normalBias=.012;
  const map=shadow.getShadowMap()!;
  // Retain the cube between shots. Rebuild only at the peak of each flash.
  map.refreshRate=0;
  const nearby: AbstractMesh[]=[];
  map.renderList=nearby;

  const mesh=new Mesh("discharge and smoke",scene);
  const positions=new Float32Array(slots*12), aims=new Float32Array(slots*12);
  const states=new Float32Array(slots*16), indices:number[]=[], uvs:number[]=[];
  for(let i=0;i<slots;i++) {
    const j=i*4;
    uvs.push(-1,-1,1,-1,1,1,-1,1);
    indices.push(j,j+1,j+2,j,j+2,j+3);
  }
  const data=new VertexData();
  Object.assign(data,{positions,indices,uvs});
  data.applyToMesh(mesh,true);
  mesh.setVerticesData("aim",aims,true,3);
  mesh.setVerticesData("state",states,true,4);
  const shader=new ShaderMaterial("flash and smoke",scene,{vertexSource,fragmentSource},{
    attributes:["position","uv","aim","state"], uniforms:["view","projection","seconds"],needAlphaBlending:true,
  });
  shader.backFaceCulling=false;
  mesh.material=shader;
  mesh.isPickable=false;
  mesh.alwaysSelectAsActiveMesh=true;
  mesh.isVisible=false;
  void shader.forceCompilationAsync(mesh).catch(()=>{});

  let next=0, last=-Infinity, peak=0, priority=-Infinity;
  let blastStart=-Infinity;
  const blastPosition=Vector3.Zero();
  function selectCasters(center: Vector3, radius: number) {
    nearby.length=0;
    for(const caster of casters()) {
      if(!caster.isEnabled() || !caster.isVisible) continue;
      const bounds=caster.getBoundingInfo().boundingSphere;
      if(Vector3.DistanceSquared(bounds.centerWorld,center)<(bounds.radiusWorld+radius)**2)
        nearby.push(caster);
    }
  }
  return {
    prepare() {
      // Include nearby geometry in Babylon's shader warm-up, before the first shot.
      selectCasters(focus,7);
    },
    fire(from:Vector3,to:Vector3,weapon:WeaponId,local:boolean) {
      const dir=to.subtract(from).normalize();
      const scale=power[weapon];
      const score=local ? Infinity : scale/(1+Vector3.DistanceSquared(focus,from));
      if(score>=priority) {
        priority=score;
        light.position.copyFrom(from).addInPlace(dir.scale(.14));
        light.range=4.8*scale;
        peak=1.55*scale;
      }
      for(let k=next*4;k<next*4+4;k++) {
        from.toArray(positions,k*3);
        dir.toArray(aims,k*3);
        states[k*4]=-1;
        states[k*4+1]=scale;
        states[k*4+2]=next*2.4;
      }
      next=(next+1)%slots;
    },
    blast(center:Vector3,time:number) {
      blastPosition.copyFrom(center);
      blastStart=time;
      light.range=5.8;
      light.position.copyFrom(center);
      selectCasters(center,light.range);
      map.resetRefreshCounter();
    },
    update(time:number) {
      const flash=Math.max(0,1-(time-blastStart)/.22);
      if(priority>-Infinity) {
        priority=-Infinity;
        last=time;
        for(let k=0;k<states.length;k+=4) if(states[k]===-1) states[k]=time;
        mesh.updateVerticesData("position",positions);
        mesh.updateVerticesData("aim",aims);
        mesh.updateVerticesData("state",states);
        if(flash>0) {
          light.position.copyFrom(blastPosition);
          light.range=5.8;
          peak=0;
        } else {
          selectCasters(light.position,light.range);
          map.resetRefreshCounter();
        }
      }
      const age=time-last;
      light.intensity=flash>0 ? 1.72*flash**2 : peak*Math.max(0,1-age/.105)**2;
      mesh.isVisible=age<lifetime;
      if(mesh.isVisible) shader.setFloat("seconds",time);
    },
  };
}

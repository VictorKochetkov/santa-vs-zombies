import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { randomGenerator, windFrom, type Point } from "./world";

// A periodic volume in view space. Only its boundaries move with the camera.
// The depth buffer hides flakes behind branches, people and the terrain.
const vertexSource = `
attribute vec3 position;
attribute vec2 uv;
attribute vec4 variation;
uniform mat4 view, projection;
uniform vec3 volume, wind, travelXZ, lampA, lampB;
uniform float ground, distanceToTarget;
uniform float seconds, gust;
varying vec2 coord;
varying vec4 tint;
void main() {
  coord=uv;
  float phase=variation.x*6.2831853;
  float flutter=phase+seconds*(1.1+variation.y*1.7);
  bool spindrift=variation.w>.5;
  vec3 velocity=vec3(wind.x,-(.53+variation.z*.85),wind.z);
  velocity.x+=.24*cos(flutter);
  vec3 travel=travelXZ;
  travel.y=seconds*velocity.y;
  travel.xz*=.66+.53*variation.y;
  travel+=vec3(.23*sin(flutter),.122*sin(flutter*.76),.17*cos(flutter));
  if(spindrift) {
    travel.y=ground;
    travel.xz*=1.22;
  }
  vec3 center=(view*vec4(travel,1.)).xyz;
  vec3 eye=mod(center+position*volume,volume)-volume*.5;
  eye.z+=distanceToTarget-4.;
  vec3 world=vec3(dot(eye-view[3].xyz,view[0].xyz),dot(eye-view[3].xyz,view[1].xyz),dot(eye-view[3].xyz,view[2].xyz));
  float nearEye=1.-smoothstep(distanceToTarget-11.,distanceToTarget-3.,eye.z);
  float fade=smoothstep(-.5,1.,world.y-ground)*(1.-smoothstep(9.,14.,world.y-ground));
  fade*=1.-smoothstep(.42,.5,abs((eye.z-distanceToTarget+4.)/volume.z));
  float radius=(.009+.025*variation.z*variation.z)*(1.+nearEye*1.2);
  float opacity=(.24+.49*variation.y)*(.76+.24*sin(flutter*1.5))*(1.-.5*nearEye);
  vec2 flow=(view*vec4(velocity,0.)).xy;
  float speed=length(flow);
  vec2 dir=flow/max(.01,speed);
  vec2 side=vec2(-dir.y,dir.x);
  vec2 size=vec2(radius,radius+min(.058,speed*.012));
  if(spindrift) {
    // Individual crystals skim the snow. A long billboard here can slice
    // through hills and leave a sharp polygon on the ground.
    float h=.07+variation.y*.42+.09*sin(flutter);
    eye.z+=(ground+h-world.y)/view[1].z;
    world=vec3(dot(eye-view[3].xyz,view[0].xyz),ground+h,dot(eye-view[3].xyz,view[2].xyz));
    fade=1.-smoothstep(.42,.50,max(abs(eye.x/volume.x),abs(eye.y/volume.y)));
    size=vec2(.013+.014*variation.z,.026+gust*.06);
    float wave=sin(dot(world.xz,vec2(.91,1.72))+seconds*2.);
    opacity=(.05+.39*gust)*smoothstep(-.65,.68,wave)*(.74+.26*sin(flutter));
    flow=(view*vec4(wind.x,0.,wind.z,0.)).xy;
    dir=flow/max(.01,length(flow));
    side=vec2(-dir.y,dir.x);
  }
  vec3 a=world-lampA,b=world-lampB;
  float warmth=exp(-.145*min(dot(a,a),dot(b,b)));
  tint=vec4(mix(vec3(.53,.64,.82),vec3(1.,.82,.57),warmth),fade*opacity*(.63+1.27*warmth));
  eye.xy+=side*size.x*uv.x+dir*size.y*uv.y;
  gl_Position=projection*vec4(eye,1.);
}`;

const fragmentSource = `
precision highp float;
varying vec2 coord;
varying vec4 tint;
void main() {
  float falloff=max(0.,1.-dot(coord,coord));
  gl_FragColor=vec4(tint.rgb,tint.a*falloff*falloff);
}`;

export function createSnow(scene:Scene) {
  const mesh=new Mesh("falling powder and spindrift",scene);
  const random=randomGenerator(395);
  const positions:number[]=[],uvs:number[]=[],indices:number[]=[],variation:number[]=[];
  const count=matchMedia("(pointer: coarse)").matches ? 2400 : 4600;
  for(let i=0;i<count;i++) {
    const x=random(),y=random(),z=random(),phase=random(),drift=random(),size=random();
    for(let k=0;k<4;k++) {
      positions.push(x,y,z);
      variation.push(phase,drift,size,i%6===0 ? 1 : 0);
    }
    uvs.push(-1,-1,1,-1,1,1,-1,1);
    const j=i*4;
    indices.push(j,j+1,j+2,j,j+2,j+3);
  }
  const data=new VertexData();
  Object.assign(data,{positions,uvs,indices});
  data.applyToMesh(mesh);
  mesh.setVerticesData("variation",variation,false,4);
  mesh.alwaysSelectAsActiveMesh=true;
  mesh.isPickable=false;
  const shader=new ShaderMaterial("snow squalls",scene,{vertexSource,fragmentSource},{
    attributes:["position","uv","variation"],
    uniforms:["view","projection","volume","ground","distanceToTarget","wind","travelXZ","seconds","gust","lampA","lampB"],
    needAlphaBlending:true,
  });
  shader.backFaceCulling=false;
  mesh.material=shader;
  const volume=new Vector3(), wind=new Vector3(), travel=new Vector3();
  const lights=[new Vector3(),new Vector3()];
  return (time:number,dt:number,target:Vector3,halfWidth:number,halfHeight:number,lamps:Point[])=>{
    const gust=(.5+.5*Math.sin(.55*time+.83*Math.sin(.31*time)))**2;
    const speed=.84+gust*3.55, crosswind=.74*Math.sin(.43*time)-2.55*gust;
    const vx=-windFrom.x*speed+windFrom.z*crosswind;
    const vz=-windFrom.z*speed-windFrom.x*crosswind;
    travel.x+=vx*dt; travel.z+=vz*dt;
    shader.setFloat("seconds",time);
    shader.setFloat("gust",gust);
    shader.setVector3("volume",volume.set(2*halfWidth+2,2*halfHeight+2,19));
    shader.setFloat("ground",target.y-.9);
    shader.setFloat("distanceToTarget",Vector3.Distance(scene.activeCamera!.position,target));
    shader.setVector3("wind",wind.set(vx,0,vz));
    shader.setVector3("travelXZ",travel);
    for(let i=0;i<2;i++) {
      const p=lamps[i];
      shader.setVector3(i ? "lampB":"lampA",lights[i].set(p?.x??0,p ? target.y+2.42 : -100,p?.z??0));
    }
    scene.fogEnd=62-10*gust;
    scene.fogStart=36-1.9*gust;
    return gust;
  };
}

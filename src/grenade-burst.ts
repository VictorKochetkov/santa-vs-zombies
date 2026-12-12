import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { grenadeRadius } from "./defense";
import { heightAt } from "./park-layout";
import { windFrom, type Point } from "./world";

// Draw back to front in a single batch: smoke, low powder, flame, embers, snow grains.
const vertexSource = `
attribute vec3 position;
attribute vec2 uv;
uniform mat4 view, projection;
uniform vec3 origin;
uniform vec2 drift;
uniform float age, rotation, radius;
varying vec2 coord;
varying float layer, seed, opacity, heat;
void main() {
  layer=position.x;
  seed=position.y;
  float s=position.z;
  float a=seed*86.3+rotation;
  vec2 dir=vec2(cos(a),sin(a));
  vec3 p=origin;
  float size;
  float t=age;
  heat=0.;
  coord=uv;
  if(layer<.5) {
    float bloom=1.-exp(-5.*t);
    p.xz+=dir*(.18+1.04*s)*bloom+drift*t*(.48+s);
    p.y+=bloom*(.23+seed*.91)+t*(.38+.66*seed);
    size=.28+.66*bloom+.47*t;
    opacity=.64*smoothstep(0.,.19,t)*(1.-smoothstep(.36,1.5+s,t));
    heat=.65*(1.-smoothstep(0.,.38,t));
  } else if(layer<1.5) {
    float bloom=1.-exp(-5.3*t);
    p.xz+=dir*radius*(.45+.58*s)*bloom+drift*t*.43;
    p.y+=.06+seed*(.34*bloom+.25*t);
    size=.18+.55*bloom+.38*t;
    opacity=.69*smoothstep(0.,.085,t)*(1.-smoothstep(.16,.67+seed*.47,t));
    heat=1.-smoothstep(0.,.24,t);
  } else if(layer<2.5) {
    float bloom=1.-exp(-11.*t);
    p.xz+=dir*(.16+bloom*.8)*s;
    p.y+=.13+seed*.15+bloom*(.08+seed*.83);
    size=(.45+.71*bloom)*(.76+s*.5);
    heat=1.-smoothstep(.02,.24+seed*.15,t);
    opacity=sqrt(heat);
  } else if(layer>4.5) {
    p.y+=.31;
    size=3.65;
    opacity=.65*(1.-smoothstep(0.,.21,t));
  } else {
    float hot=step(layer,3.5);
    float speed=4.+10.*s;
    float height=(2.+7.*seed)*t-10.*t*t;
    p.xz+=dir*speed*(1.-exp(-3.4*t))*.29;
    p.y+=height;
    size=.012+.032*s;
    heat=hot;
    opacity=step(0.,height)*(1.-smoothstep(.12,.39+seed*.39,t));
    speed*=exp(-3.4*t);
    vec3 velocity=vec3(dir.x*speed,2.+7.*seed-20.*t,dir.y*speed);
    vec2 axis=normalize((view*vec4(velocity,0.)).xy+vec2(.0001));
    vec4 eye=view*vec4(p,1.);
    eye.xy+=size*(axis*uv.x*(1.4+hot*3.)+vec2(-axis.y,axis.x)*uv.y*.72);
    gl_Position=projection*eye;
    return;
  }
  vec4 eye=view*vec4(p,1.);
  eye.xy+=size*uv;
  // Tip the lower edge toward the camera so the terrain doesn't slice the cloud flat.
  float below=origin.y-p.y-size*uv.y*view[1].y;
  eye.z-=max(0.,below)/max(.25,-view[1].z);
  gl_Position=projection*eye;
}`;

const fragmentSource = `
precision highp float;
varying vec2 coord;
varying float layer, seed, opacity, heat;
uniform float age;
float hash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
             mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
}
void main() {
  float r=length(coord);
  if(opacity<.001 || r>1.) discard;
  if(layer>4.5) {
    gl_FragColor=vec4(1.,.67,.32,opacity*exp(-5.*r*r));
    return;
  }
  if(layer>2.5) {
    vec3 tint=mix(vec3(.75,.84,.94),vec3(1.,.55+.39*seed,.19),heat);
    gl_FragColor=vec4(tint,opacity*(1.-smoothstep(.2,1.,r)));
    return;
  }
  vec2 p=coord*3.1+seed*59.-vec2(0.,age*1.45);
  float n=.53*noise(p)+.27*noise(p*2.3)+.13*noise(p*5.7)+.07*noise(p*12.);
  float density=clamp(1.-r+(n-.5)*.84,0.,1.);
  float alpha=opacity*smoothstep(.01,.8,density)*(1.-smoothstep(.7,1.,r));
  vec3 tint;
  if(layer<.5) {
    tint=vec3(.12,.135,.16)*(.34+n+.26*coord.y)+vec3(.44,.19,.064)*heat;
  } else if(layer<1.5) {
    tint=mix(vec3(.55,.64,.74)*(.5+n*.67),vec3(1.,.82,.55),heat);
  } else {
    float h=heat*(.56+.64*density+.45*(n-.5));
    tint=mix(vec3(.22,.105,.054),vec3(1.,.36,.045),smoothstep(.14,.56,h));
    tint=mix(tint,vec3(1.,.99,.85),smoothstep(.54,1.,h));
  }
  gl_FragColor=vec4(tint,alpha);
}`;

export function createGrenadeBurst(scene:Scene) {
  const mesh=new Mesh("drifting blast",scene);
  const positions:number[]=[], indices:number[]=[], uvs:number[]=[];
  [14,24,10,27,74,1].forEach((count,layer)=>{
    for(let i=0;i<count;i++) {
      const k=positions.length/3, seed=Math.random(), speed=Math.random();
      for(let j=0;j<4;j++) positions.push(layer,seed,speed);
      uvs.push(-1,-1,1,-1,1,1,-1,1);
      indices.push(k,k+1,k+2,k,k+2,k+3);
    }
  });
  const data=new VertexData();
  Object.assign(data,{positions,indices,uvs});
  data.applyToMesh(mesh);
  const shader=new ShaderMaterial("snow, embers and smoke",scene,{vertexSource,fragmentSource},{
    attributes:["position","uv"],
    uniforms:["view","projection","origin","age","rotation","drift","radius"],
    needAlphaBlending:true,
  });
  shader.backFaceCulling=false;
  shader.setVector2("drift",new Vector2(-windFrom.x,-windFrom.z));
  shader.setFloat("radius",grenadeRadius);
  mesh.material=shader;
  mesh.isPickable=false;
  mesh.alwaysSelectAsActiveMesh=true;
  mesh.isVisible=false;
  void shader.forceCompilationAsync(mesh).catch(()=>{});

  let start=-Infinity;
  return {
    get active() {return mesh.isVisible;},
    start(at:Point,time:number) {
      start=time;
      mesh.isVisible=true;
      shader.setVector3("origin",new Vector3(at.x,heightAt(at.x,at.z)+.16,at.z));
      shader.setFloat("rotation",Math.random()*Math.PI*2);
      shader.setFloat("age",0);
    },
    update(time:number) {
      if(!mesh.isVisible) return;
      mesh.isVisible=time-start<2.5;
      if(mesh.isVisible) shader.setFloat("age",time-start);
    },
    clear() {mesh.isVisible=false;},
  };
}

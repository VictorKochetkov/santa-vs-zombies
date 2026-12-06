import { heightAt, type ParkFixture } from "./park-layout.ts";
import type { Point } from "./world.ts";

export type V3 = Point & {y:number};
export type Coord = [number,number,number];
export const headlights=[{id:"left",side:-1},{id:"right",side:1}] as const;
export type Headlight=typeof headlights[number]["id"];
// Lens and amber corner share a housing; dimensions also drive the shot geometry.
export const lensParts=[
  {x:.54,y:.70,z:2.125,width:.25,height:.113,depth:.025,lit:"#fff2bc",unlit:"#8c9ca2"},
  {x:.704,y:.70,z:2.124,width:.066,height:.10,depth:.019,lit:"#d98a50",unlit:"#865c42"},
] as const;
export type CarHit = {key:string; pane?:number; headlight?:Headlight; point:V3; normal:V3};
export type Damage = {panes:number[]; holes:CarHit[]; brokenLights?:Headlight[]};
// Bit 0 is the lamp at negative local X, bit 1 is the one at positive local X.
export function litHeadlights(running:boolean,damage?:Damage) {
  if(!running)return 0;
  return (damage?.brokenLights?.includes("left")?0:1) | (damage?.brokenLights?.includes("right")?0:2);
}
export const carKey = (p:Point) => p.x+":"+p.z;
const sub = (a:Coord,b:Coord):Coord => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot = (a:Coord,b:Coord) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a:Coord,b:Coord):Coord => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export type Surface = {points:Coord[]; dir:Coord; finish:"glass"|"paint"|"side"|"roof"|"trim"; pane?:number; headlight?:Headlight};

function shape(wagon:boolean) {
  const faces:Surface[]=[];
  const face=(points:Coord[],dir:Coord,finish:Surface["finish"]="paint",headlight?:Headlight)=>faces.push({points,dir,finish,headlight});
  const belt= wagon ? .98 : .93, roof= wagon ? 1.64 : 1.53;
  const tail=wagon ? -1.88 : -1.49, rearRoof=wagon ? -1.61 : -.73, frontRoof=.41, cowl=1.12;
  const section=(z:number)=>{
    const end=Math.max(0,Math.abs(z)-1.61)/.48, width=.889-.12*end, h=belt-.16*end;
    const gap=Math.min(Math.abs(z+1.30),Math.abs(z-1.30));
    return {z,width,h,sill:gap<.42 ? .34+Math.sqrt(.42**2-gap**2) : .32};
  };
  const sections=[-2.09,-1.84,-1.72,-1.62,-1.48,-1.30,-1.12,-.98,-.88,0,.88,.98,1.12,1.30,1.48,1.62,1.72,1.84,2.09].map(section);
  for(let i=1;i<sections.length;i++) {
    const a=sections[i-1],b=sections[i];
    for(const sx of [-1,1]) {
      const low=(s:typeof a):Coord=>[sx*(s.width-.036),s.sill,s.z];
      const edge=(s:typeof a):Coord=>[sx*s.width,s.h-.08,s.z];
      const top=(s:typeof a):Coord=>[sx*(s.width-.09),s.h,s.z];
      face([low(a),low(b),edge(b),edge(a)],[sx,0,0],"side");
      face([edge(a),edge(b),top(b),top(a)],[sx,1,0]);
    }
    face([[-a.width+.09,a.h,a.z],[a.width-.09,a.h,a.z],[b.width-.09,b.h,b.z],[-b.width+.09,b.h,b.z]],[0,1,0]);
  }
  for(const end of [-1,1]) {
    const s=section(2.09*end);
    face([[-s.width,.32,s.z],[s.width,.32,s.z],[s.width,s.h-.08,s.z],[s.width-.09,s.h,s.z],[-s.width+.09,s.h,s.z],[-s.width,s.h-.08,s.z]],[0,0,end]);
  }
  // Shallow trim sits in front of the shell. Its faces receive impacts too.
  function trimBox(x:number,y:number,z:number,w:number,h:number,l:number,headlight?:Headlight) {
    for(const sign of [-1,1]) {
      const px=x+sign*w/2, py=y+sign*h/2, pz=z+sign*l/2;
      face([[px,y-h/2,z-l/2],[px,y-h/2,z+l/2],[px,y+h/2,z+l/2],[px,y+h/2,z-l/2]],[sign,0,0],"trim",headlight);
      face([[x-w/2,py,z-l/2],[x+w/2,py,z-l/2],[x+w/2,py,z+l/2],[x-w/2,py,z+l/2]],[0,sign,0],"trim",headlight);
      face([[x-w/2,y-h/2,pz],[x+w/2,y-h/2,pz],[x+w/2,y+h/2,pz],[x-w/2,y+h/2,pz]],[0,0,sign],"trim",headlight);
    }
  }
  for(const end of [-1,1]) {
    trimBox(0,.395,end*2.091,1.56,.14,.085);
    trimBox(0,.53,end*2.113,.42,.12,.028);
    for(const sx of [-1,1])trimBox(sx*.574,.686,end*2.09,.40,.175,.057);
  }
  for(const {id,side} of headlights) {
    for(const lens of lensParts)
      trimBox(side*lens.x,lens.y,lens.z,lens.width,lens.height,lens.depth,id);
  }
  trimBox(0,.685,2.104,.78,.18,.062);
  for(const sx of [-1,1])trimBox(sx*.944,belt+.13,.64,.23,.135,.21);
  let pane=0;
  const glass=(points:Coord[],dir:Coord)=>faces.push({points,dir,finish:"glass",pane:pane++});
  for(const sx of [-1,1]) {
    const posts=[[tail,rearRoof],...(wagon?[[-1.10,-1.07]]:[]),[-.12,-.17],[cowl,frontRoof]];
    for(const [bottom,top] of posts) {
      const w=bottom===tail?.06:bottom===-1.10?.029:.046;
      face([[sx*.835,belt,bottom-w],[sx*.835,belt,bottom+w],[sx*.674,roof,top+w],[sx*.674,roof,top-w]],[sx,.2,0],"trim");
    }
    for(let i=1;i<posts.length;i++) {
      const a=posts[i-1],b=posts[i];
      glass([[sx*.81,belt,a[0]],[sx*.81,belt,b[0]],[sx*.65,roof,b[1]],[sx*.65,roof,a[1]]],[sx,.2,0]);
    }
  }
  for(const [bottom,top,dir] of [[cowl,frontRoof,1],[tail,rearRoof,-1]])
    glass([[-.81,belt,bottom],[.81,belt,bottom],[.65,roof,top],[-.65,roof,top]],[0,1,dir]);
  // Use the top of the roof's snow layer for its impact surface.
  face([[-.67,roof+.060,rearRoof-.02],[.67,roof+.060,rearRoof-.02],[.67,roof+.060,frontRoof+.02],[-.67,roof+.060,frontRoof+.02]],[0,1,0],"roof");
  return faces;
}
const sedan=shape(false), wagon=shape(true);
export const carSurfaces=(side:number)=>side>0?wagon:sedan;
function triangles(faces:Surface[]) {
  return faces.flatMap(f=>f.points.slice(2).map((c,i)=>{
    const a=f.points[0], u=sub(f.points[i+1],a), v=sub(c,a);
    return {a,u,v,n:cross(u,v),pane:f.pane,headlight:f.headlight};
  }));
}
const sedanTriangles=triangles(sedan), wagonTriangles=triangles(wagon);

export class CarDamage {
  readonly byCar=new Map<string,Damage>();
  changed?: (key:string)=>void;
  clear() {
    const keys=[...this.byCar.keys()];
    this.byCar.clear();
    for(const key of keys)this.changed?.(key);
  }
  record(hit:CarHit) {
    const state:Damage=this.byCar.get(hit.key) ?? {panes:[],holes:[]};
    if(hit.headlight!==undefined) {
      const broken=state.brokenLights??=[];
      if(broken.includes(hit.headlight))return;
      broken.push(hit.headlight);
    } else if(hit.pane!==undefined) {
      if(state.panes.includes(hit.pane))return;
      state.panes.push(hit.pane);
    } else {
      if(state.holes.some(h=>Math.hypot(h.point.x-hit.point.x,h.point.y-hit.point.y,h.point.z-hit.point.z)<.025))return;
      if(state.holes.length>=48)state.holes.shift();
      state.holes.push(hit);
    }
    this.byCar.set(hit.key,state);
    this.changed?.(hit.key);
  }

  pick(cars:ParkFixture[], origin:V3, direction:V3, limit:number) {
    let best=limit, hit:CarHit|undefined;
    const horizontal=direction.x**2+direction.z**2;
    for(const car of cars) {
      const dx=car.x-origin.x, dz=car.z-origin.z;
      const t=horizontal ? Math.max(0,Math.min(best,(dx*direction.x+dz*direction.z)/horizontal)) : 0;
      if((dx-t*direction.x)**2+(dz-t*direction.z)**2>2.45**2)continue;
      const {side}=car, floor=heightAt(car.x,car.z);
      const o:Coord=[(origin.x-car.x)*side,origin.y-floor,(origin.z-car.z)*side];
      const d:Coord=[direction.x*side,direction.y,direction.z*side];
      // Reject rays outside the vehicle's bounding box before testing panels.
      let near=0, far=best;
      const lo=[-1.07,.23,-2.17], hi=[1.07,2.03,2.17];
      for(let i=0;i<3;i++) {
        if(Math.abs(d[i])<1e-8) {if(o[i]<lo[i] || o[i]>hi[i])far=-1;}
        else {
          const a=(lo[i]-o[i])/d[i], b=(hi[i]-o[i])/d[i];
          near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
        }
      }
      if(near>far)continue;
      const key=carKey(car), damage=this.byCar.get(key);
      for(const {a,u,v,n,pane,headlight} of side>0?wagonTriangles:sedanTriangles) {
        if(pane!==undefined && damage?.panes.includes(pane))continue;
        if(headlight && damage?.brokenLights?.includes(headlight))continue;
        const denom=dot(n,d);
        if(Math.abs(denom)<1e-9)continue;
        const ao=sub(a,o), t=dot(n,ao)/denom;
        if(t<0 || t>=best)continue;
        const edge=cross(ao,d), s=dot(edge,v)/denom, r=-dot(edge,u)/denom;
        if(s<0 || r<0 || s+r>1)continue;
        const k=(denom>0?-1:1)/Math.hypot(...n);
        best=t;
        hit={key,pane,headlight,point:{x:origin.x+t*direction.x,y:origin.y+t*direction.y,z:origin.z+t*direction.z},
          normal:{x:n[0]*side*k,y:n[1]*k,z:n[2]*side*k}};
      }
    }
    return hit && {hit,distance:best};
  }
}

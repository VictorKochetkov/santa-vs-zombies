// Run with Node 22.18+ to regenerate the shared glTF 2.0 vehicle shells.
// Metres, Y up, nose towards +Z. Functional lights and glazing are fitted in park-cars.
import { glbWriter } from "./glb-writer.mjs";
import { carProfiles } from "../src/car-models.ts";

const materials=[
    ["Enamel",[.14,.22,.29,1],.48,.26],
    ["Tyre",[.011,.014,.016,1],0,.84],
    ["Alloy",[.58,.61,.63,1],.83,.29],
    ["Graphite",[.034,.042,.05,1],.38,.42],
  ].map(([name,baseColorFactor,metallicFactor,roughnessFactor])=>({
    name,pbrMetallicRoughness:{baseColorFactor,metallicFactor,roughnessFactor}
  }));
const {Surface,range,addMesh,write}=glbWriter("Santa winter fleet",materials);
const circle=range(32).map(t=>2*Math.PI*t);

for(const [model,spec] of Object.entries(carProfiles)) {
  const {belt,roof,topWidth,rearRoof,frontRoof,wheelRadius:r,cowl,tail}=spec;
  const van=model==="van", suv=model==="suv";
  const [body,tyre,metal,dark]=materials.map(()=>new Surface());
  const inset=(x,z)=>Math.max(0,Math.abs(x)-.39)**2*Math.min(1,Math.max(0,(Math.abs(z)-1.63)/.46))*(van ? .23 : suv ? .32 : .52);
  const profile=z=>{
    const end=Math.max(0,Math.abs(z)-1.61)/.48;
    const gap=Math.abs(Math.abs(z)-1.30),arch=r+.077;
    const sill=gap<arch?r+Math.sqrt(arch**2-gap**2):.32;
    const width=.889-.12*end+.009*Math.exp(-((gap/.32)**2));
    return {sill,width,h:belt-.16*end};
  };
  const stations=new Set([0,.34,.67,1.61,1.82,1.97,2.05,2.09]);
  for(const t of range(22)) stations.add(1.30+(r+.077)*Math.cos(Math.PI*t));
  const zs=[...stations,...[...stations].filter(Boolean).map(z=>-z)].sort((a,b)=>a-b);
  // Pressed doors, rising belt line, rounded shoulders and return into each arch.
  for(const side of [-1,1]) {
    const levels=[[0,-.042],[.06,-.022],[.21,-.01],[.31,-.014],[.61,-.007],[.76,.005],[.89,.008],[1,0]];
    body.grid(zs,levels,(z,[t,d])=>{
      const {sill,width,h}=profile(z),x=side*(width+d);
      return [x,sill+(h-.08-sill)*t,z-Math.sign(z)*inset(x,z)];
    },()=>[side,0,0]);
    body.grid(zs,range(6),(z,t)=>{
      const {width,h}=profile(z),a=t*Math.PI/2,x=side*(width-.09*(1-Math.cos(a)));
      return [x,h-.08*(1-Math.sin(a)),z-Math.sign(z)*inset(x,z)];
    },(_,t)=>[side*Math.cos(t*1.571),Math.sin(t*1.571),0]);
  }
  body.grid(zs,range(24),(z,t)=>{
    const {width,h}=profile(z),u=2*t-1,x=u*(width-.09);
    const arch=(van ? .017 : .042)*(1-u*u)-.015*Math.exp(-(((Math.abs(u)-.79)/.074)**2));
    const lift=Math.min(1,Math.max(0,z-cowl,tail-z)*3.4,(2.09-Math.abs(z))*8);
    return [x,h+lift*arch,z-Math.sign(z)*inset(x,z)];
  },()=>[0,1,0]);
  for(const side of [-1,1]) {
    body.grid([.31,.45,.59,belt-.24,belt-.16],range(18),(y,t)=>{
      const x=(t*2-1)*(y>belt-.23 ? .679 : .769);
      return [x,y,side*(2.09-inset(x,2.09))];
    },()=>[0,0,side]);
  }
  // Double curvature on the roof rolls down at the gutters and the headers.
  body.grid(range(20),range(20),(v,t)=>{
    const u=2*t-1,w=2*v-1;
    const y=roof+.061-.041*u**4-.029*w**6-.009*u*u;
    return [u*(topWidth+.024-.023*w**6),y,rearRoof+(frontRoof-rearRoof)*v+.023*w];
  },()=>[0,1,0]);
  for(const side of [-1,1]) {
    const header=side>0 ? frontRoof : rearRoof;
    body.grid([0,1],range(20),(h,t)=>{
      const u=2*t-1;
      return [u*(topWidth+.001),roof-.024+h*(.056-.041*u**4-.009*u*u),header+side*.023];
    },()=>[0,0,side]);
    body.grid([0,1],range(20),(h,t)=>{
      const w=t*2-1;
      return [side*(topWidth+.024-.023*w**6),roof-.024+h*(.035-.029*w**6),rearRoof+(frontRoof-rearRoof)*t+.023*w];
    },()=>[side,0,0]);
    for(const z0 of [-1.3,1.3]) {
      const wheel=(surface,sections,normal)=>surface.grid(sections,circle,([x,radius],a)=>
        [side*x,r+radius*Math.cos(a),z0+radius*Math.sin(a)],(_,a)=>normal(a),true);
      // Rounded sidewall, twin tread channels, lip, brake rotor and recessed hub.
      wheel(tyre,[[.67,r-.03],[.69,r-.006],[.724,r],[.732,r-.005],[.74,r],
        [.806,r],[.814,r-.005],[.822,r],[.856,r-.004],[.877,r-.016],[.89,r-.043]],a=>[0,Math.cos(a),Math.sin(a)]);
      wheel(tyre,[[.89,r-.043],[.895,r-.062],[.893,r-.08],[.897,.238],[.89,.218]],()=>[side,0,0]);
      wheel(metal,[[.89,.222],[.905,.217],[.909,.201],[.893,.191]],()=>[side,0,0]);
      wheel(dark,[[.86,.196],[.858,.018]],()=>[side,0,0]);
      wheel(dark,[[.865,.152],[.865,.066]],()=>[side,0,0]);
      wheel(metal,[[.899,.06],[.916,.048],[.917,.004]],()=>[side,0,0]);
      const spokes=van?10:suv?6:model==="sedan"?5:7;
      for(let i=0;i<spokes;i++) {
        const angle=i*2*Math.PI/spokes;
        metal.grid([.048,.079,.156,.199],[-1,-.72,.72,1],(radius,t)=>{
          const a=angle+t*(van ? .11 : .155)+.54*radius;
          return [side*(.904-.009*Math.abs(t)**4+.007*Math.sin(radius*16)),r+radius*Math.cos(a),z0+radius*Math.sin(a)];
        },()=>[side,0,0]);
      }
    }
  }
  addMesh(model,[body,tyre,metal,dark].map((s,i)=>s.primitive(i)));
}
write(new URL("../src/assets/winter-fleet.glb",import.meta.url));

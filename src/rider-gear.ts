import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Batch, box, sphere, v } from "./park-batch";
import { material } from "./materials";
import type { CastShadow } from "./winter-light";

export const wheelRadius = .32, crankRadius = .145;
export const crankY = .345, crankZ = .035, gripY = 1.055, gripZ = .435;
const rubber = "#29343a", steel = "#b9c5cd", paint = "#e15137", ivory = "#f1e8c9";

export function riderGear(scene: Scene, cast: CastShadow) {
  const library = new TransformNode("sports equipment templates",scene);
  const surface = material(scene,"#ffffff","painted sports equipment");
  function template(name: string, draw: (batch: Batch) => void) {
    const batch = new Batch();
    draw(batch);
    const mesh = batch.build(library,name,surface);
    mesh.isVisible = false;
    return mesh;
  }
  const ski = template("red cross-country ski", b => {
    b.add(box,v(0,.018,-.04),v(.095,.034,1.48),"#ad2833");
    b.add(box,v(0,.037,.08),v(.032,.009,1.14),ivory);
    b.rod(v(0,.02,.69),v(0,.09,.84),.082,"#c13d40");
    b.add(box,v(0,.043,0),v(.083,.052,.23),rubber);
  });
  const blade = template("ice skate runner", b => {
    b.add(box,v(0,-.119,.032),v(.024,.035,.32),steel);
    b.rod(v(0,-.117,.18),v(0,-.091,.218),.025,steel);
    for (const z of [-.074,.12]) b.add(box,v(0,-.092,z),v(.04,.053,.044),ivory);
  });
  const pole = template("ski pole and snow basket", b => {
    b.rod(v(0,.055,0),v(0,-1.06,0),.018,steel);
    b.rod(v(0,.055,0),v(0,-.085,0),.039,rubber);
    b.add(sphere,v(0,-.985,0),v(.103,.024,.103),"#df544a");
  });
  const wheel = template("bicycle wheel", b => {
    const radius = wheelRadius - .022;
    for (let i=0;i<24;i++) {
      const a=i*Math.PI/12, next=(i+1)*Math.PI/12;
      const rim = (angle:number,r:number) => v(0,Math.sin(angle)*r,Math.cos(angle)*r);
      b.rod(rim(a,radius),rim(next,radius),.048,rubber);
      b.rod(rim(a,radius-.026),rim(next,radius-.026),.019,steel);
      if (i%2===0) b.rod(v(i%4 ? .03 : -.03,0,0),rim(a,radius-.026),.009,steel);
    }
    b.add(box,v(0,-radius+.043,0),v(.033,.035,.075),"#eca93c");
  });
  const frame = template("step-over bicycle frame", b => {
    const rear = v(0,wheelRadius,-.54), front = v(0,wheelRadius,.54);
    const seat = v(0,.78,-.16), crank = v(0,crankY,crankZ), stem = v(0,.86,.37);
    b.rod(crank,seat,.053,paint); b.rod(seat,stem,.055,paint); b.rod(stem,crank,.067,paint);
    for(const side of [-1,1]) {
      const axle = rear.clone(); axle.x = side*.06;
      b.rod(axle,seat,.031,paint); b.rod(axle,crank,.035,paint);
      const fork = front.clone(); fork.x = side*.055;
      b.rod(fork,stem,.037,steel);
    }
    b.rod(seat,v(0,.85,-.18),.034,steel);
    b.add(sphere,v(0,.85,-.18),v(.18,.075,.27),rubber);
    b.rod(stem,v(0,gripY,gripZ),.043,steel);
    b.rod(v(-.28,gripY,gripZ),v(.28,gripY,gripZ),.03,steel);
    for(const side of [-1,1]) b.rod(v(side*.19,gripY,gripZ),v(side*.29,gripY,gripZ),.044,rubber);
  });
  const pedals = template("bicycle cranks", b => {
    for(const side of [-1,1]) {
      b.rod(v(side*.09,0,0),v(side*.09,0,side*crankRadius),.027,steel);
      b.rod(v(side*.09,0,side*crankRadius),v(side*.185,0,side*crankRadius),.046,rubber);
    }
  });
  function mount(part: Mesh, parent: TransformNode, x=0,y=0,z=0) {
    const node=part.createInstance(part.name);
    node.parent=parent; node.position.set(x,y,z); cast(node);
    return node;
  }
  return {
    skate(ankle: TransformNode) { mount(blade,ankle); },
    skis(parent: TransformNode) {
      return [-1,1].map(() => ({ski:mount(ski,parent), pole:mount(pole,parent)}));
    },
    bicycle(parent: TransformNode) {
      const body=mount(frame,parent);
      return {body, wheels:[-.54,.54].map(z => mount(wheel,body,0,wheelRadius,z)), crank:mount(pedals,body,0,crankY,crankZ)};
    },
  };
}

import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateIcoSphereVertexData } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import { Batch, box, v } from "./park-batch";
import { heightAt, type ParkFixture } from "./park-layout";
import { chunkSeed, type ChunkCoordinate } from "./world";

const bead = CreateIcoSphereVertexData({radius:.5,subdivisions:1,flat:true});
const tube = CreateCylinderVertexData({diameter:1,height:1,tessellation:5});
const gold = "#ffc984", ivory = "#fff0bc", copper = "#ae7849", red = "#b63338";
type Profile = [number,number][];

function wire(b:Batch, points:Vector3[], radius:number, color:string) {
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], c=points[i], dir=c.subtract(a), length=dir.length();
    const turn=Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly,dir.scaleInPlace(1/length),new Quaternion());
    b.add(tube,Vector3.Center(a,c),v(radius,length,radius),color,turn);
  }
}

// Cross hoops follow the spine through rump, shoulder, neck and muzzle.
export function lightReindeer(item:ParkFixture, metal:Batch, lights:Batch) {
  const small=item.kind==="fawn", size=small ? .66 : 1, dir=item.side;
  const y=heightAt(item.x,item.z);
  const at=(across:number,h:number,along:number)=>v(item.x+dir*across*size,y+h*size,item.z+dir*along*size);
  const pointLight=(p:Vector3,d:number,color:string)=>lights.add(bead,p,v(d*size,d*size,d*size),color);
  const profile=[
    [-.86,1.10,.08,.14],[-.71,1.14,.26,.33],[-.38,1.14,.32,.37],
    [.03,1.18,.27,.31],[.34,1.26,.30,.39],[.49,1.53,.21,.23],
    [.61,1.78,.145,.16],[.73,1.91,.16,.17],[.91,1.90,.145,.14],[1.13,1.86,.075,.068],
  ];
  const rings=profile.map(([z,h,w,r],i)=>{
    const prev=profile[Math.max(0,i-1)], next=profile[Math.min(profile.length-1,i+1)];
    const angle=Math.atan2(next[1]-prev[1],next[0]-prev[0]);
    return Array.from({length:8},(_,j)=>{
      const a=j*Math.PI/4, normal=r*Math.cos(a);
      return at(w*Math.sin(a),h+normal*Math.cos(angle),z-normal*Math.sin(angle));
    });
  });
  for (const [i,ring] of rings.entries()) {
    wire(i%2 ? lights:metal,[...ring,ring[0]],.022*size,i%2 ? gold:copper);
    if(i===2 || i===4 || i===7) for(let j=0;j<8;j+=2) pointLight(ring[j],.055,ivory);
  }
  for(let j=0;j<8;j++) wire(j%2 ? metal:lights,rings.map(r=>r[j]),.029*size,j%2 ? copper:ivory);
  for(const leg of [-1,1]) for(const side of [-1,1]) {
    const hip=leg===1 ? .36 : -.57, step=side*.19;
    const knee=hip+(leg===1 ? .04 : -.12)+step, ankle=hip+step+(leg===1?-.10:-.21);
    const foot=at(side*.21,0,ankle+.05);
    foot.y=heightAt(foot.x,foot.z)+.065*size;
    const points=[at(side*.20,1.06,hip),at(side*.21,.64,knee),at(side*.21,.22,ankle),foot];
    wire(lights,points,.057*size,gold);
    metal.add(bead,foot,v(.125*size,.11*size,.18*size),"#98633b");
  }
  wire(lights,[at(0,1.24,-.71),at(0,1.44,-.91),at(0,1.37,-.98)],.052*size,ivory);
  for(const side of [-1,1]) {
    const ear=[at(side*.10,2.00,.70),at(side*.35,2.14,.56),at(side*.27,1.98,.63),at(side*.10,2.00,.70)];
    wire(lights,ear,.035*size,gold);
    pointLight(at(side*.149,1.96,.87),.055,"#624b3b");
    if (small) continue;
    const beam=[at(side*.10,2.03,.73),at(side*.19,2.20,.69),at(side*.37,2.38,.49),at(side*.53,2.56,.36),at(side*.56,2.69,.29)];
    wire(lights,beam,.045,ivory);
    wire(lights,[beam[1],at(side*.21,2.32,.81),at(side*.25,2.45,.85)],.036,gold);
    wire(lights,[beam[2],at(side*.38,2.55,.55),at(side*.35,2.69,.59)],.034,gold);
    wire(lights,[beam[3],at(side*.62,2.67,.43)],.030,gold);
  }
  pointLight(at(0,1.88,1.15),small ? .12 : .16,small?gold:"#ff6a54");
  const collar=rings[5].map(p=>Vector3.Lerp(at(0,1.53,.49),p,1.07));
  wire(metal,[...collar,collar[0]],.085*size,red);
  pointLight(at(.16,1.43,.57),.12,gold);
}

export function holidaySleigh(item:ParkFixture,b:Batch,lights:Batch) {
  const y=heightAt(item.x,item.z);
  const at=(x:number,h:number,z:number)=>v(item.x+x,y+h,item.z+z);
  const timber="#813537", trim="#d9a667";
  const runner:Profile=[[-1.27,.20],[-1.15,.095],[-.87,.07],[.72,.07],[1.04,.13],[1.25,.33],[1.29,.50],[1.19,.57],[1.08,.52]];
  const rim:Profile=[[-1.12,1.18],[-.98,1.30],[-.81,1.27],[-.65,1.05],[-.39,.85],[.21,.75],[.56,.77],[.81,.94],[.93,1.09],[1.02,1.10]];
  for(const s of [-1,1]) {
    wire(b,runner.map(([z,h])=>at(s*.57,h,z)),.095,trim);
    for(const z of [-.68,.56]) wire(b,[at(s*.57,.13,z-.13),at(s*.53,.46,z+.12)],.085,trim);
    for(let i=1;i<rim.length;i++) {
      const [z0,h0]=rim[i-1],[z1,h1]=rim[i];
      b.panel([at(s*.57,.43,z0),at(s*.57,.43,z1),at(s*.67,h1,z1),at(s*.67,h0,z0)],v(s,0,0),i%3===0?"#a94340":red);
    }
    wire(b,rim.map(([z,h])=>at(s*.68,h,z)),.070,trim);
    wire(lights,rim.map(([z,h])=>at(s*.695,h-.085,z)),.025,gold);
    b.add(bead,at(s*.68,1.1,1.03),v(.12,.12,.12),trim);
  }
  b.add(box,at(0,.47,-.02),v(1.15,.13,2.04),timber);
  b.add(box,at(0,.71,-.49),v(1.12,.18,.62),"#287266");
  b.add(box,at(0,.94,-.87),v(1.24,.50,.13),timber,Quaternion.RotationYawPitchRoll(0,-.17,0));
  b.add(box,at(0,.66,.83),v(1.12,.37,.11),red);
  for(const [x,z,width,h,d,color,ribbon] of [
    [-.23,.16,.51,.51,.50,"#316e67","#f4cd83"],
    [.27,.38,.42,.33,.41,"#e2af6a","#ba4845"],
    [-.14,.19,.30,.24,.31,"#ae4345","#eed49a"],
  ] as const) {
    const base=width===.30?1.05:.54, top=base+h;
    b.add(box,at(x,base+h/2,z),v(width,h,d),color);
    b.add(box,at(x,base+h/2,z),v(width+.009,h+.009,.069),ribbon);
    b.add(box,at(x,base+h/2,z),v(.07,h+.017,d+.012),ribbon);
    for(const side of [-1,1])
      wire(b,[at(x,top+.015,z),at(x+side*.095,top+.109,z),at(x+side*.153,top+.068,z+.042),at(x,top+.02,z)],.028,ribbon);
  }
}

export function lanternDecoration(item:ParkFixture, b:Batch, lights:Batch, cell:ChunkCoordinate) {
  const variant=chunkSeed(cell.x,cell.z,615)%4;
  if(variant===3 || item.side!==1) return;
  const y=heightAt(item.x,item.z);
  const at=(u:number,h:number)=>v(item.x+.06+u*.44,y+h,item.z+u*.90);
  wire(b,[at(0,2.69),at(.68,2.69),at(.68,2.54)],.044,copper);
  const center=2.13;
  if(variant===1) {
    const pine=["#306052","#477865","#39664f"];
    for(let j=0;j<18;j++) {
      const a=j*Math.PI/9;
      const p=at(.68+.33*Math.cos(a),center+.33*Math.sin(a));
      b.add(bead,p,v(.19,.21,.20),pine[j%3]);
      if(j%3===0) lights.add(bead,p.add(v(.075,0,-.045)),v(.075,.075,.075),gold);
    }
    for(const side of [-1,1]) {
      const a=at(.68,center-.28), c=at(.68+side*.26,center-.14), d=at(.68+side*.24,center-.39);
      b.panel([a,c,d],v(1,0,-.5),red);
      b.panel([a,at(.68+side*.18,center-.57),at(.68+side*.06,center-.53)],v(1,0,-.5),"#ce4947");
    }
    return;
  }
  for(let j=0;j<6;j++) {
    const a=Math.PI*j/3+Math.PI/2;
    const spoke=(r:number,angle=a)=>at(.68+r*Math.cos(angle),center+r*Math.sin(angle));
    wire(lights,[spoke(0),spoke(.41)],.035,"#c9efef");
    for(const side of [-1,1]) wire(lights,[spoke(.225),spoke(.34,a+side*.32)],.027,"#e2f6ec");
  }
}

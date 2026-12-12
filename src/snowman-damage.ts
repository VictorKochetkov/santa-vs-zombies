import { blackoutKey, isStructure, structureDistance } from "./structure-hit.ts";
import { paneDistance } from "./lamp-glass.ts";
import { heightAt, parkFixtures, type ParkFixture } from "./park-layout.ts";
import { chunkAt, type Point } from "./world.ts";

export type Position = Point & {y:number};
export const fixtureKey = (p:Point) => p.x+":"+p.z;
// Centres and horizontal/vertical radii of the three snowballs and the hat.
const parts = [[0,.39,0,.51,.46,.51],[.025,.99,-.015,.385,.375,.365],
  [.04,1.51,-.015,.295,.295,.28],[.045,1.87,-.015,.25,.20,.25]];

export function hitsSnowman(from:Position,to:Position,p:Point) {
  const ground=heightAt(p.x,p.z);
  return parts.some(([x,y,z,rx,ry,rz])=>{
    const a=(from.x-p.x-x)/rx,b=(from.y-ground-y)/ry,c=(from.z-p.z-z)/rz;
    const dx=(to.x-from.x)/rx,dy=(to.y-from.y)/ry,dz=(to.z-from.z)/rz;
    const length=dx*dx+dy*dy+dz*dz;
    const t=length ? Math.max(0,Math.min(1,-(a*dx+b*dy+c*dz)/length)) : 0;
    return (a+t*dx)**2+(b+t*dy)**2+(c+t*dz)**2<=1;
  });
}

function intersectsBox(from:Position,to:Position,center:Position,width:number,height:number,depth:number) {
  let enter=0,exit=1;
  for(const [axis,size] of [["x",width],["y",height],["z",depth]] as const) {
    const start=from[axis]-center[axis], delta=to[axis]-from[axis], half=size/2;
    if(Math.abs(delta)<1e-8) {
      if(Math.abs(start)>half)return false;
    } else {
      const a=(-half-start)/delta, b=(half-start)/delta;
      enter=Math.max(enter,Math.min(a,b)); exit=Math.min(exit,Math.max(a,b));
      if(enter>exit)return false;
    }
  }
  return true;
}

const durability:Partial<Record<ParkFixture["kind"],number>>={
  snowman:1, lamp:1, parkingSign:2, postbox:2, bench:3, map:3,
  kiosk:6, carousel:6, // Remaining strength after the two hits that cut power.
};
const destructible=(item:ParkFixture)=>durability[item.kind]!==undefined;
export function hitsFixture(from:Position,to:Position,item:ParkFixture) {
  if(isStructure(item)) return structureDistance(item,from,{x:to.x-from.x,y:to.y-from.y,z:to.z-from.z},1.000001)!==undefined;
  if(item.kind==="snowman")return hitsSnowman(from,to,item);
  if(item.kind==="lamp")return paneDistance(item,from,{x:to.x-from.x,y:to.y-from.y,z:to.z-from.z},1)!==undefined;
  const ground=heightAt(item.x,item.z);
  const box=(d:number,h:number,l:number,w:number,t:number,length:number)=>
    intersectsBox(from,to,{x:item.x+d*item.side,y:ground+h,z:item.z+l},w,t,length);
  if(item.kind==="postbox")return box(0,.14,0,.65,.30,.87) || box(0,.92,0,.53,1.42,.77) || box(0,1.645,0,.70,.18,.92);
  if(item.kind==="parkingSign")return box(0,2,0,.12,.84,.72) || box(0,1.10,0,.075,2.30,.075);
  if(item.kind==="map")return box(0,1.4,0,.113,1.33,1.41) || box(0,2.09,0,.23,.071,1.55)
    || [-.6,.6].some(z=>box(0,1,z,.089,2.06,.089));
  if(item.kind!=="bench")return false;
  for(let i=0;i<4;i++)if(box(-.21+i*.13,.48,0,.114,.083,1.97))return true;
  for(let i=0;i<2;i++)if(box(.239+i*.029,.73+i*.159,0,.081,.15,2.03))return true;
  return [-.67,.67].some(l=>[-.19,.20].some(d=>box(d,.25,l,.08,.51,.08)) || box(0,.69,l,.48,.05,.05));
}

export class FixtureDamage {
  private hits=new Map<string,number>();
  broken=new Set<string>();
  private cells=new Map<string,ParkFixture[]>();
  changed?: (key:string,direction?:Position)=>void;
  pickStructure(items:ParkFixture[],from:Position,dir:Position,limit:number) {
    let result;
    for(const item of items) {
      if(!isStructure(item) || this.cleared(item)) continue;
      const distance=structureDistance(item,from,dir,limit);
      if(distance===undefined) continue;
      limit=distance;
      result={item,distance,point:{x:from.x+dir.x*distance,y:from.y+dir.y*distance,z:from.z+dir.z*distance}};
    }
    return result;
  }
  shoot(from:Position,to:Position,onBroken?: (kind:ParkFixture["kind"])=>void) {
    const start=chunkAt({x:Math.min(from.x,to.x)-2.2,z:Math.min(from.z,to.z)-2.2});
    const end=chunkAt({x:Math.max(from.x,to.x)+2.2,z:Math.max(from.z,to.z)+2.2});
    for(let x=start.x;x<=end.x;x++) for(let z=start.z;z<=end.z;z++) {
      const cell=x+":"+z;
      let items=this.cells.get(cell);
      if(!items) {
        items=parkFixtures({x,z}).filter(destructible);
        if(this.cells.size>=128)this.cells.delete(this.cells.keys().next().value!);
        this.cells.set(cell,items);
      }
      for(const item of items) {
        const key=fixtureKey(item);
        if(!this.broken.has(key) && hitsFixture(from,to,item)) {
          const firstStage=isStructure(item) && !this.broken.has(blackoutKey(item));
          const stage=firstStage ? blackoutKey(item) : key;
          const count=1+(this.hits.get(stage)??0);
          const needed=firstStage ? 2 : durability[item.kind]!;
          if(count<needed){this.hits.set(stage,count);continue;}

          const dx=to.x-from.x, dy=to.y-from.y, dz=to.z-from.z;
          const length=Math.hypot(dx,dy,dz) || 1;
          this.break(stage,{x:dx/length,y:dy/length,z:dz/length});
          if (!firstStage) onBroken?.(item.kind);
        }
      }
    }
  }
  break(key:string,direction:Position) {
    if(this.broken.has(key))return;
    this.hits.delete(key); this.broken.add(key);
    this.changed?.(key,direction);
  }
  reset(keys:string[] = []) {
    this.hits.clear();
    const old=this.broken;
    this.broken=new Set(keys);
    for(const key of new Set([...old,...keys]))this.changed?.(key);
  }
  cleared(f:ParkFixture) { return f.kind!=="lamp" && destructible(f) && this.broken.has(fixtureKey(f)); }
}

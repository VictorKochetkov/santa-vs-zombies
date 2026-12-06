import { heightAt, parkFixtures, type ParkFixture } from "./park-layout.ts";
import { chunkAt, type Point } from "./world.ts";

type Position = Point & {y:number};
export const snowmanKey = (p:Point) => p.x+":"+p.z;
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

export class SnowmanDamage {
  broken=new Set<string>();
  private cells=new Map<string,ParkFixture[]>();
  changed?: (key:string)=>void;
  shoot(from:Position,to:Position) {
    const start=chunkAt({x:Math.min(from.x,to.x)-1,z:Math.min(from.z,to.z)-1});
    const end=chunkAt({x:Math.max(from.x,to.x)+1,z:Math.max(from.z,to.z)+1});
    for(let x=start.x;x<=end.x;x++) for(let z=start.z;z<=end.z;z++) {
      const cell=x+":"+z;
      let items=this.cells.get(cell);
      if(!items) {
        items=parkFixtures({x,z}).filter(f=>f.kind==="snowman");
        if(this.cells.size>=128)this.cells.delete(this.cells.keys().next().value!);
        this.cells.set(cell,items);
      }
      for(const item of items) {
        const key=snowmanKey(item);
        if(!this.broken.has(key) && hitsSnowman(from,to,item)) {
          this.broken.add(key); this.changed?.(key);
        }
      }
    }
  }
  reset(keys:string[] = []) {
    const old=this.broken;
    this.broken=new Set(keys);
    for(const key of new Set([...old,...keys]))this.changed?.(key);
  }
  cleared(f:ParkFixture) { return f.kind==="snowman" && this.broken.has(snowmanKey(f)); }
}

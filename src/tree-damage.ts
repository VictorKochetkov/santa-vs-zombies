import { heightAt } from "./park-layout.ts";
import type { Point, Tree, World } from "./world.ts";

type Position=Point & {y:number};
export type TreeFall=[id:string,angle:number];

export class TreeDamage {
  hits=new Map<string,number>();
  fallen=new Map<string,number>();
  started=new Map<string,number>();
  revision=0;

  fell([id,angle]:TreeFall,time?:number) {
    if(this.fallen.has(id))return;
    this.fallen.set(id,angle);
    if(time!==undefined)this.started.set(id,time);
    this.hits.delete(id);
    this.revision++;
  }

  reset(falls:TreeFall[] = []) {
    this.fallen.clear(); this.hits.clear(); this.started.clear();
    this.revision++;
    for(const entry of falls)this.fell(entry);
  }

  shoot(world:Pick<World,"treesNear">,weapon:string,from:Position,to:Position,time?:number):TreeFall|undefined {
    if(weapon!=="ak" && weapon!=="mp5")return;
    const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z;
    const lengthSq=dx*dx+dz*dz;
    if(lengthSq<1e-8)return;
    const center={x:(from.x+to.x)/2,z:(from.z+to.z)/2};
    let nearest:Tree|undefined, first=Infinity;
    for(const tree of world.treesNear(center,Math.sqrt(lengthSq)/2+.4)) {
      if(this.fallen.has(tree.id))continue;
      const x=tree.x-from.x,z=tree.z-from.z,radius=tree.size*(tree.type==="birch" || tree.type==="aspen" ? .13 : .18);
      const middle=(x*dx+z*dz)/lengthSq;
      const radial=radius**2-(x-middle*dx)**2-(z-middle*dz)**2;
      if(radial<0)continue;
      const half=Math.sqrt(radial/lengthSq), ground=heightAt(tree.x,tree.z);
      let enter=Math.max(0,middle-half), exit=Math.min(1,middle+half);
      const top=ground+4.2*tree.size;
      if(Math.abs(dy)<1e-8) {
        if(from.y<ground || from.y>top)continue;
      } else {
        const a=(ground-from.y)/dy,b=(top-from.y)/dy;
        enter=Math.max(enter,Math.min(a,b)); exit=Math.min(exit,Math.max(a,b));
      }
      if(enter<=exit && enter<first){nearest=tree;first=enter;}
    }
    if(!nearest)return;
    const count=(this.hits.get(nearest.id)??0)+1;
    if(count<Math.ceil(nearest.size*4)) {this.hits.set(nearest.id,count);return;}
    const fall:TreeFall=[nearest.id,Math.atan2(dx,dz)];
    this.fell(fall,time);
    return fall;
  }
}

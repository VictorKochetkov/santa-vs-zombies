import { Batch, box, v } from "./park-batch";
import { heightAt } from "./park-layout";
import { fenceEdges } from "./park-perimeter";
import { chunkSize, type ChunkCoordinate } from "./world";

export function parkFence(cell:ChunkCoordinate, batch:Batch) {
  const metal="#31494a", trim="#506463", snow="#e2ecea";
  for(const {x,z,dx,dz} of fenceEdges(cell)) {
    const at=(d:number,h:number)=>{
      const px=x+d*dx, pz=z+d*dz;
      return v(px,heightAt(px,pz)+h,pz);
    };
    const panels = Math.ceil(chunkSize / 3);
    const width = chunkSize / panels;
    for(let panel=0;panel<panels;panel++) {
      const start = panel * width;
      batch.add(box,at(start,.82),v(.16,1.76,.16),metal);
      batch.add(box,at(start,1.70),v(.22,.10,.22),trim);
      batch.add(box,at(start,1.77),v(.23,.052,.23),snow);
      for(const h of [.34,1.38]) batch.rod(at(start,h),at(start+width,h),.085,trim);
      for(let i=1;i<8;i++) {
        const d=start+width*i/8;
        batch.add(box,at(d,.82),v(.052,1.58,.052),metal);
      }
    }
  }
}

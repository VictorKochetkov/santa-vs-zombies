import { chunkSize, type ChunkCoordinate, type Point } from "./world.ts";

export const outerParkCell = 10;
export const parkHalfSize = (outerParkCell + .5) * chunkSize;
export const outsidePark = (cell:ChunkCoordinate) => Math.max(Math.abs(cell.x),Math.abs(cell.z)) > outerParkCell;
export const insideFence = (p:Point) => Math.max(Math.abs(p.x),Math.abs(p.z)) <= parkHalfSize - .32;

// Clockwise edges. Each chunk owns its starting post and shares its end post with the next.
export function fenceEdges(cell:ChunkCoordinate) {
  const edges:{x:number; z:number; dx:number; dz:number}[]=[];
  if(outsidePark(cell)) return edges;
  const x = cell.x*chunkSize, z = cell.z*chunkSize, half = chunkSize/2;
  if(cell.z===-outerParkCell) edges.push({x:x-half,z:z-half,dx:1,dz:0});
  if(cell.x===outerParkCell) edges.push({x:x+half,z:z-half,dx:0,dz:1});
  if(cell.z===outerParkCell) edges.push({x:x+half,z:z+half,dx:-1,dz:0});
  if(cell.x===-outerParkCell) edges.push({x:x-half,z:z+half,dx:0,dz:-1});
  return edges;
}

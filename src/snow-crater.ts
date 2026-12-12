import { heightAt, pathEdge } from "./park-layout.ts";
import { chunkSeed, heightAt as interpolate, type Point } from "./world.ts";

function smooth(t:number) {
  t=Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}

// Use the same broken outline for the missing powder and the exposed ground.
export function craterDistance(at:Point,x:number,z:number) {
  const wobble=.09*Math.sin(13*x+5*z)+.07*Math.cos(7*x-16*z)+.045*Math.sin(29*x+23*z);
  return Math.hypot(x-at.x,z-at.z)*(1+wobble);
}

export function craterSurface(at:Point) {
  // Subdivide the terrain on its own grid and diagonal so even the thin soot
  // at the fringe stays on the slope. Only sample the terrain corners once.
  const steps=24, row=2*steps+1;
  const west=Math.round(at.x*20)-steps, north=Math.round(at.z*20)-steps;
  const x0=Math.floor(west/20), z0=Math.floor(north/20);
  const heights=Array.from({length:25},(_,i)=>heightAt(x0+i%5,z0+Math.floor(i/5)));
  const sample=(x:number,z:number)=>heights[(z-z0)*5+x-x0];
  const positions:number[]=[], colors:number[]=[], uvs:number[]=[], indices:number[]=[];
  for(let v=0;v<row;v++) for(let u=0;u<row;u++) {
    const x=(west+u)/20, z=(north+v)/20, i=v*row+u;
    const r=craterDistance(at,x,z);
    const grain=chunkSeed(west+u,north+v,992)/2**32;
    const powder=smooth(pathEdge(x,z)/.4);
    const lip=powder*smooth((r-.29)/.26)*smooth((.85-r)/.3);
    const height=lip*(.079+.046*grain);
    const soot=1-smooth((r+.17*(grain-.5)-.19)/.42);
    const dust=smooth((1.05-r)/.57)*(grain>.84 ? .64 : .17);
    const shade=(.06+.12*grain)*soot+.92*(1-soot)*lip+.075*dust;
    positions.push(x,interpolate(x,z,sample)+.006+height,z);
    colors.push(shade,shade*.98,shade*(1.03-.24*soot),Math.min(1,soot*.95+lip*.92+dust));
    uvs.push(x*.26,z*.26);
    if(u<row-1 && v<row-1) indices.push(i,i+1,i+row+1,i,i+row+1,i+row);
  }
  return {positions,colors,uvs,indices};
}

import { heightAt, pathEdge } from "./park-layout.ts";
import { chunkSeed, randomGenerator, heightAt as interpolate, type Point } from "./world.ts";
import { craterDistance } from "./snow-crater.ts";

// Grid lines coincide with the metre triangles of the terrain, including their diagonals.
export const bankSize = 4, resolution = 10;
export const row = bankSize * resolution + 1;
const count = row * row;
export const bankIndices: number[] = [];
for (let z=0; z<row-1; z++) for (let x=0; x<row-1; x++) {
  const i=z*row+x;
  bankIndices.push(i,i+1,i+row+1,i,i+row+1,i+row);
}

function smooth(value:number) {
  const t=Math.max(0,Math.min(1,value));
  return t*t*(3-2*t);
}

export function bankShape(col: number, line: number) {
  const random = randomGenerator(chunkSeed(col,line,5713));
  const x=bankSize*col, z=bankSize*line;
  const edge=pathEdge(x,z);
  if (edge < -.42 || random() < (edge > 2 ? .36 : .08)) return;
  const angle = random()*Math.PI;
  return { x, z, cos:Math.cos(angle), sin:Math.sin(angle),
    length:1.95+.75*random(), width:1.2+.84*random(), peak:.19+.15*random(), phase:random()*6.28,
    offsetX:(random()-.5)*1.04,offsetZ:(random()-.5)*1.04 };
}

export class SnowBank {
  readonly positions = new Float32Array(count*3);
  readonly colors = new Float32Array(count*4);
  readonly uvs = new Float32Array(count*2);
  readonly depth = new Float32Array(count);
  readonly floor = new Float32Array(count);
  readonly cut = new Float32Array(count);
  readonly rim = new Float32Array(count);
  readonly west: number;
  readonly north: number;
  dirty = false;
  disturbed = false;

  constructor(shape: NonNullable<ReturnType<typeof bankShape>>) {
    const {x,z,cos,sin,width,length,peak,phase}=shape;
    this.west=x-bankSize/2;
    this.north=z-bankSize/2;
    // The terrain interpolator samples the next triangle even on the final grid line.
    const stride=bankSize+2;
    const ground = new Float32Array(stride*stride);
    for(let i=0;i<ground.length;i++)
      ground[i]=heightAt(this.west+i%stride,this.north+Math.floor(i/stride));
    const sample=(x:number,z:number)=>ground[z*stride+x];
    for(let i=0;i<count;i++) {
      const u=i%row/resolution, v=Math.floor(i/row)/resolution;
      const px=this.west+u,pz=this.north+v;
      const dxCenter=px-x-shape.offsetX, dzCenter=pz-z-shape.offsetZ;
      const a=(dxCenter*cos+dzCenter*sin)/length;
      const b=(dzCenter*cos-dxCenter*sin)/width;
      const ridge = b + .19*Math.sin(4*a+phase);
      const cap = Math.max(0,1-a*a-ridge*ridge+.08*Math.sin(6*b+phase)*Math.cos(5*a));
      const margin=Math.min(u,v,bankSize-u,bankSize-v);
      const taper=smooth(margin/.78);
      const snow=cap ? smooth((pathEdge(px,pz)+.12)/1.05) : 0;
      this.depth[i]=peak*cap*cap*taper*snow*(1+.105*Math.sin(7*a+3*b+phase));
      this.floor[i]=interpolate(u,v,sample);
      this.positions[3*i]=px;
      this.positions[3*i+2]=pz;
      this.uvs[2*i]=px*.26; this.uvs[2*i+1]=pz*.26;
      this.paint(i);
    }
  }

  private paint(i: number) {
    const d=this.depth[i], compression=this.cut[i];
    this.positions[3*i+1]=this.floor[i]+d-compression+this.rim[i]-.006;
    const shade=.91-.24*Math.min(1,compression/.15)+this.rim[i]*1.6;
    this.colors[4*i]=shade*.96;
    this.colors[4*i+1]=shade;
    this.colors[4*i+2]=shade*1.04;
    // Blend the feathered fringe with the illuminated terrain beneath it.
    this.colors[4*i+3]=smooth((d-.012)/.077);
  }

  powderAt(x:number,z:number) {
    const i=Math.round((z-this.north)*resolution)*row+Math.round((x-this.west)*resolution);
    return this.depth[i]-this.cut[i]+this.rim[i];
  }

  crater(at:Point) {
    const x=at.x-this.west,z=at.z-this.north;
    if(x< -1 || z< -1 || x>bankSize+1 || z>bankSize+1) return;
    // Remove the loose layer itself. Footstep refill must not bury the crater.
    for(let i=0;i<count;i++) {
      if(!this.depth[i]) continue;
      const r=craterDistance(at,this.positions[3*i],this.positions[3*i+2]);
      if(r>=.74) continue;
      this.depth[i]=Math.min(this.depth[i],.36*smooth((r-.41)/.33));
      this.cut[i]=Math.min(this.depth[i],this.cut[i]);
      this.rim[i]=0;
      this.paint(i);
      this.dirty=true;
    }
  }

  press(x:number,z:number,lift:number) {
    const cx=(x-this.west)*resolution, cz=(z-this.north)*resolution;
    let touched=false;
    for(let v=Math.max(0,Math.ceil(cz-3));v<=Math.min(row-1,cz+3);v++)
      for(let u=Math.max(0,Math.ceil(cx-3));u<=Math.min(row-1,cx+3);u++) {
        const i=v*row+u;
        const available=this.depth[i]-lift;
        if(available<=0) continue;
        const r=Math.hypot(u-cx,v-cz)/resolution;
        const weight=Math.min(1,Math.max(0,(.205-r)/.12));
        const cut=Math.max(this.cut[i],Math.max(0,available-.025)*weight);
        const ridge=.19*Math.min(.21,available)*Math.max(0,1-Math.abs(r-.214)/.082);
        const rim=cut>.012 ? 0 : Math.max(this.rim[i],ridge);
        if(Math.abs(cut-this.cut[i])+Math.abs(rim-this.rim[i])<.0001) continue;
        this.cut[i]=cut; this.rim[i]=rim;
        this.paint(i);
        touched=true;
      }
    if(touched) this.dirty=this.disturbed=true;
  }

  fill(amount:number) {
    if(!this.disturbed || amount<=0) return;
    this.disturbed=false;
    for(let i=0;i<count;i++) {
      if(!this.cut[i] && !this.rim[i]) continue;
      this.cut[i]=Math.max(0,this.cut[i]-amount);
      this.rim[i]=Math.max(0,this.rim[i]-amount*.22);
      this.paint(i);
      if(this.cut[i] || this.rim[i]) this.disturbed=true;
    }
    this.dirty=true;
  }
}

export type SweepFoot = (key: object, x:number, z:number, lift:number, heading:number) => void;

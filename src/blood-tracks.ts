import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { material } from "./materials";
import { heightAt } from "./park-layout";

const capacity = 192;
const drops = 2;
const sides = 12;
const verticesPerDrop = 1 + sides * 2;

export function createBloodTracks(scene: Scene) {
  const mesh = new Mesh("blood on snow", scene);
  const count = capacity * drops * verticesPerDrop;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 4);
  const normals = new Float32Array(count * 3);
  const indices: number[] = [];
  for (let start = 0; start < count; start += verticesPerDrop) {
    for (let side = 0; side < sides; side++) {
      const a = start + 1 + side;
      const b = start + 1 + (side + 1) % sides;
      indices.push(start, a, b, a, a+sides, b, b, a+sides, b+sides);
    }
  }
  for (let i=0; i<count; i++) normals[i*3+1] = 1;
  const data = new VertexData();
  Object.assign(data,{positions,colors,normals,indices});
  data.applyToMesh(mesh,true);
  mesh.material = material(scene,"#ffffff","blood absorbed into snow");
  mesh.material.backFaceCulling = false;
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isVisible = false;
  let slot = 0;
  let nextUpdate = 0;
  const born = new Float64Array(capacity).fill(-1);
  const opacity = new Float32Array(count);

  return {
    stamp(x: number, z: number, angle: number, fallen: boolean, seconds: number) {
      born[slot] = seconds;
      const dx = Math.sin(angle), dz = Math.cos(angle);
      for (let drop=0; drop<drops; drop++) {
        const main = drop === 0;
        const along = main ? 0 : (Math.random() - .22) * (fallen ? .45 : .24);
        const across = main ? 0 : (Math.random() - .5) * (fallen ? .35 : .18);
        const cx = x + dx * along + dz * across;
        const cz = z + dz * along - dx * across;
        const radius = main ? (fallen ? .245 : .071) : (.022 + Math.random()*.029) * (fallen ? 1.2 : 1);
        const length = radius * (1.18 + Math.random()*.42);
        const base = (slot*drops + drop)*verticesPerDrop;
        function vertex(i: number, px: number, pz: number, edge: boolean) {
          positions.set([px,heightAt(px,pz)+.022+slot*.000012+drop*.00012,pz],i*3);
          opacity[i] = edge ? 0 : (fallen ? .61 : .49)*(.84+.16*Math.random());
          colors.set([.27,.138,.128,opacity[i]],i*4);
        }
        vertex(base,cx,cz,false);
        for (let side=0; side<sides; side++) {
          const phase = side * Math.PI * 2 / sides;
          const jitter = .84 + Math.random()*.32;
          const u = Math.sin(phase)*radius*jitter;
          const v = Math.cos(phase)*length*jitter;
          const ox = dz*u+dx*v, oz = -dx*u+dz*v;
          vertex(base+side+1,cx+ox*.77,cz+oz*.77,false);
          vertex(base+sides+side+1,cx+ox,cz+oz,true);
        }
      }
      mesh.updateVerticesData("position",positions);
      mesh.updateVerticesData("color",colors);
      mesh.isVisible = true;
      slot = (slot+1)%capacity;
    },
    update(seconds: number) {
      if (!mesh.isVisible || seconds < nextUpdate) return;
      nextUpdate = seconds + .25;
      let active = false;
      let changed = false;
      for (let n=0; n<capacity; n++) {
        if (born[n] < 0) continue;
        const age = seconds - born[n];
        active ||= age < 38;
        if (age < 7) continue;
        const coverage = Math.min(1,(age-7)/31);
        const first = n*drops*verticesPerDrop;
        for (let i=first; i<first+drops*verticesPerDrop; i++) {
          const exposed = Math.max(0,1-coverage*(1+(i%7)*.055));
          colors[i*4+3] = opacity[i]*exposed*exposed;
        }
        changed = true;
        if (coverage === 1) born[n] = -1;
      }
      if (changed) mesh.updateVerticesData("color",colors);
      mesh.isVisible = active;
    },
    clear() {
      born.fill(-1);
      nextUpdate = 0;
      colors.fill(0);
      mesh.updateVerticesData("color",colors);
      mesh.isVisible = false;
      slot = 0;
    },
  };
}

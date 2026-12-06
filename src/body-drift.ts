import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Material } from "@babylonjs/core/Materials/material";
import type { Scene } from "@babylonjs/core/scene";
import { heightAt } from "./park-layout";

// A shallow, asymmetric drift grows along the fallen figure and settles into the terrain.
export function createBodyDrift(scene: Scene, snow: Material, x: number, z: number, angle: number) {
  const mesh = new Mesh("windblown snow over a fallen zombie",scene);
  const positions: number[] = [], indices: number[] = [], normals: number[] = [];
  const sin = Math.sin(angle), cos = Math.cos(angle);
  for (let row=0; row<=10; row++) {
    const v = row/5-1;
    for (let col=0; col<=6; col++) {
      const u = col/3-1;
      const along = .8 + v*1.26;
      const across = u*(.51-.09*v*v) + .045*Math.sin(row*.6);
      const wx = x+sin*along+cos*across, wz = z+cos*along-sin*across;
      const dome = Math.max(0,1-u*u)*Math.max(0,1-v*v);
      positions.push(wx-x, heightAt(wx,wz)-heightAt(x,z)-.045 + dome*(.44+.07*v), wz-z);
      if (row && col) {
        const i = row*7+col;
        indices.push(i-8,i-7,i,i-8,i,i-1);
      }
    }
  }
  VertexData.ComputeNormals(positions,indices,normals);
  const data = new VertexData();
  Object.assign(data,{positions,indices,normals});
  data.applyToMesh(mesh);
  mesh.position.set(x,heightAt(x,z)-.55,z);
  mesh.material = snow;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  return mesh;
}

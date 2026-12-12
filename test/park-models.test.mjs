import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const file=readFileSync(new URL("../src/assets/winter-park.glb",import.meta.url));
const end=20+file.readUInt32LE(12);
const gltf=JSON.parse(file.toString("utf8",20,end));

test("park fixtures have indexed PBR surfaces with per-vertex colour and unit normals",()=>{
  assert.equal(file.toString("ascii",0,4),"glTF");
  assert.equal(file.readUInt32LE(4),2);
  assert.equal(file.readUInt32LE(8),file.length);
  assert.equal(file.readUInt32LE(end+4),0x004e4942);
  for(const mesh of gltf.meshes) for(const part of mesh.primitives) {
    const {POSITION,NORMAL,COLOR_0}=part.attributes;
    const vertices=gltf.accessors[POSITION],normals=gltf.accessors[NORMAL];
    assert.equal(vertices.count,normals.count);
    assert.equal(vertices.count,gltf.accessors[COLOR_0].count);
    assert.ok(gltf.materials[part.material].pbrMetallicRoughness);
    const n=end+8+gltf.bufferViews[normals.bufferView].byteOffset;
    for(let j=n;j<n+12*vertices.count;j+=12)
      assert.ok(Math.abs(Math.hypot(file.readFloatLE(j),file.readFloatLE(j+4),file.readFloatLE(j+8))-1)<1e-5);
    const indices=gltf.accessors[part.indices];
    assert.equal(indices.count%3,0);
    assert.equal(indices.componentType,5123);
    const start=end+8+gltf.bufferViews[indices.bufferView].byteOffset;
    for(let i=0;i<indices.count;i++) assert.ok(file.readUInt16LE(start+2*i)<vertices.count);
  }
});

test("park models fit their original footprints, foundations and sign heights",()=>{
  for(const [name,x,z,base,top,materials] of [
    ["Carousel",2.16,2.16,.23,4.03,["Brass","Canvas","Bulbs"]],
    ["Kiosk",1.66,1.93,-.042,3.52,["Kiosk paint","Snow","Bulbs"]],
    ["Bench",.51,1.04,-.11,1.01,["Cast iron","Snow"]],
  ]) {
    const node=gltf.nodes.find(n=>n.name===name);
    const primitives=gltf.meshes[node.mesh].primitives;
    const finishes=primitives.map(p=>gltf.materials[p.material].name);
    assert.equal(finishes[0],"Timber");
    for(const finish of materials) assert.ok(finishes.includes(finish));
    const bounds=primitives.map(p=>gltf.accessors[p.attributes.POSITION]);
    for(const {min,max} of bounds) {
      assert.ok(min[0]>=-x-.001 && max[0]<=x+.001);
      assert.ok(min[2]>=-z-.001 && max[2]<=z+.001);
    }
    assert.ok(Math.abs(Math.min(...bounds.map(b=>b.min[1]))-base)<.02);
    assert.ok(Math.abs(Math.max(...bounds.map(b=>b.max[1]))-top)<.02);
  }
});

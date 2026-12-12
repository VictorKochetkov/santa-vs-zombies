import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { carProfiles } from "../src/car-models.ts";

test("the GLB has a complete, correctly scaled PBR shell for each playable vehicle", () => {
  const file=readFileSync(new URL("../src/assets/winter-fleet.glb",import.meta.url));
  assert.equal(file.toString("ascii",0,4),"glTF");
  assert.equal(file.readUInt32LE(4),2);
  assert.equal(file.readUInt32LE(8),file.length);
  const end=20+file.readUInt32LE(12);
  const gltf=JSON.parse(file.toString("utf8",20,end));
  assert.equal(file.readUInt32LE(end+4),0x004e4942);
  assert.ok(file.length-end-8>=gltf.buffers[0].byteLength);
  for(const [model,profile] of Object.entries(carProfiles)) {
    const node=gltf.nodes.find(n=>n.name===model);
    const parts=gltf.meshes[node.mesh].primitives;
    assert.deepEqual(parts.map(p=>gltf.materials[p.material].name),["Enamel","Tyre","Alloy","Graphite"]);
    for(const part of parts) {
      const {POSITION,NORMAL}=part.attributes;
      const vertices=gltf.accessors[POSITION];
      assert.equal(vertices.count,gltf.accessors[NORMAL].count);
      assert.ok(gltf.materials[part.material].pbrMetallicRoughness);
      const indices=gltf.accessors[part.indices];
      assert.equal(indices.count%3,0);
      const start=end+8+gltf.bufferViews[indices.bufferView].byteOffset;
      assert.equal(indices.componentType,5123);
      for(let i=0;i<indices.count;i++) assert.ok(file.readUInt16LE(start+2*i)<vertices.count);
    }
    const shell=gltf.accessors[parts[0].attributes.POSITION];
    const tyres=gltf.accessors[parts[1].attributes.POSITION];
    assert.ok(Math.abs(shell.max[1]-profile.roof-.061)<.002);
    assert.ok(Math.abs(tyres.min[1])<.002);
    assert.ok(Math.abs(tyres.max[1]-2*profile.wheelRadius)<.002);
    assert.ok(Math.abs(shell.max[2]-2.09)<.002 && Math.abs(shell.min[2]+2.09)<.002);
  }
});

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { material } from "./materials";
import { bankIndices, bankShape, bankSize, SnowBank, type SweepFoot } from "./snow-bank";
import { craterSurface } from "./snow-crater";
import type { Point } from "./world";
import crust from "./assets/wind-crust.webp";
import relief from "./assets/wind-crust-normal.webp";

export function createDrifts(scene:Scene) {
  const surface=material(scene,"#ffffff","loose windblown powder");
  surface.diffuseTexture=new Texture(crust,scene);
  surface.bumpTexture=new Texture(relief,scene);
  surface.bumpTexture.level=.43;
  surface.specularColor.set(.07,.08,.105);
  surface.specularPower=24;
  const craters:{at:Point;mesh:Mesh}[]=[];

  function build(shape:NonNullable<ReturnType<typeof bankShape>>) {
    const bank=new SnowBank(shape);
    for(const {at} of craters) bank.crater(at);
    bank.dirty=false;
    const mesh=new Mesh("snow drift",scene);
    const {positions,colors,uvs}=bank;
    // Skip triangles buried entirely below the existing terrain.
    const indices:number[]=[];
    for(let i=0;i<bankIndices.length;i+=3) {
      const a=bankIndices[i],b=bankIndices[i+1],c=bankIndices[i+2];
      if(Math.max(bank.depth[a],bank.depth[b],bank.depth[c])>.005) indices.push(a,b,c);
    }
    const normals=new Float32Array(positions.length);
    VertexData.ComputeNormals(positions,indices,normals);
    const data=new VertexData();
    Object.assign(data,{positions,colors,uvs,normals,indices});
    data.applyToMesh(mesh,true);
    mesh.material=surface;
    mesh.hasVertexAlpha=true;
    mesh.receiveShadows=true;
    mesh.isPickable=false;
    mesh.alphaIndex=-1;
    mesh.freezeWorldMatrix();
    return {bank,mesh,indices,normals,col:shape.x/bankSize,line:shape.z/bankSize};
  }

  const active=new Map<string,ReturnType<typeof build>>();
  const previous=new WeakMap<object,{x:number;z:number;lift:number}>();
  let lastCol=Infinity,lastLine=Infinity,lastRadius=0;
  let fill=0;
  const sweep:SweepFoot=(key,x,z,lift,heading)=>{
    const prior=previous.get(key);
    const from=prior && Math.hypot(prior.x-x,prior.z-z)<1.6 ? prior : {x,z,lift};
    const steps=Math.max(1,Math.ceil(Math.hypot(from.x-x,from.z-z)/.09));
    const sin=Math.sin(heading),cos=Math.cos(heading);
    for(let step=1;step<=steps;step++) {
      const t=step/steps;
      const px=from.x+(x-from.x)*t,pz=from.z+(z-from.z)*t;
      const bank=active.get(Math.round(px/bankSize)+","+Math.round(pz/bankSize))?.bank;
      if(!bank) continue;
      const y=from.lift+(lift-from.lift)*t;
      bank.press(px-.055*sin,pz-.055*cos,y);
      bank.press(px+.115*sin,pz+.115*cos,y);
    }
    from.x=x; from.z=z; from.lift=lift;
    previous.set(key,from);
  };
  return {
    sweep,
    crater(at:Point) {
      for(const {bank} of active.values()) bank.crater(at);
      const mesh=new Mesh("scorched snow",scene);
      const surfaceData=craterSurface(at);
      const normals:number[]=[];
      VertexData.ComputeNormals(surfaceData.positions,surfaceData.indices,normals);
      const data=new VertexData();
      Object.assign(data,surfaceData,{normals});
      data.applyToMesh(mesh);
      mesh.material=surface;
      mesh.hasVertexAlpha=true;
      mesh.receiveShadows=true;
      mesh.isPickable=false;
      mesh.alphaIndex=-2;
      mesh.freezeWorldMatrix();
      craters.push({at,mesh});
    },
    powderAt(x:number,z:number) {
      return active.get(Math.round(x/bankSize)+","+Math.round(z/bankSize))?.bank.powderAt(x,z) ?? 0;
    },
    stream(x:number,z:number,extent:number) {
      const col=Math.round(x/bankSize),line=Math.round(z/bankSize);
      const radius=Math.ceil(extent/bankSize)+1;
      if(col===lastCol && line===lastLine && radius===lastRadius) return;
      lastCol=col;lastLine=line;lastRadius=radius;
      for(const [id,patch] of active) {
        if(Math.hypot(patch.col-col,patch.line-line)<=radius+1 || patch.bank.disturbed) continue;
        patch.mesh.dispose();
        active.delete(id);
      }
      for(let i=-radius;i<=radius;i++) for(let j=-radius;j<=radius;j++) {
        if(i*i+j*j>radius*radius) continue;
        const id=(col+i)+","+(line+j);
        if(active.has(id)) continue;
        const shape=bankShape(col+i,line+j);
        if(shape) active.set(id,build(shape));
      }
    },
    update(dt:number,gust:number) {
      fill+=dt*(.0025+.006*gust);
      for(const {bank,mesh,indices,normals} of active.values()) {
        if(fill>=.002) bank.fill(fill);
        if(!bank.dirty) continue;
        VertexData.ComputeNormals(bank.positions,indices,normals);
        mesh.updateVerticesData("position",bank.positions);
        mesh.updateVerticesData("normal",normals);
        mesh.updateVerticesData("color",bank.colors);
        bank.dirty=false;
      }
      if(fill>=.002) fill=0;
    },
    clear() {
      for(const {mesh} of craters) mesh.dispose();
      craters.length=0;
      for(const {mesh} of active.values()) mesh.dispose();
      active.clear();
      lastCol=Infinity;
    },
  };
}

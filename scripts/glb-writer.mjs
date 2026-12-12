import { writeFileSync } from "node:fs";

// Y up, metres. Batch each material into one indexed glTF primitive.
export function glbWriter(generator,materials) {
  const gltf = {
    asset:{version:"2.0",generator}, scene:0, scenes:[{nodes:[]}],
    nodes:[],meshes:[],accessors:[],bufferViews:[],buffers:[{byteLength:0}],materials,
  };
  const bin=[];
  function accessor(data,width,position=false) {
    const buffer=gltf.buffers[0], bufferView=gltf.bufferViews.length;
    const padding=(4-buffer.byteLength%4)%4;
    bin.push(Buffer.alloc(padding),Buffer.from(data.buffer));
    buffer.byteLength+=padding;
    gltf.bufferViews.push({buffer:0,byteOffset:buffer.byteLength,byteLength:data.byteLength,target:width===1?34963:34962});
    buffer.byteLength+=data.byteLength;
    const info={bufferView,componentType:width===1?5123:5126,count:data.length/width,type:width===1?"SCALAR":"VEC3"};
    if(position) {
      info.min=[Infinity,Infinity,Infinity]; info.max=info.min.map(n=>-n);
      data.forEach((n,i)=>{info.min[i%3]=Math.min(info.min[i%3],n);info.max[i%3]=Math.max(info.max[i%3],n);});
    }
    return gltf.accessors.push(info)-1;
  }
  const sub=(a,b)=>a.map((n,i)=>n-b[i]);
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  const dot=(a,b)=>a.reduce((d,n,i)=>d+n*b[i],0);
  const unit=a=>a.map(n=>n/Math.hypot(...a));
  const range=n=>Array.from({length:n+1},(_,i)=>i/n);


  class Surface {
    positions=[]; normals=[]; indices=[];
    // Share vertex normals within each patch, retaining hard edges at seams.
    grid(rows,cols,point,outward,loop=false) {
      const grid=rows.map(r=>cols.map(c=>point(r,c)));
      const ids=grid.map((row,i)=>row.map((p,j)=>{
        const u=sub(row[j+1]??row[loop?1:j],row[j-1]??row[loop?row.length-2:0]);
        const v=sub(grid[Math.min(i+1,rows.length-1)][j],grid[Math.max(i-1,0)][j]);
        const n=unit(cross(u,v));
        if(dot(n,outward(rows[i],cols[j]))<0) n.forEach((x,k)=>n[k]=-x);
        this.normals.push(...n);
        return this.positions.push(...p)/3-1;
      }));
      for(let i=1;i<rows.length;i++) for(let j=1;j<cols.length;j++) {
        const a=ids[i-1][j-1],b=ids[i-1][j],c=ids[i][j],d=ids[i][j-1];
        const p=grid[i-1][j-1];
        const flip=dot(cross(sub(grid[i-1][j],p),sub(grid[i][j-1],p)),outward(rows[i],cols[j]))<0;
        if(flip)this.indices.push(a,c,b,a,d,c);
        else this.indices.push(a,b,c,a,c,d);
      }
    }
    primitive(material) {
      if(this.positions.length>65535*3 || !this.normals.every(Number.isFinite)) throw Error("Invalid GLB geometry");
      return {material,attributes:{POSITION:accessor(new Float32Array(this.positions),3,true),
        NORMAL:accessor(new Float32Array(this.normals),3)},indices:accessor(new Uint16Array(this.indices),1)};
    }
  }

  function uint(n) {const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;}
  function chunk(tag,data,pad=0) {
    const bytes=Buffer.concat([data,Buffer.alloc((4-data.length%4)%4,pad)]);
    return Buffer.concat([uint(bytes.length),Buffer.from(tag),bytes]);
  }
  function write(url) {
    const json=chunk("JSON",Buffer.from(JSON.stringify(gltf)),32);
    const binary=chunk("BIN\0",Buffer.concat(bin));
    writeFileSync(url,
      Buffer.concat([Buffer.from("glTF"),uint(2),uint(12+json.length+binary.length),json,binary]));
  }
  function addMesh(name,primitives) {
    const mesh=gltf.meshes.push({name,primitives})-1;
    gltf.scenes[0].nodes.push(gltf.nodes.push({name,mesh})-1);
  }
  return {Surface,range,addMesh,accessor,write};
}

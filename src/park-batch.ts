import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBoxVertexData } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinderVertexData } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";

export const box = CreateBoxVertexData({size:1});
export const cylinder = CreateCylinderVertexData({diameter:1,height:1,tessellation:10});
export const sphere = CreateSphereVertexData({diameter:1,segments:6});
export const v = (x:number,y:number,z:number) => new Vector3(x,y,z);

// Bake each streamed cell into two meshes, one shaded and one for lit glass.
export class Batch {
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  get hasGeometry() { return this.indices.length>0; }
  add(shape: VertexData, at: Vector3, size: Vector3, hex: string, rotation = Quaternion.Identity()) {
    const matrix = Matrix.Compose(size,rotation,at);
    const color = Color3.FromHexString(hex);
    const first = this.positions.length/3, p = Vector3.Zero();
    const src = shape.positions!;
    for (let i=0;i<src.length;i+=3) {
      Vector3.TransformCoordinatesFromFloatsToRef(src[i],src[i+1],src[i+2],matrix,p);
      this.positions.push(p.x,p.y,p.z); this.colors.push(color.r,color.g,color.b,1);
    }
    for (const index of shape.indices!) this.indices.push(first+index);
  }
  // Independent vertices keep creases sharp and allow a tint gradient across a pane.
  panel(points: Vector3[], outward: Vector3, tint: string | string[]) {
    const start = this.positions.length / 3;
    const normal = Vector3.Cross(points[0].subtract(points[1]), points[2].subtract(points[1]));
    const flip = Vector3.Dot(normal, outward) < 0;
    for (const [i, p] of points.entries()) {
      const color = Color3.FromHexString(typeof tint === "string" ? tint : tint[i]);
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(color.r, color.g, color.b, 1);
    }
    for (let i = 1; i < points.length - 1; i++)
      this.indices.push(start, start + (flip ? i + 1 : i), start + (flip ? i : i + 1));
  }
  rod(a: Vector3,b: Vector3,diameter: number,color: string) {
    const axis=b.subtract(a), length=axis.length();
    const orientation=Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly,axis.scaleInPlace(1/length),new Quaternion());
    this.add(cylinder,Vector3.Center(a,b),v(diameter,length,diameter),color,orientation);
  }
  build(root: TransformNode,name: string,surface: StandardMaterial) {
    const mesh = new Mesh(name,root.getScene()), data = new VertexData(), normals:number[]=[];
    VertexData.ComputeNormals(this.positions,this.indices,normals);
    Object.assign(data,{positions:this.positions,indices:this.indices,normals,colors:this.colors});
    data.applyToMesh(mesh); mesh.material=surface; mesh.parent=root;
    mesh.isPickable=false; mesh.freezeWorldMatrix();
    return mesh;
  }
}

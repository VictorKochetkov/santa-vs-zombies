import type { Bone } from "@babylonjs/core/Bones/bone";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { material } from "./materials";
import atlas from "./assets/character-surfaces.jpg";

export type Joint = { node: TransformNode; bone: Bone; index: number; bind: Vector3 };
export type Skin = Joint | { a: Joint; b: Joint; blend: number };
export type Section = [height: number, radiusX: number, radiusZ: number, centerZ?: number, centerX?: number];
export type Patch = [left: number, bottom: number, right: number, top: number];
// The right half contains frontal head and garment projections, with two-pixel insets for filtering.
export const santaFace: Patch = [.501,.503,.665,.997];
export const narrowFace: Patch = [.668,.503,.832,.997];
export const broadFace: Patch = [.835,.503,.999,.997];
export const coatFront: Patch = [.501,.003,.665,.497];
export const coatBack: Patch = [.668,.003,.832,.497];
export const quiltedFront: Patch = [.835,.003,.999,.497];
export const undeadFace: Patch = [.251,.502,.499,.998];
export const velvet: Patch = [.0015,.004,.1625,.495];
export const fleece: Patch = [.166,.004,.330,.495];
export const cloth: Patch = [.334,.004,.482,.495];
export const plain: Patch = [.490,.23,.4955,.26];

// Broad sky reflection at grazing angles on wool, hair and worn leather.
class WinterSheen extends MaterialPluginBase {
  constructor(surface: StandardMaterial) {
    super(surface, "WinterSheen", 130);
    this._enable(true);
  }

  override getCustomCode(stage: string) {
    if (stage !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        float grazing = 1.0 - clamp(abs(dot(normalW,viewDirectionW)),0.0,1.0);
        float skyWeight = smoothstep(-.45,.65,normalW.y);
        color.rgb += vec3(.105,.155,.22) * grazing*grazing * skyWeight;
      `,
    };
  }
}

export function characterMaterial(scene: Scene, texture = atlas) {
  const surface = material(scene, "#ffffff", "character fabric and skin");
  new WinterSheen(surface);
  surface.diffuseTexture = new Texture(texture, scene);
  // Diffuse bounce from the snow keeps shaded clothing legible.
  surface.emissiveColor.set(.078,.076,.089);
  surface.specularColor.set(.035,.032,.03);
  surface.specularPower = 28;
  surface.backFaceCulling = false;
  return surface;
}

export function blend(a: Joint, b: Joint, value: number): Skin {
  return { a, b, blend: Math.max(0, Math.min(1, value)) };
}

// Cross sections are specified in the rest pose. Adjacent sections share the same skin weights
// around their perimeter, so the cloth stays closed throughout the full joint movement.
export class Outfit {
  private positions: number[] = [];
  private normals: number[] = [];
  private indices: number[] = [];
  private colors: number[] = [];
  private weights: number[] = [];
  private joints: number[] = [];
  private uvs: number[] = [];
  private seams: [number, number][] = [];

  panel(x: number, sections: Section[], skinAt: Skin | null | ((y: number, angle: number) => Skin), color: string | ((v: number, angle: number) => Color3),
    patch: Patch = cloth, options: { start?: number; span?: number; sides?: number; boxiness?: number; wrinkles?: number; face?: boolean; planarUV?: boolean; rowV?: readonly number[]; frayedHem?: number } = {}) {
    const { start = -Math.PI, span = Math.PI * 2, sides = 20, boxiness = 1, wrinkles = 0.025 } = options;
    const tint = typeof color === "string" ? Color3.FromHexString(color) : color;
    const first = this.positions.length / 3;
    const low = sections[0][0];
    const height = sections[sections.length - 1][0] - low;
    const rounded = (n: number) => Math.sign(n) * Math.abs(n) ** boxiness;
    for (const [row, [y, rx, rz, cz = 0, cx = 0]] of sections.entries()) {
      for (let col = 0; col <= sides; col++) {
        const u = col / sides;
        const angle = start + span * u;
        const skin = typeof skinAt === "function" ? skinAt(y, angle) : skinAt;
        if (skin) {
          const a = "bone" in skin ? skin.index : skin.a.index;
          const b = "bone" in skin ? a : skin.b.index;
          const mix = "bone" in skin ? 0 : skin.blend;
          this.weights.push(1 - mix, mix, 0, 0);
          this.joints.push(a, b, 0, 0);
        }
        const fold = Math.sin(angle * 5 + y * 15) * 0.6 + Math.cos(angle * 3 - y * 21) * 0.4;
        const radius = 1 + fold * wrinkles;
        const horizontal = rounded(Math.sin(angle));
        const v = options.rowV?.[row] ?? (y - low) / height;
        let relief = 0;
        if (options.face) {
          const eye = (Math.abs(horizontal)-.41)/.21;
          const ridge = Math.exp(-(eye**2));
          relief = .047*Math.exp(-((horizontal/.19)**2 + ((v-.49)/.19)**2))
            + ridge*(.012*Math.exp(-(((v-.81)/.10)**2)) - .014*Math.exp(-(((v-.71)/.09)**2)))
            + .012*Math.exp(-(((Math.abs(horizontal)-.61)/.25)**2 + ((v-.48)/.16)**2));
        }
        const hem = !row && options.frayedHem
          ? options.frayedHem * (.5 + .5 * Math.cos(7*angle + .4)) * Math.abs(Math.sin(3*angle - .8)) : 0;
        this.positions.push(x + cx + horizontal * rx * radius, y - hem, cz + rounded(Math.cos(angle)) * rz * radius + relief);
        const shade = 0.98 + fold * wrinkles * 0.8;
        const dye = typeof tint === "function" ? tint(v, angle) : tint;
        this.colors.push(dye.r * shade, dye.g * shade, dye.b * shade, 1);
        const sampleU = options.face || options.planarUV ? .5 + horizontal * (start > 0 ? -.5 : .5) : u;
        this.uvs.push(patch[0] + (patch[2] - patch[0]) * sampleU, patch[1] + (patch[3] - patch[1]) * v);
        if (!row || !col) continue;
        const i = first + row * (sides + 1) + col;
        this.indices.push(i - sides - 2, i - 1, i - sides - 1, i - sides - 1, i - 1, i);
      }
      if (span === 2 * Math.PI) {
        const seam = first + row * (sides + 1);
        this.seams.push([seam, seam + sides]);
        if (row === 0 || row === sections.length - 1) {
          // A fan anchored on the perimeter closes cuffs, soles and equipment without an extra vertex.
          for (let j = 1; j < sides - 1; j++) {
            if (row) this.indices.push(seam, seam + j + 1, seam + j);
            else this.indices.push(seam, seam + j, seam + j + 1);
          }
        }
      }
    }
  }

  build(name: string, scene: Scene, surface: StandardMaterial) {
    VertexData.ComputeNormals(this.positions, this.indices, this.normals);
    for (const [a, b] of this.seams) {
      const n = Vector3.FromArray(this.normals, a * 3).add(Vector3.FromArray(this.normals, b * 3)).normalize();
      n.toArray(this.normals, a * 3);
      n.toArray(this.normals, b * 3);
    }
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.indices = this.indices;
    data.colors = this.colors;
    data.uvs = this.uvs;
    if (this.weights.length) {
      data.matricesIndices = this.joints;
      data.matricesWeights = this.weights;
    }
    data.applyToMesh(mesh);
    mesh.material = surface;
    mesh.isPickable = false;
    return mesh;
  }
}


import type { TreeDamage } from "./tree-damage";
import type { createParkEffects } from "./park-effects";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { Scene } from "@babylonjs/core/scene";
import { chunkAt, chunkSize, chunksNear, chunkSeed, distanceSquared, forestCover, groundExposure, randomGenerator, type Point, type Tree, type World, type WorldChunk } from "./world";
import { ParkPaving } from "./park-paving";
import { createParkFurniture } from "./park-furniture";
import { heightAt, terrainVertexHeight, pathEdge, parkDistrict, parkSite, plazaCenter } from "./park-layout";
import type { CastShadow } from "./winter-light";
import spruceImage from "./assets/spruce-bough.webp";
import pineImage from "./assets/pine-bough.webp";
import snowImage from "./assets/wind-crust.webp";
import snowRelief from "./assets/wind-crust-normal.webp";
import { applyCameraCutout, material } from "./materials";
import { coniferBark, grassClump, pineCrown, spruceCrown, winterDeciduous } from "./vegetation";
import { treeSpecies } from "./catalog";

function terrain(root: TransformNode, chunk: WorldChunk, surface: StandardMaterial) {
  const snow = Color3.FromHexString("#e4e6e2");
  const shade = Color3.FromHexString("#9daeb4");
  const stubble = Color3.FromHexString("#b5aa90");
  const { x: startX, z: startZ } = chunk.origin;
  const positions: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const edge = chunkSize + 1;
  const paddedEdge = edge + 2;
  const heights = new Float64Array(paddedEdge * paddedEdge);

  // The border keeps geometry, shading and texture coordinates continuous across chunks.
  for (let z = -1; z <= edge; z++) {
    for (let x = -1; x <= edge; x++) {
      heights[(z + 1) * paddedEdge + x + 1] = terrainVertexHeight(startX + x, startZ + z);
    }
  }
  for (let z = 0; z <= chunkSize; z++) {
    for (let x = 0; x <= chunkSize; x++) {
      const worldX = startX + x;
      const worldZ = startZ + z;
      const sample = (z + 1) * paddedEdge + x + 1;
      const normal = new Vector3(
        heights[sample - 1] - heights[sample + 1],
        2,
        heights[sample - paddedEdge] - heights[sample + paddedEdge],
      ).normalize();
      const depth = 0.1 * Math.sin(worldX * 0.88 + worldZ * 0.47) * Math.cos(worldZ * 0.32 - worldX * 0.27);
      const cover = Math.min(0.55, Math.max(0, forestCover(worldX, worldZ) * 0.25 + depth));
      const color = Color3.Lerp(snow, shade, cover);
      const exposed = groundExposure(worldX, worldZ) ** 2 + (1 - normal.y) * 0.86;
      Color3.LerpToRef(color, stubble, Math.min(0.75, exposed * (0.79 + depth)), color);
      positions.push(worldX, heights[sample], worldZ);
      normals.push(normal.x, normal.y, normal.z);
      colors.push(color.r, color.g, color.b, 1);
      uvs.push(worldX * 0.12 + 0.09 * Math.sin(worldZ * 0.47), worldZ * 0.12 + 0.07 * Math.cos(worldX * 0.40));
      if (x < chunkSize && z < chunkSize) {
        const a = z * edge + x;
        indices.push(a, a + 1, a + edge + 1, a, a + edge + 1, a + edge);
      }
    }
  }

  const data = new VertexData();
  Object.assign(data, { positions, indices, colors, normals, uvs });
  const ground = new Mesh("snow and frozen soil", root.getScene());
  data.applyToMesh(ground);
  const cell=chunkAt(chunk.origin), district=parkDistrict(cell), site=parkSite(cell);
  const code=plazaCenter(cell) ? 8 : district==="forest" ? 7 : district==="woodland" ? 5 : district==="lot" ? 4 : site ? {roundRink:6,rink:1,parking:2,kiosk:3}[site.kind] : 0;
  const siteData = new Float32Array(edge * edge * 3);
  if (code) {
    for (let i=0;i<siteData.length;i+=3) {
      siteData[i]=code;
      siteData[i+1]=site?.x ?? cell.x*chunkSize;
      siteData[i+2]=site?.z ?? cell.z*chunkSize;
    }
  }
  ground.setVerticesData("parkSite", siteData, false, 3);
  ground.parent = root;
  ground.material = surface;
  ground.receiveShadows = true;
  ground.isPickable = false;
  ground.freezeWorldMatrix();
}

function granite(scene: Scene) {
  const rock = CreateIcoSphere("weathered granite", { radius: 1, subdivisions: 3, flat: false }, scene);
  const vertices = rock.getVerticesData("position")!;
  const colors: number[] = [];
  const normals: number[] = [];
  const base = Color3.FromHexString("#727b7d");
  const snow = Color3.FromHexString("#e8efef");
  for (let i = 0; i < vertices.length; i += 3) {
    const [x, y, z] = [vertices[i], vertices[i + 1], vertices[i + 2]];
    const roughness = Math.sin(8.7 * x - 5.2 * y + 3.8 * z) * Math.cos(x * 4.1 + z * 6.7);
    vertices[i] *= 0.95 + roughness * 0.15;
    vertices[i + 1] *= 0.94 + roughness * 0.09;
    vertices[i + 2] *= 1 + roughness * 0.17;
    const cover = Math.min(1, Math.max(0, (y + roughness * 0.17 - 0.10) * 2.5));
    const color = Color3.Lerp(base.scale(0.84 + roughness * 0.17), snow, cover);
    colors.push(color.r, color.g, color.b, 1);
  }
  VertexData.ComputeNormals(vertices, rock.getIndices()!, normals);
  rock.setVerticesData("position", vertices);
  // Blend fracture planes into the rounded, weathered outer surface.
  for (let i = 0; i < normals.length; i += 3) {
    const n = new Vector3(normals[i], normals[i + 1], normals[i + 2]);
    n.addInPlaceFromFloats(vertices[i] * 1.4, vertices[i + 1] * 1.4, vertices[i + 2] * 1.4).normalize();
    normals[i] = n.x;
    normals[i + 1] = n.y;
    normals[i + 2] = n.z;
  }
  rock.setVerticesData("normal", normals);
  rock.setVerticesData("color", colors);
  return rock;
}

export function createWinterScenery(scene: Scene, world: World, player: Vector3, cameraAxis: Vector3, damage:TreeDamage, clock:()=>number, cast: CastShadow, effects: ReturnType<typeof createParkEffects>) {
  const soil = material(scene, "#ffffff", "winter terrain");
  new ParkPaving(soil,effects.runningCars,player,effects.lanterns);
  const furnish = createParkFurniture(scene,cast,player,cameraAxis,effects);
  soil.diffuseTexture = new Texture(snowImage, scene);
  soil.bumpTexture = new Texture(snowRelief, scene);
  soil.bumpTexture.level = 0.72;
  soil.specularColor.set(0.055, 0.065, 0.075);
  soil.specularPower = 36;
  const trunk = material(scene, "#ffffff", "tinted conifer bark");
  const stump = material(scene, "#babcac", "birch bark");
  function needles(name: string, url: string) {
    const surface = material(scene, "#ffffff", name);
    const texture = new Texture(url, scene);
    texture.hasAlpha = true;
    texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    surface.diffuseTexture = texture;
    surface.alphaCutOff = 0.28;
    surface.backFaceCulling = false;
    return surface;
  }
  const spruce = needles("snow-laden spruce needles", spruceImage);
  const pine = needles("Scots pine needle clusters", pineImage);
  const bare = material(scene, "#eef0e8", "tinted birch bark");
  const grass = material(scene, "#f5edd7", "dried meadow grass");
  const stone = material(scene, "#ffffff", "granite and snow");
  applyCameraCutout(player, cameraAxis, trunk, stump, spruce, pine, bare);
  bare.backFaceCulling = false;
  grass.backFaceCulling = false;

  const templates = {
    trunk: coniferBark(scene, false),
    pineTrunk: coniferBark(scene, true),
    stump: CreateCylinder("birch trunk", { height: 4.7, diameterTop: 0.05, diameterBottom: 0.26, tessellation: 9 }, scene),
    spruce: spruceCrown(scene, 3839),
    windBentSpruce: spruceCrown(scene, 8137),
    pine: pineCrown(scene, 4137),
    birch: winterDeciduous(scene, 9293),
    aspen: winterDeciduous(scene, 2339, true),
    rock: granite(scene),
    grass: grassClump(scene, 920),
  };
  templates.trunk.material = trunk;
  templates.pineTrunk.material = trunk;
  templates.stump.material = stump;
  templates.spruce.material = spruce;
  templates.windBentSpruce.material = spruce;
  templates.pine.material = pine;
  templates.birch.material = bare;
  templates.aspen.material = bare;
  templates.rock.material = stone;
  templates.grass.material = grass;
  for (const mesh of Object.values(templates)) mesh.setEnabled(false);
  type Model = keyof typeof templates;
  const roots = new Map<string, { root: TransformNode; treeRevision: string }>();

  function createChunk(chunk: WorldChunk, seed: number) {
    const random = randomGenerator(seed);
    const root = new TransformNode(`winter chunk ${chunk.key}`, scene);
    terrain(root, chunk, soil);
    furnish(chunk.origin,root);
    const batches = new Map<Model, Matrix[]>();
    function place(model: Model, position: Vector3, size: Vector3, rotation: Quaternion) {
      let matrices = batches.get(model);
      if (!matrices) {
        matrices = [];
        batches.set(model, matrices);
      }
      matrices.push(Matrix.Compose(size, rotation, position));
    }
    function vertical(model: Model, x: number, y: number, z: number, radius: number, scaleY: number, angle: number, scaleZ = radius) {
      place(model, new Vector3(x, y, z), new Vector3(radius, scaleY, scaleZ), Quaternion.RotationYawPitchRoll(angle, 0, 0));
    }

    const plaza = plazaCenter(chunkAt(chunk.origin));
    if (plaza) {
      const {x, z} = plaza;
      const y = heightAt(x, z);
      vertical("trunk", x, y + 3.08, z, 2.1, 2.72, 0);
      vertical("spruce", x, y, z, 1.62, 1.46, 0);
      vertical("windBentSpruce", x, y + .09, z, 1.55, 1.42, 2.24);
    }

    for (const tree of chunk.trees) {
      const { x, z, size, angle, type } = tree;
      const y = heightAt(x, z);
      const fall=damage.fallen.get(tree.id);
      let pivot:TransformNode|undefined;
      const hinge=.34*size;
      if(fall!==undefined) {
        const conifer=treeSpecies[type].conifer;
        const bark=type==="pine" ? "pineTrunk" : conifer ? "trunk" : "stump";
        vertical(bark,x,y+hinge/2,z,size,hinge/(conifer ? 2.2 : 4.7),angle);
        pivot=new TransformNode("falling "+type,scene);
        pivot.parent=root; pivot.position.set(x,y+hinge,z);
        const axis=new Vector3(Math.cos(fall),0,-Math.sin(fall));
        const reach=4.2*size;
        const endY=heightAt(x+Math.sin(fall)*reach,z+Math.cos(fall)*reach);
        const tilt=Math.atan2(reach,endY-y+.16*size);
        const started=damage.started.get(tree.id) ?? -Infinity;
        const node=pivot;
        function tip() {
          const t=Math.max(0,Math.min(1,(clock()-started)/.85));
          node.rotationQuaternion=Quaternion.RotationAxis(axis,tilt*t*(.24+.76*t));
          return t>=1;
        }
        if(!tip()) {
          const observer=scene.onBeforeRenderObservable.add(()=>{if(tip())observer.remove();});
          node.onDisposeObservable.addOnce(()=>observer.remove());
        }
      }
      function treePart(model:Model,px:number,py:number,pz:number,width:number,h:number,yaw:number,depth=width) {
        if(!pivot){vertical(model,px,py,pz,width,h,yaw,depth);return;}
        const part=templates[model].clone("fallen "+model,pivot,true);
        part.position.set(px-x,py-y-hinge,pz-z);
        part.scaling.set(width,h,depth); part.rotation.y=yaw;
        part.setEnabled(true); part.isPickable=false; cast(part);
      }
      if (type === "spruce") {
        const form = angle < Math.PI ? "spruce" : "windBentSpruce";
        treePart("trunk", x, y + 2.05 * size, z, size, size * 1.94, angle);
        treePart(form, x, y, z, size * (0.88 + 0.16 * Math.sin(angle)), size, angle, size * (0.92 + 0.13 * Math.cos(angle)));
      } else if (type === "pine") {
        treePart("pineTrunk", x, y + 2.28 * size, z, size * 0.83, size * 2.12, angle);
        treePart("pine", x, y, z, size * (0.93 + 0.14 * Math.sin(angle)), size, angle);
      } else {
        treePart(type, x, y, z, size, size, angle);
      }
    }

    for (let i = 0; i < 173; i++) {
      const x = chunk.origin.x + random() * chunkSize;
      const z = chunk.origin.z + random() * chunkSize;
      if (pathEdge(x,z) < 1.65) continue;
      if (chunk.resources.some(resource => distanceSquared({ x, z }, resource) < 0.38)) continue;
      const y = heightAt(x, z);
      const size = 0.15 + random() ** 2 * 0.45;
      const angle = random() * Math.PI * 2;
      if (i % 7 === 0) {
        vertical("rock", x, y + size * 0.16, z, size * 1.46, size * 0.71, angle, size * 0.79);
      } else if (groundExposure(x, z) > 0.09 || random() < 0.19) {
        vertical("grass", x, y - 0.022, z, size * 1.2 + 0.13, size + 0.19, angle);
      }
    }
    for (const [model, matrices] of batches) {
      const source = templates[model].clone(`${chunk.key} ${model}`, root, true);
      source.makeGeometryUnique();
      source.setEnabled(true);
      source.isPickable = false;
      const buffer = new Float32Array(matrices.length * 16);
      matrices.forEach((matrix, i) => matrix.copyToArray(buffer, i * 16));
      source.thinInstanceSetBuffer("matrix", buffer, 16, true);
      source.freezeWorldMatrix();
      source.receiveShadows = true;
      if (model !== "grass") cast(source);
    }
    return root;
  }

  return (position: Point, radius: number) => {
    const needed = new Set<string>();
    for (const coordinate of chunksNear(position, radius)) {
      const chunk = world.get(coordinate);
      const x = Math.max(chunk.origin.x - position.x, position.x - chunk.origin.x - chunkSize, 0);
      const z = Math.max(chunk.origin.z - position.z, position.z - chunk.origin.z - chunkSize, 0);
      if (x * x + z * z > radius ** 2) continue;
      needed.add(chunk.key);
      const treeRevision = chunk.trees.filter(tree=>damage.fallen.has(tree.id)).map(tree=>tree.id+"@"+damage.fallen.get(tree.id)).join("|");
      const visible = roots.get(chunk.key);
      if (visible?.treeRevision !== treeRevision) {
        visible?.root.dispose();
        roots.set(chunk.key, { root: createChunk(chunk, chunkSeed(coordinate.x, coordinate.z, 411)), treeRevision });
      }
    }
    for (const [key, { root }] of roots) {
      if (needed.has(key)) continue;
      root.dispose();
      roots.delete(key);
    }
  };
}


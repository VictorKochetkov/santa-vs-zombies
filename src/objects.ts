import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import spruceBough from "./assets/spruce-bough.webp";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { ResourceKind, StructureKind } from "./catalog";
import { applyCameraCutout, material } from "./materials";
import type { CampfireSite, FireState, Simulation, Structure } from "./simulation";
import { fallenWood, grassClump, winterWillow } from "./vegetation";
import { freshTrackMinutes, visibleHareTrails, type HareTrail } from "./hunting";
import { chunkSeed, heightAt, distanceSquared, windFrom, type Point, type Resource } from "./world";

function createMaterials(scene: Scene) {
  function glow(hex: string, name: string) {
    const result = material(scene, hex, name);
    result.disableLighting = true;
    result.emissiveColor = Color3.FromHexString(hex);
    return result;
  }

  const boughs = material(scene, "#e1ece0", "spruce thatch");
  const needles = new Texture(spruceBough, scene);
  needles.hasAlpha = true;
  needles.wrapU = needles.wrapV = Texture.CLAMP_ADDRESSMODE;
  boughs.diffuseTexture = needles;
  boughs.backFaceCulling = false;
  boughs.alphaCutOff = 0.3;
  return {
    boughs,
    wood: material(scene, "#bd8552", "driftwood"),
    darkWood: material(scene, "#725034", "firewood and posts"),
    lightStone: material(scene, "#b0a89a", "river rocks"),
    metal: material(scene, "#52616b", "kettle metal"),
    freshTrack: material(scene, "#6f8796", "fresh hare print"),
    oldTrack: material(scene, "#a9b8bf", "old hare print"),
    meat: material(scene, "#ad6c54", "meat on the fire"),
    straw: material(scene, "#fff4d8", "dried standing stems"),
    bark: material(scene, "#ffffff", "winter wood with vertex colors"),
    fiber: material(scene, "#c3ae67", "dry fiber"),
    cloth: material(scene, "#b18755", "woven fiber roof"),
    flame: glow("#ff8b38", "flame"),
    ember: glow("#ffd775", "embers"),
    marker: glow("#ffdea2", "resource marker"),
    safeSite: glow("#9be2bf", "sheltered campfire marker"),
    riskySite: glow("#ffab6e", "windy campfire marker"),
  };
}

type Materials = ReturnType<typeof createMaterials>;
type ResourceView = { root: TransformNode; ready?: TransformNode };
type StructureView = { root: TransformNode; update?: (time: number, fire: FireState, melting: boolean, cooking: boolean, igniting: boolean) => void };

function groundRotation({ x, z }: Point, yaw: number) {
  const normal = new Vector3(
    heightAt(x - 0.5, z) - heightAt(x + 0.5, z),
    1,
    heightAt(x, z - 0.5) - heightAt(x, z + 0.5),
  ).normalize();
  const tilt = Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, normal, new Quaternion());
  return tilt.multiply(Quaternion.RotationYawPitchRoll(yaw, 0, 0));
}

function sphere(root: TransformNode, name: string, radius: number, color: StandardMaterial, x: number, y: number, z: number) {
  const mesh = CreateIcoSphere(name, { radius, subdivisions: 1, flat: true }, root.getScene());
  mesh.parent = root;
  mesh.position.set(x, y, z);
  mesh.material = color;
  return mesh;
}

function rod(root: TransformNode, name: string, from: Vector3, to: Vector3, diameter: number, color: StandardMaterial) {
  const center = from.add(to).scaleInPlace(0.5);
  const direction = to.subtract(from);
  const mesh = CreateCylinder(name, {
    height: direction.length(), diameterBottom: diameter, diameterTop: diameter * 0.7, tessellation: 6,
  }, root.getScene());
  mesh.parent = root;
  mesh.position.copyFrom(center);
  mesh.rotationQuaternion = Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, direction.normalize(), new Quaternion());
  mesh.material = color;
  return mesh;
}

type ResourceViewFactory = (root: TransformNode, materials: Materials, dryGrass: Mesh, seed: number) => TransformNode | void;

function woodView(kind: "branch" | "brushwood" | "deadwood"): ResourceViewFactory {
  return (root, m, _dryGrass, seed) => {
    const mesh = fallenWood(root.getScene(), seed, kind);
    mesh.parent = root;
    mesh.material = m.bark;
  };
}

const resourceViews: Record<ResourceKind, ResourceViewFactory> = {
  branch: woodView("branch"),
  brushwood: woodView("brushwood"),
  deadwood: woodView("deadwood"),
  stone(root, m) {
    sphere(root, "flint", 0.29, m.lightStone, 0, 0.17, 0).scaling.set(1.35, 0.64, 0.95);
    sphere(root, "flint chip", 0.14, m.lightStone, -0.36, 0.12, -0.1);
  },
  fiber(root, _m, dryGrass) {
    const stems = dryGrass.clone("gatherable dry grass", root, true);
    stems.scaling.set(1.34, 1.16, 1.29);
    stems.setEnabled(true);
  },
  willow(root, m, _dryGrass, seed) {
    const { stems, crown } = winterWillow(root.getScene(), seed);
    stems.parent = root;
    crown.parent = root;
    stems.material = m.bark;
    crown.material = m.bark;
    return crown;
  },
};

function createShelter(scene: Scene, point: Point, m: Materials): StructureView {
  const root = new TransformNode("woven shelter", scene);
  root.position.set(point.x, heightAt(point.x, point.z), point.z);
  root.rotationQuaternion = groundRotation(point, Math.PI / 4);
  const ridge = [new Vector3(-1.35, 2.28, 0), new Vector3(1.35, 2.28, 0)];
  for (const x of [-1.25, 1.25]) {
    const top = new Vector3(x, 2.32, 0);
    for (const z of [-1.16, 1.16]) rod(root, "leaning post", new Vector3(x, -0.07, z), top, 0.135, m.darkWood);
  }
  rod(root, "ridge pole", ridge[0], ridge[1], 0.16, m.wood);
  const canopy = new Mesh("woven roof", scene);
  canopy.parent = root;
  const data = new VertexData();
  data.positions = [-1.43, 2.19, 0, 1.43, 2.19, 0, -1.43, 0.34, 1.11, 1.43, 0.34, 1.11,
    -1.43, 2.19, 0, 1.43, 2.19, 0, -1.43, 0.54, -1.04, 1.43, 0.54, -1.04];
  data.indices = [0, 1, 2, 1, 3, 2, 4, 6, 5, 5, 6, 7];
  data.normals = [];
  VertexData.ComputeNormals(data.positions, data.indices, data.normals);
  data.applyToMesh(canopy);
  m.cloth.backFaceCulling = false;
  canopy.material = m.cloth;
  const bedding = CreateBox("dry grass bedding", { width: 1.95, height: 0.11, depth: 1.22 }, scene);
  bedding.parent = root;
  bedding.position.y = 0.07;
  bedding.material = m.fiber;
  for (let i = 0; i < 5; i++) {
    const y = 2.16 - i * 0.33;
    rod(root, "woven roof rib", new Vector3(-1.43, y, 0.08 + i * 0.197), new Vector3(1.43, y, 0.08 + i * 0.197), 0.05, m.fiber);
  }
  return { root };
}

function visibleStage(structure: Structure) {
  return (structure.stage ?? 0) + Math.floor((structure.workDone ?? 0) * 4) / 4;
}

function createLeanTo(scene: Scene, structure: Structure, m: Materials): StructureView {
  const root = new TransformNode("woodland lean-to", scene);
  root.position.set(structure.x, heightAt(structure.x, structure.z), structure.z);
  root.rotationQuaternion = groundRotation(structure, Math.atan2(windFrom.x, windFrom.z));
  const stage = visibleStage(structure);
  if (stage < 0) {
    for (let i = 0; i < 3; i++) {
      rod(root, "stacked poles", new Vector3(-1, 0.1, 0.3 + i * 0.13), new Vector3(1.1, 0.11, 0.24 + i * 0.17), 0.12, m.wood);
    }
  }
  for (const x of [-1.12, 1.12]) {
    if (stage < (x < 0 ? -0.75 : -0.5)) continue;
    rod(root, "forked post", new Vector3(x, -0.07, -0.71), new Vector3(x, 1.55, -0.83), 0.15, m.darkWood);
    rod(root, "fork", new Vector3(x, 1.25, -0.80), new Vector3(x, 1.57, -0.62), 0.085, m.wood);
  }
  if (stage >= -0.25) rod(root, "crosspiece", new Vector3(-1.37, 1.47, -0.72), new Vector3(1.37, 1.47, -0.72), 0.14, m.wood);
  for (const x of stage >= 0 ? [-1.2, -0.6, 0, 0.6, 1.2] : []) {
    rod(root, "sloping rafter", new Vector3(x, 0.08, 0.95), new Vector3(x + 0.04, 1.57, -0.83), 0.085, m.darkWood);
  }
  if (stage > 0) {
    // Overlapping boughs share one textured mesh across the slope.
    const data = new VertexData();
    const positions: number[] = [], indices: number[] = [], uvs: number[] = [], normals: number[] = [];
    for (let row = 5 - Math.floor(5 * Math.min(stage, 1)); row < 5; row++) {
      for (let col = 0; col < 7; col++) {
        const x = (col - 3) * 0.36 + 0.07 * (row % 2);
        const z = -0.86 + row * 0.33;
        const y = 1.68 - row * 0.28;
        const tip = x + Math.sin(col * 8 + row) * 0.14;
        const i = positions.length / 3;
        positions.push(x - 0.36, y, z, x + 0.36, y, z, tip - 0.4, y - 0.52, z + 0.62, tip + 0.4, y - 0.52, z + 0.62);
        indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
        uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
      }
    }
    VertexData.ComputeNormals(positions, indices, normals);
    Object.assign(data, { positions, indices, uvs, normals });
    const roof = new Mesh("layers of spruce boughs", scene);
    data.applyToMesh(roof);
    roof.parent = root;
    roof.material = m.boughs;
  }
  if (stage > 1) {
    for (let i = 0; i < Math.floor(7 * (stage - 1)); i++) {
      const bundle = sphere(root, "grass bedding", 1, m.fiber, 0.03 * Math.sin(i), 0.13, -0.72 + i * 0.15);
      bundle.scaling.set(1.08 - (i % 3) * 0.04, 0.14, 0.22);
    }
  }
  for (const mesh of root.getChildMeshes()) mesh.receiveShadows = true;
  return { root };
}

function createTrap(scene: Scene, point: Point, m: Materials): StructureView {
  const root = new TransformNode("hare trap", scene);
  root.position.set(point.x, heightAt(point.x, point.z), point.z);
  root.rotationQuaternion = groundRotation(point, 0.6);
  for (const x of [-0.32, 0.32]) {
    const runner = CreateBox("trap base", { width: 0.1, height: 0.13, depth: 0.75 }, scene);
    runner.parent = root;
    runner.position.set(x, 0.09, 0);
    runner.material = m.darkWood;
  }
  for (let i = 0; i < 5; i++) {
    const bar = CreateBox("trap slat", { width: 0.78, height: 0.055, depth: 0.07 }, scene);
    bar.parent = root;
    bar.position.set(0, 0.26, i * 0.15 - 0.3);
    bar.material = m.wood;
  }
  return { root };
}

function createTrail(scene: Scene, trail: HareTrail, m: Materials) {
  const root = new TransformNode("hare prints", scene);
  const aheadX = Math.sin(trail.angle);
  const aheadZ = Math.cos(trail.angle);
  for (const stride of [-1, 0, 1]) {
    for (const [across, ahead, size] of [[-0.18, 0.2, 0.145], [0.18, 0.25, 0.145], [-0.06, -0.07, 0.09], [0.08, -0.19, 0.09]]) {
      const along = stride * 0.88 + ahead;
      const x = trail.x + along * aheadX + across * aheadZ;
      const z = trail.z + along * aheadZ - across * aheadX;
      const mark = sphere(root, "hare paw print", size, m.freshTrack, x, heightAt(x, z) + 0.028, z);
      mark.rotationQuaternion = groundRotation({ x, z }, trail.angle);
      mark.scaling.set(0.65, 0.12, 1.15);
      mark.isPickable = false;
    }
  }
  return root;
}

const structureViews: Record<StructureKind, (scene: Scene, structure: Structure, m: Materials) => StructureView> = {
  campfire: createFire,
  shelter: createShelter,
  leanTo: createLeanTo,
  hareTrap: createTrap,
};

export function createObjects(scene: Scene, game: Simulation, player: Vector3, cameraAxis: Vector3) {
  const materials = createMaterials(scene);
  applyCameraCutout(player, cameraAxis, materials.cloth, materials.boughs);
  materials.straw.backFaceCulling = false;
  const dryGrass = grassClump(scene, 405, 24);
  dryGrass.material = materials.straw;
  dryGrass.setEnabled(false);
  const nodes = new Map<string, ResourceView>();
  const buildings = new Map<number, StructureView & { stage?: number }>();
  const tracks = new Map<string, { root: TransformNode; fresh: boolean }>();
  const marker = CreateTorus("interaction marker", { diameter: 1.18, thickness: 0.047, tessellation: 26 }, scene);
  marker.isPickable = false;
  marker.renderingGroupId = 1;
  marker.material = materials.marker;

  function createResource(resource: Resource): ResourceView {
    const root = new TransformNode(resource.kind, scene);
    root.position.set(resource.x, heightAt(resource.x, resource.z), resource.z);
    root.rotationQuaternion = groundRotation(resource, (resource.x * 2.4 + resource.z * 1.7) % (2 * Math.PI));
    const seed = chunkSeed(Math.round(resource.x * 100), Math.round(resource.z * 100), 631);
    const ready = resourceViews[resource.kind](root, materials, dryGrass, seed);
    for (const mesh of root.getChildMeshes()) mesh.receiveShadows = true;
    return { root, ready: ready || undefined };
  }

  function buildingView(structure: Structure) {
    let view = buildings.get(structure.id);
    const stage = visibleStage(structure);
    if (!view || view.stage !== stage) {
      view?.root.dispose();
      view = { ...structureViews[structure.kind](scene, structure, materials), stage };
      buildings.set(structure.id, view);
    }
    return view;
  }

  return {
    refresh(radius: number, site?: CampfireSite | null) {
      const visible = new Set<string>();
      for (const resource of game.world.resourcesNear(game.player, radius + 3)) {
        let view = nodes.get(resource.id);
        if (!view) {
          view = createResource(resource);
          nodes.set(resource.id, view);
        }
        visible.add(resource.id);
        const available = game.isAvailable(resource);
        view.root.setEnabled(available || Boolean(view.ready));
        view.ready?.setEnabled(available);
      }

      for (const [id, node] of nodes) {
        if (visible.has(id)) continue;
        node.root.dispose();
        nodes.delete(id);
      }

      const activeTracks = new Set<string>();
      for (const trail of visibleHareTrails(game.player, radius, game.elapsed, game.huntingSeed)) {
        const key = `${trail.x}:${trail.z}`;
        activeTracks.add(key);
        let view = tracks.get(key);
        if (!view) {
          view = { root: createTrail(scene, trail, materials), fresh: true };
          tracks.set(key, view);
        }
        const fresh = trail.age <= freshTrackMinutes;
        if (view.fresh !== fresh) {
          for (const mesh of view.root.getChildMeshes()) mesh.material = fresh ? materials.freshTrack : materials.oldTrack;
          view.fresh = fresh;
        }
      }
      for (const [key, view] of tracks) {
        if (activeTracks.has(key)) continue;
        view.root.dispose();
        tracks.delete(key);
      }

      const target = site === undefined ? game.interaction()?.target : site?.point;
      marker.isVisible = Boolean(target);
      if (target) {
        marker.material = site ? (site.risk > 0 ? materials.riskySite : materials.safeSite) : materials.marker;
        marker.scaling.setAll(site ? 1.4 : 1);
        marker.position.set(target.x, heightAt(target.x, target.z) + 0.095, target.z);
        marker.rotationQuaternion = groundRotation(target, 0);
      }
    },
    animate(time: number, radius: number) {
      const visible = new Set<number>();
      for (const structure of game.structuresNear(game.player, radius)) {
        if (distanceSquared(game.player, structure) >= radius ** 2) continue;
        visible.add(structure.id);
        const view = buildingView(structure);
        view.update?.(time, game.fireState(structure), game.meltingFireId === structure.id, game.cookingFireId === structure.id,
          game.ignitionFireId === structure.id);
      }
      for (const [id, building] of buildings) {
        if (visible.has(id)) continue;
        building.root.dispose();
        buildings.delete(id);
      }
    },
  };
}

function createFire(scene: Scene, point: Point, materials: Materials) {
  const { x, z } = point;
  const y = heightAt(x, z);
  const root = new TransformNode("campfire", scene);
  const stone = materials.lightStone;
  const wood = materials.darkWood;
  const flame = materials.flame;
  const core = materials.ember;
  const light = new PointLight("fire glow", new Vector3(x, y + 0.75, z), scene);
  light.diffuse = Color3.FromHexString("#ffad54");
  light.range = 7;
  light.parent = root;
  light.intensity = 0;

  for (let i = 0; i < 8; i++) {
    const angle = Math.PI * i / 4;
    const rock = CreateIcoSphere("fire stone", { radius: 0.19, subdivisions: 1 }, scene);
    const stoneX = x + Math.cos(angle) * 0.57;
    const stoneZ = z + Math.sin(angle) * 0.57;
    rock.position.set(stoneX, heightAt(stoneX, stoneZ) + 0.09, stoneZ);
    rock.scaling.y = 0.72;
    rock.rotation.y = angle;
    rock.material = stone;
    rock.parent = root;
  }
  for (let i = 0; i < 3; i++) {
    const log = CreateCylinder("fire log", { height: 0.85, diameter: 0.15, tessellation: 6 }, scene);
    log.position.set(x, y + 0.16 + i * 0.073, z);
    log.rotation.set(Math.PI / 2, i * Math.PI / 3, 0);
    log.material = wood;
    log.parent = root;
  }
  const flames = Array.from({ length: 5 }, (_, i) => {
    const mesh = CreateIcoSphere("flame tongue", { radius: 0.27, subdivisions: 1, flat: true }, scene);
    mesh.material = i === 0 ? core : flame;
    mesh.parent = root;
    return mesh;
  });
  const sparks = Array.from({ length: 12 }, () => {
    const mesh = CreateIcoSphere("ember", { radius: 0.035, subdivisions: 1 }, scene);
    mesh.material = core;
    mesh.parent = root;
    return mesh;
  });
  const coals = Array.from({ length: 5 }, (_, i) => {
    const angle = i * 2.4;
    return sphere(root, "glowing coal", 0.095, flame,
      x + Math.sin(angle) * 0.22, y + 0.12 + (i % 3) * 0.045, z + Math.cos(angle) * 0.22);
  });
  const pot = CreateCylinder("snow kettle", { height: 0.32, diameterTop: 0.44, diameterBottom: 0.35, tessellation: 12 }, scene);
  pot.parent = root;
  pot.material = materials.metal;
  pot.position.set(x, y + 0.66, z);
  pot.setEnabled(false);
  const meat = sphere(root, "hare meat", 0.17, materials.meat, x, y + 0.82, z);
  meat.scaling.set(1.05, 0.54, 0.82);
  meat.setEnabled(false);
  return { root, update(time: number, { phase, strength }: FireState, melting: boolean, cooking: boolean, igniting: boolean) {
    pot.setEnabled(melting || cooking);
    meat.setEnabled(cooking);
    const burning = phase === "flame";
    for (const mesh of flames) mesh.isVisible = burning;
    for (const mesh of sparks) mesh.isVisible = burning || igniting;
    for (const coal of coals) {
      coal.isVisible = phase === "embers";
      if (coal.isVisible) coal.scaling.setAll(Math.sqrt(strength) * 2);
    }
    light.setEnabled(strength > 0);
    light.intensity = strength * (burning ? 1.35 + 0.25 * Math.sin(time * 13) : 1.05);
    if (igniting) {
      sparks.forEach((mesh, i) => {
        const life = (time * 1.8 + i * 0.018) % 1;
        const spread = life * 0.48;
        mesh.isVisible = life < 0.3;
        mesh.position.set(x + Math.sin(i * 2.4) * spread, y + 0.25 + life * 0.75, z + Math.cos(i * 2.4) * spread);
        mesh.scaling.setAll(Math.max(0.1, 0.7 - life * 2));
      });
    }
    if (!burning) return;
    const spread = Math.sqrt(strength);
    flames.forEach((mesh, i) => {
      const angle = i * Math.PI * 0.4;
      const wave = Math.sin(time * (7 + i) + angle);
      const offset = i === 0 ? 0 : 0.18 * spread;
      mesh.position.set(x + Math.cos(angle) * offset, y + 0.23 + (0.2 + wave * 0.09) * strength, z + Math.sin(angle) * offset);
      mesh.rotation.z = wave * 0.22;
      mesh.scaling.set(0.83 * spread, (1.85 + wave * 0.62) * strength, 0.83 * spread);
    });
    sparks.forEach((mesh, i) => {
      const life = (time * (0.32 + i * 0.017) + i * 0.37) % 1;
      const drift = 0.15 + life * 0.5;
      mesh.position.set(x + Math.sin(i * 3.4 + life) * drift, y + 0.35 + strength * (0.25 + life * 1.53), z + Math.cos(i * 2.4 + life) * drift);
      mesh.scaling.setAll((1 - life) * spread);
    });
  } };
}

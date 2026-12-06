import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import "@babylonjs/core/Meshes/instancedMesh";
import type { Scene } from "@babylonjs/core/scene";
import { material } from "./materials";
import { heightAt } from "./park-layout";

export function createBloodSpray(scene: Scene) {
  const shape = CreateIcoSphere("blood droplet", { radius: 1, subdivisions: 1 }, scene);
  shape.material = material(scene, "#ae1931", "fresh blood");
  shape.isVisible = false;
  shape.isPickable = false;
  function makeDrop() {
    const mesh = shape.createInstance("airborne droplet");
    mesh.isPickable = false;
    return { mesh, origin: Vector3.Zero(), velocity: Vector3.Zero(), start: 0, life: 0, size: 0 };
  }
  const drops: ReturnType<typeof makeDrop>[] = [];
  let slot = 0;
  return {
    burst(from: Vector3, to: Vector3, time: number) {
      const angle = Math.atan2(to.x - from.x, to.z - from.z);
      for (let i = 0; i < 8; i++) {
        const drop = drops[slot] ?? (drops[slot] = makeDrop());
        slot = (slot + 1) % 96;
        const yaw = angle + (Math.random() - .5) * 1.65;
        const speed = 1.1 + Math.random() * 2.8;
        drop.velocity.set(Math.sin(yaw) * speed, .5 + Math.random() * 2, Math.cos(yaw) * speed);
        drop.origin.copyFrom(to);
        drop.mesh.position.copyFrom(to);
        drop.start = time;
        drop.life = .28 + Math.random() * .24;
        drop.size = .026 + Math.random() * .032;
        drop.mesh.scaling.setAll(drop.size);
        drop.mesh.setEnabled(true);
      }
    },
    update(time: number) {
      for (const drop of drops) {
        if (!drop.mesh.isEnabled()) continue;
        const age = Math.max(0, time - drop.start);
        const point = drop.mesh.position;
        drop.velocity.scaleToRef(age, point).addInPlace(drop.origin);
        point.y -= 4.9 * age * age;
        if (age >= drop.life || point.y <= heightAt(point.x, point.z)) {
          drop.mesh.setEnabled(false);
          continue;
        }
        drop.mesh.scaling.setAll(drop.size * (1 - .65 * age / drop.life));
      }
    },
    clear() {
      for (const drop of drops) drop.mesh.setEnabled(false);
    },
  };
}

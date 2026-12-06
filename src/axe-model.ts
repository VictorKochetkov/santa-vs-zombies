import type { Scene } from "@babylonjs/core/scene";
import { characterMaterial, cloth, Outfit, plain } from "./character-surface";

export function createFireAxe(scene: Scene) {
  const shape = new Outfit();
  shape.panel(0, [[-.55,.026,.031],[-.42,.022,.028],[.14,.027,.035],[.19,.031,.038]],
    null, "#a5693f", plain, {sides:12});
  shape.panel(0, [[.08,.031,.037],[.19,.034,.04],[.21,.032,.038]],
    null, "#343a40", cloth, {sides:12});
  shape.panel(0, [[-.62,.023,.20,.068],[-.57,.048,.17,.053],[-.46,.043,.125,.043],[-.445,.029,.06]],
    null, "#ba3b2b", plain, {boxiness:.9, sides:12});
  shape.panel(0, [[-.625,.012,.046,.235],[-.57,.021,.037,.20],[-.48,.018,.026,.156]],
    null, "#dce4e7", plain, {boxiness:.85, sides:10});
  return shape.build("fire axe", scene, characterMaterial(scene));
}

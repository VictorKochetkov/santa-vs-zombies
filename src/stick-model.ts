import { characterMaterial, cloth, Outfit, plain } from "./character-surface";
import type { Scene } from "@babylonjs/core/scene";

export function drawStick(mesh: Outfit) {
  mesh.panel(0,[[-.80,.018,.023],[-.66,.018,.022],[.25,.019,.021],[.30,.021,.022]],
    null,"#354355",plain,{boxiness:.31,wrinkles:0,sides:12});
  mesh.panel(0,[[.163,.021,.023],[.294,.024,.024],[.307,.022,.024]],
    null,"#e7debd",cloth,{boxiness:.4});
  mesh.panel(0,[[-.854,.017,.155,.143],[-.835,.022,.185,.155],[-.794,.022,.185,.156],
    [-.764,.019,.044,.022],[-.726,.018,.023]],null,"#a98151",plain,{boxiness:.34,wrinkles:0});
  mesh.panel(0,[[-.852,.019,.057,.234],[-.837,.025,.060,.234],[-.789,.024,.060,.234]],
    null,"#e4d7b6",cloth,{boxiness:.33});
}

export function createStick(scene: Scene) {
  const shape = new Outfit();
  drawStick(shape);
  return shape.build("taped hockey stick", scene, characterMaterial(scene));
}

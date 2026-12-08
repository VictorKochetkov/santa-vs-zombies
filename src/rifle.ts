import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { material } from "./materials";
import { weapons, type WeaponId } from "./weapons";
import type { CastShadow } from "./winter-light";

// The art uses local coordinates with +Z pointing out of the muzzle.
type Section = [along: number, width: number, height: number, lift?: number, offset?: number];
type Surface = { positions: number[]; indices: number[]; colors: number[]; uvs: number[] };

function blank(): Surface {
  return { positions: [], indices: [], colors: [], uvs: [] };
}

const bevel = [[1,.62],[.68,1],[-.68,1],[-1,.62],[-1,-.62],[-.68,-1],[.68,-1],[1,-.62]];
const round = Array.from({length: 16}, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);

function shell(surface: Surface, hex: string, sections: Section[], outline = bevel, downward = false) {
  const tint = Color3.FromHexString(hex);
  const first = surface.positions.length / 3;
  const count = outline.length;
  const length = sections.at(-1)![0] - sections[0][0];
  for (const [along, width, height, lift = 0, offset = 0] of sections) {
    for (let i = 0; i < count; i++) {
      const [across, up] = outline[i];
      const x = offset + across * width / 2;
      const y = lift + up * height / 2;
      surface.positions.push(x, downward ? -along : y, downward ? y : along);
      surface.colors.push(tint.r, tint.g, tint.b, 1);
      surface.uvs.push((along - sections[0][0]) / length, i / count);
    }
  }
  for (let j = 0; j < sections.length - 1; j++) {
    for (let i = 0; i < count; i++) {
      const a = first + j * count + i, b = first + j * count + (i + 1) % count;
      surface.indices.push(a, a + count, b, b, a + count, b + count);
    }
  }
  const last = first + (sections.length - 1) * count;
  for (let i = 1; i < count - 1; i++) {
    surface.indices.push(first, first + i, first + i + 1, last, last + i + 1, last + i);
  }
}

function walnutGrain(scene: Scene) {
  const texture = new DynamicTexture("walnut grain", {width:256,height:128}, scene, true);
  const ctx = texture.getContext();
  const pixels = ctx.getImageData(0,0,256,128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 256; x++) {
      const bend = y + 3.2 * Math.sin(x / 68 + y / 30) + 1.8 * Math.sin(x / 40 - y / 27);
      const vein = Math.sin(bend * 1.48 + .75 * Math.sin(bend * .63));
      const shade = 224 + 17 * Math.sin(bend * .31) - 30 * Math.max(0, vein) ** 6;
      const i = (y * 256 + x) * 4;
      pixels.data.set([shade, shade, shade, 255], i);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  texture.update();
  return texture;
}

function shapeAK(hardware: Surface, walnut: Surface, leather: Surface, magazineMetal: Surface) {
  const oxide = "#3e505b", steel = "#66747b", dark = "#273035", wood = "#b97640";
  shell(walnut, wood, [
    [-.305,.087,.148,-.023,.045],[-.281,.092,.146,-.021,.042],[-.214,.077,.113,-.007,.03],
    [-.163,.057,.062,.007,.012],[-.128,.056,.07,.004],[-.106,.069,.083,.005],
  ]);
  shell(leather, "#453b34", [[-.319,.089,.147,-.023,.046],[-.305,.093,.15,-.023,.045]]);
  shell(hardware, oxide, [[-.14,.065,.09,.015],[-.116,.086,.119,.018],[.111,.087,.124,.021],[.151,.074,.091,.032]]);
  shell(hardware, steel, [[-.138,.051,.041,.067],[-.10,.07,.052,.075],[.104,.069,.052,.079],[.147,.048,.03,.072]]);
  shell(walnut, "#895433", [[.023,.054,.062,-.058],[.078,.063,.071,-.077],[.149,.058,.068,-.107],[.163,.056,.061,-.106]], bevel, true);

  const magazine: Section[] = [
    [.017,.066,.094,.038],[.082,.071,.108,.043],[.158,.071,.113,.063],
    [.226,.07,.115,.098],[.260,.069,.113,.123],
  ];
  shell(magazineMetal, "#495a60", magazine, bevel, true);
  shell(magazineMetal, dark, [[.25,.075,.119,.117],[.268,.079,.12,.128]], bevel, true);
  for (const side of [-1,1]) {
    for (const line of [-.027,.001,.028]) {
      shell(magazineMetal, steel, magazine.slice(1).map(([z,w,,y]) =>
        [z-.008,.005,.009,y!+line,side*w/2]), bevel, true);
    }
  }

  shell(hardware, dark, [[.119,.061,.064,.053],[.593,.051,.051,.057]], round);
  shell(walnut, "#c5874c", [
    [.119,.068,.068,.006],[.146,.09,.091,.008],[.21,.101,.098,.012],
    [.284,.091,.086,.018],[.346,.077,.075,.022],[.366,.063,.068,.026],
  ]);
  shell(hardware, oxide, [[.145,.044,.041,.077],[.165,.058,.052,.079],[.345,.052,.042,.079],[.384,.039,.037,.065]], round);
  for (const z of [.154,.34]) {
    shell(hardware, steel, [[z,.087,.116,.033],[z+.014,.087,.116,.033]]);
  }
  shell(hardware, oxide, [[.55,.059,.059,.057],[.562,.073,.073,.057],[.61,.073,.073,.057],[.619,.064,.064,.057]], round);
  shell(hardware, "#181d20", [[.619,.042,.042,.057],[.619+.0005,.042,.042,.057]], round);

  // The open notch and raised ears remain legible against light snow.
  for (const side of [-1,1]) {
    shell(hardware, steel, [[-.092,.016,.034,.108,side*.025],[-.063,.014,.032,.106,side*.025]]);
    shell(hardware, oxide, [[.472,.014,.112,.088,side*.022],[.486,.013,.128,.097,side*.024],[.495,.012,.102,.103,side*.026]]);
    shell(hardware, dark, [[-.084,.006,.02,.025,side*.043],[.094,.006,.018,.032,side*.043]]);
  }
  // The sling hangs to one side of the magazine and rises to meet the fore-end.
  shell(leather, "#866847", [
    [-.239,.013,.028,-.066,.084],[-.185,.014,.027,-.139,.092],[-.102,.015,.029,-.201,.095],
    [.028,.014,.03,-.21,.086],[.15,.014,.029,-.168,.078],[.259,.014,.028,-.087,.064],[.323,.014,.025,-.006,.047],
  ]);
  shell(hardware, "#a49b7b", [[.183,.019,.036,-.145,.074],[.204,.019,.036,-.131,.072]]);

}

export function createWeaponModel(scene: Scene, parent: TransformNode | null, cast: CastShadow, weapon: WeaponId) {
  const root = new TransformNode(weapons[weapon].name, scene);
  root.parent = parent;
  const hardware = blank(), walnut = blank(), leather = blank(), magazineMetal = blank();
  const magazineMount = new TransformNode("detachable magazine", scene);
  magazineMount.parent = root;
  const pump = blank();
  const pumpMount = weapon === "shotgun" ? new TransformNode("sliding fore-end", scene) : undefined;
  if (pumpMount) pumpMount.parent = root;
  const barrels = blank();
  const rotor = weapon === "minigun" ? new TransformNode("barrel cluster", scene) : undefined;
  if (rotor) {
    rotor.parent = root;
    rotor.position.y = .057;
  }
  const tip = new Vector3(0, .057, { minigun: .84, pistol: .112, ak: .619, mp5: .395, shotgun: .74 }[weapon]);
  if (weapon === "minigun") {
    shell(hardware,"#434f58",[[-.23,.20,.21,.057],[-.16,.27,.25,.057],[.20,.26,.24,.057]],round);
    shell(magazineMetal,"#606b46",[[-.16,.18,.17,-.065,.10],[.12,.18,.17,-.065,.10]]);
    for (let i=0;i<6;i++) {
      const angle = i*Math.PI/3, x = .075*Math.cos(angle), y = .075*Math.sin(angle);
      shell(barrels,i===0 ? "#9ba6ac" : "#59666f",[[.18,.05,.05,y,x],[tip.z,.05,.05,y,x]],round);
      shell(barrels,"#222a30",[[tip.z,.034,.034,y,x],[tip.z+.002,.034,.034,y,x]],round);
    }
    for (const z of [.29,.71]) shell(barrels,"#353f46",[[z,.21,.21],[z+.045,.21,.21]],round);
  } else if (weapon === "ak") {
    shapeAK(hardware, walnut, leather, magazineMetal);
  } else if (weapon === "shotgun") {
    shell(leather, "#303a40", [[-.45,.098,.15,-.045],[-.34,.095,.135,-.034],[-.18,.065,.09,-.02],[-.09,.071,.074,.005]]);
    shell(hardware, "#49545d", [[-.13,.085,.11,.015],[.03,.095,.12,.01],[.18,.077,.098,.023]]);
    shell(hardware, "#57616a", [[.14,.067,.067,tip.y],[tip.z,.060,.060,tip.y]], round);
    shell(hardware, "#373e44", [[.14,.061,.061,-.013],[.62,.054,.054,-.013]], round);
    shell(pump, "#455057", [[.185,.08,.08,-.016],[.21,.113,.11,-.015],[.36,.108,.103,-.015],[.39,.082,.08,-.012]]);
    for (const z of [.225,.253,.281,.309,.337]) {
      shell(pump, "#242d34", [[z,.115,.111,-.015],[z+.011,.115,.111,-.015]]);
    }
  } else if (weapon === "pistol") {
    shell(hardware, "#414952", [[-.145,.076,.082,.047],[.096,.076,.082,.047],[tip.z,.070,.078,.049]]);
    shell(leather, "#484c44", [[-.12,.070,.054,-.008],[.091,.066,.048,-.007]]);
    for (const z of [-.126,-.111,-.096]) {
      shell(hardware, "#262d33", [[z,.077,.081,.047],[z+.005,.077,.081,.047]]);
    }
    shell(leather, "#484c44", [[-.002,.066,.094,-.077],[.045,.077,.102,-.087],[.132,.069,.096,-.104]], bevel, true);
    shell(magazineMetal, "#30363b", [[.120,.065,.09,-.103],[.145,.071,.095,-.107]], bevel, true);
  } else {
    shell(hardware, "#4b5963", [[-.115,.065,.106,.022],[.11,.084,.122,.03],[.195,.078,.099,.043]]);
    shell(leather, "#313a40", [[-.33,.067,.136,-.014],[-.302,.062,.132,-.013]]);
    for (const y of [.041,-.015]) {
      shell(hardware, "#566169", [[-.304,.043,.018,y],[-.113,.047,.02,y+.008]]);
    }
    shell(leather, "#48535b", [[.116,.084,.103,.027],[.145,.093,.106,.028],[.319,.093,.106,.028],[.33,.084,.098,.03]]);
    shell(hardware, "#313a40", [[-.10,.036,.014,.091],[.322,.036,.014,.091]]);
    for (const side of [-1,1]) {
      for (const z of [.159,.21,.261]) {
        shell(leather, "#242b30", [[z,.004,.024,.038,side*.046],[z+.034,.004,.024,.038,side*.046]]);
      }
    }
    shell(hardware, "#636e74", [[.306,.045,.045,tip.y],[tip.z,.045,.045,tip.y]], round);
    shell(leather, "#34393a", [[.005,.06,.073,-.074],[.14,.061,.076,-.101]], bevel, true);
    shell(magazineMetal, "#546268", [[.015,.049,.075,.035],[.14,.054,.072,.041],[.238,.055,.07,.07]], bevel, true);
  }

  // Batch by finish so detailing the silhouette adds no per-piece draw calls.
  for (const [name, surface, shine] of [
    ["rotating barrels",barrels,.4], ["blued steel",hardware,.32], ["stamped magazine",magazineMetal,.25], ["oiled walnut",walnut,.13], ["worn sling and pad",leather,.045], ["ribbed fore-end",pump,.11],
  ] as const) {
    if (!surface.positions.length) continue;
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    const normals: number[] = [];
    VertexData.ComputeNormals(surface.positions, surface.indices, normals);
    Object.assign(data, surface, { normals });
    data.applyToMesh(mesh);
    const finish = material(scene, "#ffffff", name);
    finish.specularColor.setAll(shine);
    finish.specularPower = surface === hardware ? 52 : 20;
    if (surface === walnut) finish.diffuseTexture = walnutGrain(scene);
    mesh.material = finish;
    mesh.parent = surface === barrels ? rotor! : surface === pump ? pumpMount! : surface === magazineMetal ? magazineMount : root;
    mesh.isPickable = false;
    cast(mesh);
  }
  return {root, tip, magazineMount, pumpMount, rotor};
}

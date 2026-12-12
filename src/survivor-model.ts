import type { CastShadow } from "./winter-light";
import { Bone } from "@babylonjs/core/Bones/bone";
import { Skeleton } from "@babylonjs/core/Bones/skeleton";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

import { Outfit, blend, characterMaterial, coatFront, coatBack, cloth, fleece, plain, santaFace, velvet, type Joint, type Patch, type Section, type Skin } from "./character-surface";

export const legLengths = { thigh: 0.415, shin: 0.405 };
export const hipHeight = 0.895;
export const ankleHeight = hipHeight - legLengths.thigh - legLengths.shin;

export function createSurvivorModel(scene: Scene, root: TransformNode, cast: CastShadow) {
  const skeleton = new Skeleton("survivor skeleton", "survivor", scene);
  function joint(name: string, parent: Joint | null, x: number, y: number, z: number): Joint {
    const node = new TransformNode(name, scene);
    node.parent = parent?.node ?? root;
    const bind = new Vector3(x, y, z);
    node.position.copyFrom(bind);
    if (parent) node.position.subtractInPlace(parent.bind);
    node.rotationQuaternion = Quaternion.Identity();
    const bone = new Bone(name, skeleton, parent?.bone, Matrix.Translation(node.position.x, node.position.y, node.position.z));
    bone.linkTransformNode(node);
    return { node, bone, index: skeleton.bones.length - 1, bind };
  }
  const pelvis = joint("pelvis", null, 0, hipHeight, 0);
  const chest = joint("rib cage", pelvis, 0, 1.10, 0);
  const head = joint("neck", chest, 0, 1.49, 0.014);
  const pack = joint("rucksack", chest, 0, 1.40, -0.14);
  const limbs = ([-1, 1] as const).map(side => {
    const x = side * .132;
    const shoulderX = side * .209;
    const shoulder = joint("shoulder " + side, chest, shoulderX, 1.382, 0);
    const elbow = joint("elbow " + side, shoulder, side * .249, 1.104, -.008);
    const wrist = joint("wrist " + side, elbow, side * .252, .886, .008);
    const hip = joint("hip " + side, pelvis, x, hipHeight, 0);
    const knee = joint("knee " + side, hip, x, hipHeight - legLengths.thigh, 0);
    const ankle = joint("ankle " + side, knee, x, ankleHeight, 0);
    const hem = joint("coat hem " + side, hip, x, hipHeight, 0);
    return { side, hip, knee, ankle, shoulder, elbow, wrist, hem };
  });
  const outfit = new Outfit();
  // The leading knee lifts the centre fold even when the legs cross during a strafe.
  const frontFold = joint("coat front", pelvis, 0, hipHeight, 0);
  function liftHem() {
    let pitch = 0;
    for (const {hip,knee,hem} of limbs) {
      // Gather the cloth on deep knee bends so the raised boot clears the hem.
      const bend = knee.node.rotationQuaternion!.w;
      hem.node.scaling.y = 1 - .45 * Math.max(0, 1 - 2*bend*bend);
      const {x,y,z,w} = hip.node.rotationQuaternion!;
      // Project the rotated thigh axis onto the pelvis' sagittal plane.
      pitch = Math.min(pitch, Math.atan2(2*(x*w+y*z), 1-2*(x*x+z*z)));
    }
    Quaternion.RotationAxisToRef(Vector3.RightReadOnly, pitch*.8, frontFold.node.rotationQuaternion!);
  }
  function bodySkin(y: number): Skin {
    return blend(pelvis, chest, (y - .90) / .32);
  }
  function skirtSkin(y: number, angle: number): Skin {
    if (y >= .89) return bodySkin(y);
    const side = Math.sin(angle);
    const leg = limbs[side < 0 ? 0 : 1];
    const drop = Math.min(1, (.89 - y) / .25);
    const front = Math.cos(angle);
    if (front > .8 && drop === 1) return blend(leg.hem, frontFold, (front-.8)*5);
    // Leave clearance for the calf as the heel rises behind the knee.
    const follow = 1 - .64 * Math.max(0, -front);
    return blend(pelvis, leg.hem, drop * follow * Math.min(1, Math.abs(side)*4));
  }
  // The thick wool hangs from the shoulders and flares over the thighs; the belly sits above the waist belt.
  const shell: Section[] = [
    [.585,.337,.247,.005],[.615,.335,.244,.006],[.64,.33,.242,.008],[.77,.322,.235,.015],
    [.86,.316,.242,.031],[.91,.307,.234,.043],[.956,.308,.241,.052],
    [1.01,.332,.259,.062],[1.078,.352,.273,.067],[1.14,.344,.263,.059],
    [1.215,.32,.231,.041],[1.295,.29,.198,.017],[1.365,.264,.17,-.003],
    [1.415,.24,.14,-.012],[1.46,.172,.105,-.002],[1.49,.095,.083,.012],
  ];
  for (const [front,patch] of [[true,coatFront],[false,coatBack]] as const) {
    outfit.panel(0,shell,skirtSkin,"#ffe1db",patch,{
      start:front ? -Math.PI/2 : Math.PI/2,span:Math.PI,sides:42,wrinkles:.026,planarUV:true,
    });
  }
  outfit.panel(0,[[.903,.313,.244,.041],[.912,.317,.248,.044],[.948,.319,.249,.05],
    [.956,.314,.247,.052]],bodySkin,"#514035",plain,{sides:40,wrinkles:.006});
  for (const x of [-.04,.04]) {
    outfit.panel(x,[[.905,.006,.007,.294],[.953,.006,.007,.303]],bodySkin,"#c0a376",plain);
  }
  for (const [y,z] of [[.908,.295],[.951,.303]]) {
    outfit.panel(0,[[y-.004,.044,.007,z],[y+.004,.044,.007,z]],bodySkin,"#c0a376",plain,{boxiness:.26});
  }
  // Rolled sheepskin with a recessed seam along the skirt.
  // Two open panels share the coat seams. A closed end cap would span both legs.
  for (const start of [-Math.PI/2, Math.PI/2]) {
    outfit.panel(0,[[.567,.332,.242,.005],[.583,.353,.263,.005],[.615,.355,.264,.006],
      [.635,.348,.257,.006],[.64,.333,.24,.006]],skirtSkin,"#e2dace",fleece,
      {start,span:Math.PI,sides:42,wrinkles:.026});
  }
  // Leather dispatch bag and shoulder strap follow the surface of the same animated coat.
  for (const side of [-1,1]) {
    const strap: Section[] = shell.filter(([y])=>y>=.77 && y<=1.46).map(([y,rx,rz,cz=0])=>{
      const t=(y-.77)/.72;
      const x=-.285+.45*t;
      const depth=Math.sqrt(Math.max(.10,1-(x/rx)**2));
      return [y,.022,.008,cz+side*(rz*depth+.008),x];
    });
    outfit.panel(0,strap,bodySkin,"#685344",plain,{boxiness:.4,sides:12});
  }
  outfit.panel(-.277,[[.665,.057,.058,.075],[.687,.09,.079,.075],[.818,.096,.081,.082],
    [.855,.09,.076,.085]],bodySkin,"#705b46",cloth,{boxiness:.38});
  outfit.panel(-.278,[[.767,.087,.013,.157],[.791,.096,.018,.162],[.851,.094,.035,.149]],
    bodySkin,"#857057",plain,{boxiness:.38});
  // The back of the collar wraps across the shoulders. Its two ends roll down the lapels.
  const fur = "#f4f8ff";
  outfit.panel(0,[[1.336,.281,.195,.006],[1.352,.288,.202,.005],[1.389,.281,.192,.002],
    [1.423,.254,.166,-.006],[1.461,.189,.135,-.004],[1.495,.129,.117,.006],
    [1.502,.097,.097,.012]],chest,fur,fleece,{
    start:.57,span:2*Math.PI-1.14,sides:42,wrinkles:.058,frayedHem:.016,
  });
  for (const side of [-1,1]) {
    const lapel: Section[] = [
      [1.263,.012,.013,.222,side*.091],[1.284,.034,.023,.213,side*.104],
      [1.318,.049,.03,.184,side*.125],[1.36,.055,.034,.162,side*.132],
      [1.415,.056,.034,.129,side*.125],[1.459,.047,.03,.106,side*.103],
      [1.486,.033,.026,.094,side*.081],[1.50,.017,.018,.087,side*.066],
    ];
    outfit.panel(0,lapel,chest,fur,fleece,{sides:20,wrinkles:.067,frayedHem:.009});
  }
  // The portrait and beard share one profile. The lower rows carry the chin hair
  // down over the collar while the eyes, mouth and nose keep their facial landmarks.
  const face: Section[] = [
    [1.298,.021,.022,.201,-.005],[1.321,.066,.049,.184,-.004],[1.367,.108,.073,.154],
    [1.412,.124,.091,.119],[1.46,.136,.107,.087],[1.505,.136,.118,.057],
    [1.531,.133,.119,.042],[1.551,.13,.121,.030],[1.575,.126,.126,.023],
    [1.597,.128,.127,.013],[1.617,.128,.128,.008],[1.642,.129,.130,.006],
    [1.664,.128,.127,.007],[1.694,.127,.122,.005],[1.731,.118,.112,.002],
  ];
  const landmarks = [0,.025,.060,.094,.135,.179,.221,.275,.357,.45,.53,.645,.735,.85,1];
  const skinTone = Color3.FromHexString("#faf5ed");
  const whiteHair = new Color3(1.34,1.46,1.56);
  const beardTone = new Color3();
  function faceTone(v: number, angle: number) {
    // Whiten the photographed hair up the sides of the jaw, keeping skin and lips in their original tones.
    const hairline = .24 + .18 * Math.sin(angle)**2;
    const weight = Math.max(0,Math.min(1,(hairline - v) / .12));
    Color3.LerpToRef(skinTone,whiteHair,weight*weight*(3-2*weight),beardTone);
    return beardTone;
  }
  outfit.panel(0,face,head,faceTone,santaFace,{start:-Math.PI/2,span:Math.PI,sides:42,
    wrinkles:.009,face:true,rowV:landmarks});
  outfit.panel(0,face,head,"#e2e1d9",fleece,{start:Math.PI/2,span:Math.PI,sides:32,wrinkles:.024});
  for (const side of [-1,1]) {
    outfit.panel(side*.122,[[1.567,.009,.013],[1.58,.015,.022],[1.608,.017,.024],[1.627,.008,.013]],
      head,"#ac887b",plain);
  }

  // A soft wool crown folds back against the nape under its own weight.
  outfit.panel(0,[[1.68,.128,.124,.004],[1.704,.143,.143,-.002],[1.749,.143,.144,-.006],
    [1.785,.135,.134,-.018,.009],[1.815,.121,.113,-.033,.029],
    [1.839,.096,.091,-.047,.057],[1.853,.060,.063,-.061,.080],
    [1.854,.027,.039,-.072,.106]],head,"#f6c6c2",velvet,{sides:36,wrinkles:.033});
  outfit.panel(0,[[1.724,.014,.022,-.088,.167],[1.751,.029,.03,-.088,.164],
    [1.793,.040,.043,-.085,.152],[1.827,.049,.049,-.078,.135],
    [1.852,.044,.044,-.071,.110],[1.858,.02,.025,-.070,.100]],
    head,"#edbcb5",velvet,{sides:28,wrinkles:.035});
  outfit.panel(.167,[[1.689,.009,.009,-.088],[1.697,.026,.025,-.088],[1.717,.03,.029,-.088],
    [1.734,.024,.024,-.088],[1.742,.009,.012,-.088]],head,"#d1cebf",fleece,{wrinkles:.055});
  outfit.panel(0,[[1.685,.132,.131,.004],[1.692,.145,.145,.003],[1.705,.151,.152,.001],
    [1.725,.151,.154,-.002],[1.738,.147,.152,-.005],[1.744,.142,.146,-.006]],
    head,"#d4d0c4",fleece,{sides:36,wrinkles:.018});

  const coatWool: Patch = [.700,.148,.795,.352];
  for (const { side, shoulder, elbow, wrist } of limbs) {
    const armSkin = (y: number) => y < .935 ? blend(wrist, elbow, (y - .86) / .075)
      : y < 1.30 ? blend(elbow, shoulder, (y - 1.045) / .133) : blend(shoulder, chest, (y - 1.36) / .12);
    const sleeve: Section[] = [[.873,.056,.055,.009,side*.252],[.907,.064,.071,.009,side*.252],
      [.934,.077,.081,.008,side*.252],[.957,.064,.071,.007,side*.252],[1.025,.075,.08,.008,side*.25],
      [1.084,.07,.077,-.002,side*.249],[1.111,.079,.086,-.013,side*.248],[1.148,.074,.080,-.008,side*.244],
      [1.244,.091,.098,-.004,side*.231],[1.332,.096,.100,-.001,side*.218],
      [1.385,.088,.088,0,side*.202],[1.427,.053,.058,0,side*.184],[1.437,.018,.022,0,side*.177]];
    outfit.panel(0, sleeve, armSkin, "#ffe4de", coatWool, { wrinkles:.07 });
    outfit.panel(side*.252,[[.856,.058,.057,.011],[.866,.075,.074,.01],[.894,.080,.083,.01],
      [.926,.083,.088,.009],[.953,.080,.083,.008],[.962,.069,.075,.008]],
      armSkin,fur,fleece,{sides:24,wrinkles:.06,frayedHem:.009});
  }

  function lowerBodyAndGloves(outfit: Outfit) {
    for (const {side,wrist,hip,knee,ankle} of limbs) {
      const x = side * .132;
      outfit.panel(side*.252, [[.737,.015,.025,.036],[.753,.041,.045,.032],[.796,.052,.05,.024],
        [.837,.055,.052,.017],[.876,.047,.046,.008],[.895,.044,.045,.006]], wrist, "#6b594a", cloth);
      outfit.panel(side*.224, [[.786,.014,.018,.070],[.815,.025,.024,.064],[.85,.024,.022,.045]], wrist, "#705b48", cloth);

      // Taper the hidden end inside the coat rather than modelling the entire covered thigh.
      const trouserSkin = (y: number) => blend(knee, hip, (y - .41) / .15);
      const trousers: Section[] = [[.173,.063,.071,-.003],[.206,.082,.086,-.009],[.239,.075,.077,-.009],[.263,.084,.085,-.011],
        [.32,.078,.083,-.008],[.402,.079,.083,.002],[.449,.081,.081,.010],[.475,.087,.09,.016],
        [.51,.086,.093,.017],[.55,.085,.090,.006]];
      trousers.push([.604,.084,.089],[.665,.058,.061]);
      outfit.panel(x, trousers, trouserSkin, "#6b6859", cloth, {wrinkles:.06});
      // A broad flat outsole and a sloping vamp give the boot a heel and a toe box.
      outfit.panel(x, [[.003,.061,.134,.037],[.012,.079,.15,.043],[.034,.081,.151,.043],[.043,.08,.148,.043]],
        ankle, "#37352f", plain, { boxiness:.64 });
      const bootSkin = (y: number) => blend(ankle, knee, (y - ankleHeight) / .095);
      outfit.panel(x, [[.038,.079,.150,.043],[.06,.081,.148,.043],[.079,.077,.140,.038],[.102,.074,.111,.014],
        [.125,.071,.084,-.010],[.178,.068,.071,-.019],[.223,.066,.070,-.017],[.232,.063,.068,-.017]],
        bootSkin, "#645047", cloth, { boxiness:.74 });
      for (const y of [.115,.142,.169]) {
        const z = .057 + Math.max(0, .175-y) * .46;
        for (const side of [-1, 1]) {
          outfit.panel(x, [[y,.007,.006,z,side*.045], [y+.012,.007,.006,z+.016,0],
            [y+.023,.006,.005,z-.005,-side*.044]], bootSkin, "#90785c", plain, { sides: 7 });
        }
      }
    }
  }

  const surface = characterMaterial(scene);
  lowerBodyAndGloves(outfit);
  const santa = outfit.build("Santa", scene, surface);
  santa.parent = root;
  santa.skeleton = skeleton;
  cast(santa);
  root.onDisposeObservable.addOnce(() => {
    skeleton.dispose();
    surface.dispose(false,true);
  });
  return { pelvis, chest, head, pack, limbs, liftHem };
}

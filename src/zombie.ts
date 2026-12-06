import { riderGear } from "./rider-gear";
import { riderPose, type RiderTrack } from "./rider-pose";
import { drawStick } from "./stick-model";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { createRagdoll } from "./ragdoll";
import "@babylonjs/core/Meshes/instancedMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { bandMembers, type BandMember } from "./band-encounter";
import { musicianUniform, uniforms, type Uniform } from "./zombie-uniforms";
import { zombieProfession, zombieVariation } from "./zombie-variation";
import { strikePose } from "./zombie-attack";
import { hockeyStickPose } from "./hockey-stick";
import { createGait, walkingPelvisHeight } from "./gait";
import { legExtension, legSolver, supportReach } from "./leg-solver";
import { characterMaterial, broadFace, narrowFace, quiltedFront, cloth, fleece, Outfit, plain, undeadFace, type Section } from "./character-surface";
import { ramp, retreatSteps, shoveContactAt, shoveDuration } from "./shove";
import { headFollowDelay, stumbleDuration, type HitZone, type Zombie } from "./defense";
import { Ray } from "@babylonjs/core/Culling/ray";
import type { CastShadow } from "./winter-light";
import { heightAt } from "./park-layout";

class ZombieTint extends MaterialPluginBase {
  constructor(surface: ReturnType<typeof characterMaterial>) {
    super(surface, "ZombieTint", 180);
    this._enable(true);
  }

  override getAttributes(attributes: string[]) { attributes.push("zombieTint"); }

  override getCustomCode(stage: string) {
    if (stage !== "vertex") return null;
    return {
      CUSTOM_VERTEX_DEFINITIONS: "#ifdef INSTANCES\nattribute vec4 zombieTint;\n#endif",
      CUSTOM_VERTEX_UPDATE_POSITION: "#if defined(INSTANCES) && defined(VERTEXCOLOR)\ncolorUpdated.rgb *= zombieTint.rgb;\n#endif",
    };
  }
}

export function zombieFactory(scene: Scene, cast: CastShadow, riderTrack?: RiderTrack) {
  const surface = characterMaterial(scene);
  new ZombieTint(surface);
  function template(name: string, draw: (mesh: Outfit) => void) {
    const geometry = new Outfit();
    draw(geometry);
    const mesh = geometry.build(name,scene,surface);
    mesh.registerInstancedBuffer("zombieTint", 4);
    mesh.instancedBuffers.zombieTint = new Color4(1,1,1,1);
    mesh.isVisible = false;
    return mesh;
  }

  const coats = [
    { style:"quilted", coat:"#9b6b32", lapel:"#675639", hair:"#665e52", face:broadFace,
      width:1.55, height:1.15, stride:1.14, lift:.82, lean:.10 },
    { style:"overcoat", coat:"#766074", lapel:"#a49894", hair:"#948371", face:narrowFace,
      width:.92, height:1.01, stride:.79, lift:.68, lean:.26 },
    { style:"workVest", coat:"#ba8139", lapel:"#8a6441", hair:"#62574d", face:undeadFace,
      width:1.50, height:1.12, stride:1.12, lift:.86, lean:.12 },
    { style:"hood", coat:"#347c79", lapel:"#7aa79b", hair:"#4e504b", face:narrowFace,
      width:.80, height:.94, stride:.90, lift:1.18, lean:.40 },
  ];
  function makeOutfit(build: typeof coats[number], detail: "stripes" | "scarf" | "pack" | "belt" | "satchel" | "shearling" | Uniform, headStyle: number) {
    const {style,coat,lapel,hair,face} = build;
    const padded = style === "quilted" || style === "workVest";
    const uniform = typeof detail === "object" ? detail : undefined;
    const jacket = template("weathered work jacket", uniform?.jacket ?? (mesh => {
      const cut: Section[] = [
        [-.142,.173,.102,-.017],[-.115,.196,.12,-.012],[-.04,.185,.127,-.007],
        [.057,.151,.117],[.154,.148,.115,-.004],[.241,.166,.133,-.012],
        [.333,.192,.141,-.024],[.409,.212,.133,-.032],[.464,.198,.113,-.035],
        [.49,.118,.089,-.018],[.503,.076,.065,.003],
      ];
      if (style === "overcoat") {
        cut.unshift([-.44,.22,.151,-.025],[-.32,.206,.143,-.019]);
      }
      if (style === "quilted" || style === "hood") {
        mesh.panel(0,cut,null,style === "hood" ? coat : "#e4c08d",quiltedFront,
          {start:-Math.PI/2,span:Math.PI,sides:24,planarUV:true,frayedHem:.038});
        mesh.panel(0,cut,null,coat,cloth,{start:Math.PI/2,span:Math.PI,sides:24,wrinkles:.056,frayedHem:.038});
      } else {
        mesh.panel(0,cut,null,coat,cloth,{sides:32,wrinkles:.064,frayedHem:.054});
      }
      if (detail === "pack" || detail === "satchel") {
        const backpack = detail === "pack";
        const cx = backpack ? 0 : .157, cz = backpack ? -.16 : .04;
        const cy = backpack ? .22 : -.04, w = backpack ? .138 : .084;
        const leather = backpack ? "#475752" : "#b1865e";
        mesh.panel(cx,[[cy-.135,w*.72,.054,cz],[cy-.109,w,.088,cz-.017],
          [cy+.086,w,.092,cz-.017],[cy+.126,w*.79,.058,cz]],null,leather,cloth,{boxiness:.57});
        for (const side of backpack ? [-1,1] : [1]) {
          mesh.panel(0,[[.005,.020,.012,.124,backpack ? side*.13 : .15],
            [.20,.022,.014,.134,backpack ? side*.105 : .023],
            [.36,.024,.016,.119,backpack ? side*.108 : -.065],
            [.47,.022,.057,.046,backpack ? side*.115 : -.115]],null,leather,cloth,{boxiness:.5});
        }
      } else if (detail === "stripes" || detail === "belt") {
        const y = detail === "belt" ? .04 : .27;
        const radius = detail === "belt" ? .177 : .183;
        mesh.panel(0,[[y,radius,.14,-.014],[y+.044,radius+.009,.148,-.016]],
          null,detail === "belt" ? "#56483d" : "#e4d7a2",cloth,{sides:26});
      } else {
        const fur = detail === "shearling";
        const scarfColor = fur ? "#dfcdb0" : "#c18566";
        mesh.panel(0,[[.403,.187,.134],[.448,.192,.14],[.486,.143,.122],[.512,.086,.088]],
          null,scarfColor,fur ? fleece : cloth,{wrinkles:.09});
        if (!fur) mesh.panel(-.09,[[.125,.035,.012,.138],[.263,.043,.018,.137],
          [.427,.041,.023,.118]],null,scarfColor,cloth,{boxiness:.68,frayedHem:.024});
      }
      if (padded && detail === "shearling") {
        mesh.panel(0,[[-.155,.187,.117,-.015],[-.127,.202,.126,-.012],[-.095,.198,.126,-.012]],
          null,"#dfcdb0",fleece,{frayedHem:.02});
      }
      if (padded) {
        // Thick shoulder yoke wraps across the back as well as over both arms.
        mesh.panel(0,[[.345,.203,.146,-.025],[.375,.235,.154,-.03],[.438,.254,.156,-.032],
          [.471,.229,.14,-.029],[.494,.154,.107,-.017]],null,"#685a46",cloth,{wrinkles:.048});
      }
      if (style === "workVest") {
        for (const [y,rx,rz] of [[.135,.158,.121],[.34,.198,.144]]) {
          mesh.panel(0,[[y,rx,rz,-.019],[y+.028,rx+.005,rz+.004,-.02]],null,"#baa988",cloth,{sides:24});
        }
      } else if (style === "overcoat") {
        mesh.panel(0,[[.423,.15,.111,-.02],[.46,.136,.112],[.495,.108,.099,.009]],
          null,"#8c6866",cloth,{wrinkles:.1});
        mesh.panel(-.07,[[.168,.034,.01,.129],[.32,.047,.015,.115],[.45,.055,.018,.10]],
          null,"#92716e",cloth,{boxiness:.4});
      }
      for (const side of [-1,1]) {
        mesh.panel(0,[[.20,.008,.008,.111,side*.008],[.286,.021,.011,.115,side*.029],
          [.365,.042,.016,.105,side*.059],[.438,.031,.023,.082,side*.069],
          [.485,.018,.036,.038,side*.074]],null,lapel,cloth,{sides:10,boxiness:.45});
      }
      mesh.panel(-.097,[[.257,.052,.009,.103],[.269,.056,.013,.105],[.291,.055,.011,.107]],
        null,lapel,cloth,{boxiness:.4});
      mesh.panel(-.132,[[-.2,.012,.007,.029],[-.158,.032,.015,.038],[-.097,.05,.024,.041]],
        null,coat,cloth,{wrinkles:.08});
      mesh.panel(0,[[.452,.064,.06,.025],[.505,.071,.061,.041],[.555,.066,.059,.055]],
        null,"#928979",plain);
    }));
    const head = template("hollow-cheeked face", mesh => {
      const skull: Section[] = [
        [-.108,.048,.062,.032],[-.087,.077,.081,.027],[-.042,.093,.092,.019],
        [.003,.096,.1,.016],[.036,.11,.105,.009],[.074,.108,.107,.002],
        [.108,.111,.11,-.004],[.149,.107,.104,-.011],[.17,.096,.094,-.014],
      ];
      const complexion = ["#f1efe6","#c8c0ab","#d8cebb"][headStyle];
      mesh.panel(0,skull,null,complexion,face,{start:-Math.PI/2,span:Math.PI,sides:32,face:true,wrinkles:.006});
      mesh.panel(0,skull,null,hair,fleece,{start:Math.PI/2,span:Math.PI,sides:18});
      mesh.panel(0,[[.141,.106,.106,-.009],[.16,.104,.102,-.012],
        [.187,.079,.084,-.014],[.204,.037,.041,-.015],[.208,.005,.006,-.015]],null,hair,fleece);
      if (uniform) {
        uniform.headwear(mesh);
      } else if (style === "hood") {
        const hood: Section[] = [[-.094,.113,.092,-.005],[-.03,.143,.124,-.023],[.074,.146,.14,-.02],
          [.158,.137,.134,-.026],[.202,.105,.115,-.027],[.232,.057,.074,-.021],[.24,.006,.013,-.012]];
        mesh.panel(0,hood,null,coat,cloth,{start:.85,span:2*Math.PI-1.7,sides:28,wrinkles:.06});
      } else if (padded) {
        mesh.panel(0,[[.104,.126,.133,.003],[.114,.159,.168,.006],[.13,.154,.163,.006],
          [.148,.131,.138,-.003],[.206,.119,.124,-.007],[.246,.077,.089,-.012],
          [.257,.027,.037,-.012]],null,"#d1a34f",plain,{sides:24,wrinkles:.016});
      } else if (style === "overcoat") {
        if (headStyle === 1) {
          mesh.panel(0,[[.085,.129,.135],[.115,.137,.144],[.167,.126,.132,-.01],
            [.215,.091,.102,-.019],[.24,.037,.046,-.032]],null,"#5b635b",fleece,{wrinkles:.12});
        } else if (headStyle === 2) {
          mesh.panel(0,[[.066,.113,.113],[.092,.117,.118],[.119,.114,.117,-.004]],null,"#d1c6b4",cloth);
        } else {
          mesh.panel(0,[[-.16,.101,.091,-.019],[-.09,.12,.105,-.023],[.017,.125,.116,-.018],
            [.122,.116,.113,-.012],[.173,.088,.089,-.014]],null,hair,fleece,
            {start:.98,span:2*Math.PI-1.96,sides:22,wrinkles:.07,frayedHem:.04});
        }
      }
      if (!uniform && padded && headStyle === 1) {
        mesh.panel(0,[[.126,.15,.157],[.157,.135,.143,-.003]],null,"#474e4c",plain);
        mesh.panel(0,[[.132,.038,.016,.146],[.157,.041,.022,.15],[.178,.031,.015,.145]],
          null,"#ebdebb",plain,{boxiness:.46});
      } else if (!uniform && padded && headStyle === 2) {
        for (const side of [-1,1]) mesh.panel(side*.12, [[-.031,.025,.049],[.013,.038,.062],
          [.069,.036,.058],[.124,.016,.042]],null,"#624f40",fleece);
      } else if (!uniform && style === "hood" && headStyle === 1) {
        mesh.panel(0,[[.108,.14,.14,-.012],[.134,.148,.144,-.015]],null,"#424749",cloth);
        for (const side of [-1,1]) mesh.panel(side*.048,[[.09,.034,.015,.124],[.11,.042,.022,.13],
          [.136,.039,.017,.127]],null,"#a3b8b2",plain,{boxiness:.49});
      } else if (!uniform && style === "hood" && headStyle === 2) {
        mesh.panel(0,[[-.089,.108,.119,.012],[-.054,.118,.123,.014],[-.014,.104,.113,.019]],
          null,"#aaa492",cloth,{wrinkles:.10});
      }
      for (const side of [-1,1]) {
        mesh.panel(side*.105,[[-.026,.009,.01,-.01],[-.003,.016,.022,-.005],
          [.029,.017,.024,-.008],[.044,.008,.013,-.009]],null,"#998f7d",plain);
      }
    });
    const sleeve = template("worn sleeve", mesh => {
      mesh.panel(0,[[-.297,.055,.052,.005],[-.264,.062,.062],[-.24,.058,.06],
        [-.204,.067,.067],[-.142,.073,.075,-.006],[-.07,.08,.079],
        [-.012,.084,.085],[.032,.062,.06],[.055,.019,.023]],null,uniform?.sleeveColor ?? (style === "workVest" ? "#788184" : coat),cloth,{sides:20,wrinkles:.07,frayedHem:.035});
      uniform?.sleeve(mesh);
      if (detail === "stripes") {
        mesh.panel(0,[[-.175,.076,.079,-.004],[-.141,.078,.081,-.005]],null,"#decca4",cloth);
      }
    });
    return {jacket,head,sleeve,build};
  }

  const [quilted, overcoat, vest, hood] = coats;
  const outfits = {
    runner: [makeOutfit(hood,"stripes",0), makeOutfit({...hood,coat:"#578987",face:undeadFace},"pack",1),
      makeOutfit({...hood,coat:"#518477",face:broadFace},"scarf",2)],
    walker: [makeOutfit(overcoat,"satchel",0), makeOutfit({...overcoat,coat:"#737b61",face:broadFace},"belt",1),
      makeOutfit({...overcoat,coat:"#617183",face:undeadFace},"shearling",2)],
    brute: [makeOutfit(quilted,"pack",0), makeOutfit(vest,"stripes",1),
      makeOutfit({...vest,coat:"#8f764d",face:narrowFace},"shearling",2)],
  };

  function forearm(closed: boolean) {
    return template(closed ? "forearm and loose fist" : "forearm and reaching hand", mesh => {
      mesh.panel(0,[[-.253,.034,.029,.012],[-.214,.034,.032,.006],[-.154,.046,.039],
        [-.083,.054,.047],[-.02,.049,.048],[.018,.04,.039]],null,"#9d9685",plain,{sides:14});
      mesh.panel(0,[[-.333,.031,.018,.025],[-.31,.045,.02,.018],[-.269,.043,.023,.011],
        [-.241,.033,.025,.009]],null,"#aaa18c",plain,{boxiness:.78});
      for (let finger=0;finger<4;finger++) {
        const x = (finger-1.5)*.019;
        const tip = -.393 + Math.abs(finger-1)*.008;
        const curl: Section[] = closed
          ? [[tip+.061,.006,.008,.059],[tip+.041,.009,.012,.066],
            [tip+.026,.011,.014,.046],[-.35,.011,.013,.024],[-.319,.01,.012,.02]]
          : [[tip+.012,.006,.007,.062], [tip+.016,.008,.009,.054],
            [-.347,.01,.01,.032],[-.318,.009,.012,.02]];
        mesh.panel(x,curl,null,"#ada48e",plain,{sides:8});
      }
      mesh.panel(0,[[-.326,.008,.009,.055,-.036],[-.302,.012,.013,.041,-.047],
        [-.276,.014,.017,.017,-.036]],null,"#a39987",plain,{sides:9});
    });
  }
  const fist = forearm(true);
  const reachHand = forearm(false);
  function makeTrousers(pants: string, drawPads?: (mesh: Outfit) => void) {
    const thigh = template("creased trouser thigh", mesh => {
      mesh.panel(0,[[-.399,.061,.065,.01],[-.365,.068,.075,.014],[-.295,.079,.086],
        [-.213,.085,.092,-.008],[-.119,.095,.105,-.011],[-.044,.097,.106],
        [.025,.085,.089]],null,pants,cloth,{sides:16,wrinkles:.06});
    });
    const shin = template("trouser cuff", mesh => {
      mesh.panel(0,[[-.288,.057,.056,-.015],[-.265,.07,.07,-.016],[-.232,.059,.06,-.013],
        [-.17,.071,.077,-.012],[-.108,.074,.081,-.009],[-.044,.06,.067],[.023,.064,.067,.008]],
        null,pants,cloth,{sides:16,wrinkles:.076});
      drawPads?.(mesh);
    });
    return { thigh, shin };
  }
  const ordinaryTrousers = makeTrousers("#696a61");
  function makeKit(uniform: Uniform, build: typeof coats[number], headStyle: number) {
    return {
      hockeyStick: uniform.hockeyStick,
      look: makeOutfit(build, uniform, headStyle),
      trousers: makeTrousers(uniform.trousers, uniform.shin),
      boot: uniform.boot && template("costume shoe", uniform.boot),
      forearm: uniform.forearm && template("padded glove and sleeve", uniform.forearm),
    };
  }
  const musicianKits = new Map<BandMember["role"], ReturnType<typeof makeKit>>();
  function bandKit(role:BandMember["role"]) {
    let kit=musicianKits.get(role);
    if (!kit) {
      const member=bandMembers.find(m=>m.role===role)!;
      kit=makeKit(musicianUniform(member),hood,0);
      musicianKits.set(role,kit);
    }
    return kit;
  }
  let sports: ReturnType<typeof riderGear> | undefined;
  const kits = {
    skater: makeKit(uniforms.skater,hood,1),
    skier: makeKit(uniforms.skier,hood,0), cyclist: makeKit(uniforms.cyclist,hood,1),
    clown: makeKit(uniforms.clown, overcoat, 0), bearMascot: makeKit(uniforms.bearMascot, quilted, 2),
    chef: makeKit(uniforms.chef, hood, 0), soldier: makeKit(uniforms.soldier, hood, 0),
    police: makeKit(uniforms.police, overcoat, 1), doctor: makeKit(uniforms.doctor, overcoat, 1),
    firefighter: makeKit(uniforms.firefighter, quilted, 2), hockeyPlayer: makeKit(uniforms.hockeyPlayer, quilted, 2),
  };
  const boot = template("worn boot", mesh => {
    mesh.panel(0,[[-0.082,.065,.134,.042],[-0.068,.074,.143,.044],[-0.050,.074,.14,.044]],
      null,"#353436",plain,{boxiness:.64});
    mesh.panel(0,[[-0.052,.073,.138,.042],[-0.027,.074,.132,.042],[-0.008,.07,.121,.038],
      [0.018,.065,.085,.012],[0.066,.061,.061,-.012],[0.111,.062,.058,-.014]],
      null,"#514840",plain,{sides:16,boxiness:.73});
  });

  const knifeTemplate = template("chef's kitchen knife", mesh => {
    mesh.panel(0,[[-.081,.018,.021],[-.069,.023,.024],[.063,.021,.023]],
      null,"#553526",plain,{boxiness:.65});
    mesh.panel(0,[[.061,.012,.042],[.083,.009,.057,.009],[.24,.008,.047,.015],
      [.32,.006,.029,.026],[.39,.003,.003,.044]],null,"#dbe6e8",plain,{boxiness:.8});
  });
  const stickTemplate = template("taped hockey stick", drawStick);

  return (zombie: Zombie, crowdSeed: number) => {
    const variant = Math.abs(zombie.id);
    const choices = outfits[zombie.kind];
    const individual = zombieVariation(zombie.id, crowdSeed);
    const profession = zombie.ride ?? zombieProfession(zombie.kind, individual);
    const kit = zombie.musician ? bandKit(zombie.musician) : profession && kits[profession];
    const look = kit?.look ?? choices[individual.jacket];
    const headMesh = kit?.look.head ?? choices[individual.head].head;
    const { thigh, shin } = kit?.trousers ?? ordinaryTrousers;
    const { build } = look;
    const running = zombie.kind === "runner";
    const heavy = zombie.kind === "brute";
    const root = new TransformNode("zombie",scene);
    const heightScale = build.height * individual.height;
    const widthScale = build.width * individual.width;
    root.scaling.setAll(heightScale);
    // Keep knee and ankle articulations in a uniformly scaled space. Widening a
    // rotated femur's parent also changes its length as the leg swings sideways.
    const buildWidth = widthScale / heightScale;
    const upperBody = new TransformNode("zombie upper body",scene);
    upperBody.parent = root;
    upperBody.scaling.x = buildWidth;
    const tint = new Color4(1,1,1,1);
    let targeted = false;
    function attach(part: Mesh, parent: TransformNode, x: number, y: number, z: number) {
      const instance = part.createInstance(part.name);
      instance.instancedBuffers.zombieTint = tint;
      instance.parent = parent;
      instance.position.set(x,y,z);
      cast(instance);
      return instance;
    }
    const torso = attach(look.jacket,upperBody,0,.864,0);
    const head = attach(headMesh,torso,0,.603,.054);
    const limbs = ([-1,1] as const).map(side => {
      const hip = attach(thigh,root,side*.097*buildWidth,.836,0);
      const knee = attach(shin,hip,0,-.394,0);
      const ankle = attach(kit?.boot ?? boot,knee,0,-.356,0);
      for (const joint of [hip,knee,ankle]) joint.rotationQuaternion = Quaternion.Identity();
      const reaching = zombie.kind === "walker" && side === individual.side;
      const shoulder = attach(look.sleeve,torso,side*(heavy ? .211 : .193),.421,-.005);
      const elbow = attach(kit?.forearm ?? (reaching ? reachHand : fist),shoulder,0,-.28,0);
      // Twist around the hanging forearm's own axis, then flex the elbow.
      // This keeps the knuckles on the outside as the arm swings.
      const palmTurn = Quaternion.RotationAxis(Vector3.UpReadOnly, -side*(reaching ? 2.85 : 1.42));
      elbow.rotationQuaternion = Quaternion.Identity();
      if (side > 0) elbow.scaling.x = -1;
      return {side,hip,knee,ankle,shoulder,elbow,reaching,palmTurn, shoulderAge: Infinity, shoulderAngle: 0, plantedAt: Vector3.Zero(), target:Vector3.Zero(), sole:Quaternion.Identity()};
    });
    const chef = kit === kits.chef;
    if (chef) {
      const hand = limbs[individual.side < 0 ? 0 : 1].elbow;
      const knife = attach(knifeTemplate,hand,0,-.339,.042);
      knife.rotation.z = Math.PI / 2;
    }
    const stick = kit?.hockeyStick ? attach(stickTemplate,torso,0,0,0) : undefined;
    const rider = zombie.ride && riderPose(zombie.ride,sports ??= riderGear(scene,cast),root,torso,head,limbs,individual.phase,riderTrack);
    const poseStick = stick && hockeyStickPose(stick,limbs);
    const drag = zombie.kind === "walker" ? Number(individual.side > 0) : undefined;
    const gait = createGait(undefined,{
      legLength:.75*heightScale,
      halfWidth:(heavy ? .136 : .097)*widthScale*individual.stanceWidth,
      strideScale:build.stride*heightScale*(running ? .85 + .15*individual.stride : individual.stride),
      liftScale:running ? .80 + .16 * (individual.lift - 1) : build.lift*individual.lift, stepOffset:individual.stepOffset*(running ? .35 : 1),
      phase:individual.phase, dragFoot:drag, walkStance:heavy ? .65 : undefined, runStance:.34,
    });
    const solveLeg = legSolver(.394,.356);
    const pose = { x:zombie.x, z:zombie.z };
    const upright = Quaternion.Identity();
    const idleTempo = .92 + .42 * Math.sin(variant * 2.4);
    let idleBlend = Number(zombie.restingGroup !== undefined && !zombie.soundTarget);
    let pelvisHeight = .829;
    let takeoffHeight = pelvisHeight;
    let lastTime: number | undefined;
    let fallStart: number | undefined;
    let landed = false;
    let body: ReturnType<typeof createRagdoll> | undefined;
    const travel = Vector3.Zero();
    const bend = Vector3.Zero(), bendSpeed = Vector3.Zero();
    const impactGain = heavy ? .78 : running ? 1.06 : 1;
    const headHits: { time: number; angle: number; horizontal: number }[] = [];
    const surfaces: { mesh: typeof torso; zone: HitZone }[] = [
      { mesh: torso, zone: {part:"body"} }, { mesh: head, zone: {part:"head"} },
    ];
    for (const limb of limbs) {
      for (const mesh of [limb.hip,limb.knee,limb.ankle]) surfaces.push({mesh, zone:{part:"leg",side:limb.side}});
      for (const mesh of [limb.shoulder,limb.elbow]) surfaces.push({mesh, zone:{part:"shoulder",side:limb.side}});
    }
    const contactRay = new Ray(Vector3.Zero(), Vector3.Zero(), 2.5);
    const chestCenter = new Vector3(0,.35,0), chestWorld = Vector3.Zero();
    const boundsMin = Vector3.Zero(), boundsMax = Vector3.Zero();
    return {
      chestContact(heading: number) {
        if (body) return;
        Vector3.TransformCoordinatesToRef(chestCenter,torso.computeWorldMatrix(true),chestWorld);
        contactRay.direction.set(Math.sin(heading),0,Math.cos(heading));
        contactRay.direction.scaleToRef(-1.6,contactRay.origin);
        contactRay.origin.addInPlace(chestWorld);
        contactRay.origin.x -= .055*Math.cos(heading);
        contactRay.origin.z += .055*Math.sin(heading);
        return contactRay.intersectsMesh(torso).pickedPoint ?? chestWorld;
      },
      get barHeight() { return 2.1 * heightScale; },
      get position() { return root.position; },
      pick(ray: Ray) {
        if (body) return;
        const {x,y,z} = root.position;
        boundsMin.set(x-1.25,y-.25,z-1.25);
        boundsMax.set(x+1.25,y+2.5,z+1.25);
        if (!ray.intersectsBoxMinMax(boundsMin, boundsMax)) return;
        let closest: { point: Vector3; distance: number; zombie: Zombie; zone: HitZone } | undefined;
        for (const surface of surfaces) {
          const info = ray.intersectsMesh(surface.mesh);
          if (!info.pickedPoint || info.distance > ray.length || info.distance >= (closest?.distance ?? Infinity)) continue;
          let zone = surface.zone;
          if (surface.mesh === torso) {
            const local = Vector3.TransformCoordinates(info.pickedPoint, torso.getWorldMatrix().clone().invert());
            if (local.y > .31 && local.y < .50 && Math.abs(local.x) > .14) {
              zone = { part: "shoulder", side: local.x < 0 ? -1 : 1 };
            }
          }
          closest = { point:info.pickedPoint, distance:info.distance, zombie, zone };
        }
        return closest;
      },
      react(zone: HitZone, hitTime: number) {
        const angle = zombie.hitAngle ?? zombie.facing;
        if (zone.part === "head") {
          headHits.push({time: hitTime, angle, horizontal: Math.cos(zombie.hitElevation ?? 0)});
          return;
        }
        const local = angle - root.rotation.y;
        const impulse = impactGain * (zone.part === "body" ? 15 : zone.part === "shoulder" ? 7 : 2);
        const twist = zone.part === "shoulder" ? -zone.side * Math.cos(local) * 10 : -.65 * impulse * (zombie.hitOffset ?? 0);
        bendSpeed.addInPlaceFromFloats(impulse * Math.cos(local), twist, -impulse * Math.sin(local));
        if (!("side" in zone)) return;
        const limb = limbs[zone.side < 0 ? 0 : 1];
        if (zone.part === "shoulder") {
          limb.shoulderAge = 0;
          limb.shoulderAngle = angle;
        } else {
          limb.plantedAt.copyFrom(limb.ankle.getAbsolutePosition());
        }
      },
      setTargeted(active: boolean) {
        targeted = active;
      },
      fall(time: number) {
        if (zombie.droppedStick) stick?.setEnabled(false);
        this.setTargeted(false);
        if (body) return;
        if (lastTime === undefined) this.update(time, () => {});
        fallStart = time;
        const angle = zombie.hitAngle ?? zombie.facing;
        const elevation = zombie.hitElevation ?? 0;
        const impact = new Vector3(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation));
        const side = (zombie.hitOffset ?? 0) * Math.cos(angle - zombie.facing);
        stick?.setParent(limbs[1].elbow, true);
        rider?.fall();
        body = createRagdoll(root, torso, head, limbs, travel, impact, side, heightAt, zombie.hitZone);
        rider?.afterFall();
      },
      get falling() { return body !== undefined; },
      update(time: number, onLand: (x: number,z: number,angle: number) => void, alpha = 1, attackAhead = 0, shoveLag = 0) {
        // Fallen zombies leave the simulation, so finish the same hit flash on the render clock.
        const remaining = fallStart === undefined ? zombie.flash : zombie.flash - (time - fallStart);
        const pulse = Math.max(0, Math.min(1, (remaining - .07) / .15));
        tint.set((targeted ? 1.48 : 1) + 1.65 * pulse,
          (targeted ? 1.30 : 1) + .28 * pulse, (targeted ? 1.12 : 1) - .22 * pulse, 1);
        if (body && fallStart !== undefined) {
          const age = time - fallStart;
          rider?.settle(Math.max(0,time-(lastTime ?? time)));
          lastTime = time;
          body.update(age);
          const angle = Math.atan2(body.neck.x - body.pelvis.x, body.neck.z - body.pelvis.z);
          if (body.landed && !landed) {
            landed = true;
            onLand((body.pelvis.x + body.neck.x) / 2, (body.pelvis.z + body.neck.z) / 2, angle);
          }
          return !(body.landed && age >= 2 && (body.sleeping || age >= 6));
        }
        const dt = lastTime === undefined ? 0 : Math.min(.15,Math.max(0,time-lastTime));
        lastTime = time;
        // A critically damped return lets successive hits load the stance without a rebound.
        const stiffness = 15.5, decay = Math.exp(-stiffness * dt);
        for (const axis of ["x", "y", "z"] as const) {
          const velocity = bendSpeed[axis];
          const response = velocity + stiffness * bend[axis];
          bend[axis] = decay * (bend[axis] + response * dt);
          bendSpeed[axis] = decay * (velocity - stiffness * response * dt);
        }
        const previous = zombie.previous ?? zombie;
        const x = previous.x + (zombie.x - previous.x) * alpha;
        const z = previous.z + (zombie.z - previous.z) * alpha;
        const heading = previous.facing + (zombie.facing - previous.facing) * alpha;
        let neckPitch = 0, neckRoll = 0, chestPitch = 0, chestRoll = 0;
        for (let i = headHits.length - 1; i >= 0; i--) {
          const hit = headHits[i], age = Math.max(0, time - hit.time);
          if (age > .85) { headHits.splice(i, 1); continue; }
          const local = hit.angle - heading;
          const forward = Math.cos(local) * hit.horizontal, sideways = -Math.sin(local) * hit.horizontal;
          const snap = 43 * impactGain * age * Math.exp(-22 * age);
          const followAge = Math.max(0, age - headFollowDelay);
          const follow = 7 * impactGain * followAge * Math.exp(-13 * followAge);
          neckPitch += forward * snap;
          neckRoll += sideways * snap;
          chestPitch += forward * follow;
          chestRoll += sideways * follow;
        }
        const pitch = .61 * Math.tanh((bend.x + chestPitch) / .61);
        const roll = .61 * Math.tanh((bend.z + chestRoll) / .61);
        const yaw = .44 * Math.tanh(bend.y / .44);
        const stumble = zombie.stumble;
        const recovery = (stumble?.remaining ?? 0) / stumbleDuration;
        const buckle = Math.min(1, (1 - recovery) * 10) * recovery;
        const {windup, strike} = strikePose(zombie.attack, attackAhead);
        const strikingSide = individual.side;
        const shiftZ = .16 * pitch - .045 * windup + (heavy ? .18 : .14) * strike;
        const ground = heightAt(x,z);
        const distance = Math.hypot(x - pose.x, z - pose.z);
        const grade = distance > .0001 ? (ground - heightAt(pose.x,pose.z)) / distance : 0;
        if (dt > 0) travel.set((x - pose.x) / dt, 0, (z - pose.z) / dt);
        pose.x = x;
        pose.z = z;
        const push = zombie.push;
        const shoveAge = push ? Math.max(0,shoveDuration-push.remaining-shoveLag) : 0;
        const jolt = ramp(shoveAge,shoveContactAt,retreatSteps.firstLift) * (1-ramp(shoveAge,.35,.59));
        const rebound = ramp(shoveAge,retreatSteps.firstPlant,.60) * (1-ramp(shoveAge,.62,retreatSteps.secondPlant));
        const pushAngle = push && (push.x || push.z) ? Math.atan2(push.x,push.z)-heading : Math.PI;
        const pitchBack = Math.cos(pushAngle)*((heavy ? .38 : .47)*jolt-.10*rebound);
        const rollBack = -Math.sin(pushAngle)*(.39*jolt-.08*rebound);
        if (rider) {
          root.position.set(x,ground,z);
          root.rotation.y = heading;
          const dx = .54*heightScale*Math.sin(heading), dz = .54*heightScale*Math.cos(heading);
          root.rotation.x = -Math.atan2(heightAt(x+dx,z+dz)-heightAt(x-dx,z-dz),1.08*heightScale);
          rider.update(distance,dt,pitch+pitchBack,roll+rollBack,neckPitch,neckRoll,strike);
          return true;
        }
        const resting = zombie.restingGroup !== undefined && !zombie.soundTarget;
        const feet = push ? gait.retreat(pose,heading,shoveAge,push,individual.side)
          : gait.update(pose,heading,dt,running && !resting,false,grade);
        const phase = gait.phase*Math.PI*2;
        const sway = Math.sin(phase)*gait.movement;
        const support = heavy || push ? gait.supportSide : 0;
        idleBlend += (Number(resting) - idleBlend) * (1 - Math.exp(-7 * dt));
        const idlePhase = time * idleTempo + variant * 2.39;
        const rock = idleBlend * Math.sin(idlePhase);
        const glance = idleBlend * Math.sin(.68 * idlePhase + variant);
        const shiftX = .045 * rock - .16 * roll + .090 * support - (stumble?.side ?? 0) * buckle * .085;
        const leanSide = drag === undefined ? .2 : drag === 0 ? -1 : 1;
        root.position.set(pose.x,ground,pose.z);
        root.rotation.y = heading;
        const sin = Math.sin(heading), cos = Math.cos(heading);
        let preferredSupport = Infinity;
        let landingHeight = .829;
        let plantedLimit = Infinity;
        const loading = (running ? .036 : .012 + individual.dip * .5) * gait.movement;
        for (const [i,limb] of limbs.entries()) {
          const foot = feet[i];
          const catchStep = stumble?.side === limb.side ? buckle : 0;
          const fx = foot.x + (limb.plantedAt.x - foot.x) * catchStep;
          const fz = foot.z + (limb.plantedAt.z - foot.z) * catchStep;
          const forwardX = Math.sin(foot.heading), forwardZ = Math.cos(foot.heading);
          const heel = .095 * heightScale, toe = .187 * heightScale;
          const heelY = heightAt(fx - heel*forwardX, fz - heel*forwardZ);
          const toeY = heightAt(fx + toe*forwardX, fz + toe*forwardZ);
          const pitch = foot.pitch - Math.atan2(toeY - heelY, toe + heel);
          const pivot = foot.pitch > 0 ? toe : -heel;
          const rollForward = pivot * (1 - Math.cos(foot.pitch)) + .082 * heightScale * Math.sin(foot.pitch);
          const dx = fx + forwardX*rollForward - pose.x, dz = fz + forwardZ*rollForward - pose.z;
          const soleY = Math.max(heelY - heel*Math.sin(pitch), toeY + toe*Math.sin(pitch));
          limb.target.set((dx*cos-dz*sin)/heightScale,
            (soleY-ground+foot.lift*(1-catchStep))/heightScale + .082*Math.cos(pitch),
            (dx*sin+dz*cos)/heightScale);
          Quaternion.RotationYawPitchRollToRef(foot.heading-heading,pitch,0,limb.sole);
          limb.hip.position.x = (limb.side * .097 + shiftX) * buildWidth;
          limb.hip.position.z = shiftZ;
          const span = (limb.target.x-limb.hip.position.x)**2 + (limb.target.z-shiftZ)**2;
          const ceiling = limb.target.y + Math.sqrt(Math.max(0, (.75 * legExtension) ** 2 - span));
          if (foot.swing > .5) landingHeight = ceiling - foot.lift / heightScale - .009;
          if (push) plantedLimit = Math.min(plantedLimit, ceiling);
          if (foot.planted || catchStep > 0) {
            plantedLimit = Math.min(plantedLimit, ceiling);
            const length = .75 * supportReach(foot.stanceProgress, loading);
            preferredSupport = Math.min(preferredSupport, limb.target.y + Math.sqrt(Math.max(0, length ** 2 - span)));
          }
        }
        const supported = Number.isFinite(plantedLimit);
        const recoilDrop = .025*jolt + .047*rebound + .105 * buckle + .17 * Math.hypot(pitch,roll);
        const hipY = supported
          ? walkingPelvisHeight(pelvisHeight, preferredSupport - recoilDrop, plantedLimit, dt, gait.runBlend)
          : gait.airborneHeight(takeoffHeight, landingHeight - recoilDrop, .75);
        if (supported) takeoffHeight = hipY;
        pelvisHeight = hipY;
        torso.position.y = hipY+.028;
        torso.position.x = shiftX;
        torso.position.z = shiftZ;
        const sprint = running ? gait.runBlend * gait.movement : 0;
        const drive = Math.cos(phase);
        const sprintLean = sprint * (.29 + .035 * Math.cos(2 * phase));
        torso.rotation.set(build.lean + individual.lean + .021 * drive * gait.movement + sprintLean,
          .073 * sway - .17 * drive * sprint,
          leanSide * (drag !== undefined ? .11 : .02) + (heavy ? -.095 * support : .034 * individual.sway * sway));
        torso.rotation.addInPlaceFromFloats(pitch + .035 * rock,yaw + .085 * glance,roll - .055 * rock);
        head.rotation.set(-(build.lean+individual.lean)*.73 - .65 * sprintLean +.026*Math.sin(time*1.7+variant),-.08*sway + .30 * glance,leanSide*.079 + .05*support);
        torso.rotation.x += pitchBack;
        torso.rotation.z += rollBack + strikingSide*(.12*jolt-.10*rebound);
        head.rotation.x -= .36*pitchBack;
        torso.rotation.x += -.19 * windup + (heavy ? .43 : .33) * strike;
        torso.rotation.y += strikingSide * (.36 * windup - .32 * strike);
        head.rotation.x += .10 * windup - .16 * strike;
        head.rotation.x += .72 * Math.tanh(neckPitch / .72);
        head.rotation.z += .72 * Math.tanh(neckRoll / .72);
        head.rotation.x -= .10 * Math.tanh(bendSpeed.x / 7);
        head.rotation.z -= .10 * Math.tanh(bendSpeed.z / 7);
        for (const limb of limbs) {
          const {side,hip,knee,ankle,shoulder,elbow} = limb;
          hip.position.y = hipY;
          const foot = feet[side < 0 ? 0 : 1];
          solveLeg(hip.position,limb.target,limb.sole,upright,hip,knee,ankle,
            running ? foot.heading - heading : 0,foot.swing,gait.runBlend);
          const beat = side * drive * gait.movement * individual.armSwing;
          let upperPitch: number, elbowPitch: number;
          if (running) {
            // Drive the opposite elbow behind the ribs as the forward knee rises.
            upperPitch = -.23 - .14 * sprint - (.88 + .37 * sprint) * beat;
            elbowPitch = -.94 - .39 * sprint - (.25 + .22 * sprint) * beat;
          } else if (limb.reaching) {
            upperPitch = -1.60 - .09 * beat;
            elbowPitch = -.17 - .055 * beat;
          } else {
            upperPitch = (heavy ? -.19 : -.23) - (heavy ? .24 : .18) * beat;
            elbowPitch = heavy ? -.16 : -.21;
          }
          shoulder.rotation.set(upperPitch + side * .11 * rock - .12*Math.tanh(bendSpeed.x/7), -side*(limb.reaching ? .12 : .035),
            side*((heavy ? .13 : .055) + .16 * sprint) - .10*Math.tanh(bendSpeed.z/7));
          if (push && !stick) {
            shoulder.rotation.z += side*(.55*jolt + .23*rebound);
            shoulder.rotation.x -= .27*jolt;
          }
          if (!stick && (windup || strike)) {
            const lead = side === strikingSide;
            // Blend from the actual gait, so a moving attacker keeps its opposite arm in stride.
            if (lead || heavy) {
              const lift = chef ? -2.32 : heavy ? -2.72 : running ? -.68 : -1.02;
              const reach = heavy ? -1.44 : -1.72;
              shoulder.rotation.x += (lift - upperPitch) * windup + (reach - upperPitch) * strike;
              shoulder.rotation.y += side * (.28 * windup - .22 * strike);
              shoulder.rotation.z += side * (.39 * windup - .10 * strike);
              elbowPitch += (-1.24 - elbowPitch) * windup + (-.09 - elbowPitch) * strike;
            } else {
              shoulder.rotation.x += -.30 * windup + .42 * strike;
            }
          }
          limb.shoulderAge += dt;
          if (limb.shoulderAge < .5) {
            const u = limb.shoulderAge * 19;
            const kick = u * Math.exp(1-u) * impactGain;
            const local = limb.shoulderAngle - heading;
            shoulder.position.z = -.005 + .09 * Math.cos(local) * kick;
            shoulder.rotation.x -= .38 * Math.cos(local) * kick;
            shoulder.rotation.y -= side * .52 * Math.cos(local) * kick;
            shoulder.rotation.z += .40 * Math.sin(local) * kick;
          } else {
            shoulder.position.z = -.005;
          }
          Quaternion.RotationYawPitchRollToRef(0, elbowPitch - Math.abs(pitch)*.29, 0, elbow.rotationQuaternion!);
          elbow.rotationQuaternion!.multiplyInPlace(limb.palmTurn);
        }
        poseStick?.(windup, strike, sway);
        return true;
      },
      freezeBody() {
        for (const mesh of root.getChildMeshes()) mesh.freezeWorldMatrix();
        return root;
      },
      dispose() { root.dispose(); },
    };
  };
}

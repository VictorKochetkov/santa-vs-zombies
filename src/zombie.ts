import { zombieWardrobe } from "./zombie-wardrobe";
import { riderGear } from "./rider-gear";
import { riderPose, type RiderTrack } from "./rider-pose";
import { createWeaponModel } from "./rifle";
import { drawStick } from "./stick-model";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { createRagdoll } from "./ragdoll";
import "@babylonjs/core/Meshes/instancedMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { builder, courier, groundskeeper, uniforms, type Uniform } from "./zombie-uniforms";
import { groundskeeperStyle, zombieGun, zombieProfession, zombieVariation } from "./zombie-variation";
import { riseDuration, rushWarning } from "./zombie-hunt";
import { landingTime } from "./zombie-balance";
import { strikePose } from "./zombie-attack";
import { carryShovelPose, hockeyStickPose } from "./hockey-stick";
import { createGait, walkingPelvisHeight } from "./gait";
import { legExtension, legSolver, supportReach } from "./leg-solver";
import { characterMaterial, broadFace, narrowFace, cloth, fleece, Outfit, plain, undeadFace, type Section } from "./character-surface";
import { ramp, retreatSteps, shoveContactAt, shoveDuration } from "./shove";
import { headFollowDelay, stumbleDuration, type HitZone, type Zombie } from "./defense";
import { Ray } from "@babylonjs/core/Culling/ray";
import type { SweepFoot } from "./snow-bank";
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
      // Alpha in the instance buffer stores settled powder, not opacity.
      CUSTOM_VERTEX_UPDATE_POSITION: `
        #if defined(INSTANCES) && defined(VERTEXCOLOR)
          colorUpdated.rgb *= zombieTint.rgb;
          #ifdef NORMAL
            float powder = zombieTint.a * smoothstep(.36,.94,normalUpdated.y);
            colorUpdated.rgb = mix(colorUpdated.rgb,vec3(.83,.9,.98),powder);
          #endif
        #endif
      `,
    };
  }
}

export function zombieFactory(scene: Scene, cast: CastShadow, riderTrack?: RiderTrack, sweep?: SweepFoot) {
  const surface = characterMaterial(scene);
  new ZombieTint(surface);
  function template(name: string, draw: (mesh: Outfit) => void) {
    const geometry = new Outfit();
    draw(geometry);
    const mesh = geometry.build(name,scene,surface);
    mesh.registerInstancedBuffer("zombieTint", 4);
    mesh.instancedBuffers.zombieTint = new Color4(1,1,1,0);
    mesh.isVisible = false;
    return mesh;
  }

  const coats = [
    { hair:"#665e52", face:broadFace, width:1.55, height:1.15, stride:1.14, lift:.82, lean:.10 },
    { hair:"#948371", face:narrowFace, width:.92, height:1.01, stride:.79, lift:.68, lean:.26 },
    { hair:"#62574d", face:undeadFace, width:1.50, height:1.12, stride:1.12, lift:.86, lean:.12 },
    { hair:"#4e504b", face:narrowFace, width:.80, height:.94, stride:.90, lift:1.18, lean:.40 },
  ];
  function makeOutfit(build: typeof coats[number], uniform: Uniform, headStyle: number) {
    const {hair,face} = build;
    const jacket = template("zombie jacket", uniform.jacket);
    const head = template("hollow-cheeked face", mesh => {
      const skull: Section[] = [
        [-.108,.048,.062,.032],[-.087,.077,.081,.027],[-.042,.085,.088,.019],
        [.003,.096,.1,.016],[.036,.11,.105,.009],[.074,.108,.107,.002],[.09,.107,.106,-.001],
        [.108,.111,.11,-.004],[.149,.107,.104,-.011],[.17,.096,.094,-.014],
      ];
      const complexion = Color3.FromHexString(["#c5d6c4","#acbcae","#cfbfbc"][headStyle]);
      const bruise = Color3.FromHexString("#584252");
      const driedBlood = Color3.FromHexString("#712524");
      const skin = new Color3();
      mesh.panel(0,skull,null,(v,a)=>{
        const socket = Math.exp(-(((Math.abs(a)-.43)/.32)**2 + ((v-.70)/.09)**2));
        const smear = Math.exp(-(((a-.23)/.46)**2 + ((v-.16)/.21)**2));
        Color3.LerpToRef(complexion,bruise,socket*.82,skin);
        Color3.LerpToRef(skin,driedBlood,smear,skin);
        return skin;
      },face,{start:-Math.PI/2,span:Math.PI,sides:32,face:true,wrinkles:.006});
      mesh.panel(0,skull,null,hair,fleece,{start:Math.PI/2,span:Math.PI,sides:18});
      mesh.panel(0,[[.141,.106,.106,-.009],[.16,.104,.102,-.012],
        [.187,.079,.084,-.014],[.204,.037,.041,-.015],[.208,.005,.006,-.015]],null,hair,fleece);
      uniform.headwear(mesh);
      for (const side of [-1,1]) {
        mesh.panel(side*.105,[[-.026,.009,.01,-.01],[-.003,.016,.022,-.005],
          [.029,.017,.024,-.008],[.044,.008,.013,-.009]],null,"#998f7d",plain);
      }
    });
    const sleeve = template("worn sleeve", mesh => {
      mesh.panel(0,[[-.297,.055,.052,.005],[-.264,.062,.062],[-.24,.058,.06],
        [-.204,.067,.067],[-.142,.073,.075,-.006],[-.07,.08,.079],
        [-.012,.084,.085],[.032,.062,.06],[.055,.019,.023]],null,uniform.sleeveColor,cloth,{sides:20,wrinkles:.07,frayedHem:.035});
      uniform.sleeve(mesh);
    });
    const shovel = uniform.shovel && template("snow shovel",uniform.shovel);
    return {jacket,head,sleeve,build,shovel};
  }

  const scarf = template("knitted scarf",mesh=>{
    // The wrap sits above the coat collar. Its short end follows the chest.
    mesh.panel(0,[[.446,.149,.117,.01],[.465,.171,.141,.008],[.503,.15,.136,.014],
      [.538,.121,.114,.022]],null,"#fffaf2",fleece,{sides:22,wrinkles:.064});
    mesh.panel(0,[[.217,.042,.016,.151,.103],[.286,.046,.019,.15,.093],
      [.4,.049,.022,.139,.082],[.48,.044,.028,.112,.064]],
      null,"#ede6dc",cloth,{sides:12,boxiness:.5,frayedHem:.027});
    mesh.panel(.098,[[.252,.047,.022,.151],[.265,.047,.022,.151]],null,"#958e81",plain,{sides:12});
  });
  const bandage = template("frayed sleeve wrap",mesh=>{
    mesh.panel(0,[[-.244,.07,.068],[-.216,.073,.074],[-.174,.079,.08,-.003]],
      null,"#d2c6ac",cloth,{sides:14,frayedHem:.019});
    mesh.panel(0,[[-.224,.077,.078],[-.203,.079,.079]],null,"#92564a",cloth,{sides:14});
  });

  const jawTemplate = template("slack jaw",mesh=>{
    mesh.panel(0,[[-.078,.016,.013,.048],[-.064,.042,.024,.052],[-.036,.05,.028,.052],
      [-.014,.043,.022,.05]],null,"#863c37",plain,{sides:14});
    mesh.panel(0,[[-.045,.037,.016,.069],[-.014,.041,.014,.067],[0,.03,.009,.063]],
      null,"#321d25",plain,{sides:12});
    for(const x of [-.023,-.011,.004,.016,.027]) {
      mesh.panel(x,[[-.044,.005,.004,.083],[-.032+Math.abs(x)*.16,.004,.003,.082]],
        null,"#d2bd98",plain,{sides:6});
    }
  });

  const [quilted, overcoat, vest, hood] = coats;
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
  function makeKit(uniform: Uniform, build: typeof coats[number], headStyle: number, legWidth = 1) {
    const trousers = makeTrousers(uniform.trousers, uniform.shin);
    if (legWidth !== 1) {
      // Widen the meshes without scaling the animated joint chain.
      const scale = Matrix.Scaling(legWidth, 1, 1 + (legWidth - 1) * .45);
      trousers.thigh.bakeTransformIntoVertices(scale);
      trousers.shin.bakeTransformIntoVertices(scale);
    }
    return {
      hockeyStick: uniform.hockeyStick,
      look: makeOutfit(build, uniform, headStyle),
      trousers, legWidth,
      boot: uniform.boot && template("costume shoe", uniform.boot),
      forearm: uniform.forearm && template("padded glove and sleeve", uniform.forearm),
    };
  }
  const civilians = {
    runner: [
      makeOutfit(hood,courier(0),0),
      makeOutfit({...hood,face:undeadFace},courier(1),1),
      makeOutfit({...hood,face:broadFace},courier(2),2),
    ],
    walker: [
      makeOutfit(overcoat,groundskeeper(0),0),
      makeOutfit({...overcoat,face:broadFace},groundskeeper(1),1),
      makeOutfit({...overcoat,face:undeadFace},groundskeeper(2),2),
    ],
    brute: [
      makeOutfit(quilted,builder(0),0),
      makeOutfit(vest,builder(1),1),
      makeOutfit({...vest,face:narrowFace},builder(2),2),
    ],
  };
  const civilianTrousers = {
    runner: makeTrousers(courier(0).trousers),
    walker: makeTrousers(groundskeeper(0).trousers),
    brute: makeTrousers(builder(0).trousers),
  };
  let sports: ReturnType<typeof riderGear> | undefined;
  const kits = {
    skater: makeKit(uniforms.skater,hood,1),
    skier: makeKit(uniforms.skier,hood,0), cyclist: makeKit(uniforms.cyclist,hood,1),
    welder: makeKit(uniforms.welder, {...overcoat, height: quilted.height, width: quilted.width}, 1),
    swat: makeKit(uniforms.swat, quilted, 2, 1.38),
    clown: makeKit(uniforms.clown, overcoat, 0), bearMascot: makeKit(uniforms.bearMascot, quilted, 2, 1.5),
    chef: makeKit(uniforms.chef, hood, 0), soldier: makeKit(uniforms.soldier, hood, 0),
    police: makeKit(uniforms.police, overcoat, 1),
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
  const gunParts = new Map<"ak" | "pistol",{meshes:Mesh[];tip:Vector3}>();
  function mountGun(weapon: "ak" | "pistol", hand: TransformNode) {
    let parts = gunParts.get(weapon);
    if (!parts) {
      const {root,tip} = createWeaponModel(scene,null,()=>{},weapon);
      parts = {tip,meshes:root.getChildMeshes().filter((mesh): mesh is Mesh => "createInstance" in mesh)};
      root.setEnabled(false);
      gunParts.set(weapon,parts);
    }
    const mount = new TransformNode("zombie gun grip",scene);
    mount.parent = hand;
    mount.position.set(0,-.335,.055);
    mount.rotation.x = 1.53;
    for (const part of parts.meshes) {
      const instance = part.createInstance(part.name);
      instance.parent = mount;
      instance.isPickable = false;
      cast(instance);
    }
    return {mount,tip:parts.tip};
  }
  const stickTemplate = template("taped hockey stick", drawStick);

  return (zombie: Zombie, crowdSeed: number) => {
    const variant = Math.abs(zombie.id);
    const choices = civilians[zombie.kind];
    const individual = zombieVariation(zombie.id, crowdSeed);
    const profession = zombie.ride ?? zombieProfession(zombie.kind, individual, zombie.spawnWave);
    const kit = profession ? kits[profession] : undefined;
    const look = kit?.look ?? choices[individual.jacket];
    const headMesh = kit?.look.head ?? choices[individual.head].head;
    const { thigh, shin } = kit?.trousers ?? civilianTrousers[zombie.kind];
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
    const legWidth = kit?.legWidth ?? 1;
    const stanceScale = 1 + (legWidth - 1) * .45;
    const hipOffset = .097 * stanceScale;
    const upperBody = new TransformNode("zombie upper body",scene);
    upperBody.parent = root;
    upperBody.scaling.x = buildWidth;
    const wardrobe = zombieWardrobe(zombie.id,crowdSeed,kit === kits.chef || kit === kits.bearMascot);
    const tint = new Color4(1,1,1,0);
    const dyes: { base: readonly number[]; color: Color4 }[] = [];
    function dye(base: readonly number[], snow = 0) {
      const color = new Color4(base[0],base[1],base[2],snow);
      dyes.push({base,color});
      return color;
    }
    const coatTint = dye(wardrobe.jacket,wardrobe.snow);
    const trouserTint = kit === kits.bearMascot ? coatTint : dye(wardrobe.trousers);
    let targeted = false;
    function attach(part: Mesh, parent: TransformNode, x: number, y: number, z: number, color = tint) {
      const instance = part.createInstance(part.name);
      instance.instancedBuffers.zombieTint = color;
      instance.parent = parent;
      instance.position.set(x,y,z);
      cast(instance);
      return instance;
    }
    const torso = attach(look.jacket,upperBody,0,.864,0,coatTint);
    const headTint = kit === kits.bearMascot ? coatTint : dye(wardrobe.headwear,wardrobe.snow);
    const head = attach(headMesh,torso,0,.603,.054,headTint);
    if (wardrobe.scarf && !kit) {
      const wrap = attach(scarf,torso,0,0,0,dye(wardrobe.scarf));
      wrap.scaling.x = wardrobe.side;
    }
    const jaw = zombie.biter ? attach(jawTemplate,head,0,-.028,.057) : undefined;
    const jawTint = new Color4(1,1,1,0);
    if (jaw) jaw.instancedBuffers.zombieTint=jawTint;
    const shovel = look.shovel && !zombie.biter && groundskeeperStyle(zombie.id,crowdSeed) === "shovel"
      ? attach(look.shovel,torso,0,0,0) : undefined;
    const limbs = ([-1,1] as const).map(side => {
      const hip = attach(thigh,root,side*hipOffset*buildWidth,.836,0,trouserTint);
      const knee = attach(shin,hip,0,-.394,0,trouserTint);
      const ankle = attach(kit?.boot ?? boot,knee,0,-.356,0);
      ankle.scaling.x = 1 + (legWidth - 1) * .7;
      for (const joint of [hip,knee,ankle]) joint.rotationQuaternion = Quaternion.Identity();
      const reaching = zombie.biter || (!shovel && kit !== kits.police && zombie.kind === "walker" && side === individual.side);
      const shoulder = attach(look.sleeve,torso,side*(heavy ? .211 : .193),.421,-.005,coatTint);
      if (wardrobe.bandage && side === wardrobe.side && kit !== kits.bearMascot)
        attach(bandage,shoulder,0,0,0).rotation.z = side*.065;
      const elbow = attach(kit?.forearm ?? (reaching ? reachHand : fist),shoulder,0,-.28,0);
      // Twist around the hanging forearm's own axis, then flex the elbow.
      // This keeps the knuckles on the outside as the arm swings.
      const palmTurn = Quaternion.RotationAxis(Vector3.UpReadOnly, -side*(reaching ? 2.85 : 1.42));
      elbow.rotationQuaternion = Quaternion.Identity();
      if (side > 0) elbow.scaling.x = -1;
      return {side,hip,knee,ankle,shoulder,elbow,reaching,palmTurn, shoulderAge: Infinity, shoulderAngle: 0, plantedAt: Vector3.Zero(), target:Vector3.Zero(), sole:Quaternion.Identity()};
    });
    const gun = zombieGun(profession || undefined,zombie.id,crowdSeed);
    const swingSide = gun ? -individual.side : individual.side;
    const firearm = gun ? mountGun(gun,limbs[individual.side < 0 ? 0 : 1].elbow) : undefined;
    let firedAt = -Infinity;
    const chef = kit === kits.chef;
    if (chef) {
      const hand = limbs[individual.side < 0 ? 0 : 1].elbow;
      const knife = attach(knifeTemplate,hand,0,-.339,.042);
      knife.rotation.z = Math.PI / 2;
    }
    const stick = kit?.hockeyStick ? attach(stickTemplate,torso,0,0,0) : undefined;
    const rider = zombie.ride && riderPose(zombie.ride,sports ??= riderGear(scene,cast),root,torso,head,limbs,individual.phase,riderTrack);
    const heldTool = stick ?? shovel;
    const poseStick = stick && hockeyStickPose(stick,limbs);
    const poseShovel = shovel && carryShovelPose(shovel,limbs);
    const drag = zombie.kind === "walker" ? Number(individual.side > 0) : undefined;
    const gait = createGait(undefined,{
      legLength:.75*heightScale,
      halfWidth:(heavy ? .136 : .097)*widthScale*individual.stanceWidth*stanceScale,
      strideScale:build.stride*heightScale*(running ? .85 + .15*individual.stride : individual.stride),
      liftScale:running ? .26 + .09 * (individual.lift - 1) : build.lift*individual.lift, stepOffset:individual.stepOffset*(running ? .35 : 1),
      phase:individual.phase, dragFoot:drag, walkStance:heavy ? .65 : undefined, runStance:.27,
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
    let hitSnow = false;
    const restingBoot = Quaternion.Identity();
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
      fire(time:number) { if (!body && firearm) firedAt = time; },
      muzzle() {
        if (firearm) return Vector3.TransformCoordinates(firearm.tip,firearm.mount.computeWorldMatrix(true));
      },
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
      get barHeight() {
        const up = zombie.reel?.downUntil ? 1-ramp(zombie.reel.age,0,landingTime)
          : zombie.rising===undefined ? 1 : ramp(zombie.rising,0,riseDuration);
        return (.51+1.59*up)*heightScale;
      },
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
        const impulse = impactGain * (zone.part === "body" ? 21 : zone.part === "shoulder" ? 10 : 3.5);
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
      fall(time: number, finalHit = zombie) {
        this.setTargeted(false);
        if (body) return;
        if (lastTime === undefined) this.update(time, () => {});
        fallStart = time;
        const angle = finalHit.hitAngle ?? zombie.facing;
        const elevation = finalHit.hitElevation ?? 0;
        const impact = new Vector3(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation));
        const side = (finalHit.hitOffset ?? 0) * Math.cos(angle - zombie.facing);
        heldTool?.setParent(limbs[1].elbow, true);
        rider?.fall();
        body = createRagdoll(root, torso, head, limbs, travel, impact, side, heightAt, finalHit.hitZone);
        rider?.afterFall();
      },
      get falling() { return body !== undefined; },
      update(time: number, onLand: (x: number,z: number,angle: number) => void, alpha = 1, attackAhead = 0, shoveLag = 0) {
        const shotAge = time-firedAt;
        const recoil = Math.max(0,1-shotAge/.15);
        if (firearm) {
          firearm.mount.rotation.x = 1.53 - .11*recoil;
        }
        // Fallen zombies leave the simulation, so finish the same hit flash on the render clock.
        const remaining = fallStart === undefined ? zombie.flash : zombie.flash - (time - fallStart);
        const pulse = Math.max(0, Math.min(1, (remaining - .07) / .15));
        tint.set((targeted ? 1.48 : 1) + 1.65 * pulse,
          (targeted ? 1.30 : 1) + .28 * pulse, (targeted ? 1.12 : 1) - .22 * pulse, 0);
        for (const {color,base} of dyes)
          color.set(base[0]*tint.r,base[1]*tint.g,base[2]*tint.b,color.a);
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
        const resting = zombie.searching || (zombie.restingGroup !== undefined && !zombie.soundTarget);
        const fallAge = zombie.reel?.downUntil ? zombie.reel.age+attackAhead : undefined;
        const rise = fallAge!==undefined ? 0 : zombie.rising===undefined ? 1
          : Math.min(1,(zombie.rising+(zombie.rising ? attackAhead : 0))/riseDuration);
        const sit = ramp(rise,.08,.58);
        const stand = fallAge===undefined ? ramp(rise,.42,1) : 1-ramp(fallAge,.065,landingTime);
        if (fallAge===undefined) hitSnow = false;
        else if (!hitSnow && fallAge>=landingTime) {
          hitSnow = true;
          onLand(x-.29*Math.sin(heading),z-.29*Math.cos(heading),heading+Math.PI);
        }
        const warning = zombie.rush===undefined ? 0 : ramp(zombie.rush,0,.19)*(1-ramp(zombie.rush,rushWarning-.07,rushWarning+.1));
        const charging = zombie.rush!==undefined && zombie.rush>=rushWarning;
        const feet = push ? gait.retreat(pose,heading,shoveAge,push,individual.side)
          : gait.update(pose,heading,dt,(running || charging) && !resting && !zombie.reel,rise<1,grade);
        const sprint = gait.runBlend * gait.movement;
        const phase = gait.phase*Math.PI*2;
        const sway = Math.sin(phase)*gait.movement;
        const support = heavy || push ? gait.supportSide : 0;
        idleBlend += (Number(resting) - idleBlend) * (1 - Math.exp(-7 * dt));
        const idlePhase = time * idleTempo + variant * 2.39;
        const rock = stand * idleBlend * Math.sin(idlePhase);
        const glance = stand * idleBlend * Math.sin(.68 * idlePhase + variant);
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
          if (rise===1) sweep?.(foot,fx,fz,foot.lift*(1-catchStep),foot.heading);
          const forwardX = Math.sin(foot.heading), forwardZ = Math.cos(foot.heading);
          const heel = .095 * heightScale, toe = .187 * heightScale;
          const heelY = heightAt(fx - heel*forwardX, fz - heel*forwardZ);
          const toeY = heightAt(fx + toe*forwardX, fz + toe*forwardZ);
          const bootRoll = foot.pitch * (1 - .50*sprint);
          const pitch = bootRoll - Math.atan2(toeY - heelY, toe + heel);
          const pivot = bootRoll > 0 ? toe : -heel;
          const rollForward = pivot * (1 - Math.cos(bootRoll)) + .082 * heightScale * Math.sin(bootRoll);
          const dx = fx + forwardX*rollForward - pose.x, dz = fz + forwardZ*rollForward - pose.z;
          const soleY = Math.max(heelY - heel*Math.sin(pitch), toeY + toe*Math.sin(pitch));
          limb.target.set((dx*cos-dz*sin)/heightScale,
            (soleY-ground+foot.lift*(1-catchStep))/heightScale + .082*Math.cos(pitch),
            (dx*sin+dz*cos)/heightScale);
          Quaternion.RotationYawPitchRollToRef(foot.heading-heading,pitch,0,limb.sole);
          limb.hip.position.x = (limb.side * hipOffset + shiftX) * buildWidth;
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
        // Keep a soft support knee as the heel rises, so toe-off does not lift the whole torso.
        const cruisingHip = .80;
        // A shove can begin mid-stride with both boots airborne. Their reach still
        // limits the hips, but neither boot provides a standing height yet.
        if (push && !Number.isFinite(preferredSupport)) preferredSupport = pelvisHeight;
        if (supported) preferredSupport -= sprint*Math.max(0, preferredSupport-cruisingHip);
        landingHeight -= sprint*Math.max(0, landingHeight-cruisingHip);
        const recoilDrop = .025*jolt + .047*rebound + .105 * buckle + .17 * Math.hypot(pitch,roll);
        const walkingY = supported
          ? walkingPelvisHeight(pelvisHeight, preferredSupport - recoilDrop, plantedLimit, dt, gait.runBlend)
          : gait.airborneHeight(takeoffHeight, landingHeight - recoilDrop, .75*(1-.80*sprint));
        if (supported) takeoffHeight = walkingY;
        pelvisHeight = walkingY;
        const hipY = .145 + (walkingY-.145)*stand + .046*sit*(1-stand) - .083*warning;
        torso.position.y = hipY+.028;
        torso.position.x = shiftX;
        torso.position.z = shiftZ;
        const drive = Math.cos(phase);
        const sprintLean = sprint * (.29 + .012 * Math.cos(2 * phase));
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
        const twitch = Math.max(0,Math.cos(idlePhase*1.91))**12 * Math.sin(idlePhase*16);
        if (!heldTool && !gun) {
          torso.rotation.x += .07 + .17*warning + .035*twitch;
          head.rotation.y += .17*twitch + (zombie.searching ? .48*Math.sin(time*2.7) : 0);
          head.rotation.z += individual.side*(.12+.11*warning) + .043*Math.sin(idlePhase*2);
        }
        if (jaw) {
          const bite = zombie.attack ? ramp(strike,.75,1) : 0;
          jaw.rotation.x = .16+stand*.075*Math.sin(idlePhase*4)+.52*warning+.42*windup+.31*sprint-.26*bite;
          if (zombie.bloodied) jawTint.set(1.45,.38,.31,0);
          torso.rotation.x += .24*strike;
          torso.rotation.y *= 1-.72*strike;
          head.rotation.x += .31*strike-.27*windup;
        }
        if (rise<1) {
          // Lift the head first, fold the legs beneath the pelvis, then push up.
          // During a fall the torso leads the pelvis, then the head catches up.
          const back = fallAge===undefined ? 1-stand : ramp(fallAge,0,landingTime);
          torso.rotation.x = (-1.56+2.17*sit)*back+(1-back)*torso.rotation.x;
          torso.rotation.y *= stand;
          torso.rotation.z *= stand;
          head.rotation.x = .33*ramp(rise,0,.17)*(1-sit)+stand*head.rotation.x;
          head.rotation.y = individual.side*.52*(1-sit)+stand*head.rotation.y;
          head.rotation.z *= stand;
          if (fallAge!==undefined) head.rotation.x += .27*Math.sin(Math.PI*stand);
        }
        for (const limb of limbs) {
          const {side,hip,knee,ankle,shoulder,elbow} = limb;
          hip.position.y = hipY;
          const foot = feet[side < 0 ? 0 : 1];
          if (rise<1) {
            const fold = ramp(rise,side>0 ? .21 : .32,.72);
            const slide = fallAge===undefined ? 1-stand : ramp(fallAge,.035,landingTime);
            limb.target.x += (side*.16-limb.target.x)*slide;
            limb.target.z += ((.684+.033*side)*(1-fold)+.302*fold-limb.target.z)*slide;
            limb.target.y += (.095-limb.target.y)*slide;
            Quaternion.RotationYawPitchRollToRef(.36*side*(1-fold),-1.23*(1-fold),0,restingBoot);
            Quaternion.SlerpToRef(limb.sole,restingBoot,slide,limb.sole);
          }
          solveLeg(hip.position,limb.target,limb.sole,upright,hip,knee,ankle,
            running ? (foot.heading - heading)*stand : 0,foot.swing,gait.runBlend*(1-.55*sprint)*stand);
          const beat = side * drive * gait.movement * individual.armSwing;
          let upperPitch: number, elbowPitch: number;
          if (running && side === swingSide) {
            upperPitch = -.23 - .12*sprint - (.38 + .13*sprint)*beat;
            elbowPitch = -.94 - .18*sprint - .16*beat;
          } else if (running) {
            // Let this arm hang under the shoulder even as the chest leans into the run.
            upperPitch = -build.lean - individual.lean - sprintLean - .08*beat;
            elbowPitch = -.18 - .045*beat;
          } else if (limb.reaching) {
            upperPitch = -1.60 - .09 * beat;
            elbowPitch = -.17 - .055 * beat;
          } else {
            upperPitch = (heavy ? -.19 : -.23) - (heavy ? .24 : .18) * beat;
            elbowPitch = heavy ? -.16 : -.21;
          }
          const armedHand = gun && side === individual.side;
          if (armedHand) {
            const aim = Math.max(recoil, Math.min(1,(zombie.gunAim ?? 0)/.56));
            upperPitch = -.48 - .60*aim - .12*beat*(1-aim);
            elbowPitch = -.30 - .16*aim - .14*recoil;
          }
          shoulder.rotation.set(upperPitch + side * .11 * rock - .12*Math.tanh(bendSpeed.x/7), -side*(limb.reaching ? .12 : .035),
            side*((heavy ? .13 : .055) + (armedHand ? .16 : .08) * sprint) - .10*Math.tanh(bendSpeed.z/7));
          if (push && !heldTool) {
            shoulder.rotation.z += side*(.55*jolt + .23*rebound);
            shoulder.rotation.x -= .27*jolt;
          }
          if (zombie.biter) {
            const lead = side===strikingSide;
            const reach = .37*warning + .67*windup + strike;
            shoulder.rotation.x = -.87-(lead ? .46 : -.17)-.32*beat-.32*sprint;
            shoulder.rotation.x += (-2.24-shoulder.rotation.x)*reach;
            shoulder.rotation.y = side*(.25*windup-.31*strike);
            shoulder.rotation.z = side*(.17+.4*windup+.09*twitch);
            elbowPitch = -.34-.22*beat-.48*windup+.12*strike;
          } else if (!heldTool && (windup || strike)) {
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
          if (rise<1) {
            const brace = fallAge===undefined ? 0 : Math.sin(Math.PI*stand);
            shoulder.rotation.x = (.15-.76*sit)*(1-stand)+shoulder.rotation.x*stand-.3*brace;
            shoulder.rotation.y *= stand;
            shoulder.rotation.z = side*((side===strikingSide ? .56 : .25)*(1-stand)+.55*brace)+shoulder.rotation.z*stand;
            elbowPitch = -.14*(1-stand)+elbowPitch*stand;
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
          if (!armedHand) elbow.rotationQuaternion!.multiplyInPlace(limb.palmTurn);
        }
        poseStick?.(windup, strike, sway);
        poseShovel?.(sway);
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

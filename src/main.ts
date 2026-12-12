import { campaignTotal } from "./waves";
import { Career } from "./career";
import { createCareerView } from "./career-view";
import { tr } from "./locale.ts";
import { handRecoverAt } from "./shove";
import { activateParkObject, isActive, nearbyParkObject, type ParkAction } from "./park-actions";
import { createParkEffects, engineIdle, honk } from "./park-effects";
import { Coop } from "./coop";
import { CreatePickingRay, Ray } from "@babylonjs/core/Culling/ray";
import { createBloodSpray } from "./blood-spray";
import { createBloodTracks } from "./blood-tracks";
import "./style.css";
import { Engine } from "@babylonjs/core/Engines/engine";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Scene } from "@babylonjs/core/scene";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TreeDamage } from "./tree-damage";
import { paneDistance } from "./lamp-glass";
import { fixtureKey, FixtureDamage } from "./snowman-damage";
import { createTracers } from "./tracers";
import { createShotLight } from "./shot-light";
import { createWinterLight } from "./winter-light";
import { createPlayer } from "./actors";
import { createFootprints } from "./footprints";
import { createShotAudio } from "./shot-audio";
import { createWaveMusic } from "./wave-music";
import { createReloadAudio } from "./reload-audio";
import { createZombieVoices } from "./zombie-voices";
import { createSnowFootsteps } from "./footsteps";
import { cameraFrame, cameraView } from "./camera-settings";
import { prepareParkModels } from "./park-models";
import parkUrl from "./assets/winter-park.glb?url";
import { prepareFleet } from "./car-fleet";
import fleetUrl from "./assets/winter-fleet.glb?url";
import { createWinterScenery } from "./scenery";
import { createSnowDust } from "./snow-dust";
import { bankSize } from "./snow-bank";
import { createGrenadeEffects } from "./grenade-effects";
import { createFragments } from "./impact-fragments";
import { createDrifts } from "./snow-drifts";
import { createSnow } from "./snow";
import { chunksNear, distanceSquared, SpatialIndex, WinterWorld, type Point, type Tree } from "./world";
import { santaStart, blocksPassage, fixtureSearchRadius, heightAt, parkFixtures, woodedCell, parkTree, type ParkedCar, type ParkFixture } from "./park-layout";
import { fieldWeapons, weapons, type WeaponId } from "./weapons";
import { createWeaponModel } from "./rifle";
import { Defense, pursuitRadius, type Shot, type TraceShot, type Zombie } from "./defense";
import { zombieFactory } from "./zombie";
import { controls } from "./controls";
import { createAmmoModel, createDroppedMedkit } from "./arena";
import type { YandexGames } from "./yandex-games";

function el<T extends HTMLElement = HTMLElement>(id: string) { return document.getElementById(id) as T; }
const main = document.querySelector("main")!;
const action = el<HTMLButtonElement>("action");
const canvas = el<HTMLCanvasElement>("island");
const multiplayerEnabled = false;
const recordKey = "santa-vs-zombie.best-kills.v1";
function readRecord() {
  try { return Number(localStorage.getItem(recordKey)) || 0; } catch { return 0; }
}
function clock(seconds: number) {
  return Math.floor(seconds/60) + tr(" мин ", " min ") + Math.floor(seconds%60) + tr(" с", " s");
}

export async function start(platform?: YandexGames) {
  const engine = new Engine(canvas,true,{stencil:true, adaptToDeviceRatio:true});
  const scene = new Scene(engine);
  scene.skipPointerMovePicking = scene.skipPointerDownPicking = scene.skipPointerUpPicking = true;
  scene.clearColor = new Color4(.137,.204,.314,1);
  const light = createWinterLight(scene);
  const world = new WinterWorld(parkTree,woodedCell);
  const treeDamage=new TreeDamage();
  const snowmen = new FixtureDamage();
  let fixtures = new SpatialIndex<ParkFixture>(3);
  let trees = new SpatialIndex<Tree>(3);
  const walkable = (p: Point) => trees.nearby(p, .6).every(tree =>
    treeDamage.fallen.has(tree.id) || (p.x-tree.x)**2 + (p.z-tree.z)**2 > (.21+tree.size*.18)**2) && fixtures.nearby(p,fixtureSearchRadius).every(f=>snowmen.cleared(f) || !blocksPassage(p,f));
  function outsideView(p: Point) {
    const dx = p.x - target.x, dz = p.z - target.z;
    const across = dx * view.right.x + dz * view.right.z;
    if (Math.abs(across) > camera.orthoRight! + 1.4) return true;
    const depth = dx * view.forward.x + dz * view.forward.z;
    const vertical = (heightAt(p.x, p.z) - target.y) * offsetHorizontal + depth * offsetVertical;
    return vertical > camera.orthoTop! + 1 || vertical + 2.1 * offsetHorizontal < -camera.orthoTop! - 1;
  }
  let game = new Defense(walkable, Math.random, outsideView, snowmen);
  let lastStart: Point | undefined;
  const coop = new Coop();
  const career = new Career();
  const showCareer = createCareerView(career);
  window.addEventListener("pagehide", () => career.save());
  document.addEventListener("visibilitychange", () => { if (document.hidden) career.save(); });
  const coopButton = el<HTMLButtonElement>("coop-start");
  const remotePlayers = new Map<string,ReturnType<typeof createPlayer>>();
  const invite = el<HTMLButtonElement>("invite");
  const roomParam = () => new URL(location.href).searchParams.get("room");
  if(roomParam()) coopButton.textContent = tr("Войти в комнату", "Join room");
  invite.onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); invite.textContent=tr("Ссылка скопирована", "Link copied"); }
    catch { window.prompt(tr("Ссылка для друзей", "Invite link"),location.href); }
  };
  const previousStep = {...game.player};
  const renderedPlayer = {...game.player};
  let paused = false, ready = false, best = readRecord(), time = 0, accumulator = 0;
  function saveImprovedRecord() {
    if (game.kills <= best) return;
    const stored = readRecord();
    best = Math.max(game.kills, stored);
    if (best === stored) return;
    try { localStorage.setItem(recordKey, String(best)); } catch { /* Record remains available for this session. */ }
  }
  let motor: OscillatorNode | undefined;
  function updateMotor(spin: number) {
    if (!audio || audio.state !== "running" || !spin) {
      motor?.stop();
      motor = undefined;
      return;
    }
    if (!motor) {
      motor = audio.createOscillator();
      const gain = audio.createGain();
      gain.gain.value = .025;
      motor.type = "triangle";
      motor.connect(gain).connect(audio.destination);
      const source = motor;
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start();
    }
    motor.frequency.setTargetAtTime(43 + spin*125, audio.currentTime, .03);
  }
  let audio: AudioContext | undefined;
  function syncPlatformAudio() {
    if (!audio || !platform) return;
    const silent = platform.paused || document.hidden || !document.hasFocus();
    void (silent ? audio.suspend() : audio.resume()).catch(()=>{});
  }
  function enableAudio() {
    try {
      audio ??= new AudioContext();
      void reloadAudio.prepare(audio);
      void music.prepare(audio);
      if (platform) syncPlatformAudio();
      else if (audio.state === "suspended") void audio.resume().catch(()=>{});
    } catch { /* Audio may be unavailable in the browser. */ }
  }
  const playShot = createShotAudio();
  const drifts = createDrifts(scene);
  const footprints = createFootprints(scene);
  const voices = createZombieVoices();
  const reloadAudio = createReloadAudio();
  const music = createWaveMusic();
  const stepSound = createSnowFootsteps();
  const impactSnow = createSnowDust(scene);
  const avatar = createPlayer(scene,contact => {
    footprints.stamp(contact,time);
    const depth=drifts.powderAt(contact.x,contact.z);
    if (depth>.035) impactSnow.kick(contact,time,depth);
    stepSound(audio,contact);
  },light.cast,drifts.sweep);
  const view = cameraView(0);
  const offset = new Vector3(view.offset.x,view.offset.y,view.offset.z);
  const offsetHorizontal = Math.hypot(offset.x, offset.z) / offset.length();
  const offsetVertical = offset.y / offset.length();
  const focus = Vector3.Zero(), target = Vector3.Zero();
  const shotLight = createShotLight(scene,light.casters,focus);
  const camera = new FreeCamera("arena camera",offset.clone(),scene);
  scene.activeCamera = camera;
  camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  camera.minZ = .1; camera.maxZ = 200;
  const parkEffects = createParkEffects(scene,snowmen);
  const engines=engineIdle();
  document.addEventListener("visibilitychange",()=>{ if (document.hidden) engines.stop(); });
  window.addEventListener("blur",engines.stop);
  const axis=offset.clone().normalize();
  await Promise.all([
    prepareFleet(scene,fleetUrl,focus,axis,light.cast).catch(error=>
      console.warn("Vehicle GLB unavailable, using procedural cars",error)),
    prepareParkModels(scene,parkUrl,focus,axis).catch(error=>
      console.warn("Park GLB unavailable, using procedural fixtures",error)),
  ]);
  const terrain = createWinterScenery(scene,world,focus,offset.clone().normalize(),treeDamage,()=>time,light.cast,parkEffects);
  let nearbyLamps:ParkFixture[]=[];
  let previousBroken=snowmen.broken, previousBrokenCount=-1;
  function refreshLampLights() {
    previousBroken=snowmen.broken;
    previousBrokenCount=previousBroken.size;
    const working=nearbyLamps.filter(lamp=>!previousBroken.has(fixtureKey(lamp)));
    parkEffects.setLanterns(working);
    for (const [i,source] of light.lamps.entries()) {
      const lamp = working[i]; source.setEnabled(!!lamp);
      if (!lamp) continue;
      source.position.set(lamp.x,heightAt(lamp.x,lamp.z)+3.27,lamp.z);
    }
  }
  let nearbyCars:ParkFixture[]=[];
  let structures:ParkFixture[]=[];
  let treeRevision=-1;
  let terrainX = Infinity, terrainZ = Infinity, previousRadius = 0;
  function streamPark(radius: number) {
    const {x,z} = game.player;
    if (Math.hypot(x-terrainX,z-terrainZ) < 4 && previousRadius === radius && treeRevision===treeDamage.revision) return;
    treeRevision=treeDamage.revision;
    terrain(game.player,radius);
    fixtures = new SpatialIndex<ParkFixture>(3);
    const lamps: ParkFixture[] = [];
    const cars: ParkedCar[] = [];
    structures=[];
    trees = new SpatialIndex<Tree>(3);
    for (const cell of chunksNear(game.player,pursuitRadius+8)) {
      for (const tree of world.get(cell).trees) trees.add(tree);
      for (const fixture of parkFixtures(cell)) {
        fixtures.add(fixture);
        if (fixture.kind === "lamp") lamps.push(fixture);
        if (fixture.kind === "car") cars.push(fixture);
        if (fixture.kind==="kiosk" || fixture.kind==="carousel") structures.push(fixture);
      }
    }
    cars.sort((a,b)=>distanceSquared(a,game.player)-distanceSquared(b,game.player));
    nearbyCars=cars;
    parkEffects.setCars(cars);
    lamps.sort((a,b)=>distanceSquared(a,game.player)-distanceSquared(b,game.player));
    nearbyLamps=lamps;
    refreshLampLights();
    terrainX = x; terrainZ = z; previousRadius = radius;
  }
  const snow = createSnow(scene);
  function pickupHeight(point: Point) {
    return .66 + .11 * Math.sin(time * 2.6 + point.x + point.z);
  }
  function hoverPickup(mesh: ReturnType<typeof createAmmoModel>, point: Point) {
    mesh.position.set(point.x, heightAt(point.x, point.z) + pickupHeight(point), point.z);
    mesh.rotation.y = time * 1.65 + point.x + point.z;
  }
  function dropRenderer<T extends Point>(templateFor: (drop:T) => ReturnType<typeof createAmmoModel>, groundHeight?: number) {
    const meshes = new Map<T, ReturnType<typeof createAmmoModel>>();
    return (drops: ReadonlySet<T>) => {
      for (const [drop, mesh] of meshes) {
        if (drops.has(drop)) continue;
        mesh.dispose();
        meshes.delete(drop);
      }
      for (const drop of drops) {
        let mesh = meshes.get(drop);
        if (!mesh) {
          const template = templateFor(drop);
          mesh = template.clone(template.name);
          mesh.setEnabled(true);
          if (groundHeight !== undefined) {
            mesh.position.set(drop.x, heightAt(drop.x, drop.z) + groundHeight, drop.z);
            mesh.rotation.y = drop.x + drop.z;

          }
          meshes.set(drop, mesh);
        }
        if (groundHeight === undefined) hoverPickup(mesh, drop);
      }
    };
  }
  const ammoModels = {
    pistol:createAmmoModel(scene,"pistol"), ak:createAmmoModel(scene,"ak"),
    minigun:createAmmoModel(scene,"minigun"),
    mp5:createAmmoModel(scene,"mp5"), shotgun:createAmmoModel(scene,"shotgun"),
  };
  const syncMagazines = dropRenderer((drop: Point & {weapon: WeaponId}) => ammoModels[drop.weapon]);
  const medkitTemplate = createDroppedMedkit(scene);
  const syncMedkits = dropRenderer(() => medkitTemplate);
  const weaponModels = fieldWeapons.map(id => {
    const { root } = createWeaponModel(scene, null, light.cast, id);
    root.setEnabled(false);
    root.scaling.setAll(1.45);
    return { id, root };
  });
  const dropLabel = el("weapon-drop");
  const ammoLabels: HTMLSpanElement[] = [];
  function updateAmmoLabels() {
    let count = 0;
    function mark(point: Point & {weapon: WeaponId}, height: number) {
      const spot = projectAim(point, height);
      if (spot.x < -40 || spot.y < -24 || spot.x > canvas.clientWidth+40 || spot.y > canvas.clientHeight+24) return;
      let label = ammoLabels[count++];
      if (!label) {
        label = document.createElement("span");
        label.className = "ammo-pickup";
        label.innerHTML = '<svg viewBox="0 0 56 26" aria-hidden="true"><use/></svg><span></span>';
        dropLabel.after(label);
        ammoLabels.push(label);
      }
      if (label.dataset.weapon !== point.weapon) {
        label.dataset.weapon = point.weapon;
        const {name, capacity} = weapons[point.weapon];
        label.querySelector("use")!.setAttribute("href","#icon-"+point.weapon);
        label.lastElementChild!.textContent = name+" +"+capacity;
      }
      label.style.left = spot.x+"px";
      label.style.top = spot.y+"px";
    }
    if (playing()) {
      if (game.ammoCrate) mark(game.ammoCrate,pickupHeight(game.ammoCrate)+.44);
      for (const drop of game.droppedMagazines) mark(drop,pickupHeight(drop)+.35);
    }
    while (ammoLabels.length > count) ammoLabels.pop()!.remove();
  }

  const grenades=createGrenadeEffects(scene);
  const fragments=createFragments(scene);
  const spray = createBloodSpray(scene);
  const blood = createBloodTracks(scene);
  function landInSnow(x: number,z: number,angle: number) {
    impactSnow.kick({x,z,angle,running:1},time);
  }
  const makeZombie = zombieFactory(scene,light.cast,(x,z,angle,bladeLength) => footprints.stamp({x,z,angle,running:0},time,true,bladeLength),drifts.sweep);
  const models = new Map<number,ReturnType<typeof makeZombie>>();
  const bodies: ReturnType<ReturnType<typeof makeZombie>["freezeBody"]>[] = [];
  function clearZombieModels() {
    drifts.clear();
    grenades.clear();
    fragments.clear();
    spray.clear();
    for (const model of models.values()) model.dispose();
    models.clear();
    for (const body of bodies) body.dispose();
    bodies.length = 0;
  }
  const preview: Zombie[] = [
    {kind:"walker",id:-1,x:-1.9,z:-1.5,health:1,maxHealth:1,speed:.7,facing:2.1,flash:0},
    {kind:"brute",id:-2,x:-2.3,z:1.04,health:1,maxHealth:1,speed:.8,facing:2.5,flash:0},
  ];
  const tracers = createTracers(scene);
  const hitMarker = el("hit-marker");
  let hitPulse: Animation | undefined;
  function confirmShot(shot: Shot) {
    hitPulse?.cancel();
    if (!shot.hit) return;
    hitMarker.classList.toggle("finisher", !!shot.killed);
    hitPulse = hitMarker.animate([
      { opacity: 1, transform: "rotate(45deg) scale(1.22)" },
      { opacity: 1, transform: "rotate(45deg) scale(.93)", offset: .47 },
      { opacity: 0, transform: "rotate(45deg) scale(.93)" },
    ], { duration: shot.killed ? 260 : 175, easing: "ease-out" });
  }
  const shots: {shot: Shot; time: number}[] = [];
  function showShot(shot: Shot, firedAt: number, local = true) {
    playShot(audio, shot.weapon, firedAt);
    if (playing()) {
      if(local) confirmShot(shot);
      if (shot.hit) voices.impact(audio, shot.to, shot.killed, game.player, view.right);
    }
    const zombieMuzzle = shot.shooterZombieId === undefined ? undefined : models.get(shot.shooterZombieId)?.muzzle();
    const impacts = shot.pellets ?? [shot];
    for (const impact of impacts) {
      const from = zombieMuzzle ?? (impact.muzzle ? new Vector3(impact.muzzle.x, impact.muzzle.y, impact.muzzle.z) : local ? avatar.muzzle() : new Vector3(shot.from.x,heightAt(shot.from.x,shot.from.z)+1.2,shot.from.z));
      const to = new Vector3(impact.to.x, impact.to.y ?? (heightAt(impact.to.x, impact.to.z) + 1.2), impact.to.z);
      if (impact === impacts[0]) shotLight.fire(from,to,shot.weapon,local);
      if (impact.hit) spray.burst(from, to, firedAt);
      if(impact.carHit) {
        const {pane,headlight,normal}=impact.carHit;
        fragments.burst(to,normal,pane!==undefined || headlight ? "glass" : "metal",firedAt);
      } else if (!impact.hit && impact.muzzle) {
        const incoming=to.subtract(from);
        const structure=snowmen.pickStructure(structures,from,incoming,1.000001);
        if(structure && structure.distance>.999)
          fragments.burst(to,incoming.normalize().negate(),"wood",firedAt);
      }
      const forward = (to.x-from.x)*(to.x-impact.from.x) + (to.z-from.z)*(to.z-impact.from.z);
      if (forward > 0) {
        if(!coop.connected)treeDamage.shoot(world,shot.weapon,from,to,firedAt);
        if(!coop.connected)snowmen.shoot(from,to,local ? kind => career.broken(kind) : undefined);
        tracers.add(from, to, time);
      }
    }
  }
  const playing = () => ready && !paused && !platform?.paused && !document.hidden && game.phase === "playing";
  let parkActions: ParkAction[] = [];
  const interactButton=el<HTMLButtonElement>("park-interact");
  const interactLabel=interactButton.querySelector("span")!;
  function soundHorn(action:ParkAction) {
    if(action.kind==="car" && audio) honk(audio,Math.max(0,1-Math.sqrt(distanceSquared(action,game.player))/16));
  }
  function interact() {
    if(!playing() || game.health<=0) return;
    if(coop.connected) { coop.interact=true; return; }
    const result=activateParkObject(parkActions,game.player,game.elapsed);
    if(result) soundHorn(result);
  }
  interactButton.onclick=interact;
  const input = controls(canvas,()=>{if(coop.connected)coop.reload=true;else game.reload();},()=>{if(coop.connected)coop.cycle=true;else game.cycleWeapon();},togglePause,interact,playing, cursor=>{
    if (!game.health || !game.grenades) return;
    const hit=cursor && pickLiving(CreatePickingRay(scene,cursor.x,cursor.y,null,camera));
    const target=hit ? {x:hit.zombie.x,z:hit.zombie.z} : cursor ? aimPoint(cursor,0) :
      {x:game.player.x+5*Math.sin(game.facing),z:game.player.z+5*Math.cos(game.facing)};
    if (coop.connected) coop.grenade=target;
    else game.throwGrenade(target);
  });
  function togglePause() {
    if (!ready || platform?.paused || game.phase !== "playing") return;
    if (coop.connected) { input.reset(); return; }
    paused = !paused;
    game.clearFireRequest();
    input.reset();
    screen();
  }
  let depletedName = "";
  let depletedUntil = 0;
  function screen() {
    const mode = paused ? "paused" : game.phase;
    platform?.setPlaying(ready && mode === "playing");
    if (mode !== "playing") {
      depletedUntil = 0;
      updateMotor(0);
      voices.stop();
      music.stop(mode !== "paused");
      reloadAudio.stop(mode !== "paused");
      hitPulse?.cancel();
    }
    coopButton.hidden = !multiplayerEnabled || mode !== "ready";
    coopButton.disabled = !multiplayerEnabled || !ready || coop.connected;
    main.dataset.mode = mode;
    if (mode === "paused") career.save();
    showCareer(coop.connected ? "playing" : mode,game.wave);
    document.querySelector<HTMLElement>(".brief")!.hidden = mode === "playing";
    document.querySelector<HTMLElement>(".topstats")!.hidden = mode === "ready";
    heroStatus.hidden = mode !== "playing";
    el("pause").hidden = mode !== "playing";
    if (mode === "lost" || mode === "won") {
      el("headline").textContent = mode === "won" ? tr("Победа! Все волны отбиты", "Victory! You survived every wave") : tr("Игра окончена", "Game over");
      el("description").textContent = tr("Время игры · ", "Time survived · ") + clock(game.elapsed) + tr(" · Зомби побеждено: ", " · Zombies defeated: ") + game.kills;
    } else if (mode === "paused") {
      el("headline").textContent = tr("Пауза", "Pause");
      el("description").textContent = tr("Время игры · ", "Time survived · ") + clock(game.elapsed);
    }
    el("action-text").textContent = mode === "paused" ? tr("Продолжить", "Resume") : (mode === "lost" || mode === "won") ? tr("Ещё раз", "Play again") : tr("Начать игру", "Start game");
    el("record").hidden = !best || mode === "paused";
    el("record").textContent = tr("Рекорд по числу убитых · ", "Most zombies defeated · ") + best;
  }
  coopButton.onclick = () => {
    if (!multiplayerEnabled || !ready || coop.connected) return;
    enableAudio();
    action.disabled = coopButton.disabled = true;
    el("coop-status").textContent=tr("Подключение…", "Connecting…");
    coop.connect(roomParam(),(code,damage,broken,falls)=>{
      treeDamage.reset(falls);
      snowmen.reset(broken);
      parkEffects.damage.clear();
      for(const [key,state] of damage) {
        parkEffects.damage.byCar.set(key,state);
        parkEffects.damage.changed?.(key);
      }
      const url=new URL(location.href); url.searchParams.set("room",code);
      history.replaceState(null,"",url); invite.hidden=false;
      el("coop-status").textContent="";
    },state=>{
      const before=game.phase;
      Object.assign(previousStep,game.player);
      coop.apply(game,state);
      saveImprovedRecord();
      if (before === "ready" && game.phase === "playing") {
        Object.assign(previousStep,game.player); Object.assign(renderedPlayer,game.player); frame(0);
      }
      for(const a of state.parkActions ?? []) {
        if(!parkActions.some(old=>old.x===a.x && old.z===a.z && old.started===a.started)) soundHorn(a);
      }
      parkActions=state.parkActions ?? [];
      for(const [key,direction] of state.breaks ?? [])snowmen.break(key,direction);
      for(const fall of state.treeFalls ?? [])treeDamage.fell(fall,time);
      for(const {id,shot} of state.shots){
        if (shot.shooterZombieId !== undefined) {
          game.enemyShots.push(shot);
          continue;
        }
        showShot(shot,time,id===coop.id);
        for(const impact of shot.pellets??[shot]){
          if(impact.carHit)parkEffects.damage.record(impact.carHit);
          if(impact.killed)models.get(impact.killed.id)?.fall(time,impact.killed);
          else if(impact.contact)models.get(impact.contact.zombie.id)?.react(impact.contact.zone,time);
        }
      }
      if(before!==game.phase){action.disabled=false;screen();}
    },()=>{
      invite.hidden=true;
      for(const model of remotePlayers.values())model.dispose();
      remotePlayers.clear();
      clearZombieModels();
      game.phase="ready"; action.disabled=false; screen();
      el("coop-status").textContent=tr("Соединение закрыто. Проверьте ссылку или создайте новую комнату.", "Disconnected. Check the invite link or create a new room.");
      const url=new URL(location.href);url.searchParams.delete("room");history.replaceState(null,"",url);
      coopButton.textContent=tr("Создать комнату", "Create room");
      parkActions=[];
      treeDamage.reset();
      snowmen.reset();
      parkEffects.damage.clear();
      game = new Defense(walkable, Math.random, outsideView, snowmen);
    });
  };
  action.onclick = () => {
    if (coop.connected) { if(game.phase==="lost" || game.phase==="won") {location.assign(location.pathname);} return; }
    if (!ready || platform?.paused) return;
    enableAudio();
    if (paused) { togglePause(); return; }
    if (game.phase === "lost" || game.phase === "won") {
      clearZombieModels();
      blood.clear();
      parkActions=[];
      treeDamage.reset();
      snowmen.reset();
      parkEffects.damage.clear();
      game = new Defense(walkable, Math.random, outsideView, snowmen);
      Object.assign(previousStep,game.player);
      Object.assign(renderedPlayer,game.player);
      frame(0);
    }
    if (game.phase === "ready") {
      lastStart = santaStart(lastStart);
      Object.assign(game.player,lastStart);
      Object.assign(previousStep,lastStart);
      Object.assign(renderedPlayer,lastStart);
      frame(0);
      game.start();
      career.start(game);
      frame(0); input.reset(); tracers.clear(); accumulator = 0; screen();
    }
  };
  el("pause").onclick = togglePause;
  if (platform) {
    platform.onPauseChange = () => {
      action.disabled = !ready || platform.paused;
      if (platform.paused) {
        input.reset();
        game.clearFireRequest();
        accumulator = 0;
        updateMotor(0);
        engines.stop();
        voices.stop();
        music.stop();
        reloadAudio.stop(false);
      }
      syncPlatformAudio();
    };
    window.addEventListener("blur", () => {
      input.reset();
      game.clearFireRequest();
      syncPlatformAudio();
    });
    window.addEventListener("focus", syncPlatformAudio);
    document.addEventListener("visibilitychange", syncPlatformAudio);
  } else {
    function pauseOnBlur() {
      music.stop();
      if (ready && !paused && game.phase === "playing") togglePause();
    }
    window.addEventListener("blur", pauseOnBlur);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pauseOnBlur();
    });
  }
  let aspect = 1;
  function resize() {
    engine.resize();
    aspect = engine.getRenderWidth()/Math.max(1,engine.getRenderHeight());
  }
  window.addEventListener("resize",resize);
  function frame(dt: number) {
    const intro = game.phase === "ready";
    const half = intro ? Math.max(2.15,2.7/aspect) : cameraFrame(aspect).halfHeight * .95;
    camera.orthoTop = half; camera.orthoBottom = -half;
    camera.orthoRight = half*aspect; camera.orthoLeft = -half*aspect;
    const shift = intro ? -half*aspect*.35 : 0;
    streamPark(Math.max(38, Math.ceil(Math.hypot(half*aspect,half*1.75)) + 15));
    focus.set(renderedPlayer.x,heightAt(renderedPlayer.x,renderedPlayer.z)+.9,renderedPlayer.z);
    const blend = dt === 0 ? 1 : 1-Math.exp(-dt*12);
    target.x += (focus.x+shift*view.right.x-target.x)*blend;
    target.z += (focus.z+shift*view.right.z-target.z)*blend;
    target.y += (focus.y-target.y)*blend;
    camera.position.copyFrom(target).addInPlace(offset); camera.setTarget(target);
  }
  const healthBars = el("zombie-health-bars");
  const reticle = el("reticle");
  function projectAim(point: Point, height = 1.2) {
    const scale = canvas.clientHeight / (2 * camera.orthoTop!);
    const dx = point.x - target.x, dz = point.z - target.z;
    const across = dx * view.right.x + dz * view.right.z;
    const ahead = dx * view.forward.x + dz * view.forward.z;
    const lift = (heightAt(point.x, point.z) + height - target.y) * offsetHorizontal + ahead * offsetVertical;
    return { x: canvas.clientWidth / 2 + across * scale, y: canvas.clientHeight / 2 - lift * scale };
  }

  function aimPoint(cursor: {x:number; y:number}, height=1.2) {
    const scale = canvas.clientHeight / (2 * camera.orthoTop!);
    // Find the point at the requested height under the cursor, including on sloping terrain.
    const across = (cursor.x - canvas.clientWidth / 2) / scale;
    const lift = (canvas.clientHeight / 2 - cursor.y) / scale;
    const x = target.x + across * view.right.x, z = target.z + across * view.right.z;
    let near = lift / offsetVertical - 40, far = lift / offsetVertical + 40;
    for (let i = 0; i < 13; i++) {
      const depth = (near + far) / 2;
      const ground = heightAt(x + depth * view.forward.x, z + depth * view.forward.z);
      if ((ground + height - target.y) * offsetHorizontal + depth * offsetVertical < lift) near = depth;
      else far = depth;
    }
    const depth = (near + far) / 2;
    return {x:x + depth * view.forward.x, z:z + depth * view.forward.z};
  }

  function pickLiving(ray: Ray) {
    let closest: ReturnType<ReturnType<typeof makeZombie>["pick"]>;
    for (const zombie of game.zombies) {
      const hit = models.get(zombie.id)?.pick(ray);
      if (hit && hit.distance < (closest?.distance ?? Infinity)) closest = hit;
    }
    return closest;
  }
  function drawReticle(cursor: {x:number; y:number} | undefined, overTarget: boolean) {
    reticle.hidden = !playing();
    if (reticle.hidden) return;
    const spot = cursor ?? projectAim({ x: renderedPlayer.x + 3 * Math.sin(game.facing), z: renderedPlayer.z + 3 * Math.cos(game.facing) });
    reticle.classList.toggle("on-target", overTarget);
    reticle.style.setProperty("--size", (16 + 3 * game.spreadDegrees).toFixed(1) + "px");
    reticle.style.transform = `translate(${spot.x}px,${spot.y}px)`;
  }
  const heroIcon = document.getElementById("hero-weapon-icon")!;
  const heroWeaponName = document.getElementById("hero-weapon-name")!;
  const ammoWarning = el("ammo-warning");
  const heroAmmo = el("hero-ammo");
  const loadedRounds = el("loaded-rounds");
  const ammoStock = el("ammo-stock");
  const grenadeStock=el("grenade-stock");
  const grenadeLabel=el("grenade-drop");
  const heroStatus = el("hero-status");
  const reloadBar = el<HTMLProgressElement>("reload-progress");
  const victoryProgress = el<HTMLProgressElement>("victory-progress");
  victoryProgress.max = campaignTotal;
  const hp = el<HTMLProgressElement>("hp");
  function hud() {
    if (!heroStatus.hidden) {
      const anchor = projectAim(renderedPlayer, 2.12);
      heroStatus.style.left = anchor.x + "px";
      heroStatus.style.top = anchor.y + "px";
    }
    grenadeStock.hidden=!game.grenades;
    if (grenadeStock.dataset.count!==String(game.grenades)) {
      grenadeStock.dataset.count=String(game.grenades);
      grenadeStock.textContent="G · ×"+game.grenades;
    }
    hp.value = game.health;
    heroStatus.classList.toggle("critical", game.health <= hp.max * .3);
    const remaining = game.remainingToWin;
    el("remaining-to-win").textContent = String(remaining);
    victoryProgress.value = campaignTotal - remaining;
    el("kills").textContent = String(game.kills);
    const progress = game.reloadProgress;
    const { name, capacity } = weapons[game.weapon];
    heroStatus.classList.toggle("alert", progress !== undefined || game.ammo <= capacity * .25 || game.elapsed < depletedUntil);
    let warning = "";
    if (!game.ammo) {
      warning = progress !== undefined ? tr("Пусто · Перезарядка", "Empty · Reloading") : tr("Нет патронов", "Out of ammo");
    } else if (game.elapsed < depletedUntil) {
      warning = depletedName + tr(" · Нет патронов", " · Out of ammo");
    }
    ammoWarning.hidden = !warning;
    if (ammoWarning.textContent !== warning) ammoWarning.textContent = warning;
    const icon = "#icon-" + game.weapon;
    if (heroIcon.getAttribute("href") !== icon) {
      heroIcon.setAttribute("href", icon);
      heroWeaponName.textContent = name;
    }
    heroAmmo.hidden = progress !== undefined;
    if (!heroAmmo.hidden) {
      const loaded = String(game.ammo);
      const stock = "/" + capacity + (game.weapon === "shotgun" ? tr(" · запас ", " · reserve ") + game.reserveRounds : " · ×" + game.spareMagazines);
      if (loadedRounds.textContent !== loaded) loadedRounds.textContent = loaded;
      if (ammoStock.textContent !== stock) ammoStock.textContent = stock;
      loadedRounds.classList.toggle("low", game.ammo <= capacity * .25);
    }
    reloadBar.hidden = progress === undefined;
    reloadBar.value = progress ?? 0;
    document.querySelector<HTMLElement>(".damage")!.style.opacity = String(Math.max(0,game.hurt-.48)*1.6);
  }
  frame(0);
  // Prepare the powder material with the other ground shaders before the first visible frame.
  drifts.stream(focus.x,focus.z,bankSize);
  shotLight.prepare();
  scene.executeWhenReady(() => {
    ready = true;
    action.disabled = !!platform?.paused;
    screen();
    el("startup").hidden = true;
    main.hidden = false;
    resize();
    platform?.ready();
  });
  engine.runRenderLoop(()=>{
    if (ready && (platform?.paused || document.hidden)) return;
    const dt = Math.min(engine.getDeltaTime()/1000,.12);
    if (!paused && !document.hidden) time += dt;
    const keys = input.read();
    const move = {x:keys.x*view.right.x-keys.y*view.forward.x,z:keys.x*view.right.z-keys.y*view.forward.z};
    shots.length = 0;
    const cursor = playing() ? keys.cursor : undefined;
    const cursorRay = cursor && CreatePickingRay(scene,cursor.x,cursor.y,null,camera);
    const zombieUnderCursor = cursorRay && pickLiving(cursorRay);
    const carUnderCursor = cursorRay && parkEffects.damage.pick(nearbyCars,cursorRay.origin,cursorRay.direction,zombieUnderCursor?.distance ?? camera.maxZ);
    let lampPoint:Vector3|undefined;
    const building=cursorRay && snowmen.pickStructure(structures,cursorRay.origin,cursorRay.direction,carUnderCursor?.distance ?? zombieUnderCursor?.distance ?? camera.maxZ);
    if(cursorRay) {
      let nearest=building?.distance ?? carUnderCursor?.distance ?? zombieUnderCursor?.distance ?? camera.maxZ;
      for(const lamp of nearbyLamps) {
        if(snowmen.broken.has(fixtureKey(lamp)))continue;
        const distance=paneDistance(lamp,cursorRay.origin,cursorRay.direction,nearest);
        if(distance!==undefined) {
          nearest=distance;
          lampPoint=cursorRay.origin.add(cursorRay.direction.scale(distance));
        }
      }
    }
    const underCursor = lampPoint || building || carUnderCursor ? undefined : zombieUnderCursor;
    const surfacePoint = lampPoint ?? building?.point ?? carUnderCursor?.hit.point ?? underCursor?.point;
    const point = surfacePoint ?? (cursor && aimPoint(cursor));
    const trace: TraceShot = (origin, facing, range, yawOffset = 0, pitchOffset = 0) => {
      avatar.equip(game.weapon);
      const muzzle = avatar.muzzle();
      muzzle.x += origin.x - renderedPlayer.x;
      muzzle.z += origin.z - renderedPlayer.z;
      const direction = point
        ? new Vector3(point.x, surfacePoint?.y ?? heightAt(point.x,point.z) + 1.2, point.z).subtractInPlace(muzzle).normalize()
        : new Vector3(Math.sin(facing), 0, Math.cos(facing));
      if (yawOffset || pitchOffset) {
        const yaw = Math.atan2(direction.x, direction.z) + yawOffset;
        const pitch = Math.atan2(direction.y, Math.hypot(direction.x, direction.z)) + pitchOffset;
        direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      }
      const ray = new Ray(muzzle, direction, range);
      const first = pickLiving(ray);
      // The cursor identifies the visible limb. A closer zombie can intercept the shot.
      const hit = !yawOffset && !pitchOffset && first && first.zombie === underCursor?.zombie && Vector3.Distance(muzzle, underCursor.point) <= range
        ? underCursor : first;
      const car = parkEffects.damage.pick(nearbyCars,muzzle,direction,Math.min(range,hit ? Vector3.Distance(muzzle,hit.point) : range));
      const structure=snowmen.pickStructure(structures,muzzle,direction,car?.distance ?? (hit ? Math.min(range,Vector3.Distance(muzzle,hit.point)) : range));
      if(structure)return {muzzle,to:structure.point};
      if(car)return {muzzle,to:car.hit.point,carHit:car.hit};
      if (hit && Math.hypot(hit.point.x-origin.x, hit.point.z-origin.z) <= range) {
        return { muzzle, to:hit.point, contact:{zombie:hit.zombie, zone:hit.zone} };
      }
      return { muzzle, to:muzzle.add(direction.scale(range)) };
    };
    if (coop.connected && playing()) {
      const active=game.health>0 && document.hasFocus() && !document.hidden;
      const raisedAim=lampPoint ?? building?.point ?? carUnderCursor?.hit.point;
      const pitch=raisedAim && point ? Math.atan2(raisedAim.y-heightAt(game.player.x,game.player.z)-1.2,Math.hypot(point.x-game.player.x,point.z-game.player.z)) : 0;
      coop.send(dt,active?move:{x:0,z:0},active && point ? Math.atan2(point.x-game.player.x,point.z-game.player.z) : game.facing,active && keys.fire,pitch);
    } else if (playing()) {
      accumulator += dt;
      while (accumulator >= 1/60 && game.phase === "playing") {
        Object.assign(previousStep,game.player);
        const aim = point ? Math.atan2(point.x-game.player.x, point.z-game.player.z) : undefined;
        const inserted = game.shellsInserted;
        const firstBurst = game.grenadeBursts.length;
        const fired = game.step(1/60,{move,aim,fire:keys.fire,trace});
        career.step(game,fired,firstBurst);
        saveImprovedRecord();
        if (fired?.depletedWeapon) {
          depletedName = weapons[fired.depletedWeapon].name;
          depletedUntil = game.elapsed + 1.8;
        }
        if (game.ammo && weapons[game.weapon].name === depletedName) depletedUntil = 0;
        if (game.shellsInserted !== inserted) reloadAudio.shell(audio);
        const firedAt = time - Math.max(0, accumulator - 1/60);
        if (fired) {
          for (const hit of fired.pellets ?? [fired]) {
            if(hit.carHit)parkEffects.damage.record(hit.carHit);
            if (hit.hit && !hit.killed && Math.random() < .5) blood.stamp(hit.to.x,hit.to.z,game.facing,false,time);
            if (hit.contact && !hit.killed) models.get(hit.contact.zombie.id)?.react(hit.contact.zone, firedAt);
            if (hit.killed) {
              const zombie = hit.killed;
              const model = models.get(zombie.id) ?? makeZombie(zombie, game.crowdSeed);
              model.fall(time);
              models.set(zombie.id,model);
            }
          }
          shots.push({shot: fired, time: firedAt});
        }
        accumulator -= 1/60;
      }
    }
    const alpha = coop.connected ? Math.min(1,(performance.now()-coop.lastSnapshot)*.015) : game.phase === "playing" ? Math.min(1, accumulator*60) : 1;
    if (playing()) {
      renderedPlayer.x = previousStep.x + (game.player.x-previousStep.x)*alpha;
      renderedPlayer.z = previousStep.z + (game.player.z-previousStep.z)*alpha;
    } else if (!paused) {
      Object.assign(previousStep,game.player);
      Object.assign(renderedPlayer,game.player);
    }
    for (const {at,killed} of game.grenadeBursts.splice(0)) {
      grenades.burst(at,time,audio,Math.max(0,1-Math.sqrt(distanceSquared(at,game.player))/24));
      drifts.crater(at);
      shotLight.blast(new Vector3(at.x,heightAt(at.x,at.z)+.85,at.z),time);
      for(const victim of killed) {
        const model=models.get(victim.id) ?? makeZombie(victim,game.crowdSeed);
        model.fall(time,victim);
        models.set(victim.id,model);
      }
    }
    const shoveLag = (1-alpha) * (coop.connected ? 1/15 : 1/60);
    frame(dt);
    if (playing()) drifts.stream(focus.x,focus.z,Math.hypot(camera.orthoRight!,camera.orthoTop!/offsetVertical));
    const zombies = game.phase === "ready" ? preview : game.zombies;
    for (const [id,model] of models) {
      if (model.falling) {
        if (model.update(time,landInSnow)) continue;
        bodies.push(model.freezeBody());
        models.delete(id);
      } else if (!zombies.some(z=>z.id===id)) {
        model.dispose();
        models.delete(id);
      }
    }
    for (const zombie of zombies) {
      let model = models.get(zombie.id);
      if (!model) { model = makeZombie(zombie, game.crowdSeed); models.set(zombie.id,model); }
      if (game.enemyShots.some(shot => shot.shooterZombieId === zombie.id)) model.fire(time);
      model.update(time,landInSnow,alpha,coop.connected && playing() ? Math.min(.067,(performance.now()-coop.lastSnapshot)/1000) : 0, shoveLag);
    }
    function contactFor(hero: {elapsed:number; shoveAt:number; shoveHeading:number; shoveTargetId?:number}) {
      if (hero.shoveTargetId !== undefined && hero.elapsed-hero.shoveAt-shoveLag < handRecoverAt)
        return models.get(hero.shoveTargetId)?.chestContact(hero.shoveHeading);
    }
    for (const [id,model] of remotePlayers) if(!coop.heroes[id] || !coop.heroes[id].health){model.dispose();remotePlayers.delete(id);}
    for (const [id,h] of Object.entries(coop.heroes)){
      if(id===coop.id || !h.health)continue;
      let model=remotePlayers.get(id);
      if(!model){model=createPlayer(scene,()=>{},light.cast,drifts.sweep);remotePlayers.set(id,model);}
      const previous = coop.previousHeroes[id]?.player ?? h.player;
      const position = {x:previous.x+(h.player.x-previous.x)*alpha, z:previous.z+(h.player.z-previous.z)*alpha};
      model.equip(h.weapon);model.update(position,h.facing,dt,true,h.recoil,undefined,h.weapon==="pistol" ? h.steadiness : undefined, 0, undefined, h.elapsed-h.shoveAt-shoveLag, h.shoveHeading, contactFor(h),h.barrelSpin);
    }
    avatar.equip(game.weapon);
    avatar.update(renderedPlayer,game.facing,paused ? 0 : dt,playing(),game.recoil,game.reloadProgress,game.steadiness,game.pump,move,game.elapsed-game.shoveAt-shoveLag,game.shoveHeading,contactFor(game),game.barrelSpin);
    const aimTarget = playing() && trace(game.player, game.facing, weapons[game.weapon].range).contact?.zombie;
    drawReticle(cursor, !!aimTarget);
    if (playing()) {
      if (!document.hidden && document.hasFocus()) music.update(audio, game.player, game.zombies);
      updateMotor(!document.hidden && document.hasFocus() ? game.barrelSpin : 0);
      voices.update(audio, dt, game.zombies, game.player, view.right);
      reloadAudio.update(audio, game.reloadProgress, game.weapon);
    }
    for (const shot of game.enemyShots.splice(0)) showShot(shot,time,false);
    for (const fired of shots) showShot(fired.shot, fired.time);
    // Include scenery broken by the last shot before presenting the results.
    if (career.active && (game.phase === "won" || game.phase === "lost")) {
      career.finish(game.phase === "won");
      screen();
    }
    shotLight.update(time);
    tracers.update(time, 2 * camera.orthoTop! / canvas.clientHeight);
    let visibleBars = 0;
    for (const zombie of zombies) {
      const model = models.get(zombie.id)!;
      model.setTargeted(zombie === aimTarget);
      if (playing() && zombie.health > 0 && zombie.health < zombie.maxHealth) {
        let bar = healthBars.children.item(visibleBars) as HTMLProgressElement | null;
        if (!bar) {
          bar = document.createElement("progress");
          bar.setAttribute("aria-label", tr("Здоровье зомби", "Zombie health"));
          healthBars.append(bar);
        }
        const spot = projectAim(model.position, model.barHeight);
        bar.style.transform = `translate(${spot.x}px,${spot.y - 4}px)`;
        bar.max = zombie.maxHealth;
        bar.value = zombie.health;
        visibleBars++;
      }
    }
    while (healthBars.children.length > visibleBars) healthBars.lastElementChild!.remove();
    const drop = game.weaponDrop;
    for (const { id, root } of weaponModels) {
      root.setEnabled(drop?.weapon === id);
      if (drop?.weapon === id) {
        root.position.set(drop.x, heightAt(drop.x,drop.z) + .55 + .06*Math.sin(time*3), drop.z);
        root.rotation.y = time * .8;
        root.rotation.z = .24;
      }
    }
    dropLabel.hidden = !drop || !playing();
    if (drop && !dropLabel.hidden) {
      const spot = projectAim(drop, 1.08);
      dropLabel.style.left = spot.x + "px";
      dropLabel.style.top = spot.y + "px";
      dropLabel.textContent = weapons[drop.weapon].name;
    }
    const grenade=game.grenadeDrop;
    grenades.pickup.setEnabled(!!grenade);
    grenadeLabel.hidden=!grenade || !playing();
    if(grenade) {
      const height=pickupHeight(grenade);
      grenades.pickup.position.set(grenade.x,heightAt(grenade.x,grenade.z)+height,grenade.z);
      grenades.pickup.rotation.y=time*1.65;
      const spot=projectAim(grenade,height+.45);
      grenadeLabel.style.left=spot.x+"px";
      grenadeLabel.style.top=spot.y+"px";
    }
    grenades.update(game.grenadeFlights,time,coop.connected && playing() ? Math.min(.1,(performance.now()-coop.lastSnapshot)/1000) : 0);
    updateAmmoLabels();
    syncMagazines(game.droppedMagazines);
    syncMedkits(game.droppedMedkits);
    const supply = game.ammoCrate;
    for (const [id, model] of Object.entries(ammoModels)) {
      model.setEnabled(id === supply?.weapon);
      if (supply && id === supply.weapon) hoverPickup(model, supply);
    }
    const parkTime=game.elapsed+(coop.connected && playing() ? Math.min(.13,(performance.now()-coop.lastSnapshot)/1000) : 0);
    if (!coop.connected) parkActions=parkActions.filter(a=>isActive(a,parkTime));
    if(previousBroken!==snowmen.broken || previousBrokenCount!==snowmen.broken.size)refreshLampLights();
    parkEffects.update(time);
    const nearestEngine = playing() && document.hasFocus() && !document.hidden
      ? Math.sqrt(parkEffects.runningCars.reduce((best,c)=>c.stalled ? best : Math.min(best,distanceSquared(c,game.player)),Infinity)) : Infinity;
    engines.update(audio,nearestEngine);
    const nearby=playing() && game.health>0 ? nearbyParkObject(game.player,fixtures.nearby(game.player,3.25)) : undefined;
    interactButton.hidden=!nearby;
    if(nearby) {
      const busy=parkActions.some(a=>a.x===nearby.x && a.z===nearby.z && isActive(a,parkTime));
      interactButton.disabled=busy;
      interactLabel.textContent=busy ? tr("Гудок", "Honking") : tr("Посигналить", "Honk");
    }
    fragments.update(time);
    spray.update(time);
    blood.update(time);
    impactSnow.update(time,.48);
    footprints.update(time,.24);
    light.update(0,16.75,focus,camera.orthoRight!);
    hud();
    if (main.dataset.mode === "ready") return;
    const gust = snow(time,paused ? 0 : dt,target,camera.orthoRight!,camera.orthoTop!,parkEffects.lanterns);
    drifts.update(paused ? 0 : dt,gust);
    scene.render();
  });
}

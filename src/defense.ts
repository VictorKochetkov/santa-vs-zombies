import { insideFence } from "./park-perimeter.ts";
import type { CarHit } from "./car-damage.ts";
import { parkSite, roundRinkRadius, isRinkIce } from "./park-layout.ts";
import { fieldWeapons, pumpTiming, pumpTravel, shellSeatProgress, weaponPriority, weapons, type WeaponId } from "./weapons.ts";
import { Hunt, clearPath, riseDuration, type HuntingState, type LampState } from "./zombie-hunt.ts";
import { ForestGroups } from "./forest-groups.ts";
import { advanceRecoil, loseBalance, type RecoilStep } from "./zombie-balance.ts";
import { zombieTraits, type ZombieKind, type ZombieRide } from "./zombie-types.ts";
import { attacks, type ZombieAttack } from "./zombie-attack.ts";
import { finalWave, Waves } from "./waves.ts";
import { groundskeeperStyle, zombieGun, zombieProfession, zombieVariation } from "./zombie-variation.ts";
import { chunkAt, chunkSeed, distanceSquared, randomGenerator, type Point } from "./world.ts";

export const pursuitRadius = 42;
export const santaMaxHealth = 96;
const playerSpeed = 3.65;
import { retreatFraction, shoveDuration, shoveRelease } from "./shove.ts";
const shoveCooldown = 1.65;
const runningSpread = 6; // degrees
export type AmmoPickup = Point & { weapon: WeaponId };
export type GrenadeFlight = { from: Point; to: Point; age: number };
export type GrenadeBurst = { at: Point; killed: Zombie[] };
export const grenadeFlightTime = .72;
export const grenadeRadius = 3.25;
type MagazineStock = { loaded: number; reserveRounds: number };
const approachLanes = [0, -1, 1, -.55, .55];
export type HitZone = { part: "body" | "head" } | { part: "shoulder" | "leg"; side: -1 | 1 };
export const headFollowDelay = 4 / 60;
export const stumbleDuration = .42;
export type Zombie = Point & HuntingState & { reel?: RecoilStep; spawnWave?: number; waveMember?: number; gunAim?: number; push?: Point & { remaining: number }; ride?: ZombieRide; attack?: ZombieAttack; restingGroup?: string; soundTarget?: Point; runVelocity?: Point; previous?: Point & { facing: number }; kind: ZombieKind; id: number; health: number; maxHealth: number; speed: number; facing: number; flash: number; hitAngle?: number; hitElevation?: number; hitOffset?: number; hitZone?: HitZone; stumble?: { side: -1 | 1; remaining: number } };
function inStrikeArc(zombie: Zombie, target: Point, range: number) {
  const dx = target.x - zombie.x, dz = target.z - zombie.z;
  const distance = Math.hypot(dx, dz);
  return distance <= range && dx*Math.sin(zombie.facing) + dz*Math.cos(zombie.facing) >= .55*distance;
}

type Contact = { zombie: Zombie; zone: HitZone };
type ShotPath = { carHit?:CarHit; muzzle?: Point & { y: number }; to: Point & { y?: number }; contact?: Contact };
type Impact = ShotPath & { from: Point; hit: boolean; killed?: Zombie };
export type Shot = Impact & { shooterZombieId?: number; weapon: WeaponId; depletedWeapon?: WeaponId; pellets?: Impact[] };
export type TraceShot = (origin: Point, facing: number, range: number, yawOffset?: number, pitchOffset?: number) => ShotPath;
export type DefenseInput = { move: Point; aim?: number; fire: boolean; trace?: TraceShot };
type Phase = "ready" | "playing" | "lost" | "won";
type Walkable = (point: Point) => boolean;

export class Defense {
  player = { x: 0, z: 0 };
  zombies: Zombie[] = [];
  private velocity = { x: 0, z: 0 };
  phase: Phase = "ready";
  get remainingToWin() {
    return this.waves.remainingArrivals + this.zombies.reduce((count, z) => count + Number(z.health > 0 && !!z.waveMember), 0);
  }
  get waveEnemiesAlive() { return this.zombies.some(z => z.waveMember && z.health > 0); }
  get breakSeconds() { return this.waves.breakSeconds; }
  get pendingArrivals() { return this.waves.pending; }
  get wave() { return this.waves.number; }
  kills = 0;
  health = santaMaxHealth;
  get injury() { return Math.max(0, 1 - this.health / santaMaxHealth); }
  weapon: WeaponId = "pistol";
  private stocks = new Map<WeaponId, MagazineStock>([["pistol", { loaded: weapons.pistol.capacity, reserveRounds: 3 * weapons.pistol.capacity }]]);
  get hasMultipleWeapons() { return this.stocks.size > 1; }
  get ammo() { return this.stocks.get(this.weapon)!.loaded; }
  set ammo(value: number) { this.stocks.get(this.weapon)!.loaded = value; }
  get reserveRounds() { return this.stocks.get(this.weapon)!.reserveRounds; }
  get spareMagazines() { return Math.floor(this.reserveRounds / weapons[this.weapon].capacity); }
  set spareMagazines(value: number) { this.stocks.get(this.weapon)!.reserveRounds = value * weapons[this.weapon].capacity; }
  shellsInserted = 0;
  weaponDrop?: Point & { weapon: WeaponId };
  private nextWeaponTime = 0;
  private dropAngle = 0;
  ammoCrate?: AmmoPickup;
  private supplyIndex = 0;
  private bankedAmmo = new Map<WeaponId, number>();
  crowdSeed: number;
  grenades = 0;
  grenadeDrop?: Point;
  private nextGrenadeWave = 3;
  grenadeFlights: GrenadeFlight[] = [];
  grenadeBursts: GrenadeBurst[] = [];
  droppedMedkits = new Set<Point>();
  droppedMagazines = new Set<AmmoPickup>();
  private nextSupply = 0;
  private supplyAngle = .7;
  barrelSpin = 0;
  private nextBeltWave = Infinity;
  reloadTime = 0;
  facing = .85;
  hurt = 0;
  recoil = 0;
  shoveAt = -shoveCooldown;
  shoveHeading = 0;
  shoveTargetId?: number;
  steadiness = 1;
  private burstSpread = 0;
  private recoveryAt = 0;
  get spreadDegrees() { return runningSpread * (1 - this.steadiness) + this.burstSpread; }
  private random: () => number;
  elapsed = 0;
  private waves: Waves;
  private forest: ForestGroups;
  private hunt: Hunt;
  private grabbed = 0;
  private travel = { x: 0, z: 0 };
  private shotIn = 0;
  private queuedShotgunShot = false;
  clearFireRequest() { this.queuedShotgunShot = false; }
  private shotgunFiredAt = -Infinity;
  get pump() { return this.weapon === "shotgun" ? pumpTravel(this.elapsed-this.shotgunFiredAt) : 0; }
  private serial = 0;
  private canEnter: (p: Point) => boolean;
  private walkable: Walkable;

  constructor(walkable: Walkable = () => true, random = Math.random, outsideView: (point: Point) => boolean = () => true,
    fixtures?: LampState) {
    this.hunt = new Hunt(fixtures);
    this.walkable = p => insideFence(p) && walkable(p);
    this.random = random;
    this.waves = new Waves(random);
    this.crowdSeed = Math.floor(random() * 2 ** 32);
    this.forest = new ForestGroups(this.crowdSeed);
    this.canEnter = p => this.walkable(p) && outsideView(p);
  }

  start() {
    if (this.phase !== "ready") return;
    this.phase = "playing";
    this.updateSupply();
    this.updateWeaponDrop();
    this.waves.begin({ x: 0, z: 0 });
  }

  get reloadProgress() {
    return this.reloadTime > 0 ? 1 - this.reloadTime / weapons[this.weapon].reload : undefined;
  }

  reload() {
    if (this.phase !== "playing" || this.reloadTime || !this.reserveRounds
      || this.ammo >= weapons[this.weapon].capacity) return;
    this.clearFireRequest();
    if (this.weapon !== "shotgun") this.spareMagazines--;
    this.reloadTime = weapons[this.weapon].reload;
  }

  private cancelReload() {
    if (!this.reloadTime) return;
    if (this.weapon !== "shotgun") this.spareMagazines++;
    this.reloadTime = 0;
  }

  private advanceReload(dt: number, fire: boolean) {
    if (!this.reloadTime) return;
    if (this.weapon !== "shotgun") {
      this.reloadTime = Math.max(0, this.reloadTime - dt);
      if (!this.reloadTime) this.ammo = weapons[this.weapon].capacity;
      return;
    }
    const { capacity, reload } = weapons.shotgun;
    const seated = reload * (1-shellSeatProgress);
    // Finish pumping the previous shot before the support hand reaches for a shell.
    let remaining = Math.min(dt, this.elapsed - this.shotgunFiredAt - pumpTiming.shut);
    if (fire && this.ammo) {
      this.queuedShotgunShot = true;
      this.cancelReload();
      return;
    }
    while (this.reloadTime > 0 && remaining > 0) {
      const before = this.reloadTime;
      const used = Math.min(before, remaining);
      this.reloadTime -= used;
      remaining -= used;
      if (before > seated && this.reloadTime <= seated) {
        this.stocks.get("shotgun")!.reserveRounds--;
        this.ammo++;
        this.shellsInserted++;
        if (fire) {
          this.queuedShotgunShot = true;
          this.reloadTime = 0;
          return;
        }
      }
      if (!this.reloadTime && this.ammo < capacity && this.reserveRounds) this.reloadTime = reload;
    }
  }

  private equip(weapon: WeaponId) {
    this.clearFireRequest();
    this.cancelReload();
    this.barrelSpin = 0;
    this.weapon = weapon;
    this.burstSpread = 0;
    this.recoil = 0;
    if (!this.ammo) this.reload();
  }

  cycleWeapon() {
    if (this.phase !== "playing" || !this.hasMultipleWeapons) return;
    const owned = weaponPriority.filter(id => this.stocks.has(id));
    if (this.stocks.has("minigun")) owned.push("minigun");
    const next = owned.indexOf(this.weapon) + 1;
    this.equip(owned[next % owned.length]);
  }

  private team?: Defense[];
  private abandoned(point: Point, radius: number) {
    return this.team ? this.team.every(p => !p.health || distanceSquared(p.player,point)>radius**2)
      : distanceSquared(this.player,point)>radius**2;
  }
  private updateWeaponDrop(wave = this.wave) {
    if (this.weaponDrop) {
      const distance = distanceSquared(this.player, this.weaponDrop);
      if (distance < .95) {
        const { weapon } = this.weaponDrop;
        if (weapon === "minigun" && this.nextBeltWave === Infinity) this.nextBeltWave = wave + 3;
        this.stocks.set(weapon, { loaded: weapons[weapon].capacity, reserveRounds: (weapon === "minigun" ? 0 : 2 * weapons[weapon].capacity) + (this.bankedAmmo.get(weapon) ?? 0) });
        this.bankedAmmo.delete(weapon);
        if (weapon !== "minigun" && (weaponPriority.indexOf(weapon) < weaponPriority.indexOf(this.weapon) || (!this.ammo && !this.reloadTime && !this.reserveRounds))) this.equip(weapon);
        this.weaponDrop = undefined;
        this.nextWeaponTime = this.elapsed + 14;
      } else if (this.abandoned(this.weaponDrop,20)) {
        this.weaponDrop = undefined;
      }
    }
    if (this.weaponDrop || this.elapsed < this.nextWeaponTime) return;
    const weapon = fieldWeapons.find(id => !this.stocks.has(id) && (id !== "minigun" || wave >= 10));
    if (!weapon) return;
    for (let attempt = 0; attempt < 12; attempt++) {
      this.dropAngle += 2.4;
      const radius = 5 + attempt % 3;
      const point = { x: this.player.x + Math.cos(this.dropAngle) * radius,
        z: this.player.z + Math.sin(this.dropAngle) * radius };
      if (this.walkable(point) && (!this.ammoCrate || distanceSquared(point, this.ammoCrate) > 2.25)) {
        this.weaponDrop = { ...point, weapon };
        return;
      }
    }
    this.nextWeaponTime = this.elapsed + 1;
  }

  private collectMagazine(id: WeaponId) {
    const rounds = weapons[id].capacity;
    const stock = this.stocks.get(id);
    if (!stock) {
      this.bankedAmmo.set(id, (this.bankedAmmo.get(id) ?? 0) + rounds);
      return;
    }
    const wasEmpty = !stock.loaded && !stock.reserveRounds;
    const holdingDryGun = !this.ammo && !this.reserveRounds && !this.reloadTime;
    stock.reserveRounds += rounds;
    if (id !== "minigun" && id !== this.weapon && wasEmpty && (holdingDryGun || weaponPriority.indexOf(id) < weaponPriority.indexOf(this.weapon))) this.equip(id);
    else if (id === this.weapon && !this.ammo) this.reload();
  }

  private needsAmmo() {
    return this.ammo + this.reserveRounds <= weapons[this.weapon].capacity;
  }

  private updateSupply() {
    if (this.grenadeDrop && this.grenades < 2 && distanceSquared(this.player,this.grenadeDrop) < .95) {
      this.grenades++;
      this.grenadeDrop = undefined;
    }
    for (const kit of this.droppedMedkits) {
      const distance = distanceSquared(this.player, kit);
      if (distance < .95 && this.health < santaMaxHealth) {
        this.health = Math.min(santaMaxHealth, this.health + 28);
        this.droppedMedkits.delete(kit);
      } else if (this.abandoned(kit,pursuitRadius)) {
        this.droppedMedkits.delete(kit);
      }
    }
    for (const drop of this.droppedMagazines) {
      const distance = distanceSquared(this.player, drop);
      if (distance < .95) this.collectMagazine(drop.weapon);
      if (distance < .95 || this.abandoned(drop,pursuitRadius)) this.droppedMagazines.delete(drop);
    }
    if (this.ammoCrate) {
      const distance = distanceSquared(this.player, this.ammoCrate);
      if (distance < .95) {
        const lowAmmo = this.needsAmmo();
        this.collectMagazine(this.ammoCrate.weapon);
        this.ammoCrate = undefined;
        this.nextSupply = this.elapsed + (lowAmmo ? 2 : 5);
      } else if (this.abandoned(this.ammoCrate,18)) {
        this.ammoCrate = undefined;
      }
    }
    if (this.ammoCrate || this.elapsed < this.nextSupply) return;
    const heroes = this.team ?? [this];
    const depleted = heroes.find(hero => hero.health > 0 && hero.weapon !== "minigun" && hero.needsAmmo());
    const recipient = depleted ?? this;
    const moving = Math.hypot(recipient.velocity.x, recipient.velocity.z) > .3;
    if (depleted && moving) this.supplyAngle = Math.atan2(recipient.velocity.z, recipient.velocity.x) - 2.4;
    for (let attempt = 0; attempt < 12; attempt++) {
      this.supplyAngle += 2.4;
      const radius = (depleted ? 3 : 5) + attempt % 3;
      const point = {
        x: recipient.player.x + Math.cos(this.supplyAngle) * radius,
        z: recipient.player.z + Math.sin(this.supplyAngle) * radius,
      };
      if (this.walkable(point)) {
        const owned = weaponPriority.filter(id => heroes.some(hero => hero.stocks.has(id)));
        this.ammoCrate = { ...point, weapon: depleted?.weapon ?? owned[this.supplyIndex++ % owned.length] };
        return;
      }
    }
    this.nextSupply = this.elapsed + 1;
  }

  private makeZombie(p: Point, kind: ZombieKind, facing: number, pace: number): Zombie {
    const traits = zombieTraits[kind];
    const speed = traits.speed * pace;
    const id = ++this.serial;
    const profession = zombieProfession(kind, zombieVariation(id, this.crowdSeed), this.wave);
    const biter = kind!=="brute" && !profession && (kind==="runner" || groundskeeperStyle(id,this.crowdSeed)==="biter");
    const bonus = profession === "swat" ? 6 : profession === "bearMascot" ? 4 : 0;
    const maxHealth = traits.health + bonus;
    return { ...p, kind, id, biter:biter || undefined, spawnWave: this.wave, health: maxHealth, maxHealth,
      speed: Math.max(traits.minSpeed, Math.min(traits.maxSpeed, speed)), facing, flash: 0 };
  }

  private move(point: Point, dx: number, dz: number) {
    if (this.walkable({x: point.x + dx, z: point.z})) point.x += dx;
    if (this.walkable({x: point.x, z: point.z + dz})) point.z += dz;
  }

  private roaming = new WeakMap<Zombie, { home: Point; target?: Point; pause: number; random: () => number }>();

  private wander(z: Zombie, dt: number) {
    let walk = this.roaming.get(z);
    if (!walk) {
      const random = randomGenerator(chunkSeed(z.id, this.crowdSeed, 713));
      walk = { home: {x:z.x, z:z.z}, pause: .45 + random() * 1.6, random };
      this.roaming.set(z, walk);
    }
    walk.pause -= dt;
    if (walk.pause > 0) return;
    if (!walk.target) {
      const angle = walk.random() * Math.PI * 2;
      const radius = 1 + walk.random() * 1.2;
      walk.target = {x:walk.home.x + radius * Math.sin(angle), z:walk.home.z + radius * Math.cos(angle)};
    }
    const dx = walk.target.x - z.x, dz = walk.target.z - z.z;
    const distance = Math.hypot(dx, dz);
    if (distance > .08) {
      const turn = Math.atan2(dx,dz) - z.facing;
      const delta = Math.atan2(Math.sin(turn), Math.cos(turn));
      z.facing += Math.max(-1.9 * dt, Math.min(1.9 * dt, delta));
      if (Math.abs(delta) > .4) return;
      const stride = Math.min(distance, dt * (.55 + .1 * z.speed));
      const x = z.x, beforeZ = z.z;
      this.move(z, dx / distance * stride, dz / distance * stride);
      if (Math.hypot(z.x - x, z.z - beforeZ) > stride * .15) return;
    }
    walk.target = undefined;
    walk.pause = 1.6 + walk.random() * 2.8;
  }

  private moveWithTraction(point: Point, velocity: Point, targetX: number, targetZ: number,
    acceleration: number, dt: number, onIce: boolean) {
    const dx = targetX - velocity.x, dz = targetZ - velocity.z;
    const change = Math.hypot(dx, dz);
    if (change > 0) {
      // Keep about a fifth of a second of momentum when changing direction on ice.
      const grip = onIce ? -Math.expm1(-dt / .22) : 1;
      const weight = Math.min(grip, acceleration * dt / change);
      velocity.x += dx * weight;
      velocity.z += dz * weight;
    }
    if (!targetX && !targetZ && Math.hypot(velocity.x, velocity.z) < .02) {
      velocity.x = velocity.z = 0;
    }
    const beforeX = point.x, beforeZ = point.z;
    this.move(point, velocity.x * dt, velocity.z * dt);
    if (point.x === beforeX) velocity.x = 0;
    if (point.z === beforeZ) velocity.z = 0;
  }

  private run(z: Zombie, steerX: number, steerZ: number, remaining: number, dt: number, balance: number, onIce: boolean) {
    const acceleration = 7.5;
    const speed = Math.min(z.speed * balance, Math.sqrt(2 * acceleration * Math.max(0, remaining)));
    const dx = steerX * speed * dt, dz = steerZ * speed * dt;
    if (speed && !this.walkable({x:z.x + dx, z:z.z + dz})) {
      const side = z.id % 2 ? 1 : -1;
      [steerX, steerZ] = [-side * steerZ, side * steerX];
    }
    const velocity = z.runVelocity ??= {x:0, z:0};
    this.moveWithTraction(z, velocity, steerX * speed, steerZ * speed, acceleration, dt, onIce);
  }

  private visitedRinks = new Set<string>();
  private skatingHomes = new WeakMap<Zombie, Point>();

  private populateRink(player: Point) {
    const site = parkSite(chunkAt(player));
    if (site?.kind !== "roundRink") return;
    const key = site.x + "," + site.z;
    if (this.visitedRinks.has(key)) return;
    const away = Math.atan2(site.x-player.x,site.z-player.z);
    for (const offset of [0, Math.PI/2, -Math.PI/2, Math.PI]) {
      const angle = away+offset;
      const p = {x:site.x+(roundRinkRadius-.45)*Math.sin(angle), z:site.z+(roundRinkRadius-.45)*Math.cos(angle)};
      if (!this.walkable(p) || distanceSquared(p,player)<4) continue;
      const z = this.makeZombie(p,"runner",angle+Math.PI,1);
      z.ride = "skater";
      z.speed = 4.3;
      this.skatingHomes.set(z,site);
      this.zombies.push(z);
      this.visitedRinks.add(key);
      break;
    }
  }

  private passes = new WeakMap<Zombie, number>();

  private rideTowards(z: Zombie, aimX: number, aimZ: number, distance: number, dt: number) {
    const skating = z.ride === "skater";
    const passing = skating || z.ride === "cyclist";
    const turn = Math.atan2(aimX, aimZ) - z.facing;
    let delta = Math.atan2(Math.sin(turn), Math.cos(turn));
    let pass = this.passes.get(z) ?? 0;
    if (passing && pass === 0 && distance < 3.1 && Math.abs(delta) < .33) pass = distance + (skating ? 1.75 : 2.8);
    if (pass > 0) delta = 0;

    // Look ahead with the front of the equipment before committing to a turn.
    const clear = (heading: number) => this.walkable({
      x: z.x + .85 * Math.sin(heading), z: z.z + .85 * Math.cos(heading),
    });
    let avoiding = false;
    if (!clear(z.facing)) {
      pass = 0;
      const side = z.id % 2 ? 1 : -1;
      delta = [side*.65, -side*.65, side*1.35, -side*1.35, side*2.35]
        .find(angle => clear(z.facing + angle)) ?? side * Math.PI;
      avoiding = true;
    }
    const turnRate = avoiding ? 3.4 : passing ? 1.65 : 2.35;
    z.facing += Math.max(-turnRate*dt, Math.min(turnRate*dt, delta));
    const cornerSpeed = Math.max(.32, 1 - Math.abs(delta) * .28);
    const balance = 1 - .6 * (z.stumble?.remaining ?? 0) / stumbleDuration;
    const onSkates = skating && isRinkIce(z);
    const topSpeed = skating && !onSkates ? 1.45 : z.speed;
    const speed = topSpeed * cornerSpeed * balance * (passing ? 1 : Math.min(1, Math.max(0, distance - .55) * 1.8));
    const velocity = z.runVelocity ??= {x:0, z:0};
    const beforeX = z.x, beforeZ = z.z;
    this.moveWithTraction(z, velocity, speed*Math.sin(z.facing), speed*Math.cos(z.facing), skating ? 3.9 : passing ? 5.8 : 4.8, dt, onSkates);
    if (passing) this.passes.set(z, Math.max(0, pass - Math.hypot(z.x-beforeX, z.z-beforeZ)));
  }

  traceShot(angle = this.facing) {
    const dx = Math.sin(angle), dz = Math.cos(angle);
    let distance: number = weapons[this.weapon].range;
    let victim: Zombie | undefined;
    for (const zombie of this.zombies) {
      const x = zombie.x - this.player.x;
      const z = zombie.z - this.player.z;
      const along = x * dx + z * dz;
      const side = Math.abs(x * dz - z * dx);
      if (along < 0 || along >= distance || side > zombieTraits[zombie.kind].hitRadius) continue;
      distance = along;
      victim = zombie;
    }
    return { victim, distance, dx, dz };
  }

  private levelShot(angle: number): ShotPath {
    const { victim, distance, dx, dz } = this.traceShot(angle);
    return { to: { x: this.player.x + dx * distance, z: this.player.z + dz * distance },
      contact: victim ? { zombie: victim, zone: { part: "body" } } : undefined };
  }

  private shoot(trace?: TraceShot): Shot {
    this.ammo--;
    this.shotIn = weapons[this.weapon].interval;
    const firedWeapon = this.weapon;
    const depletedWeapon = !this.ammo && !this.reserveRounds ? firedWeapon : undefined;
    const profile = weapons[firedWeapon];
    this.recoil = profile.kick;
    const spread = this.spreadDegrees * Math.PI / 180;
    this.burstSpread = Math.min(profile.maxBloom, this.burstSpread + profile.bloom);
    this.recoveryAt = this.elapsed + profile.interval + .045;
    const radius = spread ? spread * Math.sqrt(this.random()) : 0;
    const bearing = radius ? this.random() * Math.PI * 2 : 0;
    const yawOffset = radius * Math.cos(bearing);
    const pitchOffset = radius * Math.sin(bearing);
    const tracePellet = (yaw: number, pitch: number) => trace
      ? trace(this.player, this.facing, profile.range, yaw, pitch)
      : this.levelShot(this.facing + yaw);
    const path = tracePellet(yawOffset, pitchOffset);
    let pellets: Impact[] | undefined;
    if (firedWeapon === "shotgun") {
      this.shotgunFiredAt = this.elapsed;
      // Trace the entire fan before applying damage so a defeated zombie still blocks this blast.
      const fan = [{ path, yaw: yawOffset }];
      const turn = this.random() * Math.PI * 2;
      for (let i=0; i<5; i++) {
        const direction = turn + i * Math.PI * 2 / 5;
        const radius = .036 + .016 * this.random();
        const yaw = yawOffset + Math.cos(direction) * radius;
        fan.push({ path: tracePellet(yaw, pitchOffset + Math.sin(direction) * radius), yaw });
      }
      pellets = fan.map(({ path, yaw }) => {
        if (path.contact && path.contact.zombie.health <= 0) path = { ...path, contact: undefined };
        return this.resolveAttack(path, this.facing+yaw, firedWeapon);
      });
    }
    this.forest.hearShot(path.muzzle ?? this.player);
    this.hunt.hear(path.muzzle ?? this.player,this.zombies);
    if (!this.ammo) {
      this.reload();
      if (!this.reloadTime) {
        const next = weaponPriority.find(id => {
          const stock = this.stocks.get(id);
          return stock && (stock.loaded || stock.reserveRounds);
        });
        if (next) this.equip(next);
      }
    }
    if (pellets) {
      const primary = pellets.find(hit => hit.killed) ?? pellets.find(hit => hit.hit) ?? pellets[0];
      return { ...primary, weapon: firedWeapon, depletedWeapon, pellets };
    }
    return { ...this.resolveAttack(path, this.facing + yawOffset, firedWeapon), depletedWeapon };
  }

  private tryShove(fire: boolean) {
    if (this.elapsed - this.shoveAt < shoveCooldown) return;
    let nearest: Zombie | undefined;
    let nearestDistance = Infinity;
    for (const z of this.zombies) {
      if (z.health <= 0 || z.push || z.reel || z.rising!==undefined) continue;
      const dx = z.x - this.player.x, dz = z.z - this.player.z;
      const distance = Math.hypot(dx, dz);
      const contactRange = z.kind === "brute" ? .88 : .86;
      if (distance >= nearestDistance || distance > contactRange + (fire ? .10 : 0)) continue;
      if (distance > contactRange && dx*Math.sin(this.facing) + dz*Math.cos(this.facing) < .5*distance) continue;
      // A mitten must be able to reach the zombie on this side of the scenery.
      const steps = Math.ceil(distance / .12);
      let clear = true;
      for (let i = 1; i < steps && clear; i++) {
        clear = this.walkable({x:this.player.x + dx*i/steps, z:this.player.z + dz*i/steps});
      }
      if (!clear) continue;
      nearest = z;
      nearestDistance = distance;
    }
    if (!nearest) return;
    this.shoveAt = this.elapsed;
    this.shoveHeading = nearestDistance > .001
      ? Math.atan2(nearest.x - this.player.x, nearest.z - this.player.z) : this.facing;
    const travel = nearest.kind === "brute" ? .25 : .42;
    this.shoveTargetId = nearest.id;
    // Plan the footholds against the same scenery as the actual retreat.
    const end = {x:nearest.x, z:nearest.z};
    const steps = Math.ceil(travel/.09);
    for (let i=0; i<steps; i++) this.move(end, Math.sin(this.shoveHeading)*travel/steps, Math.cos(this.shoveHeading)*travel/steps);
    nearest.push = {x:end.x-nearest.x, z:end.z-nearest.z, remaining:shoveDuration};
    delete nearest.attack;
    delete nearest.rush;
    delete nearest.runVelocity;
    this.forest.hit(nearest);
    this.clearFireRequest();
  }

  private resolveAttack(path: ShotPath, angle: number, weapon: Shot["weapon"]): Shot {
    const victim = path.contact?.zombie;
    if (victim && path.contact) {
      this.forest.hit(victim);
      const zone = path.contact.zone;
      victim.hitZone = zone;
      if (zone.part === "leg") victim.stumble = { side: zone.side, remaining: stumbleDuration };
      victim.flash = .22;
      victim.hitAngle = path.muzzle ? Math.atan2(path.to.x - path.muzzle.x, path.to.z - path.muzzle.z) : angle;
      if (zone.part === "head" && path.muzzle && path.to.y !== undefined) {
        const dx = path.to.x - path.muzzle.x, dz = path.to.z - path.muzzle.z;
        victim.hitElevation = Math.atan2(path.to.y - path.muzzle.y, Math.hypot(dx, dz));
      } else {
        victim.hitElevation = 0;
      }
      // Signed distance from the ray to the body, measured across the shot.
      victim.hitOffset = ((path.to.x - victim.x) * Math.cos(victim.hitAngle) - (path.to.z - victim.z) * Math.sin(victim.hitAngle)) / zombieTraits[victim.kind].hitRadius;
      victim.health = Math.max(0, victim.health - 1);
      if (victim.health > 0) loseBalance(victim);
      if (victim.health === 0) this.defeat(victim);
    }
    return {weapon, from: {...this.player}, ...path, hit: !!victim, killed: victim?.health === 0 ? victim : undefined};
  }

  private defeat(victim: Zombie) {
    this.zombies.splice(this.zombies.indexOf(victim), 1);
    this.kills++;
    // Only campaign enemies grant a grenade. A whole pack shares one drop window.
    if (victim.waveMember && victim.waveMember >= this.nextGrenadeWave) {
      this.grenadeDrop = {x:victim.x,z:victim.z};
      this.nextGrenadeWave = victim.waveMember + 4;
    }
    if (victim.waveMember && victim.waveMember >= this.nextBeltWave) {
      this.droppedMagazines.add({ x: victim.x, z: victim.z, weapon: "minigun" });
      this.nextBeltWave = victim.waveMember + 3;
    }
    const variation = zombieVariation(victim.id, this.crowdSeed);
    const profession = victim.ride ? undefined : zombieProfession(victim.kind, variation, victim.spawnWave);
    const carriesKit = !victim.ride && victim.kind === "walker" && variation.uniform && !profession;
    const ammoType = zombieGun(profession,victim.id,this.crowdSeed);
    let dropChance = .4;
    if (carriesKit) {
      const injured = (this.team ?? [this]).filter(hero => hero.health > 0 && hero.health <= santaMaxHealth - 20);
      dropChance = this.droppedMedkits.size >= injured.length ? 0 : injured.some(hero => hero.health <= 35) ? .45 : .18;
    }
    if ((ammoType || carriesKit) && chunkSeed(victim.id, this.crowdSeed, 4861) < dropChance * 2 ** 32) {
      const beside = { x: victim.x + .65 * Math.cos(victim.facing), z: victim.z - .65 * Math.sin(victim.facing) };
      const point = this.walkable(beside) ? beside : { x: victim.x, z: victim.z };
      if (ammoType) this.droppedMagazines.add({ ...point, weapon: ammoType });
      else this.droppedMedkits.add(point);
    }
  }

  throwGrenade(target: Point, room: Defense = this) {
    if (this.phase !== "playing" || !this.health || !this.grenades) return;
    const dx=target.x-this.player.x, dz=target.z-this.player.z;
    const distance=Math.hypot(dx,dz);
    if (!Number.isFinite(distance)) return;
    const scale=Math.min(1,10/Math.max(distance,.001));
    const to={x:this.player.x+dx*scale,z:this.player.z+dz*scale};
    room.grenadeFlights.push({from:{...this.player},to,age:0});
    this.grenades--;
  }

  private advanceGrenades(dt: number) {
    for (let i=this.grenadeFlights.length-1;i>=0;i--) {
      const flight=this.grenadeFlights[i];
      flight.age+=dt;
      if (flight.age < grenadeFlightTime) continue;
      this.grenadeFlights.splice(i,1);
      const at=flight.to;
      this.forest.hearShot(at);
      this.hunt.hear(at,this.zombies);
      const killed=this.zombies.filter(z=>distanceSquared(at,z)<=grenadeRadius**2 && clearPath(at,z,this.walkable));
      for (const victim of killed) {
        this.forest.hit(victim);
        victim.health=0;
        victim.hitAngle=Math.atan2(victim.x-at.x,victim.z-at.z);
        victim.hitElevation=.45;
        victim.hitOffset=0;
        victim.hitZone={part:"body"};
        this.defeat(victim);
      }
      this.grenadeBursts.push({at,killed});
    }
  }

  step(dt: number, input: DefenseInput, room?: Defense, team?: Defense[]): Shot | undefined {
    if (this.phase !== "playing") return;
    this.elapsed += dt;
    const recoveryTime = Math.max(0, Math.min(dt, this.elapsed - this.recoveryAt));
    this.burstSpread = Math.max(0, this.burstSpread - 8 * recoveryTime);
    const { move, aim, fire } = input;
    this.hurt = Math.max(0, this.hurt - dt);
    this.recoil = Math.max(0, this.recoil - dt * 13);
    // Carry fractional ticks through MPX bursts so 75 ms doesn't round up to 5 ticks at 60 Hz.
    const mpxBurst = this.weapon === "mp5" && fire && this.shotIn > 0;
    const carry = mpxBurst ? Math.min(1/60, Math.max(0, dt - this.shotIn)) : 0;
    this.shotIn = mpxBurst && this.shotIn <= dt + 1e-9 ? 0 : Math.max(0, this.shotIn - dt);
    this.grabbed=Math.max(0,this.grabbed-dt);
    const pace=playerSpeed*(1-.54*Math.min(1,this.grabbed/.18));
    this.moveWithTraction(this.player, this.velocity, move.x * pace, move.z * pace,
      move.x || move.z ? 20 : 29, dt, isRinkIce(this.player));
    const movingFraction = Math.min(1, Math.hypot(this.velocity.x, this.velocity.z) / playerSpeed);
    const targetSteadiness = 1 - movingFraction;
    this.steadiness += Math.max(-7 * dt, Math.min(2.4 * dt, targetSteadiness - this.steadiness));
    this.team = team;
    if (room) this.copyRoom(room);
    if (aim !== undefined) this.facing = aim;
    else if (Math.hypot(this.velocity.x, this.velocity.z) > .12) this.facing = Math.atan2(this.velocity.x, this.velocity.z);
    this.tryShove(fire);
    const shoving = this.elapsed - this.shoveAt < shoveRelease;
    this.advanceReload(dt, fire && !shoving);
    this.updateSupply();
    this.updateWeaponDrop(room?.wave);
    if (!room) this.advanceHorde(dt,move,[this]);
    if (this.weapon === "minigun") {
      const spinning = fire && !shoving && !this.reloadTime && this.ammo > 0;
      this.barrelSpin = spinning ? Math.min(1, this.barrelSpin + dt / .5) : Math.max(0, this.barrelSpin - dt / .3);
      if (this.barrelSpin < 1) return;
    }
    if (this.phase !== "playing" || shoving || (!fire && !this.queuedShotgunShot) || this.shotIn) return;
    this.clearFireRequest();
    if (this.reloadTime) return;
    if (this.ammo) {
      const shot = this.shoot(input.trace);
      if (shot.weapon === "mp5") this.shotIn -= carry;
      return shot;
    }
  }

  enemyShots: Shot[] = [];
  private gunTimers = new WeakMap<Zombie,{weapon: "ak" | "pistol"; wait: number; remaining: number} | null>();

  private rangedAttack(z: Zombie, target: Defense, team: Defense[], dt: number) {
    let gun = this.gunTimers.get(z);
    if (gun === undefined) {
      const role = zombieProfession(z.kind,zombieVariation(z.id,this.crowdSeed), z.spawnWave);
      const weapon = zombieGun(role,z.id,this.crowdSeed);
      gun = weapon ? {weapon,remaining:0,wait:.35 + 2.4*this.random()} : null;
      this.gunTimers.set(z,gun);
    }
    if (!gun) return false;
    if (gun.remaining && z.gunAim === undefined) {
      gun.remaining = 0;
      gun.wait = 3 + 2*this.random();
    }
    gun.wait = Math.max(0,gun.wait-dt);
    if (distanceSquared(z,target.player) < 2.5**2 || !inStrikeArc(z,target.player,10) || !target.health) {
      delete z.gunAim;
      return false;
    }
    if (gun.wait > 0) return gun.remaining > 0;
    if (z.gunAim === undefined) {
      z.gunAim = 0;
      z.facing = Math.atan2(target.player.x-z.x,target.player.z-z.z);
      z.runVelocity = undefined;
    }
    z.gunAim += dt;
    if (z.gunAim < .85) return true;
    const followUp = gun.remaining > 0;
    if (followUp) gun.remaining--;
    else if (gun.weapon === "ak") {
      const burstRoll = this.random();
      gun.remaining = burstRoll < .12 ? 2 : burstRoll < .35 ? 1 : 0;
    }
    if (gun.remaining) gun.wait = .18;
    else {
      delete z.gunAim;
      gun.wait = 3 + 2*this.random();
    }
    const angle = z.facing + (this.random()-.5)*(followUp ? 1.05 : .8);
    const dx = Math.sin(angle), dz = Math.cos(angle);
    const from = {x:z.x+.4*dx,z:z.z+.4*dz};
    let range = 11;
    for (let r=.1;r<=range;r+=.2) {
      const point = {x:from.x+r*dx,z:from.z+r*dz};
      if (!this.walkable(point)) { range=r; break; }
      const hit = team.find(hero => hero.health && distanceSquared(point,hero.player)<.35**2);
      if (hit) {
        range=r;
        if (!hit.hurt) {
          hit.health = Math.max(0,hit.health-8);
          hit.hurt = .85;
          if (!hit.health && team.length===1) hit.phase="lost";
        }
        break;
      }
    }
    this.enemyShots.push({shooterZombieId:z.id,weapon:gun.weapon,from,to:{x:from.x+range*dx,z:from.z+range*dz},hit:false});
    return true;
  }

  advanceHorde(dt: number, move: Point, team: Defense[]) {
    const anchor = team[0];
    this.team = team;
    this.advanceGrenades(dt);
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      if (!(this.wave === finalWave && this.zombies[i].waveMember) && this.zombies[i].restingGroup === undefined && team.every(p => distanceSquared(p.player, this.zombies[i]) > pursuitRadius ** 2)) this.zombies.splice(i, 1);
    }
    for (const hero of team) this.populateRink(hero.player);
    this.forest.update(anchor.player, this.zombies, this.canEnter, this.walkable,
      ({point,kind,facing}) => this.makeZombie(point, kind, facing, 1),team);
    const chasing = this.zombies.reduce((n, z) => n + Number(z.soundTarget !== undefined ||
      (z.restingGroup === undefined && (!z.searching || z.waveMember !== undefined))), 0);
    const arrival = this.waves.next(dt, anchor.player, move, chasing < this.waves.pursuitLimit, this.canEnter);
    if (arrival) {
      const {x,z,kind,pace} = arrival;
      const zombie = this.makeZombie({x,z}, kind, Math.atan2(anchor.player.x-x, anchor.player.z-z), pace);
      zombie.waveMember = this.wave;
      if (arrival.ride) {
        zombie.ride = arrival.ride;
        delete zombie.biter;
        zombie.speed = (arrival.ride === "cyclist" ? 4.65 : 3.25) * pace;
      }
      this.zombies.push(zombie);
    }
    if (this.waves.finished && !this.waveEnemiesAlive && team.some(hero => hero.health > 0)) {
      this.phase = "won";
      return;
    }
    // Predict from actual travel, including braking and collisions with trees.
    const blend = 1 - Math.exp(-dt * 3);
    this.travel.x += (anchor.velocity.x - this.travel.x) * blend;
    this.travel.z += (anchor.velocity.z - this.travel.z) * blend;
    const travelSpeed = Math.hypot(this.travel.x, this.travel.z);
    for (const z of this.zombies) {
      z.previous ??= { x: z.x, z: z.z, facing: z.facing };
      z.previous.x = z.x;
      z.previous.z = z.z;
      z.previous.facing = z.facing;
      z.flash = Math.max(0, z.flash - dt);
      if (z.stumble) {
        z.stumble.remaining -= dt;
        if (z.stumble.remaining <= 0) z.stumble = undefined;
      }
      if (z.reel) {
        advanceRecoil(z,dt,this.walkable);
        continue;
      }
      if (z.push) {
        delete z.gunAim;
        const push = z.push;
        const before = retreatFraction(shoveDuration - push.remaining);
        push.remaining = Math.max(0, push.remaining - dt);
        const fraction = retreatFraction(shoveDuration - push.remaining) - before;
        const steps = Math.ceil(Math.hypot(push.x, push.z)*fraction/.10);
        for (let i = 0; i < steps; i++) this.move(z, push.x*fraction/steps, push.z*fraction/steps);
        if (!push.remaining) delete z.push;
        continue;
      }
      if (z.rising!==undefined) {
        if (z.restingGroup!==undefined && !z.soundTarget && !z.flash && !z.rising) continue;
        z.rising+=dt;
        if (z.rising<riseDuration) continue;
        delete z.rising;
      }
      const sound = z.soundTarget;
      const onIce = isRinkIce(z);
      if (z.restingGroup !== undefined && !sound) {
        if (onIce && z.runVelocity && (z.runVelocity.x || z.runVelocity.z)) {
          this.moveWithTraction(z, z.runVelocity, 0, 0, 7.5, dt, true);
        } else {
          z.runVelocity = undefined;
          this.wander(z, dt);
        }
        continue;
      }
      const nearest = team.reduce((a,b) => distanceSquared(a.player,z) <= distanceSquared(b.player,z) ? a : b);
      if (!sound && !z.ride && !z.attack && this.rangedAttack(z,nearest,team,dt)) continue;
      const moving = Math.hypot(nearest.velocity.x,nearest.velocity.z)>2;
      const hunt = !sound && !z.ride && !this.gunTimers.get(z)
        ? this.hunt.track(z,nearest.player,nearest.injury,moving,dt,this.walkable) : undefined;
      if (z.searching && !z.attack) {
        z.runVelocity=undefined;
        this.wander(z,dt);
        continue;
      }
      this.roaming.delete(z);
      const target = sound ?? hunt?.target ?? nearest.player;
      const tracking = !sound && (hunt?.pursuing ?? true);
      const dx = target.x - z.x;
      const dz = target.z - z.z;
      const distance = Math.hypot(dx, dz);
      if (sound && distance <= 1.4) {
        delete z.soundTarget;
        if (onIce && z.runVelocity) this.moveWithTraction(z, z.runVelocity, 0, 0, 7.5, dt, true);
        else z.runVelocity = undefined;
        continue;
      }
      // A pursuer needs a few strides to turn when Santa cuts across its path.
      // Keep the same side of the group across frames. Flankers aim across
      // Santa's route, while every fifth pursuer continues directly towards him.
      const lane = tracking && z.rush===undefined ? approachLanes[z.id % approachLanes.length] : 0;
      const far = Math.min(1, Math.max(0, (distance - 1.2) / 6));
      const forwardX = travelSpeed > .5 ? this.travel.x / travelSpeed : dx / Math.max(distance, .001);
      const forwardZ = travelSpeed > .5 ? this.travel.z / travelSpeed : dz / Math.max(distance, .001);
      const lead = Math.abs(lane) * far * (z.kind === "runner" ? 1.7 : 1.2);
      const across = lane * far * 4.3;
      const aimX = dx + this.travel.x * lead + forwardZ * across;
      const aimZ = dz + this.travel.z * lead - forwardX * across;
      const rink = this.skatingHomes.get(z);
      if (rink && distanceSquared(nearest.player,rink) > (roundRinkRadius+1.4)**2) {
        // Aim ahead on a small lap until someone approaches the ice.
        const angle = Math.atan2(z.x-rink.x,z.z-rink.z)+1.2;
        const tx = rink.x+1.8*Math.sin(angle)-z.x, tz = rink.z+1.8*Math.cos(angle)-z.z;
        this.passes.delete(z);
        this.rideTowards(z,tx,tz,Infinity,dt);
        delete z.attack;
        continue;
      }
      if (z.ride) {
        this.rideTowards(z, rink ? dx : aimX, rink ? dz : aimZ, distance, dt);
      } else {
        const turn = Math.atan2(aimX, aimZ) - z.facing;
        const shortestTurn = Math.atan2(Math.sin(turn), Math.cos(turn));
        const maxTurn = (distance < 2 ? 3.3 : 2.45) * dt;
        if (!z.attack || z.attack.age >= attacks[z.attack.style].impact) {
          z.facing += Math.max(-maxTurn, Math.min(maxTurn, shortestTurn));
        }
        const standOff = z.attack ? attacks[z.attack.style].reach - .09 : .72;
        if (distance > standOff || z.kind === "runner" || onIce) {
          const balance = (hunt?.speed ?? 1) * (1 - .72 * (z.stumble?.remaining ?? 0) / stumbleDuration);
          const stride = Math.min(distance - standOff, z.speed * balance * dt);
          const beforeX = z.x, beforeZ = z.z;
          // Spread the front row of a pack so individual pursuers stay visible.
          let steerX = Math.sin(z.facing), steerZ = Math.cos(z.facing);
          for (const other of this.zombies) {
            if (other === z) continue;
            const ox = z.x - other.x, oz = z.z - other.z;
            const gap = Math.hypot(ox, oz);
            if (gap > .001 && gap < 1.05) {
              const push = (1.05 - gap) * 1.65 / gap;
              steerX += ox * push;
              steerZ += oz * push;
            }
          }
          const magnitude = Math.max(1, Math.hypot(steerX, steerZ));
          if (z.kind === "runner" || onIce) {
            this.run(z, steerX / magnitude, steerZ / magnitude, distance - standOff, dt, balance, onIce);
          } else {
            this.move(z, steerX / magnitude * stride, steerZ / magnitude * stride);
            if (Math.hypot(z.x - beforeX, z.z - beforeZ) < stride * .25) {
              const side = z.id % 2 ? 1 : -1;
              this.move(z, -dz / distance * stride * side, dx / distance * stride * side);
            }
            // Carry the actual entry speed through the gate, including any sidestep.
            if (dt > 0 && isRinkIce(z)) z.runVelocity = {x:(z.x-beforeX)/dt, z:(z.z-beforeZ)/dt};
            else z.runVelocity = undefined;
          }
        } else {
          z.runVelocity = undefined;
        }
      }
      if (!z.attack) {
        const d = Math.hypot(nearest.player.x-z.x, nearest.player.z-z.z);
        if (!nearest.health || d > attacks.hockey.startRange || (hunt && !hunt.visible)) continue;
        const hockey = z.kind === "brute" && zombieProfession(z.kind, zombieVariation(z.id, this.crowdSeed), z.spawnWave) === "hockeyPlayer";
        const style = (z.ride === "cyclist" || z.ride === "skater") ? "cyclePass" : hockey ? "hockey" : z.kind;
        if (inStrikeArc(z, nearest.player, attacks[style].startRange)) {
          delete z.rush;
          z.attack = { style, age: 0 };
        }
        continue;
      }
      const attack = z.attack, timing = attacks[attack.style];
      const before = attack.age;
      attack.age += dt;
      if (before < timing.impact && attack.age >= timing.impact) {
        // Resolve once, even if a long step crosses both impact and recovery.
        let victim: Defense | undefined;
        for (const hero of team) {
          if (hero.health && inStrikeArc(z, hero.player, timing.reach) && clearPath(z,hero.player,this.walkable) &&
            (!victim || distanceSquared(hero.player,z) < distanceSquared(victim.player,z))) victim = hero;
        }
        if (victim && !victim.hurt) {
          victim.health = Math.max(0, victim.health - 16);
          victim.hurt = .85;
          if (z.biter && !z.ride) {
            victim.grabbed=.36;
            z.bloodied=true;
          }
          if (!victim.health) { victim.phase = "lost"; if (team.length === 1) return; }
        }
      }
      if (attack.age >= timing.repeat) delete z.attack;
    }
  }

  copyRoom(source: Defense) {
    this.zombies = source.zombies;
    this.forest = source.forest;
    this.hunt = source.hunt;
    this.ammoCrate = source.ammoCrate;
    this.weaponDrop = source.weaponDrop;
    this.grenadeDrop = source.grenadeDrop;
    this.nextGrenadeWave = source.nextGrenadeWave;
    this.supplyIndex = source.supplyIndex;
    this.nextBeltWave = source.nextBeltWave;
    this.nextSupply = source.nextSupply;
    this.nextWeaponTime = source.nextWeaponTime;
    this.kills = source.kills;
    this.droppedMagazines = source.droppedMagazines;
    this.droppedMedkits = source.droppedMedkits;
  }

  playerState() {
    return { player: this.player, grenades: this.grenades, facing: this.facing, health: this.health, hurt: this.hurt,
      weapon: this.weapon, barrelSpin: this.barrelSpin, loaded: this.ammo, reserve: this.reserveRounds, reloadTime: this.reloadTime,
      shoveTargetId: this.shoveTargetId, shoveAt: this.shoveAt, shoveHeading: this.shoveHeading, recoil: this.recoil, steadiness: this.steadiness, swing: this.shotIn, elapsed: this.elapsed };
  }

  applyPlayer(state: ReturnType<Defense["playerState"]>) {
    const { loaded, reserve, swing, ...fields } = state;
    Object.assign(this, fields);
    this.shotIn = swing;
    this.stocks.set(state.weapon, {loaded, reserveRounds: reserve});
  }

  applyWave(number: number, seed: number, pending: number) {
    this.waves.pending = pending;
    this.waves.number = number;
    this.crowdSeed = seed;
  }
}

import { TreeDamage } from "../src/tree-damage.ts";
import { FixtureDamage } from "../src/snowman-damage.ts";
import { CarDamage } from "../src/car-damage.ts";
import { activateParkObject, isActive } from "../src/park-actions.ts";
import { Defense } from "../src/defense.ts";
import { WinterWorld, chunkSize, chunkAt, chunksNear, distanceSquared } from "../src/world.ts";
import { santaStart, heightAt, woodedCell, parkTree, parkFixtures, blocksPassage, fixtureSearchRadius } from "../src/park-layout.ts";

export const idle = () => ({move:{x:0,z:0},fire:false});
export function inputFrom(data) {
  if (!data || ![data.x,data.z,data.aim].every(Number.isFinite)) return;
  const length = Math.max(1,Math.hypot(data.x,data.z));
  return {move:{x:data.x/length,z:data.z/length}, aim:data.aim, pitch:Number.isFinite(data.pitch)?Math.max(-1.55,Math.min(1.55,data.pitch)):0, fire:data.fire === true};
}

function parkCollision(snowmen,treeDamage,world) {
  const cache = new Map();
  return p => {
    const cell = chunkAt(p);
    const key = cell.x + ":" + cell.z;
    let items = cache.get(key);
    if (!items) {
      const around = chunksNear({x:cell.x*chunkSize,z:cell.z*chunkSize},chunkSize);
      items = {trees:around.flatMap(c=>world.get(c).trees), fixtures:around.flatMap(parkFixtures)};
      if (cache.size >= 128) cache.delete(cache.keys().next().value);
      cache.set(key,items);
    }
    return items.trees.every(t=>treeDamage.fallen.has(t.id) || distanceSquared(p,t)>(.21+t.size*.18)**2)
      && items.fixtures.every(f=>distanceSquared(p,f)>fixtureSearchRadius**2 || snowmen.cleared(f) || !blocksPassage(p,f));
  };
}

export class Match {
  constructor() {
    this.carDamage = new CarDamage();
    this.snowmen = new FixtureDamage();
    this.breaks=[];
    this.snowmen.changed=(key,direction)=>this.breaks.push([key,direction]);
    this.treeDamage=new TreeDamage();
    this.forest=new WinterWorld(parkTree,woodedCell);
    this.treeFalls=[];
    this.walkable = parkCollision(this.snowmen,this.treeDamage,this.forest);
    this.world = new Defense(this.walkable, Math.random, undefined, this.snowmen);
    Object.assign(this.world.player,santaStart());
    this.world.start();
    this.players = new Map();
    this.shots = [];
    this.parkActions = [];
    this.over = false;
  }
  join(id) {
    if (this.over || this.players.size >= 4) return false;
    const hero = new Defense(this.walkable);
    const buddy = [...this.players.values()].find(p=>p.hero.health>0);
    Object.assign(hero.player,buddy?.hero.player ?? this.world.player);
    hero.start();
    hero.crowdSeed = this.world.crowdSeed;
    hero.elapsed = this.world.elapsed;
    this.players.set(id,{id,hero,input:idle(),last:0});
    return true;
  }
  throwGrenade(id,target) {
    const hero=this.players.get(id)?.hero;
    if (!this.over && hero && Number.isFinite(target?.x) && Number.isFinite(target?.z))
      hero.throwGrenade(target,this.world);
  }
  interact(id) {
    const hero = this.players.get(id)?.hero;
    if (hero?.health > 0 && !this.over) activateParkObject(this.parkActions,hero.player,this.world.elapsed);
  }
  step(dt) {
    if (this.over) return;
    this.world.elapsed += dt;
    this.parkActions = this.parkActions.filter(a => isActive(a,this.world.elapsed));
    const live = [...this.players.values()].filter(p=>p.hero.health>0);
    if (!live.length) { this.over = true; return; }
    const team=live.map(p=>p.hero);
    for (const p of live) {
      if (Date.now()-p.last>500) p.input=idle();
      let scenery;
      const trace = (origin,facing,range,yaw=0,spreadPitch=0) => {
        const {victim,distance,dx,dz}=p.hero.traceShot(facing+yaw);
        const pitch=(p.input.pitch??0)+spreadPitch, horizontal=Math.cos(pitch);
        const muzzle={...origin,y:heightAt(origin.x,origin.z)+1.2};
        const dir={x:dx*horizontal,y:Math.sin(pitch),z:dz*horizontal};
        const victimHeight=victim && muzzle.y+Math.tan(pitch)*distance-heightAt(victim.x,victim.z);
        const inPath=victim && victimHeight>=0 && victimHeight<=2.1 && distance<=horizontal*range;
        const limit=inPath ? distance/horizontal : range;
        scenery??=chunksNear(origin,range+2.3).flatMap(parkFixtures);
        const car=this.carDamage.pick(scenery,muzzle,dir,limit);
        const structure=this.snowmen.pickStructure(scenery,muzzle,dir,car?.distance ?? limit);
        if(structure)return {muzzle,to:structure.point};
        if(car)return {muzzle,to:car.hit.point,carHit:car.hit};
        return {muzzle,to:{x:origin.x+dir.x*limit,y:muzzle.y+dir.y*limit,z:origin.z+dir.z*limit},
          contact:inPath?{zombie:victim,zone:{part:"body"}}:undefined};
      };
      const shot = p.hero.step(dt,{...p.input,trace},this.world,team);
      this.world.copyRoom(p.hero);
      if (shot) {
        for(const impact of shot.pellets??[shot]){
          if(impact.muzzle && impact.to.y!==undefined) {
            const fall=this.treeDamage.shoot(this.forest,shot.weapon,impact.muzzle,impact.to);
            if(fall)this.treeFalls.push(fall);
          }
          if(impact.carHit)this.carDamage.record(impact.carHit);
          if(impact.muzzle && impact.to.y!==undefined && shot.weapon!=="stick" && shot.weapon!=="axe")this.snowmen.shoot(impact.muzzle,impact.to);
        }
        this.shots.push({id:p.id,shot});
      }
    }
    this.world.advanceHorde(dt,live[0].input.move,team);
    for (const shot of this.world.enemyShots.splice(0)) this.shots.push({id:"horde",shot});
    this.over = this.world.phase === "won" || live.every(p=>!p.hero.health);
  }
  snapshot() {
    const w=this.world;
    return {players:Object.fromEntries([...this.players].map(([id,p])=>[id,p.hero.playerState()])),
      breaks:this.breaks.splice(0), treeFalls:this.treeFalls.splice(0), parkActions:this.parkActions, zombies:w.zombies, kills:w.kills, wave:w.wave, pending:w.pendingArrivals, seed:w.crowdSeed, over:this.over, won:w.phase === "won",
      grenadeFlights:w.grenadeFlights, grenadeBursts:w.grenadeBursts.splice(0),
      drops:{grenade:w.grenadeDrop,ammoCrate:w.ammoCrate,weaponDrop:w.weaponDrop,medkits:[...w.droppedMedkits],magazines:[...w.droppedMagazines]}, shots:this.shots.splice(0)};
  }
}

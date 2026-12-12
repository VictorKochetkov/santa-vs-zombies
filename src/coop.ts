import type { TreeFall } from "./tree-damage";
import type { Damage } from "./car-damage";
import type { ParkAction } from "./park-actions";
import type {AmmoPickup,Defense,Shot,Zombie} from "./defense";
import type {Point} from "./world";

export type HeroState = ReturnType<Defense["playerState"]>;
type Snapshot = {
  players:Record<string,HeroState>; zombies:Zombie[]; kills:number; wave:number; pending:number; seed:number; over:boolean; won?:boolean;
  grenadeFlights?:Defense["grenadeFlights"];
  grenadeBursts?:Defense["grenadeBursts"];
  drops:{grenade?:Point;ammoCrate?:AmmoPickup;weaponDrop?:Defense["weaponDrop"];medkits:Point[];magazines:AmmoPickup[]};
  breaks?:[string,Point & {y:number}][];
  treeFalls?:TreeFall[];
  parkActions?:ParkAction[];
  shots:{id:string;shot:Shot}[];
};

function syncDrops<T extends Point>(target:Set<T>, incoming:T[]) {
  const keys=new Map(incoming.map(p=>[p.x+":"+p.z+":"+("weapon" in p ? p.weapon : ""),p]));
  for(const old of target)if(!keys.delete(old.x+":"+old.z+":"+("weapon" in old ? old.weapon : "")))target.delete(old);
  for(const p of keys.values())target.add(p);
}

export class Coop {
  socket?:WebSocket;
  id="";
  heroes:Record<string,HeroState>={};
  previousHeroes:Record<string,HeroState>={};
  lastSnapshot=0;
  countdown=0;
  reload=false;
  cycle=false;
  interact=false;
  grenade?:Point;
  get connected(){return !!this.socket;}
  connect(room:string|null,onJoin:(code:string,cars:[string,Damage][],broken:string[],falls:TreeFall[])=>void,receive:(s:Snapshot)=>void,closed:()=>void) {
    if(this.socket)return;
    const url=new URL("/coop",location.href);
    url.protocol=location.protocol==="https:"?"wss:":"ws:";
    if(room)url.searchParams.set("room",room);
    const socket=this.socket=new WebSocket(url);
    socket.onmessage=event=>{
      const data=JSON.parse(event.data);
      if(data.room){this.id=data.id;onJoin(data.room,data.cars??[],data.broken??[],data.treeFalls??[]);return;}
      this.previousHeroes=this.heroes;
      this.heroes=data.players;
      this.lastSnapshot=performance.now();
      receive(data);
    };
    socket.onclose=()=>{this.grenade=undefined;this.socket=undefined;this.heroes={};this.previousHeroes={};closed();};
  }
  send(dt:number,move:Point,aim:number,fire:boolean,pitch:number){
    this.countdown-=dt;
    if(this.countdown>0 || this.socket?.readyState!==WebSocket.OPEN)return;
    this.countdown=1/30;
    this.socket.send(JSON.stringify({...move,aim,fire,pitch,grenade:this.grenade,reload:this.reload,cycle:this.cycle,interact:this.interact}));
    this.grenade=undefined;
    this.reload=this.cycle=this.interact=false;
  }
  apply(game:Defense,s:Snapshot) {
    const local=s.players[this.id];
    if(!local)return;
    game.applyPlayer(local);
    game.phase=s.won?"won":s.over?"lost":"playing";
    game.applyWave(s.wave,s.seed,s.pending);
    game.kills=s.kills;
    const old=new Map(game.zombies.map(z=>[z.id,z]));
    game.zombies=s.zombies.map(z=>{
      const prev=old.get(z.id);
      if(!prev)return z;
      const previous={x:prev.x,z:prev.z,facing:prev.facing};
      // Models retain a reference to their zombie throughout its life.
      for(const field of ["push","reel","stumble","soundTarget","restingGroup","attack","gunAim","rush","rising","searching"] as const) delete prev[field];
      return Object.assign(prev,z,{previous});
    });
    game.grenadeDrop=s.drops.grenade;
    game.grenadeFlights=s.grenadeFlights ?? [];
    game.grenadeBursts.push(...s.grenadeBursts ?? []);
    game.ammoCrate=s.drops.ammoCrate; game.weaponDrop=s.drops.weaponDrop;
    syncDrops(game.droppedMedkits,s.drops.medkits); syncDrops(game.droppedMagazines,s.drops.magazines);
  }
}

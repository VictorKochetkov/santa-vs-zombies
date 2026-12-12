import type { Defense, Shot, Zombie } from "./defense.ts";
import { santaMaxHealth } from "./defense.ts";
import { zombieProfession, zombieVariation } from "./zombie-variation.ts";

export const careerKey = "santa-vs-zombie.career.v1";
function blank() {
  return {
    xp: 0, best: 0, kills: 0, runners: 0, brutes: 0, skiers: 0, cyclists: 0, skaters: 0, hockey: 0,
    waves: 0, clean: 0, streak: 0, metres: 0, cars: 0, lamps: 0, snowmen: 0, closeCalls: 0, wins: 0,
  };
}
export type Stats = ReturnType<typeof blank>;
export type Medal = {
  id: string; ru: string; en: string; target: number;
  metric: Exclude<keyof Stats, "best" | "xp" | "hockey"> | "sports"; secret?: boolean;
};
function goal(metric: Medal["metric"], target: number, ru: string, en: string, secret=false): Medal {
  return {id:metric+"-"+target,metric,target,ru,en,secret};
}

// The star has its own socket above the branches.
export const medals = [
  goal("wins",1,"Рождество спасено","Christmas saved"),
  goal("kills",1,"Первый рабочий день","First day on the job"),
  goal("kills",25,"Снежный патруль","Snow patrol"),
  goal("kills",100,"Первая сотня","First hundred"),
  goal("kills",1000,"Тысячник","A thousand down"),
  goal("kills",5000,"Страж парка","Park guardian"),
  goal("runners",10,"Догонялки","Catch me"),
  goal("runners",100,"Спринтер","Sprinter"),
  goal("brutes",1,"Большая встреча","Big encounter"),
  goal("brutes",25,"Тяжёлый вес","Heavyweight"),
  goal("skiers",1,"Лыжня","Ski trail"),
  goal("cyclists",1,"Последний круг","Last lap"),
  goal("skaters",1,"Тонкий лёд","Thin ice"),
  goal("sports",4,"Зимняя Олимпиада","Winter games"),
  goal("waves",1,"Первый рубеж","First line"),
  goal("waves",5,"Праздник продолжается","Still celebrating"),
  goal("waves",10,"Экватор","Halfway there"),
  goal("waves",15,"До рассвета","Until dawn"),
  goal("clean",1,"Как по маслу","Smooth sailing"),
  goal("clean",3,"Хладнокровный","Cool head"),
  goal("clean",5,"Ледяная выдержка","Ice in the veins"),
  goal("streak",5,"В ударе","On a roll"),
  goal("streak",10,"Мороз крепчает","Deep freeze"),
  goal("streak",30,"Ни царапины","Not a scratch"),
  goal("metres",100,"Прогулка","A short walk"),
  goal("metres",1000,"По следам","On the trail"),
  goal("metres",10000,"Северный олень","Reindeer"),
  goal("cars",25,"Автомеханик","Mechanic"),
  goal("snowmen",10,"Похититель Рождества","Christmas thief",true),
  goal("lamps",20,"Тёмная ночь","Silent night",true),
  goal("closeCalls",1,"На волоске","By a thread",true),
  goal("wins",10,"Легенда Северного полюса","North Pole legend"),
];

export function value(stats: Stats, medal: Medal) {
  if (medal.metric === "sports") return [stats.skiers,stats.cyclists,stats.skaters,stats.hockey].filter(Boolean).length;
  return Math.floor(stats[medal.metric]);
}

export function level(xp: number) {
  // Level 2 takes 500 XP, then each level costs 250 more.
  const index = Math.floor((Math.sqrt(9+4*xp/125)-3)/2);
  return {number:index+1, progress:xp-125*index*(index+3), cost:500+index*250};
}

type Frame = Pick<Defense,"player"|"health"|"wave"|"hurt"|"crowdSeed"|"grenadeBursts"|"elapsed">;
type Store = Pick<Storage,"getItem"|"setItem">;
export class Career {
  stats = blank();
  dates: Record<string,number> = {};
  earned: Medal[] = [];
  score = 0;
  startXP = 0;
  record = false;
  active = false;
  saved = true;
  private wave = 0;
  private health = 0;
  private hurt = 0;
  private x = 0;
  private z = 0;
  private hit = false;
  private clean = 0;
  private streak = 0;
  private cars = new Set<string>();
  private lastWrite = 0;
  private dirty = false;
  private store?: Store;

  constructor(storage?: Store) {
    try {
      this.store = storage ?? localStorage;
      const raw = this.store.getItem(careerKey);
      if (!raw) return;
      const data = JSON.parse(raw);
      for (const k of Object.keys(this.stats) as (keyof Stats)[]) {
        const n=data?.stats?.[k];
        if (Number.isFinite(n) && n>=0 && n<=Number.MAX_SAFE_INTEGER) this.stats[k]=n;
      }
      for (const m of medals) {
        const date=data?.dates?.[m.id];
        if (Number.isSafeInteger(date) && date>0 && date<=8.64e15) this.dates[m.id]=date;
      }
    } catch { this.saved=false; }
  }

  start(game: Frame) {
    this.wave=game.wave;
    this.health=game.health;
    this.hurt=game.hurt;
    this.x=game.player.x;
    this.z=game.player.z;
    this.hit=this.record=false;
    this.score=this.clean=this.streak=this.lastWrite=0;
    this.cars.clear();
    this.earned=[];
    this.startXP=this.stats.xp;
    this.active=true;
  }

  private award(points: number) {
    this.score+=points;
    this.stats.xp+=points;
    if (this.score>this.stats.best) {
      this.record=true;
      this.stats.best=this.score;
    }
    this.dirty=true;
  }

  private defeat(z: Zombie, seed: number) {
    const s=this.stats;
    s.kills++;
    if (z.kind==="runner") s.runners++;
    if (z.kind==="brute") {
      s.brutes++;
      if (zombieProfession(z.kind,zombieVariation(z.id,seed),z.spawnWave)==="hockeyPlayer") s.hockey++;
    }
    if (z.ride==="skier") s.skiers++;
    if (z.ride==="cyclist") s.cyclists++;
    if (z.ride==="skater") s.skaters++;
    const points=z.ride ? 25 : {walker:10,runner:15,brute:30}[z.kind];
    const multiplier=this.streak>=10 ? 3 : this.streak>=5 ? 2 : 1;
    this.award(points*multiplier);
    s.streak=Math.max(s.streak,++this.streak);
  }

  private passWave() {
    this.stats.waves=Math.max(this.stats.waves,this.wave);
    this.award(100);
    if (!this.hit) {
      this.award(250);
      this.stats.clean=Math.max(this.stats.clean,++this.clean);
    } else this.clean=0;
    if (this.health>0 && this.health<santaMaxHealth*.1) this.stats.closeCalls++;
    this.hit=false;
  }

  step(game: Frame, shot: Shot | undefined, firstBurst: number) {
    if (!this.active) return;
    const distance=Math.hypot(game.player.x-this.x,game.player.z-this.z);
    this.x=game.player.x;
    this.z=game.player.z;
    if (distance>0) {
      this.stats.metres+=distance;
      this.dirty=true;
    }
    if (game.wave>this.wave) {
      this.passWave();
      this.wave=game.wave;
    }
    if (game.health<this.health || game.hurt>this.hurt) {
      this.hit=true;
      this.streak=0;
    }
    this.health=game.health;
    this.hurt=game.hurt;
    for (let i=firstBurst;i<game.grenadeBursts.length;i++)
      for (const z of game.grenadeBursts[i].killed) this.defeat(z,game.crowdSeed);
    if (shot) for (const impact of shot.pellets ?? [shot]) {
      if (impact.killed) this.defeat(impact.killed,game.crowdSeed);
      if (impact.carHit && !this.cars.has(impact.carHit.key)) {
        this.cars.add(impact.carHit.key);
        this.stats.cars++;
        this.dirty=true;
      }
    }
    if (game.elapsed-this.lastWrite>=3) {
      this.save();
      this.lastWrite=game.elapsed;
    }
  }

  broken(kind:string) {
    if (!this.active) return;
    if (kind==="lamp") this.stats.lamps++;
    else if (kind==="snowman") this.stats.snowmen++;
    else return;
    this.dirty=true;
  }

  finish(won:boolean) {
    if (!this.active) return;
    this.active=false;
    if (won) {
      this.passWave();
      this.stats.wins++;
      this.award(3000);
    }
    this.save();
  }

  save() {
    if (!this.dirty) return;
    for (const m of medals) {
      if (this.dates[m.id] || value(this.stats,m)<m.target) continue;
      this.dates[m.id]=Date.now();
      this.earned.push(m);
    }
    try {
      if (!this.store) return;
      this.store.setItem(careerKey,JSON.stringify({stats:this.stats,dates:this.dates}));
      this.saved=true;
      this.dirty=false;
    } catch { this.saved=false; }
  }

  next() {
    return medals.filter(m=>!m.secret && !this.dates[m.id])
      .sort((a,b)=>value(this.stats,b)/b.target-value(this.stats,a)/a.target || Number(a.metric==="wins")-Number(b.metric==="wins") || a.target-b.target)[0];
  }
}

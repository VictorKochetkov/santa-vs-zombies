import { Career, level, medals, value, type Medal } from "./career";
import { language, tr } from "./locale";
import "./career.css";

function title(m:Medal) { return tr(m.ru,m.en); }
function condition(m:Medal) {
  return {
    kills:tr("Зомби побеждено","Zombies defeated"),
    runners:tr("Бегуны","Runners"), brutes:tr("Тяжёлые зомби","Brutes"),
    skiers:tr("Лыжники","Skiers"), cyclists:tr("Велосипедисты","Cyclists"), skaters:tr("Конькобежцы","Skaters"),
    sports:tr("Победи лыжника, велосипедиста, конькобежца и хоккеиста","Defeat a skier, cyclist, skater and hockey player"),
    waves:tr("Волн за игру","Waves in one run"), clean:tr("Волн подряд без урона","Consecutive waves without damage"),
    streak:tr("Зомби подряд без урона","Defeats in a row without damage"), metres:tr("Пройдено метров","Metres travelled"),
    cars:tr("Повреждено машин","Cars damaged"), lamps:tr("Разбито фонарей","Lamps broken"),
    snowmen:tr("Разрушено снеговиков","Snowmen destroyed"),
    closeCalls:tr("Заверши волну с менее чем 10% здоровья","Finish a wave below 10% health"),
    wins:tr("Победы в игре","Games won"),
  }[m.metric];
}

// Small line drawings for the milestone ornaments. All use the same 24-unit stamp.
function ornament(m:Medal,i:number) {
  if (i===0) return "★";
  const marks:Record<string,string>={
    sports:"M3 17h18q2 0 2-3M5 17V5h6v5l7 2q3 1 2 3H5M8 17v3m9-3v3M4 20h16",
    lamps:"M7 18l-2-10 7-5 7 5-2 10ZM5 8h14M8 21h8m-4-10v4",
    snowmen:"M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M6 16a6 5 0 1 0 12 0 6 5 0 1 0-12 0M5 5h14M7 15l-5-4m15 4 5-4",
    cars:"M4 17V11l3-6h10l3 6v6H4ZM4 11h16M6 17v3m12-3v3M7 14h1m8 0h1",
    metres:"M12 21V7M7 17l5-7 5 7ZM8 12l4-7 4 7M9 8l3-6 3 6",
    closeCalls:"M12 20 4 12C-2 4 9 1 12 8 15 1 26 4 20 12Z",
    wins:"M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z",
  };
  const path=marks[m.metric];
  if (path) return `<svg width="74%" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none"/></svg>`;
  return ["✶","❄","◆","✦","✳","❉","✷","✤"][Math.floor(i/4)];
}

const tree = `<svg viewBox="0 0 300 340" width="100%" aria-hidden="true">
  <ellipse cx="150" cy="317" rx="112" ry="12" fill="#112e2f"/>
  <path d="M139 277h22v42h-22" fill="#985937"/>
  ${[0,1,2,3,4].map(i=>`<g transform="translate(150 ${272-i*46}) scale(${1-i*.164} ${1-i*.09})">
    <path d="M0-103 Q-48 -29 -134 18 L-93 15 -104 26 -56 21 -62 31 -12 27 0 34 36 24 76 29 67 19 124 25 110 14 135 16Q55-19 0-103" fill="#0e3432"/>
    <path d="M0-108 Q-51 -35 -135 12 L-85 6 -94 14 -38 8 -48 18 10 9 47 15 42 6 103 13 91 5 134 12 Q55-28 0-108" fill="${i%2 ? "#346258":"#27534c"}"/>
    <path d="M-134 12 Q-75-19 -43-57 L-66-22 -50-28 -94 4 -87 0Z M134 12Q84-12 53-48L75-12 65-16 102 6Z" fill="#c6d6c8"/>
    <path d="M-100-5 Q0 48 100-5" fill="none" stroke="#eab662" stroke-width="3" stroke-dasharray="3 12" stroke-linecap="round"/>
  </g>`).join("")}
</svg>`;

const sockets = [[150,21]];
for(const [row,count] of [1,3,4,5,5,6,7].entries()) {
  for(let i=0;i<count;i++) {
    const offset=i-(count-1)/2;
    sockets.push([150+offset*35,61+row*37-3*Math.abs(offset)]);
  }
}

export function createCareerView(career:Career) {
  const result=document.querySelector<HTMLElement>("#run-result")!;
  const open=document.querySelector<HTMLButtonElement>("#album-open")!;
  const dialog=document.querySelector<HTMLDialogElement>("#album")!;
  const number=(n:number)=>n.toLocaleString(language);
  const progress=(m:Medal)=>number(Math.min(m.target,value(career.stats,m)))+" / "+number(m.target);
  const date=(m:Medal)=>new Date(career.dates[m.id]).toLocaleDateString(language,{day:"numeric",month:"short",year:"numeric"});
  const locked=tr("Секретная открытка","Secret postcard");
  function drawTree(mini=false) {
    return '<span class="fir">'+tree+medals.map((m,i)=>{
      const [x,y]=sockets[i];
      const earned=career.dates[m.id];
      const style=`left:${x/3}%;top:${y/3.4}%;--tint:${["#e5aa46","#ca4334","#69bcb5","#dd8940"][i%4]}`;
      const icon=ornament(m,i);
      if (!earned) return mini ? "" : `<i style="${style}"></i>`;
      const tag=mini ? "span" : "button";
      return `<${tag} style="${style}" data-index="${i}" aria-label="${title(m)}" title="${title(m)}">${icon}</${tag}>`;
    }).join("")+"</span>";
  }

  function showAlbum() {
    const earned=Object.keys(career.dates).length;
    const next=career.next();
    dialog.innerHTML=`
      <div class="album-head"><h2 id="album-title">${tr("Ёлка достижений","Achievement tree")} · ${earned}/${medals.length}</h2>
        <button class="close-album" aria-label="${tr("Закрыть","Close")}">×</button></div>
      <div class="album-body">
        <section class="night-card">${drawTree()}<div id="card-caption" aria-live="polite"></div></section>
        <section class="album-list">
          <details><summary>${tr("Как получить очки","How scoring works")}</summary>
          <p>${tr("Обычный зомби +10, бегун +15, тяжёлый +30, на транспорте или коньках +25. За волну +100, без урона ещё +250. Победа +3 000.","Walker +10, runner +15, brute +30, rider or skater +25. Wave +100, flawless bonus +250. Victory +3,000.")}</p>
          <p>${tr("После 5 зомби без урона за следующих даётся ×2, после 10 — ×3. Урон сбрасывает серию. Каждое очко даёт 1 XP.","After 5 defeats without damage, earn ×2 on the next ones. After 10 earn ×3. Damage resets the streak. Each point earns 1 XP.")}</p>
          </details>
          ${medals.map((m,i)=>{
            const got=career.dates[m.id], secret=m.secret && !got;
            return `<button data-index="${i}" class="album-row ${got?"earned":""}">
              <span>${got?"✦":String(i+1).padStart(2,"0")}</span>
              <span><strong>${secret ? locked : title(m)}</strong><small>${secret ? "···" : condition(m)+(got && m.target>1 ? " · "+number(m.target) : "")}</small></span>
              <small>${got ? date(m) : secret ? "?" : progress(m)}</small></button>`;
          }).join("")}
        </section>
      </div>`;
    const select=(i:number,scroll:boolean)=>{
      const m=medals[i], got=career.dates[m.id], secret=m.secret && !got;
      dialog.querySelector<HTMLElement>("#card-caption")!.innerHTML=`
        <small>${tr("Открытка","Postcard")} № ${String(i+1).padStart(2,"0")}</small>
        <strong>${secret ? locked : title(m)}</strong>
        ${secret ? tr("Условие откроется после получения","Revealed when unlocked") : condition(m)+" · "+progress(m)+(got ? "<br>"+date(m) : "")}`;
      dialog.querySelectorAll<HTMLElement>("[data-index]").forEach(node=>{
        const selected=Number(node.dataset.index)===i;
        node.setAttribute("aria-pressed",String(selected));
        if (scroll && selected && node.classList.contains("album-row")) node.scrollIntoView({block:"nearest"});
      });
    };
    dialog.querySelector<HTMLButtonElement>(".close-album")!.onclick=()=>dialog.close();
    dialog.querySelectorAll<HTMLButtonElement>("button[data-index]").forEach(node=>{
      node.onclick=()=>select(Number(node.dataset.index),!node.classList.contains("album-row"));
    });
    dialog.showModal();
    select(medals.indexOf(career.earned[0] ?? next ?? medals[0]),true);
  }
  open.onclick=showAlbum;

  return (mode:string,wave:number)=>{
    const ended=mode==="lost" || mode==="won";
    open.hidden=mode!=="ready" && !ended;
    result.hidden=!ended;
    if(open.hidden) return;
    const current=level(career.stats.xp);
    const previous=level(career.startXP);
    const next=career.next();
    const count=Object.keys(career.dates).length;
    const points=new Intl.PluralRules(language).select(career.score);
    const unit=tr(points==="one" ? "очко" : points==="few" ? "очка" : "очков","pts");
    const levelLabel=tr("Уровень ","Level ")+(ended && previous.number!==current.number ? previous.number+" → ":"")+current.number;
    open.innerHTML=`${drawTree(true)}<span class="career-meta">
      <strong>${levelLabel} <small>${number(current.progress)} / ${number(current.cost)} XP</small></strong>
      <progress value="${current.progress}" max="${current.cost}" aria-label="${levelLabel}"></progress>
      <span>${tr("Моя ёлка","My tree")} · ${count}/${medals.length} ↗</span>
      ${!ended ? `<small>${tr("Рекорд очков","Best score")} · ${number(career.stats.best)}</small>` : ""}
      ${career.saved ? "" : `<small>${tr("Прогресс только в этой вкладке","Progress only in this tab")}</small>`}
      </span>`;
    if(!ended) return;
    result.innerHTML=`
      <strong>${number(career.score)} ${unit} · +${number(career.score)} XP</strong>
      <small>${tr("Волна ","Wave ")}${wave} · ${career.record ? tr("Новый рекорд!","New record!") : tr("Рекорд ","Best ")+number(career.stats.best)}</small>
      ${career.earned.length ? `<b>✦ ${career.earned.slice(0,2).map(title).join(" · ")}${career.earned.length>2?" +"+(career.earned.length-2):""}</b>` : ""}
      ${next ? `<small>${tr("Ближайшая цель","Next goal")} · ${title(next)}<br>${condition(next)} · ${progress(next)}</small>` : ""}`;
  };
}

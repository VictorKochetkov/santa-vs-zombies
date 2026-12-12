import { Outfit, blend, cloth, fleece, plain, type Joint, type Patch, type Section } from "./character-surface";

export type Character = "santa" | "woman" | "man";

type Rig = {
  pelvis: Joint;
  chest: Joint;
  head: Joint;
  pack: Joint;
  limbs: {side:number; shoulder:Joint; elbow:Joint; wrist:Joint; hip:Joint}[];
};

// The portraits and jacket fronts use a separate atlas. Accessories use the
// same wool, leather and canvas as Santa so all three respond alike to light.
export function winterSurvivor(character: Exclude<Character,"santa">, rig: Rig) {
  const {pelvis,chest,head,pack,limbs}=rig;
  const woman=character==="woman";
  const details=new Outfit(), fabric=new Outfit();
  const front:Patch=woman ? [.003,.004,.496,.496] : [.504,.004,.997,.496];
  const back:Patch=woman ? [.111,.004,.223,.496] : [.53,.165,.691,.401];
  const face:Patch=woman ? [.004,.504,.495,.997] : [.505,.504,.996,.997];
  const dark="#414248", leather="#593e2c", amber="#dda95d";
  const body=(y:number)=>blend(pelvis,chest,(y-.9)/.32);
  const shell:Section[]=woman ? [
    [.744,.267,.19],[.777,.272,.194],[.849,.261,.18],[.912,.231,.163],
    [.99,.191,.142],[1.04,.196,.149],[1.12,.213,.164,.007],[1.19,.22,.178,.013],
    [1.25,.227,.174,.01],[1.32,.232,.153],[1.38,.228,.144],[1.428,.19,.114],[1.47,.108,.09],
  ] : [
    [.789,.254,.186],[.811,.266,.193],[.864,.27,.195],[.94,.247,.189],
    [1.02,.25,.183],[1.105,.252,.187],[1.18,.26,.19],[1.25,.267,.187],
    [1.33,.274,.167],[1.391,.255,.145],[1.435,.224,.119],[1.48,.106,.091],
  ];
  // Let each lifted thigh take the lower edge of the jacket with it. Fade
  // across the centre seam so the opposing rotations meet at the zipper.
  function jacket(y:number, angle:number) {
    if (y >= .9) return body(y);
    const side = Math.sin(angle);
    const leg = limbs[side < 0 ? 0 : 1];
    return blend(pelvis, leg.hip, (.9-y)/.17 * Math.min(1, Math.abs(side)*3));
  }
  for(const side of [-1,1]) {
    fabric.panel(0,shell,jacket,"#ffffff",side===1 ? front : back,{
      start:-side*Math.PI/2,span:Math.PI,sides:36,planarUV:true,wrinkles:.034,boxiness:.87,
    });
  }

  // A scarf fills the collar and closes the gap below the rotating jaw.
  const scarf=woman ? "#cb583d" : "#314454";
  details.panel(0,[[1.425,.079,.076],[1.497,.075,.071],[1.557,.082,.082]],
    y=>blend(chest,head,(y-1.45)/.06),"#ae755e",plain);
  details.panel(0,[[1.37,.187,.15],[1.415,.18,.165],[1.453,.157,.144],
    [1.469,.158,.147],[1.49,.132,.124],[1.506,.112,.099]],chest,scarf,cloth,{wrinkles:.074});
  const profile:Section[]=[
    [1.484,.045,.059,.049],[1.5,.068,.088,.035],[1.524,.089,.103,.023],
    [1.55,.099,.109,.016],[1.574,.108,.114,.009],[1.593,.113,.118,.006],
    [1.617,.112,.118,.002],[1.64,.111,.119],[1.659,.113,.118],[1.685,.114,.114],
    [1.713,.107,.11],[1.743,.09,.09],
  ];
  if(!woman) for(const section of profile) section[1]*=1.075;
  fabric.panel(0,profile,head,"#fff6ec",face,{start:-Math.PI/2,span:Math.PI,sides:40,
    wrinkles:.004,face:true,rowV:[0,.09,.2,.31,.43,.51,.63,.755,.84,.94,.98,1]});
  const hair=woman ? "#713c25" : "#463325";
  details.panel(0,profile,head,hair,fleece,{start:Math.PI/2,span:Math.PI,sides:26});
  if(woman) {
    // Rolled knit cuff, side locks and a plait tucked over the hood.
    const wool="#fff2d2";
    details.panel(0,[[1.684,.12,.123],[1.733,.135,.14,-.012],[1.765,.13,.137,-.019],
      [1.797,.105,.11,-.042],[1.828,.054,.052,-.063],[1.83,.012,.018,-.07]],
      head,wool,cloth,{sides:36,wrinkles:.049});
    details.panel(0,[[1.684,.127,.134,-.005],[1.692,.143,.145,-.008],
      [1.737,.144,.151,-.011],[1.746,.135,.143,-.014]],head,wool,cloth,{sides:40});
    for(const side of [-1,1]) {
      details.panel(side*.109,[[1.493,.01,.011,.051],[1.534,.021,.028,.032],
        [1.615,.024,.044,.018],[1.699,.023,.044,.008]],head,hair,fleece,{wrinkles:.1});
    }
    details.panel(0,[[1.223,.074,.047,-.144],[1.29,.16,.06,-.159],
      [1.37,.198,.084,-.131],[1.439,.161,.088,-.105],[1.472,.12,.057,-.094]],
      chest,"#418b96",cloth);
    for(const side of [-1,1]) {
      const braid:Section[]=Array.from({length:25},(_,i)=>{
        const t=i/24;
        return [1.147+.43*t,.013+.018*t,.016+.016*t,
          -.201-.063*Math.sin(t*Math.PI)+.096*t**5+side*.009*Math.sin(i*1.22),
          -.064*(1-t)+side*.019*Math.cos(i*1.22)];
      });
      details.panel(0,braid,y=>blend(chest,head,(y-1.44)/.13),side>0 ? "#9d5934":hair,fleece,{sides:10});
    }
    details.panel(-.057,[[1.167,.037,.027,-.214],[1.191,.035,.031,-.222]],chest,scarf,plain);
  } else {
    // Fur-lined ear flaps, folded visor and waxed canvas crown.
    details.panel(0,[[1.688,.131,.13],[1.741,.142,.145,-.01],[1.789,.127,.122,-.012],
      [1.81,.075,.078,-.009],[1.816,.018,.021]],head,dark,cloth,{boxiness:.73});
    details.panel(0,[[1.692,.129,.034,.093],[1.712,.144,.042,.097],
      [1.759,.137,.046,.092],[1.771,.108,.041,.087]],head,"#91745a",fleece,{boxiness:.55,wrinkles:.07});
    for(const side of [-1,1]) {
      details.panel(side*.124,[[1.49,.015,.039,-.018],[1.524,.031,.071,-.017],
        [1.651,.029,.091,-.005],[1.715,.021,.069,-.01]],head,"#4c4844",fleece);
      const strap:Section[]=shell.slice(4,-1).map(([y,rx,rz])=>{
        const x=side*(.139+.022*(y-1.02));
        return [y,.024,.013,rz*Math.sqrt(1-(x/rx)**2)+.008,x];
      });
      details.panel(0,strap,body,leather,plain,{sides:10,boxiness:.32});
      details.panel(side*.136,[[1.06,.032,.016,.163],[1.089,.032,.016,.166]],body,amber,plain,{boxiness:.3});
    }
    details.panel(0,[[.93,.149,.062,-.219],[.96,.202,.102,-.235],[1.27,.214,.108,-.23],
      [1.388,.191,.096,-.199],[1.405,.146,.071,-.185]],pack,"#666d4d",cloth,{boxiness:.38});
    details.panel(0,[[1.19,.204,.042,-.329],[1.21,.219,.045,-.329],
      [1.346,.218,.077,-.291],[1.399,.192,.087,-.244]],pack,"#808565",cloth,{boxiness:.45});
    for(const x of [-.12,.12]) {
      details.panel(x,[[.949,.019,.011,-.329],[1.186,.019,.012,-.36],
        [1.336,.019,.015,-.372],[1.398,.019,.025,-.302]],pack,leather,plain,{boxiness:.3});
      details.panel(x,[[1.146,.026,.014,-.362],[1.182,.026,.014,-.366]],pack,amber,plain,{boxiness:.28});
    }
  }

  for(const {side,shoulder,elbow,wrist} of limbs) {
    const arm=(y:number)=>y<.94 ? blend(wrist,elbow,(y-.86)/.075)
      : y<1.3 ? blend(elbow,shoulder,(y-1.045)/.133) : blend(shoulder,chest,(y-1.36)/.12);
    const sleeve:Section[]=[[.885,.057,.058,.008,side*.252],[.932,.074,.073,.008,side*.252],
      [1.024,.07,.075,.008,side*.251],[1.094,.076,.074,-.013,side*.249],
      [1.138,.071,.074,-.015,side*.246],[1.249,.084,.091,-.005,side*.231],
      [1.348,.088,.093,0,side*.219],[1.392,.083,.086,0,side*.203],
      [1.429,.055,.058,0,side*.18],[1.442,.021,.024,0,side*.166]];
    if(woman) for(const section of sleeve) { section[1]*=.9; section[2]*=.92; }
    fabric.panel(0,sleeve,arm,"#ffffff",back,{wrinkles:.065});
    details.panel(side*.252,[[.851,.051,.053,.01],[.877,.061,.063,.01],[.913,.063,.067,.01]],arm,dark,cloth);
    if(!woman) details.panel(side*.23,[[1.229,.092,.098],[1.263,.093,.101]],arm,"#e5dfbd",cloth);
  }
  return {details, fabric};
}

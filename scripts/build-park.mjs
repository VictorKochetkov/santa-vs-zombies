// Run node scripts/build-park.mjs to bake the park fixtures in metres, Y up.
import { glbWriter } from "./glb-writer.mjs";
import { Color3 } from "@babylonjs/core/Maths/math.color.js";

const materials=[
  ["Timber",0,.67],["Brass",.76,.29],["Canvas",0,.84],["Bulbs",0,.3],
  ["Snow",0,.95],["Kiosk paint",.04,.49],["Cast iron",.61,.46],
].map(([name,metallicFactor,roughnessFactor])=>({
  name,pbrMetallicRoughness:{metallicFactor,roughnessFactor},
  ...(name==="Bulbs" ? {emissiveFactor:[1,.56,.18]} : {}),
  ...(name==="Canvas" ? {doubleSided:true} : {}),
}));
const {Surface,range,addMesh,accessor,write}=glbWriter("Winter fair",materials);
const {cos,sin,PI}=Math, tau=2*PI;
const polar=(r,y,a)=>[r*cos(a),y,r*sin(a)];
const up=()=>[0,1,0],sides=[-1,1];
const gold="#efbe70",cream="#f6dfae",red="#972e33",pine="#225953",oak="#815033",ice="#e6edf1";

class Finish extends Surface {
  colors=[];
  tintedPatch(rows,cols,point,outward,tint) {
    this.grid(rows,cols,point,outward);
    for(const row of rows) for(const col of cols) this.colors.push(...tint(row,col).asArray());
  }
  patch(hex,...args) {
    this.grid(...args);
    const color=Color3.FromHexString(hex).toLinearSpace().asArray();
    while(this.colors.length<this.positions.length) this.colors.push(...color);
  }
  box(hex,x,y,z,w,h,d,roll=0) {
    const size=[w,h,d],rotate=([a,b,c])=>[a*cos(roll)-b*sin(roll),a*sin(roll)+b*cos(roll),c];
    for(let axis=0;axis<3;axis++) for(const side of sides) {
      const vector=(u,v)=>rotate([0,1,2].map(i=>
        size[i]*(i===axis ? side : i===(axis+1)%3 ? u : v)/2));
      this.patch(hex,sides,sides,(u,v)=>{
        const [a,b,c]=vector(u,v);
        return [x+a,y+b,z+c];
      },()=>vector(0,0));
    }
  }
  ball(hex,[x,y,z],w,h=w,d=w,n=8) {
    this.patch(hex,range(n/2).map(t=>(t-.5)*3.12),range(n).map(t=>tau*t),
      (v,a)=>[x+w*cos(v)*cos(a),y+h*sin(v),z+d*cos(v)*sin(a)],
      (v,a)=>polar(cos(v),sin(v),a),true);
  }
  // A turned profile, specified from bottom to top.
  lathe(hex,profile,n=48,x=0,z=0) {
    this.patch(hex,profile,range(n).map(t=>tau*t),
      ([r,y],a)=>[x+r*cos(a),y,z+r*sin(a)],(_,a)=>polar(1,0,a),true);
  }
}
function fixture(name,build) {
  const surfaces=materials.map(()=>new Finish());
  build(...surfaces);
  const primitives=[];
  surfaces.forEach((surface,index)=>{
    if(!surface.positions.length)return;
    const part=surface.primitive(index);
    part.attributes.COLOR_0=accessor(new Float32Array(surface.colors),3);
    primitives.push(part);
  });
  addMesh(name,primitives);
}

fixture("Carousel",(wood,metal,cloth,lights)=>{
  wood.lathe(red,[[1.83,.23],[1.91,.27],[1.92,.38],[1.86,.43]],64);
  metal.lathe(gold,[[1.91,.27],[1.935,.28],[1.935,.31],[1.91,.32]],64);
  // Darken the planks where they meet the drum, the pole sockets and the rim.
  const boards=["#a67750","#b78358","#9c6645","#ad7753","#b68052"].map(hex=>Color3.FromHexString(hex).toLinearSpace());
  wood.lathe("#533629",[[1.87,.38],[1.89,.414],[1.88,.427],[.36,.428]],64);
  for(let i=0;i<48;i++) {
    const a=i*tau/48;
    wood.tintedPatch([.39,.47,.68,1,1.18,1.36,1.78,1.86,1.88],[a,a+tau/48-.003],
      (r,t)=>polar(r,.433,t),up,(r,t)=>{
        const socket=Math.exp(-((r-1.18)**2+.36*sin(2*t)**2)/.024);
        return boards[i%boards.length].scale(.96-.55*socket-.7*Math.exp(-9*(r-.39))-.49*(r/1.88)**39);
      });
    lights.ball(cream,polar(1.923,.356,a),.024,.024,.024,6);
  }
  wood.lathe(pine,[[.43,.43],[.43,.55],[.35,.64],[.315,.8],[.315,2.15],[.43,2.35],[.48,2.67],[.28,2.82],[.22,3.36]],16);
  for(const h of [.52,.68,.81,2.12,2.32]) {
    const r=h<.6||h>2.28 ? .45 : .37;
    metal.lathe(gold,[[r-.06,h-.04],[r,h-.02],[r,h+.02],[r-.06,h+.04]],32);
  }
  for(let i=0;i<8;i++) {
    const a=i*tau/8;
    metal.lathe(gold,[[.028,.69],[.021,1.42],[.029,2.3]],8,.32*cos(a),.32*sin(a));
    metal.ball("#a6b5bd",polar(.312,1.47,a+PI/8),.102,.47,.102,12);
  }
  for(let i=0;i<4;i++) horse(i,wood,metal);

  // Canvas stretched over ribs. Snow settles in the slack folds near the eaves.
  const radius=t=>.075+2.01*t;
  const roof=(t,u)=>2.865+.65*(1-t)**1.7-.082*sin(u*PI)*t+
    .013*sin(PI*u)*sin(7*PI*u+2*t)*t**3;
  const frost=Color3.FromHexString("#d6e1e8").toLinearSpace();
  const panels=16, step=tau/panels;
  const seams=range(16);
  for(let i=0;i<panels;i++) {
    const a=i*step, color=["#873334","#dfc99e","#295550","#e5d2ad"][i%4];
    const dye=Color3.FromHexString(color).toLinearSpace();
    const drift=(t,u)=>{
      const angle=a+step*u;
      const edge=.858+.092*sin(3*angle)+.057*cos(7*angle)+.032*sin(33*angle+6*t);
      return Math.min(1,Math.max(0,(t-edge)*7))*sin(PI*u)**.68;
    };
    cloth.tintedPatch(seams,range(12),
      (t,u)=>polar(radius(t),roof(t,u)+.045*drift(t,u),a+step*u),up,(t,u)=>{
        const wear=.86+.09*sin(i*2.1)+.04*cos(21*t+9*u)-.34*Math.abs(2*u-1)**7;
        return Color3.Lerp(dye.scale(wear),frost,.78*drift(t,u)**1.55);
      });
    metal.patch("#c59351",seams,[-1,0,1],(t,u)=>polar(radius(t),roof(t,0)+.021*(1-Math.abs(u)),a+.016*u/radius(t)),up);
    const hem=u=>2.58-.118*sin(PI*u);
    const facing=(_,u)=>polar(1,0,a+step*u);
    wood.patch("#612528",[0,1],range(12),(v,u)=>polar(2.085,v?roof(1,u):hem(u),a+step*u),facing);
    wood.patch(i%2?pine:red,[0,1],range(12),(v,u)=>polar(2.096,v?2.716:hem(u)+.046,a+step*u),facing);
    metal.patch(gold,[0,.025],range(12),(v,u)=>polar(2.102,hem(u)+v,a+step*u),facing);
    metal.patch(gold,[0,.012],range(12),(v,u)=>polar(2.101,hem(u)+.122+v,a+step*u),facing);
    metal.ball(gold,polar(2.10,2.62,a),.036,.092,.036);
    for(const u of [.16,.5,.84]) lights.ball(cream,polar(2.106,hem(u)+.078,a+step*u),.04,.04,.04,6);
    for(const t of [.51,.75,.96]) lights.ball(cream,polar(radius(t),roof(t,0)+.028,a),.028,.028,.028,6);
  }
  metal.lathe(gold,[[2.06,2.72],[2.12,2.74],[2.12,2.775],[2.074,2.8]],64);
  metal.lathe(gold,[[.28,3.398],[.305,3.434],[.295,3.46],[.238,3.478],[.22,3.58],[.252,3.598],
    [.247,3.619],[.161,3.65],[.078,3.702],[.024,3.75],[.016,3.98]],32);
  wood.lathe(pine,[[.241,3.483],[.231,3.57]],32);
  for(let i=0;i<12;i++) lights.ball(cream,polar(.236,3.528,i*tau/12),.023,.023,.023,6);
  metal.ball(gold,[0,3.98,0],.049);
  cloth.patch(red,[0,1],range(10),(v,t)=>[.46*t,3.856+.19*(v-.5)*(1-.97*t)-.064*t,.068*sin(t*7)],()=>[0,0,1]);
});

// The horses face along the tangent. Loft varying elliptical sections for the
// chest, rump, face and neck and sweep rings along each bent leg.
function horse(i,wood,metal) {
  const a=i*PI/2, lift=i%2*.13;
  const local=(s,y,r=0)=>[(1.18+r)*cos(a)-s*sin(a),y+lift,(1.18+r)*sin(a)+s*cos(a)];
  const dir=(s,y,r)=>[r*cos(a)-s*sin(a),y,r*sin(a)+s*cos(a)];
  const coat=["#efd9b4","#ab6544","#e2e3dc","#b48058"][i],mane="#503228";
  const rings=range(12).map(t=>t*tau);
  const body=(color,rows)=>wood.patch(color,rows,rings,
    ([s,y,w,h],t)=>local(s,y+h*sin(t),w*cos(t)),(_,t)=>dir(0,sin(t),cos(t)),true);
  const limb=(color,rows,r=0)=>wood.patch(color,rows,rings,
    ([s,y,w,d=w],t)=>local(s+w*sin(t),y,r+d*cos(t)),(_,t)=>dir(sin(t),0,cos(t)),true);
  body(coat,[[-.42,1.13,.01,.02],[-.36,1.13,.132,.15],[-.26,1.14,.18,.183],[-.06,1.1,.16,.16],
    [.1,1.11,.179,.188],[.24,1.14,.154,.178],[.31,1.18,.04,.06]]);
  limb(coat,[[.17,1.12,.144],[.22,1.31,.14,.112],[.29,1.48,.098,.083],[.33,1.56,.064]]);
  body(coat,[[.23,1.51,.01,.025],[.3,1.5,.094,.124],[.39,1.49,.091,.093],[.53,1.4,.067,.062],[.56,1.4,.01,.02]]);
  limb(mane,[[-.59,.76,.01],[-.5,.86,.052],[-.47,1.08,.071],[-.37,1.21,.048]]);
  for(let j=0;j<6;j++) wood.ball(mane,local(.10+j*.031,1.29+j*.056),.062,.078,.062);
  for(const side of sides) {
    const r=side*.094;
    limb(coat,[[.297,1.57,.036],[.278,1.691,.004]],r*.58);
    wood.ball("#241714",local(.382,1.521,r*.94),.018);
    metal.ball(gold,local(.466,1.419,r*.77),.019);
    for(const leg of sides) {
      const s=leg*.231,k=s+leg*.089,foot=k+.105*side,h=.692+.074*side*leg;
      limb(coat,[[foot,h,.034],[k,.896,.044],[s,1.024,.073],[s,1.14,.067]],r);
      limb(mane,[[foot,h-.057,.051],[foot,h+.011,.04]],r);
    }
    // Saddle blanket, leather reins and a brass stirrup on either flank.
    const facing=()=>dir(0,0,side);
    const blanket=(v,t)=>local(-.061+.172*t,1.255-v*(.128+.073*(1-t*t)),side*(.183-.035*t*t+.014*v));
    wood.patch(i%2 ? pine:red,[0,.5,1],range(8).map(t=>2*t-1),blanket,facing);
    metal.patch(gold,[.86,.94],range(8).map(t=>2*t-1),(v,t)=>{
      const p=blanket(v,t);
      return p.map((n,k)=>n+.004*facing()[k]);
    },facing);
    wood.patch("#542e20",[-.011,.011],range(10),(v,t)=>
      local(.466-.44*t,1.419-.115*t-.105*sin(PI*t)+v,side*(.08+.115*t+.025*sin(PI*t))),facing);
    wood.patch("#482a20",[-.016,.016],[0,1],(v,t)=>local(-.04+v,1.272-.24*t,side*(.199+.018*t)),facing);
    metal.patch(gold,[.037,.051],range(12),(w,t)=>
      local(-.04+w*cos(t*tau),.995+1.22*w*sin(t*tau),side*.218),facing);
  }
  body("#62332a",[[-.231,1.32,.08,.042],[-.19,1.295,.17,.055],[-.05,1.275,.19,.04],[.116,1.317,.144,.04]]);
  const [x,,z]=local(0,0);
  metal.lathe(gold,[[.099,.43],[.09,.463],[.066,.48],[.066,.51],[.028,.57],[.028,2.51],
    [.056,2.6],[.045,2.86],[.084,2.924],[.082,3.019]],12,x,z);
}

fixture("Kiosk",(wood,metal,cloth,lights,snow,paint)=>{
  wood.box("#513c32",0,.133,0,2.27,.35,3.36);
  wood.box(oak,0,.31,0,2.3,.083,3.4);
  // Lapped siding with narrow shadow gaps, corner frames and gable infills.
  for(const s of sides) {
    const grey=["#ffffff","#e7e4d9","#f7f1e2","#efefe8"];
    for(let i=0;i<18;i++) {
      const z=(i-8.5)*.175,top=s>0?1:2.35;
      paint.box(grey[i%4],s*.991,(.33+top)/2,z,.119,top-.33,.171);
    }
    for(let i=0;i<12;i++){
      const x=(i-5.5)*.166,top=2.80-.379*Math.abs(x);
      paint.box(grey[i%4],x,(.33+top)/2,s*1.549,.162,top-.33,.135);
    }
    for(const x of [-1,1]) {
      wood.box("#c19061",x,1.29,1.562*s,.162,2.05,.166);
      for(const y of [.39,1.01,2.09]) wood.box(oak,x,y,1.562*s,.194,.086,.19);
      wood.box("#a87348",x*.675,2.531,1.825*s,1.5,.142,.127,-x*.36);
    }
    for(const x of [-.69,.69]) wood.box("#edc291",x,1.54,1.654*s,.065,.747,.096);
    for(const y of [1.885,2.16]) wood.box("#c28c58",0,y,1.65*s,1.97,.091,.117);
    for(const x of [-.34,.34]) wood.box(oak,x,1.54,1.653*s,.031,.69,.051);
    wood.box(oak,0,1.654,1.656*s,1.36,.03,.055);
    metal.ball(gold,[0,2.455,1.643*s],.126,.126,.045,12);
    for(let j=0;j<9;j++) lights.ball(cream,[(j-4)*.223,2.16,s*1.72],.034);
  }
  wood.box(oak,.99,2.145,0,.207,.32,3.19);
  for(const z of [-1.37,-.49,.49,1.37]) {
    metal.box(gold,1.071,.667,z,.042,.56,.039);
    wood.box(oak,1.22,.801,z,.42,.07,.093,.69);
  }
  metal.box(gold,1.452,1.047,0,.016,.039,3.12);

  // Sloped sheathing and continuous irregular snow, rolled over each eave.
  for(const s of sides) {
    wood.box("#694332",s*.671,2.61,0,1.461,.152,3.76,-s*.36);
    for(let i=0;i<12;i++) {
      const z=(i-5.5)*.31;
      wood.box("#a37956",s*.68,2.681,z,1.475,.072,.303,-s*.36);
    }
    const drape=(x,z)=>.04*cos(3*z+x)+.012*sin(12*z-5*x)+.015*sin(16*x+5*z);
    snow.patch(ice,range(24),range(32),(t,u)=>{
      const z=(u-.5)*3.86,x=1.433*t;
      const roll=.105*t**28+.059*(2*u-1)**26;
      return [s*(x+.023*t*sin(9*z)),3.082-.379*x+drape(x,z)-roll,z];
    },up);
    for(let i=0;i<27;i++) {
      const z=1.8*sin(i*43),h=.08+.21*sin(i*13)**4;
      snow.lathe("#bdcedd",[[.002,2.377-h],[.021,2.352],[.039,2.44]],6,1.356*s,z);
    }
  }
  // Mortar and alternating brick courses on the flue.
  wood.box("#cea688",-.54,3.09,-1.02,.344,.66,.358);
  for(let i=0;i<6;i++) for(const s of sides) {
    wood.box(i%2 ? "#9a5042" : "#814135",-.54+(i%2?s*.094:0),2.839+i*.103,-1.02+(i%2?0:s*.097),
      i%2?.177:.366,.094,i%2?.382:.181);
  }
  wood.box("#653d33",-.54,3.428,-1.02,.461,.099,.49);
  snow.box(ice,-.54,3.486,-1.02,.476,.049,.506);
  wood.box("#322725",-.54,3.512,-1.02,.23,.024,.256);

  for(let i=0;i<13;i++) {
    const z=(i-6)*.25, stripe=i%2 ? cloth : paint, color=i%2 ? cream : "#ffffff";
    stripe.patch(color,range(6),range(4),(t,u)=>[1.01+t*.627,2.227-.17*t-.033*sin(PI*t)+.008*sin(u*PI),z+.25*(u-.5)],up);
    const edge=u=>1.961-.083*sin(u*PI);
    stripe.patch(color,[0,1],range(10),(v,u)=>[1.637,v?2.057:edge(u),z+.25*(u-.5)],()=>[1,0,0]);
    cloth.patch(cream,[0,.014],range(10),(v,u)=>[1.641,edge(u)+v,z+.25*(u-.5)],()=>[1,0,0]);
    lights.ball(cream,[1.618,1.867,z],.035);
  }
  for(const s of sides) {
    metal.box(gold,1.456,2.48+s*.262,0,.036,.029,2.5);
    metal.box(gold,1.456,2.48,s*1.23,.036,.522,.032);
  }
  snow.box(ice,1.41,2.776,0,.152,.042,2.55);
});

fixture("Bench",(wood,brass,cloth,lights,snow,paint,iron)=>{
  const slats=["#ac7048","#ad7245","#885438","#935c37"];
  for(let i=0;i<4;i++) wood.box(slats[i],-.21+i*.13,.48,0,.119,.077,1.97);
  for(let i=0;i<2;i++) wood.box(slats[i],.239+.029*i,.73+.159*i,0,.072,.133,2.03,-.17);
  const dark="#304644";
  for(const z of [-.67,.67]) {
    for(const s of sides) {
      const x=s*.192;
      iron.lathe(dark,[[.053,-.095],[.055,.04],[.067,.066],[.036,.108],[.024,.35],[.052,.46]],10,x,z);
      iron.box(dark,0,.262,z,.462,.033,.038,s*.674);
    }
    iron.box(dark,.04,.421,z,.599,.061,.073);
    iron.box(dark,.236,.618,z,.058,.721,.06,-.17);
    for(const h of [.73,.889]) iron.ball(gold,[.043+.182*h,h,z],.023);
    // Curved scroll at the front of each arm rest.
    const scroll=t=>[-.14+.084*t*cos(8*t),.63+.082*t*sin(8*t)];
    iron.patch(dark,range(24),range(8),(t,u)=>{
      const [x,y]=scroll(t),r=.022;
      return [x+r*cos(u*tau)*cos(8*t),y+r*cos(u*tau)*sin(8*t),z+r*sin(u*tau)];
    },(t,u)=>[cos(u*tau)*cos(8*t),cos(u*tau)*sin(8*t),sin(u*tau)],true);
    iron.box(dark,.049,.71,z,.417,.048,.064);
    iron.box(dark,-.151,.527,z,.046,.203,.048);
    snow.ball(ice,[-.045,.524,z*1.06],.217,.052,.273,12);
    snow.ball("#bdccd2",[.06,.015,z],.36,.124,.284,12);
  }
  snow.ball(ice,[.154,.521,0],.138,.071,.99,16);
  snow.ball(ice,[.269,.959,0],.061,.047,1.023,16);
});
write(new URL("../src/assets/winter-park.glb",import.meta.url));

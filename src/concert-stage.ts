import { bandMembers, deckHeight, dropTime, exitPose, landing, landsAt, type BandAlarm, type BandMember } from "./band-encounter";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Batch, box, cylinder, sphere, v } from "./park-batch";
import { heightAt, stageHalfDepth, stageHalfWidth } from "./park-layout";
import type { Point } from "./world";
import type { CastShadow } from "./winter-light";

const iron = "#27323c", silver = "#b1bdbe", brass = "#d5a74e", wood = "#c79862";
const skin = "#96a880", bruise = "#675d66", leather = "#302e38", boot = "#302a2c";
const roll = (angle: number) => Quaternion.RotationYawPitchRoll(0,0,angle);
const faceFront = Quaternion.RotationYawPitchRoll(0,Math.PI/2,0);

export function concertStage(site: Point, root: TransformNode, paint: StandardMaterial, glow: StandardMaterial, cast: CastShadow, readAlarm: () => BandAlarm | undefined = () => undefined) {
  const scene = root.getScene();
  const stage = new TransformNode("concert facing the avenue",scene);
  stage.parent = root;
  stage.position.set(site.x,heightAt(site.x,site.z)+deckHeight,site.z);
  stage.rotation.y = -Math.PI/2;
  const set = new Batch(), bulbs = new Batch();
  const deck = "#775346", skirt = "#303746";
  function block(b: Batch, x:number,y:number,z:number, w:number,h:number,d:number, color:string) {
    b.add(box,v(x,y,z),v(w,h,d),color);
  }
  function oval(b: Batch, x:number,y:number,z:number, w:number,h:number,d:number, color:string) {
    b.add(sphere,v(x,y,z),v(w,h,d),color);
  }
  function mesh(b: Batch, parent: TransformNode, name: string, at: Vector3) {
    const m = b.build(parent,name,paint);
    m.unfreezeWorldMatrix();
    m.position.copyFrom(at);
    cast(m);
    return m;
  }
  block(set,0,-.31,0,stageHalfWidth*2,.55,stageHalfDepth*2,skirt);
  for (let i=0;i<13;i++) block(set,(i-6)*.5,-.05,0,.49,.10,stageHalfDepth*2,deck);
  block(set,0,-.10,stageHalfDepth-.03,6.5,.075,.075,wood);
  // An open-backed lighting truss keeps the band visible when the camera orbits.
  for (const x of [-3,3]) {
    for (const dx of [-.10,.10]) set.rod(v(x+dx,0,-1.40),v(x+dx,2.88,-1.40),.06,silver);
    for(let i=0;i<6;i++) set.rod(v(x-.10,i*.46,-1.4),v(x+.10,(i+1)*.46,-1.4),.035,silver);
    block(set,x,1.08,-1.37,.46,.91,.44,iron);
    for (const y of [.89,1.25]) set.add(cylinder,v(x,y,-1.135),v(.31,.045,.31),"#131722",faceFront);
  }
  for(const y of [2.67,2.88]) set.rod(v(-3,y,-1.4),v(3,y,-1.4),.06,silver);
  for(let i=0;i<12;i++)
    set.rod(v(-3+i*.5,i%2 ? 2.67:2.88,-1.4),v(-2.5+i*.5,i%2 ? 2.88:2.67,-1.4),.032,silver);
  const lampColors=["#fa9375","#ffc665","#7bdacb","#ffb65c","#e988a9"];
  for(const [i,tint] of lampColors.entries()) {
    const x=(i-2)*1.24;
    set.rod(v(x,2.72,-1.38),v(x,2.48,-1.32),.06,iron);
    set.rod(v(x,2.55,-1.41),v(x,2.43,-1.20),.23,iron);
    bulbs.rod(v(x,2.43,-1.20),v(x,2.414,-1.172),.19,tint);
  }

  function tripod(x:number,z:number,height:number) {
    set.rod(v(x,.05,z),v(x,height,z),.037,silver);
    for (let i=0;i<3;i++) {
      const angle=i*Math.PI*2/3;
      set.rod(v(x,.17,z),v(x+.20*Math.sin(angle),.024,z+.20*Math.cos(angle)),.027,silver);
    }
  }
  for(const x of [-1.66,1.66]) {
    const standX=x+.33;
    tripod(standX,.95,1.23);
    set.rod(v(standX,1.19,.95),v(x,1.56,.53),.032,silver);
    set.rod(v(x,1.53,.59),v(x,1.58,.48),.06,iron);
    oval(set,x,1.58,.47,.085,.085,.10,silver);
    set.add(box,v(x,.17,1.29),v(.64,.31,.40),iron,Quaternion.RotationYawPitchRoll(0,-.2,0));
  }
  // Kick drum, two rack toms, floor tom, snare and brass cymbals.
  function drum(x:number,y:number,z:number,diameter:number,depth:number, upright:boolean) {
    const axis=upright ? Vector3.UpReadOnly : Vector3.Forward();
    const center=v(x,y,z);
    const end=(d:number)=>center.add(axis.scale(d));
    set.rod(end(-depth/2),end(depth/2),diameter,"#92463b");
    for (const side of [-1,1]) {
      set.rod(end(side*depth/2),end(side*(depth/2+.033)),diameter*1.04,silver);
      set.rod(end(side*(depth/2+.033)),end(side*(depth/2+.039)),diameter*.92,"#e5decc");
    }
  }
  drum(0,.39,.11,.77,.55,false);
  set.add(cylinder,v(0,.39,.43),v(.26,.018,.26),iron,faceFront);
  for(const s of [-1,1]) {
    set.rod(v(s*.25,.23,.17),v(s*.45,.022,.38),.044,silver);
    drum(s*.25,.85,.07,.45,.28,true);
  }
  tripod(-.62,-.25,.67); drum(-.62,.68,-.25,.44,.17,true);
  tripod(.61,-.32,.56); drum(.61,.53,-.32,.53,.42,true);
  for(const [x,y,z,d] of [[-.88,1.13,-.29,.50],[.88,1.39,-.49,.64],[-.65,1.40,-.80,.61]]) {
    tripod(x,z,y);
    oval(set,x,y,z,d,.058,d,brass);
    oval(set,x,y+.033,z,.13,.07,.13,"#edcb79");
  }
  set.rod(v(0,.02,-.92),v(0,.59,-.92),.07,silver);
  set.add(cylinder,v(0,.59,-.92),v(.4,.09,.4),leather);

  // Upper bodies pivot at the waist. Each picking hand or drumstick pivots at its elbow.
  const performers = bandMembers.map(performer);
  function performer(member:BandMember) {
    const {role,x,z,shirt}=member;
    const seated=role==="drums", bass=role==="bass", hip=seated ? .65:.85;
    const actor=new TransformNode(role+" on stage",scene);
    actor.parent=stage;
    actor.position.set(x,0,z);
    const legs = [-1,1].map(side=>{
      const leg=new Batch();
      const knee=v(side*.06,(seated?.54:.45)-hip,seated?.34:.045);
      const ankle=v(side*.09,.13-hip,seated?.31:side*.09);
      leg.rod(v(0,0,0),knee,.20,"#3d4149");
      const thigh=mesh(leg,actor,"musician thigh",v(side*.12,hip,0));
      const shin=new Batch(), foot=ankle.subtract(knee);
      shin.rod(v(0,0,0),foot,.15,"#464a52");
      oval(shin,foot.x,foot.y-.025,foot.z+.055,.20,.205,.31,boot);
      return {thigh,shin:mesh(shin,thigh,"musician shin",knee)};
    });
    const hands:TransformNode[]=[];
    const props:{node:TransformNode; grip:TransformNode; origin:Vector3; side:number}[]=[];
    const body = new Batch();
    oval(body,0,.29,0,.49,.66,.29,shirt);
    for (const side of [-1,1]) body.rod(v(side*.16,.49,.088),v(side*.10,.33,.15),.032,leather);
    oval(body,.10,.245,.14,.074,.11,.015,bruise);
    block(body,0,.018,.008,.38,.085,.25,leather);
    body.rod(v(0,.53,.015),v(0,.67,.065),.14,skin);
    oval(body,-.024,.77,.083,.32,.38,.28,skin);
    for(const side of [-1,1]) {
      oval(body,side*.074-.024,.79,.208,.088,.062,.032,bruise);
      oval(body,side*.074-.024,.797,.224,.036,.027,.014,"#eee2a3");
    }
    oval(body,-.037,.696,.211,.12,.064,.03,"#574746");
    if (bass) { // Tall magenta crest and shaved sides.
      for(let i=0;i<5;i++) oval(body,-.024,.98-i*.011,.17-i*.054,.073,.18,.082,"#bf4e68");
    } else if (seated) {
      oval(body,-.022,.903,.08,.32,.15,.29,"#6b4038");
      block(body,-.024,.866,.089,.32,.058,.27,"#dd9b50");
    } else {
      oval(body,-.04,.905,.054,.35,.15,.31,leather);
      oval(body,-.155,.76,.072,.10,.29,.21,leather);
      oval(body,.109,.81,.083,.08,.21,.19,leather);
    }
    const torso=mesh(body,actor,role+" zombie",v(0,hip,0));

    if (seated) {
      for (const s of [-1,1]) {
        const elbow=v(s*.248,.29,.16);
        const sleeve=new Batch();
        sleeve.rod(v(s*.18,.49,0),elbow,.14,shirt);
        mesh(sleeve,torso,"drummer sleeve",v(0,0,0));
        const arm=new Batch();
        arm.rod(v(0,0,0),v(s*.055,.046,.265),.105,skin);
        oval(arm,s*.055,.046,.265,.12,.10,.12,skin);
        const hand=mesh(arm,torso,"drummer hand",elbow);
        hands.push(hand);
        const stick=new Batch();
        stick.rod(v(s*.038,.015,.19),v(s*.155,.16,.62),.031,wood);
        props.push({node:mesh(stick,hand,"drumstick",v(0,0,0)),grip:hand,
          origin:v(x+elbow.x,hip+elbow.y,z+elbow.z),side:s});
      }
      return {actor,torso,legs,hands,props,member};
    }
    const instrument = new Batch();
    const finish=bass ? "#d49a46":"#c5433e";
    instrument.rod(v(-.14,.50,.05),v(.13,-.03,.187),.043,leather);
    oval(instrument,-.125,.005,.216,.48,.41,.145,finish);
    oval(instrument,.035,.108,.226,.32,.28,.13,finish);
    oval(instrument,.012,.06,.292,.22,.17,.025,"#ede0ba");
    oval(instrument,.09,.187,.219,.091,.17,.11,finish);
    const tip=bass ? v(.85,.51,.22):v(.72,.49,.22);
    instrument.rod(v(.06,.12,.22),tip,.078,wood);
    instrument.rod(v(.07,.12,.255),v(tip.x-.1,tip.y-.064,.255),.042,leather);
    instrument.add(box,tip,v(.17,.089,.07),wood,roll(.52));
    for (let i=0;i<3;i++) oval(instrument,tip.x-.06+i*.05,tip.y+.036+i*.012,.22,.031,.047,.045,silver);
    block(instrument,-.105,.023,.294,.041,.087,.019,silver);
    props.push({node:mesh(instrument,torso,"electric "+role,v(0,0,0)),grip:torso,
      origin:v(x,hip,z),side:bass ? 1 : -1});
    const sleeves=new Batch();
    // The fretting hand stays wrapped around the neck as the torso sways.
    sleeves.rod(v(.18,.49,0),v(.31,.23,.055),.145,shirt);
    sleeves.rod(v(.31,.23,.055),v(.37,.29,.23),.098,skin);
    oval(sleeves,.37,.29,.24,.12,.11,.10,skin);
    const elbow=v(-.29,.25,.135);
    sleeves.rod(v(-.18,.49,0),elbow,.15,shirt);
    mesh(sleeves,torso,"guitar sleeves",v(0,0,0));
    const arm=new Batch();
    arm.rod(v(0,0,0),v(.22,-.13,.14),.108,skin);
    oval(arm,.22,-.13,.14,.12,.105,.09,skin);
    hands.push(mesh(arm,torso,"picking hand",elbow));
    return {actor,torso,legs,hands,props,member};
  }
  cast(set.build(stage,"bandstand, backline and drum kit",paint));
  bulbs.build(stage,"concert lamps",glow);

  let beat=0;
  const animate=scene.onBeforeRenderObservable.add(()=>{
    beat+=Math.min(.1,scene.getEngine().getDeltaTime()/1000)*Math.PI*2*1.75;
    const alarm=readAlarm();
    for(const [i,{actor,torso,legs,hands,props,member}] of performers.entries()) {
      const pose=alarm && exitPose(member,alarm);
      const leaving=pose && pose.age>=0;
      const drummer=member.role==="drums";
      actor.setEnabled(!alarm || alarm.age<landsAt(member));
      if (leaving) {
        const {run,jump,age}=pose;
        const dest=landing(member,alarm.direction);
        const ground=heightAt(dest.x,dest.z)-stage.position.y;
        actor.position.set(pose.x,jump*ground+2.55*jump*(1-jump),pose.z);
        actor.rotation.y=alarm.direction===1 ? 0 : Math.PI*Math.min(1,age/dropTime);
        const stride=Math.sin(run*2*Math.PI)*.52;
        const rise=drummer ? Math.min(1,age/dropTime) : 0;
        torso.position.y=(drummer ? .65:.85)+.22*rise;
        for(const [j,{thigh,shin}] of legs.entries()) {
          thigh.position.y=torso.position.y;
          thigh.rotation.x=1.10*rise+(j===0 ? stride:-stride)+(j===0 ? .50:-.28)*Math.sin(jump*Math.PI);
          shin.rotation.x=-1.10*rise;
        }
        torso.rotation.set(.16+.15*Math.sin(jump*Math.PI),0,0);
        for(const [j,hand] of hands.entries()) hand.rotation.x=-.55+.28*Math.sin(run*6+j);
      } else {
        actor.position.set(member.x,0,member.z);
        actor.rotation.y=0;
        torso.position.y=drummer ? .65:.85;
        for(const {thigh,shin} of legs) {
          thigh.position.y=torso.position.y;
          thigh.rotation.x=shin.rotation.x=0;
        }
        torso.rotation.set(.06+.048*Math.cos(beat+i*.8),0,.047*Math.sin(beat*.5+i*1.7));
        for(const [j,hand] of hands.entries()) {
          hand.rotation.x=drummer ? .64*(j===0 ? 1:-1)*Math.cos(beat) : 0;
          hand.rotation.z=drummer ? 0 : member.role==="guitar" ? .34*Math.sin(beat*2) : .22*Math.sin(beat+.6);
        }
      }
      for(const {node,grip,origin,side} of props) {
        if (!leaving) {
          if(node.parent!==grip) {
            node.parent=grip;
            node.position.setAll(0);
            node.rotation.setAll(0);
          }
          continue;
        }
        // An absolute trajectory also restores discarded instruments after a chunk reload.
        node.parent=stage;
        const t=Math.min(1,pose.age/.48);
        node.position.set(origin.x+side*.49*t,
          origin.y*(1-t)+(drummer?.085:.31)*t+.92*t*(1-t),
          origin.z+(drummer?.37:-.28)*t);
        node.rotation.set(t*(drummer?.32:Math.PI/2),side*.65*t,0);
      }
    }
  });
  stage.onDisposeObservable.addOnce(()=>scene.onBeforeRenderObservable.remove(animate));
}

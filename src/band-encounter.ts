import { bandstand, stageHalfDepth, stageHalfWidth } from "./park-layout.ts";
import type { Point } from "./world.ts";

export const bandMembers = [
  {role:"guitar", x:-1.66, z:.35, delay:0, run:.46, shirt:"#594968"},
  {role:"bass", x:1.66, z:.31, delay:.15, run:.51, shirt:"#397679"},
  {role:"drums", x:0, z:-.91, delay:.29, run:.74, shirt:"#695574"},
] as const;
export type BandMember = typeof bandMembers[number];
export type BandAlarm = {age:number; direction:1|-1};
export const dropTime = .32, jumpTime = .50, deckHeight = .55;
export const landsAt = (m:BandMember) => m.delay + dropTime + m.run + jumpTime;

export function nearBand(p:Point) {
  const dx=Math.max(0,Math.abs(p.x-bandstand.x)-stageHalfDepth);
  const dz=Math.max(0,Math.abs(p.z-bandstand.z)-stageHalfWidth);
  return dx*dx+dz*dz <= 3.2**2;
}

// Stage-local +z faces the avenue (world -x). The drummer skirts the toms.
export function exitPose(m:BandMember, alarm:BandAlarm) {
  const age=alarm.age-m.delay;
  const run=Math.min(1,Math.max(0,(age-dropTime)/m.run));
  const jump=Math.min(1,Math.max(0,(age-dropTime-m.run)/jumpTime));
  const side=m.role==="guitar" ? -1 : 1;
  const lane=m.x+side*(m.role==="drums" ? 1.05:.49);
  const turn=Math.min(1,run*(m.role==="drums" ? 2.8:1.6));
  const forward=m.role==="drums" && alarm.direction===1 ? Math.max(0,(run-.32)/.68) : run;
  const edge=alarm.direction*(stageHalfDepth-.12);
  return {x:m.x+(lane-m.x)*turn, z:m.z+(edge-m.z)*forward+alarm.direction*1.35*jump,
    run,jump,age};
}

export function landing(m:BandMember, direction:1|-1) {
  const pose=exitPose(m,{age:landsAt(m)+1,direction});
  return {x:bandstand.x-pose.z,z:bandstand.z+pose.x};
}

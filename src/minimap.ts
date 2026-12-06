import type { CameraView } from "./camera-settings";
import { pathEdge } from "./park-layout";
import type { Point } from "./world";

export function createMinimap(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const tile = document.createElement("canvas");
  tile.width = tile.height = 80;
  const terrain = tile.getContext("2d")!;
  let originX = Infinity, originZ = Infinity;
  const radius = 30;
  return (player: Point, facing: number, view: CameraView, zombies: readonly (Point & {health:number})[]) => {
    if (Math.abs(player.x-originX)>8 || Math.abs(player.z-originZ)>8) {
      originX = Math.round(player.x); originZ = Math.round(player.z);
      terrain.fillStyle = "#233e38";
      terrain.fillRect(0,0,80,80);
      terrain.fillStyle = "#89968a";
      for (let z=0; z<80; z++) for (let x=0; x<80; x++) {
        if (pathEdge(originX+x-39.5, originZ+z-39.5)<=0) terrain.fillRect(x,z,1,1);
      }
    }
    const half = canvas.width/2, scale = half/radius;
    const {right,forward} = view;
    ctx.setTransform(scale*right.x,-scale*forward.x,scale*right.z,-scale*forward.z,half,half);
    ctx.drawImage(tile,originX-40-player.x,originZ-40-player.z);
    ctx.fillStyle = "#ff796c";
    for (const zombie of zombies) {
      const x = zombie.x-player.x, z = zombie.z-player.z;
      if (zombie.health<=0 || x*x+z*z>=radius*radius) continue;
      ctx.beginPath(); ctx.arc(x,z,.85,0,2*Math.PI); ctx.fill();
    }
    ctx.rotate(-facing);
    ctx.beginPath(); ctx.moveTo(0,2.7); ctx.lineTo(-1.6,-1.7);
    ctx.lineTo(0,-1); ctx.lineTo(1.6,-1.7); ctx.closePath();
    ctx.fillStyle = "#fff2c7"; ctx.strokeStyle = "#172b29"; ctx.lineWidth = .55;
    ctx.stroke(); ctx.fill();
  };
}

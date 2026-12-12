import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {extname,resolve,sep} from "node:path";
import {randomUUID,randomBytes} from "node:crypto";
import {WebSocketServer} from "ws";
import {Match,inputFrom} from "./match.mjs";

const rooms=new Map();
const root=fileURLToPath(new URL("../dist/",import.meta.url));
const mime={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".ogg":"audio/ogg",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".wav":"audio/wav",".woff2":"font/woff2"};
const server=createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,"http://localhost").pathname;
    const file=resolve(root,"."+decodeURIComponent(path==="/"?"/index.html":path));
    if(!file.startsWith(resolve(root)+sep)||req.method!=="GET") {res.writeHead(404).end();return;}
    const bytes=await readFile(file);
    res.writeHead(200,{"Content-Type":mime[extname(file)]??"application/octet-stream"}).end(bytes);
  } catch {res.writeHead(404).end();}
});
const ws=new WebSocketServer({server,path:"/coop",maxPayload:1024,perMessageDeflate:false});
ws.on("connection",(socket,req)=>{
  if(ws.clients.size>128){socket.close(1013,"busy");return;}
  const code=new URL(req.url,"http://localhost").searchParams.get("room");
  let room=rooms.get(code);
  if(!code && rooms.size<32) {
    room={code:randomBytes(8).toString("hex"),match:new Match(),peers:new Map()};
    rooms.set(room.code,room);
  }
  const id=randomUUID();
  if(!room || !room.match.join(id)){socket.close(1008,"unavailable");return;}
  room.peers.set(id,socket);
  socket.send(JSON.stringify({id,room:room.code,cars:[...room.match.carDamage.byCar],broken:[...room.match.snowmen.broken],treeFalls:[...room.match.treeDamage.fallen]}));
  const p=room.match.players.get(id);
  let count=0, reset=Date.now();
  socket.on("error",()=>socket.terminate());
  socket.on("message",raw=>{
    if(Date.now()-reset>=1000){count=0;reset=Date.now();}
    if(++count>100){socket.close(1008,"rate");return;}
    try {
      const data=JSON.parse(raw);
      const input=inputFrom(data);
      if(!input) return;
      p.input=input;p.last=Date.now();
      if(data.grenade)room.match.throwGrenade(id,data.grenade);
      if(data.interact===true)room.match.interact(id);
      if(data.reload===true)p.hero.reload();
      if(data.cycle===true)p.hero.cycleWeapon();
    } catch {socket.close(1008,"input");}
  });
  socket.on("close",()=>{
    room.peers.delete(id);room.match.players.delete(id);
    if(!room.peers.size)rooms.delete(room.code);
  });
  socket.alive=true;socket.on("pong",()=>{socket.alive=true;});
});
let tick=0;
setInterval(()=>{
  tick++;
  for(const room of rooms.values()){
    room.match.step(1/30);
    if(tick%2)continue;
    const msg=JSON.stringify(room.match.snapshot());
    for(const peer of room.peers.values()){
      if(peer.bufferedAmount>512000){peer.terminate();continue;}
      if(peer.readyState===1)peer.send(msg);
    }
  }
},1000/30);
setInterval(()=>{for(const peer of ws.clients){if(!peer.alive)peer.terminate();else {peer.alive=false;peer.ping();}}},30000);
server.listen(Number(process.env.PORT??8080),process.env.HOST??"127.0.0.1",()=>console.log("Co-op listening",server.address()));

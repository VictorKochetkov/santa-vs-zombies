import { carModel, type CarModel } from "./car-models.ts";
import { outsidePark } from "./park-perimeter.ts";
import { randomGenerator, makeChunk, chunkAt, chunkSeed, chunkSize, heightAt as interpolateHeight, terrainVertexHeight as forestVertex, type ChunkCoordinate, type Point, type Tree } from "./world.ts";

// The park has gently graded ground. Use the same triangle interpolation for
// planting, footprints, picking and feet as for the streamed ground mesh.
export const avenueWidth = 2.45;
export const sidePathWidth = 1.65;
export const crossOffset = 6;
export const lampOffset = 3.28;
export const lampRow = -3.4;

export function avenueBend(z: number) { return .82*Math.sin(z*.13) + .42*Math.sin(z*.061); }
const fromGrid = (n: number) => Math.abs(n - Math.round(n / chunkSize)*chunkSize);

// A staggered layout puts one square on every fifth crossing along either axis.
export const plazaSpacing = 5;
export const plazaOffset = 2.6;
export const plazaRadius = 7.4;

export function plazaCenter(cell: ChunkCoordinate): Point | undefined {
  if (outsidePark(cell) || (cell.x - 2 * cell.z + 2) % plazaSpacing !== 0) return;
  return {x: cell.x * chunkSize, z: cell.z * chunkSize + plazaOffset};
}

const districtPeriod = 6;
const mod = (value: number, period: number) => ((value % period) + period) % period;

export function parkDistrict(cell: ChunkCoordinate) {
  if (outsidePark(cell)) return "forest";
  if (plazaCenter(cell)) return "garden";
  const x = mod(cell.x,districtPeriod), z = mod(cell.z,districtPeriod);
  if (x === 0 && z === 5) return "lot";
  return x >= 4 && z >= 1 && z <= 3 ? "woodland" : "garden";
}

export function woodedCell(cell: ChunkCoordinate) {
  const district = parkDistrict(cell);
  return district === "forest" || district === "woodland";
}

// Bends taper to zero at both ends, where the trails join the adjoining alleys.
export function trailBend(local: number) {
  const phase = Math.PI*(local/chunkSize + .5);
  return Math.sin(2*phase)*Math.sin(phase)**2;
}

export const lotHalfWidth = 10.7, lotHalfLength = 9.4;
export const baySpacing = 2.85, parkingRow = 5.35;

export type ParkSite = Point & {kind: "kiosk" | "rink" | "roundRink" | "parking"; side: number};
export const roundRinkRadius = 3.4;
export const rinkHalfWidth = 3.1;
export const rinkHalfLength = 5.3;
export const fixtureSearchRadius = 4;

const siteKinds = ["kiosk", "parking", undefined, "rink", "roundRink", "kiosk", "rink"] as const;

export function parkSite(cell: ChunkCoordinate): ParkSite | undefined {
  if (plazaCenter(cell) || parkDistrict(cell) !== "garden") return;
  const slot = ((cell.x + 2 * cell.z) % 7 + 7) % 7;
  const kind = siteKinds[slot];
  if (!kind) return;
  const side = (cell.x + cell.z) % 2 === 0 ? -1 : 1;
  return {kind, side, x: cell.x * chunkSize + side * 7.3, z: cell.z * chunkSize - 2.7};
}

export function isRinkIce(point: Point) {
  const site = parkSite(chunkAt(point));
  if (site?.kind === "roundRink") return Math.hypot(point.x-site.x,point.z-site.z) <= roundRinkRadius;
  return site?.kind === "rink" && Math.abs(point.x - site.x) <= rinkHalfWidth && Math.abs(point.z - site.z) <= rinkHalfLength;
}

function carouselCenter(cell: ChunkCoordinate): Point {
  const side = (cell.x + cell.z) % 2 === 0 ? -1 : 1;
  return {x: cell.x * chunkSize + side * 7.1, z: cell.z * chunkSize - 2};
}

function siteEdge(x: number, z: number, site: ParkSite) {
  if (site.kind === "roundRink") return Math.hypot(x-site.x,z-site.z)-roundRinkRadius;
  const halfX = site.kind === "rink" ? rinkHalfWidth : 2;
  const halfZ = site.kind === "kiosk" ? 2.5 : 5.4;
  return Math.max(Math.abs(x - site.x) - halfX, Math.abs(z - site.z) - halfZ);
}

// Two concessions in the finite park. Both serving hatches face the nearby trail.
function woodlandTrailer(cell: ChunkCoordinate): ParkFixture | undefined {
  if (cell.x === -1 && cell.z === 1) return {kind:"hotdogTrailer", x:-chunkSize-8, z:chunkSize+1.5, side:-1};
  if (cell.x === 5 && cell.z === -5) return {kind:"hotdogTrailer", x:5*chunkSize-3.5, z:-5*chunkSize-7.5, side:-1};
}

function trailerPad(x:number,z:number,site:Point) {
  return Math.max(Math.abs(x-site.x-.32)-1.75,Math.abs(z-site.z)-2.5);
}

function naturalHeight(x:number,z:number) {
  return forestVertex(x,z)*.21 + .82*Math.sin(x*.076+z*.038) + .57*Math.cos(z*.105-x*.028);
}
function smooth(value:number) {
  const t=Math.max(0,Math.min(1,value));
  return t*t*(3-2*t);
}
function landscapeHeight(x:number,z:number) {
  const period=districtPeriod*chunkSize;
  const cx=Math.round(x/period)*period, cz=Math.round((z+chunkSize)/period)*period-chunkSize;
  const edge=Math.max(Math.abs(x-cx)-lotHalfWidth,Math.abs(z-cz)-lotHalfLength);
  const natural=naturalHeight(x,z);
  if(edge>=9 || plazaCenter({x:cx/chunkSize,z:cz/chunkSize})) return natural;
  const flat=naturalHeight(cx,cz);
  return flat+(natural-flat)*smooth((edge-.65)/8.35);
}

export function terrainVertexHeight(x: number, z: number) {
  const cell=chunkAt({x,z}), district=parkDistrict(cell);
  if (district === "forest") return naturalHeight(x,z);
  if(district === "woodland") {
    const hill=(px:number,pz:number)=>{
      const u=(px-cell.x*chunkSize)/chunkSize,w=(pz-cell.z*chunkSize)/chunkSize;
      return landscapeHeight(px,pz)+1.4*Math.cos(Math.PI*u)**2*Math.cos(Math.PI*w)**2;
    };
    const h=hill(x,z), site=woodlandTrailer(cell);
    if (!site) return h;
    const edge=trailerPad(x,z,site);
    if (edge>=1.8) return h;
    const level=hill(site.x,site.z);
    return level+(h-level)*smooth((edge-.30)/1.50);
  }
  if(district === "lot") return landscapeHeight(x,z);
  const site=parkSite(cell), center=site ?? plazaCenter(cell) ?? carouselCenter(cell);
  const edge=site ? siteEdge(x,z,site) : Math.hypot(x-center.x,z-center.z)-(plazaCenter(cell) ? 2.15 : 2.25);
  if (edge >= 1.55) return landscapeHeight(x,z);
  const level=landscapeHeight(Math.round(center.x),Math.round(center.z));
  if(edge<=.45) return level;
  return level+(landscapeHeight(x,z)-level)*smooth((edge-.45)/1.10);
}

export const heightAt = (x: number, z: number) => interpolateHeight(x, z, terrainVertexHeight);

export function pathEdge(x: number,z: number) {
  const avenueEdge = Math.min(fromGrid(x-avenueBend(z))-avenueWidth, fromGrid(z-crossOffset)-sidePathWidth);
  const cell = chunkAt({x, z});
  const district = parkDistrict(cell), u=x-cell.x*chunkSize, w=z-cell.z*chunkSize;
  if (district === "forest") return Infinity;
  if (district === "lot") return Math.min(avenueEdge, Math.max(Math.abs(u)-lotHalfWidth,Math.abs(w)-lotHalfLength));
  if (district === "woodland") {
    const vertical=Math.abs(u-avenueBend(z)-6.4*trailBend(w))-(avenueWidth-.75*Math.cos(Math.PI*w/chunkSize)**2);
    const across=Math.abs(w-crossOffset-4.1*trailBend(u))-(sidePathWidth-.37*Math.cos(Math.PI*u/chunkSize)**2);
    const trailer=woodlandTrailer(cell);
    return Math.min(vertical,across,trailer ? trailerPad(x,z,trailer) : Infinity);
  }
  const center = plazaCenter(cell);
  if (center) return Math.min(avenueEdge, Math.hypot(x - center.x, z - center.z) - plazaRadius);
  const site = parkSite(cell);
  if (site) return Math.min(avenueEdge, siteEdge(x, z, site));
  const carousel = carouselCenter(cell);
  return Math.min(avenueEdge, Math.hypot(x - carousel.x, z - carousel.z) - 2.65);
}

export type ParkedCar = Point & {kind:"car"; side:number; tilt?:number; model?:CarModel; service?:"police" | "ambulance" | "fire"; wagon?:boolean; running:boolean};
export type ParkFixture = Point & {side: number} & (
  {kind: "lamp" | "bench" | "map" | "spruce" | "kiosk" | "carousel" | "parkingSign" | "reindeer" | "fawn" | "sleigh" | "hotdogTrailer" | "snowman" | "postbox" | "berries"}
  | ParkedCar
  | {kind: "board"; halfX: number; halfZ: number}
);

export function carYaw(car: {side:number; tilt?:number}) {
  return (car.side < 0 ? Math.PI : 0) + (car.tilt ?? 0);
}

function parkedFleet(spaces:(Point & {side:number})[]):ParkedCar[] {
  const cars=spaces.map((p):ParkedCar=>{
    const col=Math.round(p.x*10), row=Math.round(p.z*10);
    const random=randomGenerator(chunkSeed(col,row,794));
    const skew=random()*2-1;
    return {
      kind:"car" as const, x:p.x+(random()-.5)*.34, z:p.z+(random()-.5)*.56,
      tilt:skew*Math.abs(skew)*.18, side:random()<.3 ? -p.side : p.side,
      model:(["sedan","wagon","suv","van","sedan","wagon"] as const)[Math.floor(random()*6)], running:chunkSeed(col,row,432)%5<3,
    };
  });
  if(cars.length>=6) {
    for(const model of ["suv","van"] as const) {
      if(cars.some(c=>c.model===model))continue;
      const other=model==="suv" ? "van" : "suv";
      const slot=cars.find(c=>c.model!==other) ?? cars[0];
      slot.model=model;
    }
  }
  if(cars.length) {
    const seed=chunkSeed(Math.round(spaces[0].x*10),Math.round(spaces[0].z*10),641);
    const start=seed%cars.length;
    const bays=[...cars.slice(start),...cars.slice(0,start)];
    if(cars.length>=6 || seed%5===0) {
      if(cars.length>=6 || seed%2===0) {
        const ambulance=bays.find(c=>c.model==="van") ?? bays[0];
        ambulance.model="van";
        ambulance.service="ambulance";
      }
      if(cars.length>=6 || seed%2===1) {
        const available=bays.filter(c=>!c.service);
        const police=available.find(c=>c.model==="sedan" || c.model==="wagon")
          ?? available.find(c=>c.model!=="suv") ?? available[0];
        if(police) {
          police.model="sedan";
          police.service="police";
        }
      }
    }
    if(cars.length>=6 || seed%15===1) {
      const available=bays.filter(c=>!c.service);
      const truck=available.find(c=>c.model==="van") ?? available.find(c=>c.model!=="suv") ?? available[0];
      if(truck) {
        truck.model="van";
        truck.service="fire";
      }
    }
  }
  // Even a two-space parking bay should include a quiet car and an idling one.
  if(cars.length>1 && cars.every(c=>c.running===cars[0].running))
    cars[cars.length-1].running=!cars[0].running;
  return cars;
}

function siteFixtures(site: ParkSite): ParkFixture[] {
  const {x, z, side} = site;
  if (site.kind === "kiosk") return [{kind: "kiosk", x, z, side}];
  if (site.kind === "parking") return parkedFleet([
    {x, z: z - 2.55, side: -1},
    {x: x + .13, z: z + 2.55, side: 1},
  ]);
  if (site.kind === "roundRink") return [];
  const boards: ParkFixture[] = [];
  // Leave a gate in the middle of each side. Each corner has two short boards.
  const sideLength = (rinkHalfLength - 1.35) / 2;
  const endLength = (rinkHalfWidth - 1.05) / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    boards.push(
      {kind: "board", side, x: x + sx * rinkHalfWidth, z: z + sz * (rinkHalfLength - sideLength), halfX: .07, halfZ: sideLength},
      {kind: "board", side, x: x + sx * (rinkHalfWidth - endLength), z: z + sz * rinkHalfLength, halfX: endLength, halfZ: .07},
    );
  }
  return boards;
}
export function parkFixtures(cell: ChunkCoordinate): ParkFixture[] {
  if (outsidePark(cell)) return [];
  const x = cell.x * chunkSize, z = cell.z * chunkSize;
  const row = z + lampRow;
  const side = chunkSeed(cell.x,cell.z,132) % 2 ? 1 : -1;
  const fixtures: ParkFixture[] = [
    {kind:"lamp",x:x+avenueBend(row)-lampOffset,z:row,side:-1},
    {kind:"lamp",x:x+avenueBend(row)+lampOffset,z:row,side:1},
  ];
  const district=parkDistrict(cell);
  if (district === "woodland") {
    const grove: ParkFixture[] = [{kind:"berries",x:x-8.8,z:z-7.5,side}];
    if (chunkSeed(cell.x,cell.z,311)%3 !== 0) {
      // Keep the family together on the same side of the winding trail.
      for (const bank of [side,-side]) {
        const buck = {kind:"reindeer" as const, x:x+bank*8.15, z:z-2.95, side:1};
        const calf = {kind:"fawn" as const, x:buck.x-bank*.86, z:z-.37, side:1};
        if ([buck,calf].every(p=>pathEdge(p.x,p.z)>2.0)) {
          grove.push(buck,calf);
          break;
        }
      }
    }
    const trailer=woodlandTrailer(cell);
    if (trailer) grove.push(trailer);
    return grove;
  }
  if (district === "lot") {
    const lot: ParkFixture[] = [
      {kind:"lamp",x:x-9.85,z:z-8.65,side:-1}, {kind:"lamp",x:x+9.85,z:z+8.65,side:1},
      {kind:"parkingSign",x:x+2.9,z:z+10.0,side:1},
    ];
    const spaces=[];
    for (const row of [-1,1]) for (const bay of [-3,-2,-1,1,2,3]) {
      if ((chunkSeed(cell.x+bay,cell.z+row,213)%5)===0) continue;
      spaces.push({x:x+bay*baySpacing,z:z+row*parkingRow,side:-row});
    }
    return lot.concat(parkedFleet(spaces));
  }
  const center = plazaCenter(cell);
  if (center) {
    for (const side of [-1, 1]) {
      fixtures.push({kind: "bench", x: center.x + side * (plazaRadius + .35), z: center.z, side});
    }
    fixtures.push({kind: "spruce", ...center, side: 0},
      {kind:"sleigh",x:x+side*6.65,z:z-8.0,side:1},
      {kind:"reindeer",x:x+side*6.65,z:z-4.9,side:1});
    return fixtures;
  }
  const site = parkSite(cell);
  return [
    ...fixtures,
    ...(site && chunkSeed(cell.x,cell.z,877)%3===0
      ? [{kind:"reindeer" as const,x:x-site.side*7.15,z:z-3.8,side}] : []),
    ...(site ? siteFixtures(site) : [{kind: "carousel" as const, ...carouselCenter(cell), side}]),
    {kind: chunkSeed(cell.x, cell.z, 42) % 3 === 1 ? "postbox" : "snowman",
      x: x + avenueBend(z + 9.35) + side * 4.1, z: z + 9.35, side},
    {kind: "berries", x: x - side * 8.2, z: z + 9.75, side},
    {kind:"bench",x:x+avenueBend(z+.45)+side*3.4,z:z+.45,side},
    {kind:"bench",x:x+avenueBend(z-7.5)-side*3.55,z:z-7.5,side:-side},
    ...((cell.x%3===0 && cell.z%2===0) ? [{kind:"map" as const,x:x+avenueBend(z+2.25)-side*3.95,z:z+2.25,side:-side}] : []),
  ];
}

export function blocksPassage(p: Point, item: ParkFixture) {
  const dx = Math.abs(p.x-item.x), dz = Math.abs(p.z-item.z);
  if (item.kind === "hotdogTrailer") {
    if (dx<1.28 && dz<2.22) return true;
    return dx<.35 && p.z-item.z>2 && p.z-item.z<2.78;
  }
  if (item.kind === "sleigh") return dx < .91 && dz < 1.53;
  if (item.kind === "reindeer" || item.kind === "fawn") {
    const size = item.kind === "fawn" ? .66 : 1;
    return (dx/(.43*size+.20))**2+(dz/(1.22*size+.20))**2 < 1;
  }
  if (item.kind === "carousel") return dx*dx + dz*dz < 2.24**2;
  if (item.kind === "snowman") return dx*dx + dz*dz < .66**2;
  if (item.kind === "postbox") return dx < .49 && dz < .64;
  if (item.kind === "berries") return dx*dx + dz*dz < .46**2;
  if (item.kind === "board") return dx < item.halfX + .20 && dz < item.halfZ + .20;
  if (item.kind === "kiosk") return dx < 1.50 && dz < 1.90;
  if (item.kind === "car") {
    if (dx > 1.58 || dz > 2.75) return false;
    const angle=carYaw(item), sin=Math.sin(angle), cos=Math.cos(angle);
    const x=p.x-item.x, z=p.z-item.z;
    const across=Math.abs(x*cos-z*sin), along=x*sin+z*cos;
    if(carModel(item)==="suv" && across<.61 && along<0) return along> -2.54;
    return across<1.12 && Math.abs(along)<2.34;
  }
  if (item.kind === "spruce") return dx*dx + dz*dz < 1.28**2;
  if (item.kind === "parkingSign") return dx*dx+dz*dz < .33**2;
  if (item.kind === "lamp") return dx*dx + dz*dz < .40**2;
  return dx < (item.kind === "bench" ? .51 : .30) && dz < (item.kind === "bench" ? 1.21 : .85);
}

// Each group gets an equal chance, independent of how often its terrain occurs.
function buildStartGroups() {
  const startSearchRadius = 6;
  const paths: Point[] = [], lots: Point[] = [], rinks: Point[] = [], clearings: Point[] = [];
  for (let row = -startSearchRadius; row <= startSearchRadius; row++) {
    for (let col = -startSearchRadius; col <= startSearchRadius; col++) {
      const cell = {x:col, z:row}, x = col*chunkSize, z = row*chunkSize;
      const district = parkDistrict(cell), fixtures = parkFixtures(cell);
      function add(group: Point[], point: Point) {
        if (fixtures.every(f => (f.kind === "board" || Math.hypot(point.x-f.x,point.z-f.z) >= 2.7) && !blocksPassage(point,f))) group.push(point);
      }
      if (district === "lot") {
        for (const dx of [-7,-4,4,7]) add(lots,{x:x+dx,z});
      } else if (district === "woodland") {
        const trees = makeChunk(cell,true).trees.filter(parkTree);
        // Keep the entire open circle inside this chunk so adjacent trees cannot overlap it.
        for (let dx=-9; dx<=9; dx+=3) for (let dz=-9; dz<=9; dz+=3) {
          const point = {x:x+dx,z:z+dz};
          if (pathEdge(point.x,point.z) < 1 || trees.some(t => Math.hypot(point.x-t.x,point.z-t.z)<2.8)) continue;
          add(clearings,point);
        }
      } else {
        for (const dz of [-5,0,4]) add(paths,{x:x+avenueBend(z+dz),z:z+dz});
        const site = parkSite(cell);
        if (site?.kind === "rink") {
          for (const side of [-1,1]) add(rinks,{x:site.x,z:site.z+side*(rinkHalfLength+1.3)});
        }
      }
    }
  }
  return [paths,lots,rinks,clearings];
}

let startGroups: Point[][] | undefined;
export function santaStart(previous?: Point, random = Math.random): Point {
  startGroups ??= buildStartGroups();
  const groups = startGroups.map(group => previous
    ? group.filter(p => Math.hypot(p.x-previous.x,p.z-previous.z) >= chunkSize)
    : group).filter(group => group.length);
  const group = groups[Math.floor(random()*groups.length)];
  return {...group[Math.floor(random()*group.length)]};
}

export function parkTree(tree: Tree) {
  if (outsidePark(chunkAt(tree))) return true;
  if (pathEdge(tree.x,tree.z) < 2.15) return false;
  const fixtures = parkFixtures(chunkAt(tree));
  return fixtures.every(f => (tree.x-f.x)**2+(tree.z-f.z)**2 > 2.7**2)
    && (parkDistrict(chunkAt(tree)) === "woodland" || chunkSeed(Math.floor(tree.x*20),Math.floor(tree.z*20),71)%5 < 3);
}

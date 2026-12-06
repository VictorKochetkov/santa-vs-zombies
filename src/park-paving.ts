import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { visibleCars, type RunningCar } from "./park-effects";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { carYaw, baySpacing, parkingRow, lotHalfLength, lotHalfWidth, avenueWidth, crossOffset, sidePathWidth, plazaOffset, plazaRadius, plazaSpacing, rinkHalfWidth, rinkHalfLength, roundRinkRadius, lampOffset, lampRow } from "./park-layout";
import { chunkSize } from "./world";

export class ParkPaving extends MaterialPluginBase {
  constructor(surface: StandardMaterial, private readonly cars: RunningCar[]) {
    super(surface,"Park paving",120);
    this._enable(true);
  }

  override getUniforms() {
    const ubo=Array.from({length:visibleCars},(_,i)=>({name:"parkHeadlamps"+i,size:4,type:"vec4"}));
    return {ubo,fragment:ubo.map(u=>"uniform vec4 "+u.name+";").join("\n")};
  }

  override bindForSubMesh(buffer: UniformBuffer) {
    for(let i=0;i<visibleCars;i++) {
      const c=this.cars[i];
      buffer.updateFloat4("parkHeadlamps"+i,c?.x??0,c?.z??0,c ? carYaw(c) : 0,c?.litMask??0);
    }
  }

  override getAttributes(attributes: string[]) { attributes.push("parkSite"); }

  override getCustomCode(stage: string): Record<string, string> | null {
    if (stage === "vertex") return {
      CUSTOM_VERTEX_DEFINITIONS: "attribute vec3 parkSite; varying vec3 vParkSite;",
      CUSTOM_VERTEX_MAIN_BEGIN: "vParkSite = parkSite;",
    };
    if (stage !== "fragment") return null;
    const period = chunkSize.toFixed(1), half = (chunkSize/2).toFixed(1);
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        varying vec3 vParkSite;
        float beamPair(vec2 p,vec4 car) {
          if(car.w<.5) return 0.;
          vec2 delta=p-car.xy;
          vec2 nose=vec2(sin(car.z),cos(car.z));
          float lateral=dot(delta,vec2(nose.y,-nose.x));
          float forward=dot(delta,nose)-2.13;
          if(abs(lateral)>4. || forward<0. || forward>7.) return 0.;
          float width=.23+.22*forward;
          vec2 side=(lateral+vec2(.54,-.54))/width;
          vec2 beams=exp(-side*side*1.6);
          vec2 enabled=vec2(mod(car.w,2.),floor(car.w*.5));
          return dot(beams,enabled)*smoothstep(0.,.65,forward)*(1.-smoothstep(.85,7.,forward));
        }
        float trailBend(float local) {
          float phase=3.14159265*(local/${period}+.5);
          return sin(2.*phase)*pow(sin(phase),2.);
        }
        float parkBend(float z) { return .82*sin(z*.13)+.42*sin(z*.061); }
        vec2 parkGrid(vec2 p) { return mod(p+${half},${period})-${half}; }
      `,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
        vec2 town = vPositionW.xz;
        vec2 d = parkGrid(vec2(town.x-parkBend(town.y),town.y-${crossOffset.toFixed(1)}));
        float edge = min(abs(d.x)-${avenueWidth},abs(d.y)-${sidePathWidth});
        vec2 district = floor((town + ${half}) / ${period});
        bool forest = vParkSite.x > 6.5;
        bool plaza = !forest && mod(district.x - 2.*district.y + 2., ${plazaSpacing.toFixed(1)}) < .5;
        vec2 plazaLocal = town - district * ${period} - vec2(0., ${plazaOffset});
        float plazaR = length(plazaLocal);
        float plazaEdge = plazaR - ${plazaRadius};
        bool woodland=abs(vParkSite.x-5.)<.25;
        bool carPark=abs(vParkSite.x-4.)<.25;
        vec2 districtLocal=town-vParkSite.yz;
        if (woodland) {
          vec2 bend=vec2(parkBend(town.y)+6.4*trailBend(districtLocal.y),${crossOffset.toFixed(1)}+4.1*trailBend(districtLocal.x));
          vec2 taper=cos(3.14159265*districtLocal.yx/${period});
          vec2 path=abs(districtLocal-bend)-vec2(${avenueWidth},${sidePathWidth})+vec2(.75,.37)*taper*taper;
          edge=min(path.x,path.y);
        }
        if (plaza) edge = min(edge, plazaEdge);
        float grain = sin(town.x*5.7+town.y*2.7)*sin(town.y*3.8-town.x*2.2);
        float paving = forest ? 0. : 1.-smoothstep(-.07,.08,edge+.07*grain);
        vec2 tile = abs(d.x)-${avenueWidth} < abs(d.y)-${sidePathWidth}
          ? vec2(town.x-parkBend(town.y),town.y) : town.yx;
        tile /= vec2(.64,.36);
        tile.x += .5*mod(floor(tile.y),2.);
        vec2 cell = floor(tile);
        vec2 seams = min(fract(tile),1.-fract(tile));
        vec2 aa = max(fwidth(tile),vec2(.004));
        float face = smoothstep(.016,.016+aa.x,seams.x)*smoothstep(.021,.021+aa.y,seams.y);
        float shade = fract(sin(dot(mod(cell,173.),vec2(17.23,57.17)))*4371.63);
        vec3 stone = mix(vec3(.41,.44,.47),vec3(.57,.53,.51),shade);
        stone = mix(vec3(.33,.37,.40),stone,face);
        if (plaza && plazaEdge < 0.) {
          // Bands of pale granite frame a warmer brick field around the tree.
          float rings = min(abs(plazaR-2.45), min(abs(plazaR-6.64),abs(plazaR-7.03)));
          float inlay = 1.-smoothstep(.055,.105,rings);
          vec3 brick = mix(vec3(.48,.37,.36),vec3(.69,.58,.52),shade);
          stone = mix(mix(vec3(.36,.34,.36),brick,face),vec3(.86,.76,.62),inlay);
        }
        float dust = smoothstep(-1.1,.08,edge+.20*grain);
        stone = mix(stone,vec3(.76,.80,.83),dust*.79);
        float curb = 1.-smoothstep(.047,.09,abs(edge+.15));
        stone = mix(stone,vec3(.66,.68,.68),curb*.7);
        if (woodland) {
          float fleck=fract(sin(dot(floor(town*8.),vec2(25.1,17.7)))*4517.);
          vec3 trail=mix(vec3(.58,.55,.49),vec3(.85,.85,.82),.46+.18*grain+.21*fleck);
          float seam=1.-smoothstep(0.,2.8,${half}-max(abs(districtLocal.x),abs(districtLocal.y)));
          stone=mix(trail,stone,seam);
        }
        baseColor.rgb = mix(baseColor.rgb,stone,paving);
        vec2 siteLocal = town - vParkSite.yz;
        vec2 siteD = abs(siteLocal);
        if (carPark) {
          float pad=1.-smoothstep(-.08,.18,max(siteD.x-${lotHalfWidth},siteD.y-${lotHalfLength}));
          float lineX=abs(mod(siteLocal.x,${baySpacing})-${baySpacing/2});
          float along=abs(siteD.y-${parkingRow});
          float divider=(1.-smoothstep(.032,.086,lineX))*(1.-smoothstep(2.21,2.28,along));
          float ends=(1.-smoothstep(.035,.083,abs(along-2.25)));
          float bays=max(divider,ends)*smoothstep(1.38,1.48,siteD.x)*(1.-smoothstep(9.95,10.06,siteD.x));
          float dash=(1.-smoothstep(.035,.09,siteD.y))*(1.-smoothstep(.66,.75,abs(mod(siteLocal.x+1.6,3.2)-1.6)));
          vec3 asphalt=mix(vec3(.34,.38,.41)+.023*grain,vec3(.84,.80,.69),max(bays,dash));
          asphalt=mix(asphalt,vec3(.75,.78,.80),.60*smoothstep(-.7,.1,max(siteD.x-${lotHalfWidth},siteD.y-${lotHalfLength})+.22*grain));
          baseColor.rgb=mix(baseColor.rgb,asphalt,pad);
        } else if (abs(vParkSite.x - 1.) < .25 || abs(vParkSite.x - 6.) < .25) {
          bool roundIce = vParkSite.x > 5.5;
          vec2 boundary = siteD - vec2(${rinkHalfWidth}, ${rinkHalfLength});
          float ice = 1.-smoothstep(-.05,.14,roundIce ? length(siteLocal)-${roundRinkRadius} : max(boundary.x,boundary.y));
          float arcs = sin(15.*length(siteLocal-vec2(4.8,2.4)) + .6*sin(siteLocal.y*1.35));
          float scuff = smoothstep(.91,1.,arcs)*smoothstep(-.2,.65,sin(siteLocal.y+2.*siteLocal.x));
          vec3 frozen = mix(vec3(.48,.72,.81),vec3(.75,.90,.93),.55+.12*grain+.20*scuff);
          if (!roundIce) {
            float red = min(abs(length(siteLocal)-1.12), siteD.y);
            frozen = mix(frozen,vec3(.69,.26,.29),.72*(1.-smoothstep(.033,.07,red)));
            frozen = mix(frozen,vec3(.26,.46,.66),.72*(1.-smoothstep(.04,.085,abs(siteD.y-2.65))));
          }
          baseColor.rgb = mix(baseColor.rgb,frozen,ice);
        } else if (abs(vParkSite.x - 2.) < .25) {
          float pad = 1.-smoothstep(-.12,.14,max(siteD.x-1.72,siteD.y-5.22));
          float lines = min(abs(siteD.x-1.36), min(siteD.y,abs(siteD.y-4.92)));
          vec3 asphalt = mix(vec3(.32,.35,.39)+.035*grain,vec3(.78,.78,.70),1.-smoothstep(.035,.07,lines));
          baseColor.rgb = mix(baseColor.rgb,asphalt,pad);
        } else if (abs(vParkSite.x - 3.) < .25) {
          float apron = 1.-smoothstep(-.10,.14,max(siteD.x-1.95,siteD.y-2.45));
          baseColor.rgb = mix(baseColor.rgb,mix(vec3(.40,.39,.40),vec3(.64,.55,.49),face),apron);
        }
      `,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        float beams=${Array.from({length:visibleCars},(_,i)=>"beamPair(town,parkHeadlamps"+i+")").join("+")};
        color.rgb += vec3(.57,.48,.29)*min(1.3,beams)*(.50+.50*baseColor.rgb);
        float rowZ = town.y-parkGrid(vec2(0.,town.y-(${lampRow}))).y;
        vec2 lampD = parkGrid(vec2(town.x-parkBend(rowZ),town.y-(${lampRow})));
        float lampR = length(vec2(abs(lampD.x)-${lampOffset},lampD.y));
        float lamplight = exp(-lampR*lampR*.14);
        if (woodland || forest) lamplight=0.;
        if (carPark) {
          vec2 l=siteLocal+vec2(9.85,8.65),r=siteLocal-vec2(9.85,8.65);
          lamplight=exp(-.14*min(dot(l,l),dot(r,r)));
        }
        if (plaza) color.rgb += vec3(.22,.105,.034)*exp(-plazaR*plazaR*.078);
        color.rgb += vec3(.34,.18,.054)*lamplight*(.55+.45*baseColor.rgb);
      `,
    };
  }
}

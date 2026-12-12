import test from "node:test";
import assert from "node:assert/strict";
import { createGait } from "../src/gait.ts";
import { playerMotion } from "../src/player-motion.ts";

test("a boot rolls backwards when retreating and stays flat in a pure strafe", () => {
  const traces = [[0, 1], [0, -1], [1, 0]].map(([x,z]) => {
    const gait = createGait();
    const pitches = [];
    for (let frame=0; frame<100; frame++) {
      const [boot] = gait.update({x:x*frame*.035,z:z*frame*.035},0,1/60,true,false);
      pitches.push(boot.pitch);
    }
    return pitches;
  });
  const [forward,backward,sideways] = traces;
  assert.ok(Math.max(...forward) > .25);
  forward.forEach((value,i) => {
    assert.ok(Math.abs(value+backward[i]) < 1e-8);
    assert.ok(Math.abs(sideways[i]) < 1e-8);
  });
});

test("a limping pursuer drags one toe and finishes its stride at a standstill", () => {
  const gait = createGait(undefined,{halfWidth:.12,dragFoot:1});
  const highest = [0,0];
  const point = {x:0,z:0};
  for(let i=0;i<180;i++) {
    point.z += .03;
    gait.update(point,0,1/60,false,false).forEach((foot,index) => {
      highest[index] = Math.max(highest[index],foot.lift);
    });
  }
  assert.ok(highest[1] > 0 && highest[1] < highest[0]*.55);
  const phase = gait.phase;
  const settled = gait.update(point,0,1,false,false);
  assert.equal(gait.phase,phase);
  assert.ok(settled.every(foot=>foot.planted && foot.lift === 0));
});

test("the dragging foot travels behind the sound foot with its sole near the ground", () => {
  for (const dragFoot of [0,1]) {
    const gait = createGait(undefined,{dragFoot});
    const p = {x:0,z:0};
    const lead = [[],[]];
    let maxLift = 0;
    for (let frame=0;frame<420;frame++) {
      p.z += .96/60;
      const feet = gait.update(p,0,1/60,false,false);
      if (frame < 60) continue;
      feet.forEach((f,i)=> lead[i].push(f.z-p.z));
      maxLift = Math.max(maxLift,feet[dragFoot].lift);
    }
    const mean = values => values.reduce((a,b)=>a+b)/values.length;
    assert.ok(mean(lead[1-dragFoot])-mean(lead[dragFoot]) > .14);
    assert.ok(maxLift > 0 && maxLift < .006);
  }
});

test("weight moves over each planted leg and settles after a heavy stops", () => {
  for (const fps of [30,60,120]) {
    const gait = createGait(undefined,{halfWidth:.16,walkStance:.65,stepOffset:.065});
    const p = {x:0,z:0};
    const loaded = [false,false];
    for (let frame=0;frame<4*fps;frame++) {
      p.z += 1.37/fps;
      const old = gait.supportSide;
      const feet = gait.update(p,0,1/fps,false,false);
      assert.ok(Math.abs(gait.supportSide-old) < 24/fps);
      feet.forEach((foot,i)=>{
        if (foot.planted && !feet[1-i].planted && (i ? 1 : -1)*gait.supportSide > .8) loaded[i]=true;
      });
    }
    assert.deepEqual(loaded,[true,true]);
    for (let frame=0;frame<fps;frame++) gait.update(p,0,1/fps,false,false);
    assert.ok(Math.abs(gait.supportSide)<.001);
  }
});

test("planted boots stay within a comfortable stance when turning uphill", () => {
  const walkers = [
    { legLength:.85, strideScale:1.35, walkStance:.65, speed:1.75, running:false },
    { legLength:.82, strideScale:.87, walkStance:.54, speed:3.4, running:true },
    { legLength:.72, strideScale:.95, walkStance:.54, speed:3.4, running:true },
  ];
  for (const profile of walkers) {
    for (const fps of [30,60,120]) {
      const dt = 1/fps;
      const gait = createGait(undefined,{...profile,halfWidth:.135,runStance:.45});
      const point = {x:0,z:0};
      gait.update(point,0,0,profile.running,false);
      for (let frame=1; frame<5*fps; frame++) {
        const heading = Math.max(0, Math.min(1.3, (frame*dt - 2)*2));
        point.x += Math.sin(heading)*profile.speed*dt;
        point.z += Math.cos(heading)*profile.speed*dt;
        const feet = gait.update(point,heading,dt,profile.running,false,.37);
        feet.forEach((foot,i) => {
          if (!foot.planted) return;
          const lane = i === 0 ? -.135 : .135;
          const reach = Math.hypot(foot.x-point.x-Math.cos(heading)*lane,
            foot.z-point.z+Math.sin(heading)*lane);
          assert.ok(reach < profile.legLength*.55);
        });
      }
    }
  }
});

test("Santa's boots stay in separate lanes during sustained side runs in either direction", () => {
  for (const fps of [30, 60, 120]) {
    for (const side of [-1, 1]) {
      const gait = createGait(undefined, { legLength:.82, halfWidth:.129, strideScale:.87, lateralSteps:true, runStance:.26 });
      const heading = 1.26 * side;
      for (let frame = 0; frame < 3 * fps; frame++) {
        const [left, right] = gait.update({ x:side * 3.65 * frame / fps, z:0 }, heading, 1 / fps, true, false);
        if (frame < fps) continue;
        const separation = (right.x - left.x) * Math.cos(heading) - (right.z - left.z) * Math.sin(heading);
        assert.ok(separation > .08);
      }
    }
  }
});

for (const [character, style] of Object.entries(playerMotion)) {
test(character + " brakes on the outside boot and steps clear when reversing a lateral run", () => {
  for (const fps of [30, 60, 120]) {
    const dt = 1 / fps;
    for (const side of [-1, 1]) {
      for (const offset of [0, .08, .17, .24, .33, .42]) {
        const gait = createGait(undefined, { legLength:.82, lateralSteps:true, ...style.gait });
        const point = {x:0, z:0};
        const reversal = Math.round((1.1 + offset) * fps);
        let speed = 0, heading = 0, peakLoad = 0, held = 0;
        let anchor;
        for (let frame = 0; frame < reversal + fps; frame++) {
          const wish = frame < reversal ? side : -side;
          speed += Math.max(-20 * dt, Math.min(20 * dt, wish * 3.65 - speed));
          point.x += speed * dt;
          const target = 1.26 * Math.sign(speed) * (.72 + .28 * Math.min(1, Math.abs(speed) / 2.2));
          heading += Math.max(-9 * dt, Math.min(9 * dt, (target - heading) * (1 - Math.exp(-15 * dt))));
          const feet = gait.update(point, heading, dt, true, false, 0, 0, {x:wish, z:0});
          if (frame < reversal) continue;
          const load = side * gait.cutLoad;
          if (load > .15) {
            const boot = feet[side < 0 ? 0 : 1];
            assert.ok(boot.planted);
            anchor ??= {x:boot.x, z:boot.z};
            assert.equal(boot.x, anchor.x);
            assert.equal(boot.z, anchor.z);
            held += dt;
          }
          peakLoad = Math.max(peakLoad, load);
          const gap = (feet[1].x - feet[0].x) * Math.cos(heading) - (feet[1].z - feet[0].z) * Math.sin(heading);
          assert.ok(gap > .07);
        }
        assert.ok(peakLoad > .85 && held >= .06);
      }
    }
  }
});
}

test("Santa and a runner sustain longer strides at their gameplay speeds", () => {
  for (const [speed, profile] of [
    [3.65, {legLength:.82, strideScale:.87, lateralSteps:true, runStance:.26}],
    [2.55, {legLength:.72, strideScale:.85, runStance:.27}],
  ]) {
    for (const fps of [30,60,120]) {
      let contacts = 0;
      const gait = createGait(() => contacts++, profile);
      for (let frame=0;frame<=6*fps;frame++) {
        gait.update({x:0,z:speed*frame/fps},0,1/fps,true,false);
        if (frame===fps) contacts=0;
      }
      assert.ok(contacts >= 13 && contacts <= 17, contacts + " steps in five seconds");
    }
  }
});

test("reversing a forward run makes a braking step before the old foothold gets out of reach", () => {
  for (const fps of [30,60,120]) {
    const gait=createGait(undefined,{legLength:.82,halfWidth:.129,strideScale:.87,lateralSteps:true,runStance:.26});
    let z=0, speed=0, braced=false;
    for (let frame=0;frame<3*fps;frame++) {
      const dt=1/fps, wish=frame<2*fps ? 1 : -1;
      speed+=Math.max(-20*dt,Math.min(20*dt,3.65*wish-speed));
      z+=speed*dt;
      const feet=gait.update({x:0,z},0,dt,true,false,0,0,{x:0,z:wish});
      if (frame>=2*fps) {
        braced ||= Math.abs(gait.cutLoad)>.5 && feet.some(f=>f.planted);
        for (const foot of feet) if (foot.planted) assert.ok(Math.abs(foot.z-z)<.55);
      }
    }
    assert.ok(braced);
  }
});

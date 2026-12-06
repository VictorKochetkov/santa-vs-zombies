import { randomGenerator } from "./world.ts";
import { pumpTiming, type WeaponId } from "./weapons.ts";

const reports = {
  minigun: { seed: 9523, length: .115, cutoff: 3600, attack: .87, crackDecay: 180,
    mid: .89, midDecay: 61, bass: .72, pitch: 148, bassDecay: 56, tickAt: .018, tick: .35, level: .59 },
  shotgun: { seed: 3401, length: .62, cutoff: 5400, attack: 1.58, crackDecay: 96,
    mid: 1.75, midDecay: 17, bass: .94, pitch: 112, bassDecay: 23, tickAt: .038, tick: .5, level: .975 },
  // Dry, close report with a low punch and a distinct slide return.
  pistol: { seed: 2711, length: .17, cutoff: 6700, attack: 1.65, crackDecay: 285,
    mid: 1.45, midDecay: 64, bass: .76, pitch: 146, bassDecay: 52, tickAt: .046, tick: .60, level: .77 },
  // A broad crack with a lower, longer rumble.
  ak: { seed: 1301, length: .31, cutoff: 3200, attack: .93, crackDecay: 100,
    mid: .94, midDecay: 26, bass: .7, pitch: 133, bassDecay: 30, tickAt: .048, tick: .28, level: .66 },
  // A compact midrange knock with a tight double click.
  mp5: { seed: 1901, length: .095, cutoff: 1950, attack: .44, crackDecay: 220,
    mid: 1.1, midDecay: 92, bass: .39, pitch: 345, bassDecay: 105, tickAt: .012, tick: .72, level: .51 },
} as const;

// Two textured slides, each ending with a short mechanical stop.
function addPump(samples: Float32Array, rate: number) {
  const noise = randomGenerator(884);
  for (const [start, end, cutoff, level] of [
    [pumpTiming.pull, pumpTiming.back, 1650, .24],
    [pumpTiming.push, pumpTiming.shut, 2800, .34],
  ]) {
    let edge = 0, body = 0, previous = 0, peak = .001;
    const begin = Math.round(start * rate);
    const count = Math.ceil((end-start + .044) * rate);
    const stroke = new Float32Array(count);
    const edgeFilter = 1-Math.exp(-2*Math.PI*cutoff/rate);
    const bodyFilter = 1-Math.exp(-2*Math.PI*420/rate);
    for (let i=0; i<count; i++) {
      const t = i/rate, latch = t-(end-start);
      edge += (noise()*2-1-edge)*edgeFilter;
      body += (edge-body)*bodyFilter;
      const slide = latch < 0 ? Math.sin(Math.PI*t/(end-start))**1.3 : 0;
      const stop = latch < 0 ? 0 : (1-Math.exp(-latch*4000))*Math.exp(-latch*155);
      const rasp = .49 + .19*Math.sin(2*Math.PI*(68*t+210*t*t));
      stroke[i] = (slide*rasp*(edge-body) + stop*(edge-previous+1.6*body)) * Math.min(1,(count-1-i)/(.004*rate));
      previous = edge;
      peak = Math.max(peak,Math.abs(stroke[i]));
    }
    for (let i=0; i<count; i++) samples[begin+i] += level*stroke[i]/peak;
  }
}

function makeReport(audio: AudioContext, weapon: WeaponId) {
  const p = reports[weapon];
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.ceil(rate * p.length), rate);
  const samples = buffer.getChannelData(0);
  const noise = randomGenerator(p.seed);
  const filter = (hz: number) => 1 - Math.exp(-2 * Math.PI * hz / rate);
  const edgeFilter = filter(p.cutoff), midFilter = filter(p.cutoff * .36), lowFilter = filter(240);
  let edge = 0, mid = 0, low = 0, phase = 0, peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    edge += (noise() * 2 - 1 - edge) * edgeFilter;
    mid += (edge - mid) * midFilter;
    low += (mid - low) * lowFilter;
    phase += (2 * Math.PI * p.pitch / rate) * (.78 + .65 * Math.exp(-t * 85));
    const crack = (edge - mid) * p.attack * Math.exp(-t * p.crackDecay);
    const body = (mid - low) * p.mid * Math.exp(-t * p.midDecay);
    const thump = (.58 * Math.sin(phase) + 1.6 * low) * p.bass * Math.exp(-t * p.bassDecay);
    const tick = t < p.tickAt ? 0 : (edge - low) * p.tick * Math.exp(-(t - p.tickAt) * 195);
    samples[i] = (crack + body + thump + tick) * Math.min(1, i / (.0006 * rate), (samples.length - 1 - i) / (.006 * rate));
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  if (weapon === "pistol" || weapon === "shotgun") {
    // Short, dark reflections give the blast depth while leaving the action audible.
    const broad = weapon === "shotgun";
    const first = Math.round(rate * (broad ? .028 : .017));
    const second = Math.round(rate * (broad ? .069 : .041));
    const damping = filter(broad ? 1550 : 2250);
    const dry = samples.slice();
    let reflection = 0;
    for (let i = first; i < samples.length; i++) {
      const delayed = dry[i-first] + (i >= second ? .52 * dry[i-second] : 0);
      reflection += damping * (delayed - reflection);
      samples[i] += reflection * (broad ? .54 : .12);
      peak = Math.max(peak, Math.abs(samples[i]));
    }
  }
  const gain = p.level / peak;
  // Lift the report by 4 dB and soften only the loudest transients.
  const boost = 10 ** (4 / 20);
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i] * gain * boost;
    const magnitude = Math.abs(sample);
    samples[i] = magnitude <= .90 ? sample : Math.sign(sample) * (.90 + .09 * Math.tanh((magnitude - .90) / .09));
  }
  if (weapon === "shotgun") addPump(samples, rate);
  return buffer;
}

export function createShotAudio() {
  const buffers = new Map<WeaponId, AudioBuffer>();
  let lastGameTime = -Infinity, lastStart = 0;
  return (audio: AudioContext | undefined, weapon: WeaponId, firedAt: number) => {
    if (audio?.state !== "running") return;
    let buffer = buffers.get(weapon);
    if (!buffer) {
      buffer = makeReport(audio, weapon);
      buffers.set(weapon, buffer);
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = .975 + Math.random() * .05;
    source.connect(audio.destination);
    source.onended = () => source.disconnect();
    // Two simulation ticks can fire in one render frame. Keep the audible gap.
    const gap = firedAt - lastGameTime;
    lastStart = gap > 0 && gap < .3 ? Math.max(audio.currentTime, lastStart + gap) : audio.currentTime;
    lastGameTime = firedAt;
    source.start(lastStart);
  };
}

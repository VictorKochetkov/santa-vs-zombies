import { rushWarning } from "./zombie-hunt";
import type { Zombie } from "./defense";
import { randomGenerator, type Point } from "./world.ts";

// Timing describes each breath or voiced syllable within a single call, in seconds.
type Syllable = readonly [onset: number, duration: number, startHz: number, endHz: number, air: number];
type Phrase = readonly Syllable[];
type Voice = { vowels: readonly [number, number]; calls: readonly Phrase[]; death: Phrase };
const voicesByKind: Record<Zombie["kind"], Voice> = {
  runner: {
    vowels: [730, 1690],
    calls: [
      [[0, .13, 165, 121, .8], [.19, .23, 194, 109, .55]],
      [[0, .11, 142, 177, .9], [.15, .10, 168, 146, .75], [.30, .17, 179, 118, .6]],
      [[0, .23, 125, 193, .8], [.27, .14, 182, 101, .42]],
    ],
    death: [[0, .16, 215, 136, .4], [.18, .32, 127, 69, .85]],
  },
  walker: {
    vowels: [490, 1120],
    calls: [
      [[0, .98, 79, 111, .20], [.99, .20, 92, 63, .8]],
      [[0, .31, 86, 116, .33], [.40, .65, 110, 67, .27]],
      [[0, .20, 74, 84, .88], [.23, .79, 85, 59, .25]],
    ],
    death: [[0, .67, 133, 53, .42], [.70, .19, 62, 46, .92]],
  },
  brute: {
    vowels: [340, 800],
    calls: [
      [[0, .44, 58, 46, .25], [.53, .31, 61, 43, .32]],
      [[0, .84, 43, 73, .24], [.85, .23, 65, 39, .5]],
      [[0, .23, 65, 46, .23], [.32, .20, 61, 42, .32], [.57, .41, 54, 38, .36]],
    ],
    death: [[0, .28, 91, 56, .26], [.29, .72, 59, 33, .62]],
  },
};

function hitSound(audio: AudioContext) {
  const rate = audio.sampleRate;
  const clip = audio.createBuffer(1, Math.ceil(rate * .14), rate);
  const samples = clip.getChannelData(0);
  const random = randomGenerator(357);
  let low = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const noise = random() * 2 - 1;
    low += (1 - Math.exp(-2 * Math.PI * 1350 / rate)) * (noise - low);
    const thud = Math.sin(2 * Math.PI * 92 * t + 2.4 * (1 - Math.exp(-75 * t)));
    samples[i] = Math.min(1, t / .002) * (.53 * thud * Math.exp(-36 * t) + .55 * low * Math.exp(-67 * t))
      * Math.min(1, (samples.length - i - 1) / (.012 * rate));
  }
  return clip;
}

function growl(audio: AudioContext, kind: Zombie["kind"], variant: number) {
  const voice = voicesByKind[kind];
  const phrase = variant < 0 ? voice.death : voice.calls[variant];
  const [lastOnset, lastDuration] = phrase[phrase.length - 1];
  const rate = audio.sampleRate;
  const clip = audio.createBuffer(1, Math.ceil(rate * (lastOnset + lastDuration)), rate);
  const samples = clip.getChannelData(0);
  const noise = randomGenerator(733 + variant * 53 + voice.vowels[0]);
  let peak = .001;
  for (const [onset, duration, startHz, endHz, air] of phrase) {
    const first = Math.round(onset * rate);
    const length = Math.min(samples.length - first, Math.round(duration * rate));
    const bands = voice.vowels.map((hz, index) => {
      const decay = Math.exp(-Math.PI * (index ? 160 : 90) / rate);
      const tuned = hz * (.92 + .16 * noise());
      return { a: 2 * decay * Math.cos(2 * Math.PI * tuned / rate), b: decay * decay, y1: 0, y2: 0 };
    });
    let phase = 0, breath = 0;
    const breathFilter = 1 - Math.exp(-2 * Math.PI * 2100 / rate);
    for (let i = 0; i < length; i++) {
      const t = i / rate, u = i / (length - 1);
      const pitch = startHz + (endHz - startHz) * u + startHz * .09 * Math.sin(Math.PI * u);
      phase += pitch * (1 + .034 * Math.sin(t * 43)) / rate;
      const pulse = (Math.exp(-11 * (phase % 1)) - .091) * (1 + .37 * Math.sin(Math.PI * phase));
      breath += breathFilter * (noise() * 2 - 1 - breath);
      const excitation = pulse * (1 - air * .84) + breath * air;
      let sound = breath * air * .75;
      for (const band of bands) {
        const y = excitation + band.a * band.y1 - band.b * band.y2;
        band.y2 = band.y1; band.y1 = y;
        sound += y * (1 - band.b);
      }
      const envelope = Math.min(1, u / .13) * Math.min(1, (1-u) / .32);
      samples[first + i] = envelope * sound;
      peak = Math.max(peak, Math.abs(samples[first + i]));
    }
  }
  for (let i = 0; i < samples.length; i++) samples[i] *= .82 / peak;
  return clip;
}

export function createZombieVoices() {
  const clips = new Map<string, AudioBuffer>();
  const lastVariant = new Map<Zombie["kind"], number>();
  const pitches = new WeakMap<Zombie, number>();
  function voice(audio: AudioContext, zombie: Zombie, dying = false) {
    let pitch = pitches.get(zombie);
    if (pitch === undefined) {
      pitch = .87 + Math.random() * .26;
      pitches.set(zombie, pitch);
    }
    const kind = zombie.kind;
    let variant = -1;
    if (!dying) {
      const count = voicesByKind[kind].calls.length;
      const last = lastVariant.get(kind);
      variant = last === undefined ? Math.floor(Math.random() * count)
        : (last + 1 + Math.floor(Math.random() * (count - 1))) % count;
      lastVariant.set(kind, variant);
    }
    const key = kind + "/" + variant;
    let buffer = clips.get(key);
    if (!buffer) {
      buffer = growl(audio, kind, variant);
      clips.set(key, buffer);
    }
    return { buffer, pitch };
  }
  let hitClip: AudioBuffer | undefined;
  let ambient: AudioBufferSourceNode | undefined;
  const active = new Set<AudioBufferSourceNode>();
  function play(audio: AudioContext, buffer: AudioBuffer, pitch: number, volume: number, point: Point, listener: Point, right: Point) {
    const dx = point.x - listener.x, dz = point.z - listener.z;
    const distance = Math.hypot(dx, dz);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = pitch * (.93 + .14 * Math.random());
    const gain = audio.createGain();
    gain.gain.value = volume * Math.max(0, 1 - distance / 22) ** .8;
    const pan = audio.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, (dx * right.x + dz * right.z) / Math.max(distance, 1)));
    source.connect(gain).connect(pan).connect(audio.destination);
    source.onended = () => {
      source.disconnect(); gain.disconnect(); pan.disconnect();
      active.delete(source);
      if (ambient === source) ambient = undefined;
    };
    active.add(source);
    source.start();
    return source;
  }
  const warned = new WeakSet<Zombie>();
  let warningClip: AudioBuffer | undefined;
  let previous: Zombie | undefined;
  let wait = 0;
  return {
    stop() {
      for (const source of active) source.stop();
      active.clear();
      ambient = undefined;
      previous = undefined;
      wait = 0;
    },
    impact(audio: AudioContext | undefined, point: Point, killed: Zombie | undefined, listener: Point, right: Point) {
      if (audio?.state !== "running" || document.hidden) return;
      hitClip ??= hitSound(audio);
      play(audio, hitClip, 1, .34, point, listener, right);
      if (killed) {
        if (previous === killed) ambient?.stop();
        const death = voice(audio, killed, true);
        play(audio, death.buffer, death.pitch, .37, killed, listener, right);
      }
    },
    update(audio: AudioContext | undefined, dt: number, zombies: Zombie[], listener: Point, right: Point) {
      if (audio?.state !== "running" || document.hidden) return;
      for (const z of zombies) {
        const warning = z.rush!==undefined && z.rush<rushWarning || z.rising!==undefined && z.rising>0 && z.rising<.29;
        if (!warning) { warned.delete(z); continue; }
        if (warned.has(z) || Math.hypot(z.x-listener.x,z.z-listener.z)>12) continue;
        warned.add(z);
        warningClip ??= growl(audio,"runner",0);
        play(audio,warningClip,z.rising ? .68 : 1.08,.5,z,listener,right);
        wait=Math.max(wait,.5);
      }
      wait -= dt;
      if (wait > 0) return;
      let speaker: Zombie | undefined;
      let best = Infinity;
      for (const zombie of zombies) {
        if (zombie.rising!==undefined || zombie.reel?.downUntil || zombie.rush!==undefined) continue;
        const distance = Math.hypot(zombie.x - listener.x, zombie.z - listener.z);
        const priority = distance + (zombie === previous ? 5 : 0);
        if (distance < 22 && priority < best) { speaker = zombie; best = priority; }
      }
      if (!speaker) { wait = .2; return; }
      const distance = Math.hypot(speaker.x - listener.x, speaker.z - listener.z);
      const call = voice(audio, speaker);
      ambient = play(audio, call.buffer, call.pitch, .3, speaker, listener, right);
      previous = speaker;
      wait = call.buffer.duration / ambient.playbackRate.value + .55 + Math.random() + distance * .055;
    },
  };
}

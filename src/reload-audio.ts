import { randomGenerator } from "./world.ts";
import { shellSeatProgress, weapons, type WeaponId } from "./weapons.ts";

const cues = [
  { progress: .16, duration: .055 }, // latch
  { progress: .45, duration: .115 }, // short sliding contact
  { progress: .82, duration: .105 }, // seated magazine
];

const finishes = {
  shotgun: { brightness: 1750, weight: 1.05, seed: 329 },
  pistol: { brightness: 3500, weight: .63, seed: 891 },
  minigun: { brightness: 1460, weight: 1.15, seed: 843 },
  ak:     { brightness: 2200, weight: 1,   seed: 537 },
  mp5:    { brightness: 2850, weight: .82, seed: 723 },
};

function makeCue(audio: AudioContext, weapon: WeaponId, index: number) {
  const { duration } = cues[index];
  const { brightness, weight, seed } = finishes[weapon];
  const rate = audio.sampleRate;
  const buffer = audio.createBuffer(1, Math.ceil(duration * rate), rate);
  const samples = buffer.getChannelData(0);
  const random = randomGenerator(seed + index);
  const filter = (hz: number) => 1 - Math.exp(-2 * Math.PI * hz / rate);
  const edgeFilter = filter(brightness), bodyFilter = filter(530), bassFilter = filter(110);
  let edge = 0, body = 0, bass = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const noise = random() * 2 - 1;
    edge += (noise - edge) * edgeFilter;
    body += (edge - body) * bodyFilter;
    bass += (body - bass) * bassFilter;
    const click = edge - body, knock = body - bass;
    let sample: number;
    if (weapon === "shotgun") {
      const latch = t < .012 ? 0 : Math.exp(-(t-.012)*205);
      sample = 2.2 * knock * Math.exp(-t*95) + click * (.32*Math.exp(-t*230) + .75*latch);
    } else if (index === 0) {
      sample = click * Math.exp(-t * 270) + .4 * knock * Math.exp(-t * 90);
    } else if (index === 1) {
      const glide = Math.sin(Math.PI * t / duration) ** 2;
      sample = (.38 * click + knock) * glide + click * Math.exp(-t * 190);
    } else {
      const catchClick = t < .023 ? 0 : Math.exp(-230 * (t - .023));
      sample = weight * 2.8 * knock * Math.exp(-t * 63) + click * (.3 * Math.exp(-t * 240) + catchClick);
    }
    samples[i] = sample * Math.min(1, i / (.001 * rate), (samples.length - i - 1) / (.006 * rate));
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  const level = [.38, .23, .63][index] / Math.max(.001, peak);
  for (let i = 0; i < samples.length; i++) samples[i] *= level;
  return buffer;
}

// Two .42 s slots per weapon: withdrawal, then insertion. The seat transient
// is aligned to the end of the forearm movement (.82 of the reload animation).
// CC0 foley: opengameart.org/content/gun-reload-sounds (SpringySpringo)
// and opengameart.org/content/gun-reload-sound-effects (Brian MacIntosh).
const magazineTakes = {
  pistol: { offset: 0, out: .162, insert: .211, latch: .081 },
  minigun: { offset: .84, out: .347, insert: .415, latch: .249 },
  ak:     { offset: .84, out: .347, insert: .415, latch: .249 },
  mp5:    { offset: 1.68, out: .273, insert: .388, latch: .206 },
};

function recording(url: URL) {
  let buffer: AudioBuffer | undefined;
  let loading: Promise<void> | undefined;
  return {
    get buffer() { return buffer; },
    prepare(audio: AudioContext) {
      loading ??= fetch(url)
        .then(response => {
          if (!response.ok) throw new Error("Missing reload recording");
          return response.arrayBuffer();
        })
        .then(bytes => audio.decodeAudioData(bytes))
        .then(decoded => { buffer = decoded; })
        .catch(() => { loading = undefined; });
      return loading;
    },
  };
}

export function createReloadAudio() {
  const buffers = new Map<string, AudioBuffer>();
  let previous = -1;
  let active: AudioBufferSourceNode | undefined;
  // Three edited takes from zer0_sol's CC0 Shotgun Reload Sound Effects.
  // https://opengameart.org/content/shotgun-reload-sound-effects
  const takeLength = .36, lead = .16;
  const shells = recording(new URL("./assets/shotgun-shells.wav", import.meta.url));
  const magazines = recording(new URL("./assets/magazine-reloads.wav", import.meta.url));
  let magazineWeapon: Exclude<WeaponId,"shotgun"> | undefined;
  let take = 0, approachPlayed = false;
  let approach: AudioBufferSourceNode | undefined;

  function recordedPart(audio: AudioContext, buffer: AudioBuffer, offset: number, duration: number) {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const gain = audio.createGain();
    gain.gain.value = .36;
    source.connect(gain).connect(audio.destination);
    source.onended = () => {
      source.disconnect(); gain.disconnect();
      if (approach === source) approach = undefined;
      if (active === source) active = undefined;
    };
    source.start(0, offset, duration);
    return source;
  }
  function stopApproach() {
    approach?.stop();
    approach = undefined;
    approachPlayed = false;
  }
  function play(audio: AudioContext, weapon: WeaponId, index: number) {
    const source = audio.createBufferSource();
    const key = weapon + index;
    const buffer = buffers.get(key) ?? makeCue(audio, weapon, index);
    buffers.set(key, buffer);
    source.buffer = buffer;
    if (weapon === "shotgun") source.playbackRate.value = .96 + Math.random()*.08;
    const gain = audio.createGain();
    gain.gain.value = .36;
    source.connect(gain).connect(audio.destination);
    source.onended = () => {
      source.disconnect(); gain.disconnect();
      if (active === source) active = undefined;
    };
    active = source;
    source.start();
  }
  return {
    prepare(audio: AudioContext) {
      return Promise.all([shells.prepare(audio), magazines.prepare(audio)]);
    },
    shell(audio: AudioContext | undefined) {
      stopApproach();
      if (audio?.state !== "running") return;
      if (!shells.buffer) { play(audio, "shotgun", 2); return; }
      active = recordedPart(audio, shells.buffer, take * takeLength + lead, takeLength-lead);
      take = (take + 1 + Math.floor(Math.random()*2)) % 3;
    },
    stop(reset: boolean) {
      stopApproach();
      active?.stop();
      active = undefined;
      if (reset) previous = -1;
    },
    update(audio: AudioContext | undefined, progress: number | undefined, weapon: WeaponId) {
      if (magazineWeapon && (magazineWeapon !== weapon || progress === undefined || progress < previous)) {
        active?.stop();
        active = undefined;
        magazineWeapon = undefined;
        previous = -1;
      }
      if (weapon === "shotgun" && progress !== undefined) {
        const untilSeat = (shellSeatProgress - progress) * weapons.shotgun.reload;
        if (untilSeat > lead) stopApproach();
        else if (untilSeat > 0 && !approachPlayed && shells.buffer && audio?.state === "running") {
          approach = recordedPart(audio, shells.buffer, take * takeLength + lead-untilSeat, untilSeat);
          approachPlayed = true;
        }
        previous = -1;
        return;
      }
      if (approachPlayed) stopApproach();
      if (progress === undefined) { previous = -1; return; }
      if (weapon === "shotgun" || audio?.state !== "running") return;
      magazineWeapon = weapon;
      const magazine = magazineTakes[weapon];
      const reload = weapons[weapon].reload;
      const playAt = (start: number, offset: number, length: number, fallback: number) => {
        if (previous >= start || progress < start) return;
        const late = (progress - start) * reload;
        if (late >= length) return;
        if (magazines.buffer) {
          active = recordedPart(audio, magazines.buffer, offset + late, length - late);
        } else {
          play(audio, weapon, fallback);
        }
      };
      playAt(.16, magazine.offset, magazine.out, 0);
      playAt(.82 - magazine.latch / reload, magazine.offset + .42, magazine.insert, 2);
      previous = progress;
    },
  };
}

import type { Footfall } from "./gait";
import { groundExposure, randomGenerator } from "./world";

function snowCrunch(context: AudioContext, seed: number) {
  const random = randomGenerator(seed);
  const rate = context.sampleRate;
  const clip = context.createBuffer(1, Math.ceil(rate * (0.17 + random() * 0.055)), rate);
  const wave = clip.getChannelData(0);
  const coefficient = (frequency: number) => 1 - Math.exp(-2 * Math.PI * frequency / rate);
  const bassFilter = coefficient(95);
  const thudFilter = coefficient(390);
  const powderFilter = coefficient(2350);
  let bass = 0;
  let thud = 0;
  let powder = 0;

  for (let i = 0; i < wave.length; i++) {
    const time = i / rate;
    const noise = random() * 2 - 1;
    bass += (noise - bass) * bassFilter;
    thud += (noise - thud) * thudFilter;
    powder += (noise - powder) * powderFilter;
    const attack = 1 - Math.exp(-time * 650);
    wave[i] = attack * (1.3 * (thud - bass) * Math.exp(-time * 40)
      + 0.52 * (powder - thud) * Math.exp(-time * 27));
  }

  // The compressed snow breaks in short, overlapping grains after impact.
  for (let grain = 0; grain < 27; grain++) {
    const start = Math.floor(rate * (0.004 + random() ** 1.6 * 0.115));
    const length = Math.floor(rate * (0.004 + random() * 0.013));
    const amplitude = (0.14 + random() * 0.25) * Math.exp(-2 * start / wave.length);
    const filter = coefficient(1500 + random() * 4200);
    let hiss = 0;
    for (let i = 0; i < length && start + i < wave.length; i++) {
      hiss += (random() * 2 - 1 - hiss) * filter;
      wave[start + i] += hiss * amplitude * Math.sin(Math.PI * i / length) ** 2;
    }
  }

  // Fade the last samples to zero so buffer boundaries cannot click.
  const tail = Math.ceil(rate * 0.02);
  for (let i = wave.length - tail; i < wave.length; i++) wave[i] *= (wave.length - 1 - i) / tail;
  return clip;
}

export function createSnowFootsteps() {
  let context: AudioContext | undefined;
  let clips: AudioBuffer[] = [];
  let previousClip = -1;

  function unlock() {
    if (typeof AudioContext === "undefined") return;
    try {
      context ??= new AudioContext();
      if (context.state !== "running") void context.resume().catch(() => {});
    } catch {
      // The game can still run when audio hardware or playback is unavailable.
    }
  }

  window.addEventListener("keydown", unlock, { capture: true });
  window.addEventListener("pointerdown", unlock, { capture: true });
  window.addEventListener("pointerup", unlock, { capture: true });

  return (contact: Footfall) => {
    const audio = context;
    if (!audio || audio.state !== "running" || document.hidden) return;
    if (!clips.length) clips = [91, 214, 627, 871, 1489, 2811].map(seed => snowCrunch(audio, seed));
    const index = (previousClip + 1 + Math.floor(Math.random() * (clips.length - 1))) % clips.length;
    previousClip = index;
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    const exposed = groundExposure(contact.x, contact.z);
    source.buffer = clips[index];
    source.playbackRate.value = 0.92 + Math.random() * 0.17 + 0.13 * exposed;
    gain.gain.value = 10 ** (-16 / 20) * (0.42 + 0.18 * contact.running) * (1 - 0.23 * exposed);
    source.connect(gain).connect(audio.destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  };
}

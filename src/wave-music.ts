import type { Zombie } from "./defense";
import { distanceSquared, type Point } from "./world";

const bar = 4 * 60 / 108;
// Night Intercept: electric piano, pursuit groove, then the brass and guitar statement.
// The bridge at bar 20 changes harmony, so the combat loop ends there.
const passages = [[0, 4], [4, 12], [12, 20]] as const;
const level = .37;

function intensity(player: Point, zombies: readonly Zombie[], current: number) {
  let nearest = Infinity, approaching = 0;
  for (const zombie of zombies) {
    if (zombie.health <= 0 || (zombie.restingGroup !== undefined && !zombie.soundTarget)) continue;
    const distance = distanceSquared(player, zombie);
    nearest = Math.min(nearest, distance);
    if (distance < 13 ** 2) approaching++;
  }
  if (nearest < (current === 2 ? 11 : 8) ** 2 || approaching >= 3) return 2;
  return nearest < (current ? 22 : 18) ** 2 ? 1 : 0;
}

export function createWaveMusic() {
  let buffer: AudioBuffer | undefined, loading = false;
  let layers: { source: AudioBufferSourceNode; gain: GainNode }[] = [];
  let started = 0, position = 0, nextBar = 0, current = 0;

  async function prepare(audio: AudioContext) {
    if (buffer || loading) return;
    loading = true;
    try {
      const response = await fetch(new URL("./assets/night-intercept.m4a", import.meta.url));
      if (response.ok) buffer = await audio.decodeAudioData(await response.arrayBuffer());
    } catch { /* The other game sounds can still play. */ }
    finally { loading = false; }
  }

  function update(audio: AudioContext | undefined, player: Point, zombies: readonly Zombie[]) {
    if (!buffer || audio?.state !== "running") return;
    const now = audio.currentTime;
    if (!layers.length) {
      const when = now + .025;
      started = when - position;
      nextBar = Math.floor(position / bar) + 1;
      layers = passages.map(([first, end], index) => {
        const source = audio.createBufferSource(), gain = audio.createGain();
        source.buffer = buffer!;
        source.loop = true;
        source.loopStart = first * bar;
        source.loopEnd = end * bar;
        gain.gain.setValueAtTime(0, when);
        gain.gain.linearRampToValueAtTime(index === current ? level : 0, when + .04);
        source.connect(gain).connect(audio.destination);
        source.start(when, source.loopStart + position % ((end - first) * bar));
        return { source, gain };
      });
    }
    if (now + .12 < started + nextBar * bar) return;
    const when = Math.max(now, started + nextBar * bar);
    nextBar = Math.max(nextBar + 1, Math.floor((now - started) / bar) + 1);
    const target = intensity(player, zombies, current);
    const next = current + Math.sign(target - current);
    if (next === current) return;
    // Let the first kick and guitar attack through on the combat downbeat.
    const fade = next === 2 ? .024 : .16;
    for (const [index, layer] of layers.entries()) {
      layer.gain.gain.setValueAtTime(index === current ? level : 0, when);
      layer.gain.gain.linearRampToValueAtTime(index === next ? level : 0, when + fade);
    }
    current = next;
  }

  function stop(reset = false) {
    if (layers.length) {
      const now = layers[0].gain.context.currentTime;
      position = Math.max(0, now - started);
      for (const { source, gain } of layers) {
        const volume = gain.gain.value;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(volume, now);
        gain.gain.linearRampToValueAtTime(0, now + .045);
        source.onended = () => { source.disconnect(); gain.disconnect(); };
        source.stop(now + .05);
      }
      layers = [];
    }
    if (reset) { position = 0; current = 0; }
  }

  return { prepare, update, stop };
}

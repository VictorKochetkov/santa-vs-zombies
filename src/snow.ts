import { type CameraView } from "./camera-settings";
import { randomGenerator, windFrom } from "./world";

export function createSnow(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  const random = randomGenerator(395);
  const layers = [
    { depth: 0.55, width: 1.3, opacity: 0.44, share: 0.56 },
    { depth: 1, width: 2, opacity: 0.62, share: 0.32 },
    { depth: 1.65, width: 3, opacity: 0.77, share: 0.12 },
  ].map((layer, index) => ({
    ...layer,
    delay: index * 1.35,
    windX: 0,
    windY: 0,
    flakes: Array.from({ length: Math.ceil(1300 * layer.share) }, () => ({
      x: random(), y: random(), drift: 0.78 + random() * 0.44, phase: random() * Math.PI * 2,
    })),
  }));
  let time = 0;

  return (delta: number, daylight: number, wind: number, view: CameraView) => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    time += delta;
    const windRight = -(windFrom.x * view.right.x + windFrom.z * view.right.z);
    const windDown = (windFrom.x * view.forward.x + windFrom.z * view.forward.z) * 0.58;
    const count = Math.min(1300, Math.max(190, Math.round(width * height / 1300)));
    context.clearRect(0, 0, width, height);
    context.lineCap = "round";
    for (const layer of layers) {
      const t = time - layer.delay;
      const gust = 0.5 + 0.32 * Math.sin(t * 0.32) + 0.18 * Math.sin(t * 0.53 - 1.2);
      const speed = wind * (5 + 10 * gust);
      const vx = speed * windRight;
      const vy = speed * windDown;
      layer.windX += vx * delta;
      layer.windY += vy * delta;
      const active = Math.ceil(count * layer.share);
      context.lineWidth = layer.width;
      context.strokeStyle = `rgba(242, 248, 255, ${layer.opacity * (0.65 + daylight * 0.35)})`;
      context.beginPath();
      for (let i = 0; i < active; i++) {
        const flake = layer.flakes[i];
        const scale = layer.depth * flake.drift;
        const sway = 4 * Math.sin(time * 1.3 + flake.phase);
        const x = ((flake.x * width + layer.windX * scale + sway) % width + width) % width;
        const y = ((flake.y * height + (time * 90 + layer.windY) * scale) % height + height) % height;
        const trail = scale * 0.014;
        context.moveTo(x, y);
        context.lineTo(x - vx * trail, y - (90 + vy) * trail);
      }
      context.stroke();
    }
  };
}

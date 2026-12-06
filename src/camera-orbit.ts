const turnStep = Math.PI / 2;

export class CameraOrbit {
  angle = 0;
  private target = 0;
  private gesture?: { x: number; y: number; angle: number; pixels: number; moved: boolean };

  begin(x: number, y: number, width: number) {
    this.gesture = {
      x, y, angle: this.angle, pixels: Math.max(140, Math.min(280, width * 0.45)), moved: false,
    };
  }

  drag(x: number, y: number) {
    const gesture = this.gesture;
    if (!gesture) return;
    if (Math.hypot(x - gesture.x, y - gesture.y) > 7) gesture.moved = true;
    if (gesture.moved) this.angle = gesture.angle - (x - gesture.x) / gesture.pixels * turnStep;
  }

  end() {
    if (!this.gesture) return;
    this.gesture = undefined;
    this.target = Math.round(this.angle / turnStep) * turnStep;
  }

  turn(direction: -1 | 1) {
    this.end();
    this.target += direction * turnStep;
  }

  tick(delta: number, reducedMotion: boolean) {
    if (this.gesture || this.angle === this.target) return;
    this.angle += (this.target - this.angle) * (1 - Math.exp(-18 * delta));
    if (reducedMotion || Math.abs(this.target - this.angle) < 0.0005) this.angle = this.target;
  }
}

export function controls(canvas: HTMLCanvasElement, reload: () => void, cycleWeapon: () => void, pause: () => void, interact: () => void, playing: () => boolean, throwGrenade: (cursor?: {x:number;y:number}) => void) {
  const keys = new Set<string>();
  const stick = document.querySelector<HTMLElement>("#joystick")!;
  const knob = document.querySelector<HTMLElement>("#stick")!;
  document.querySelector<HTMLButtonElement>("#cycle-weapon")!.onclick = () => { if (playing()) cycleWeapon(); };
  const fire = document.querySelector<HTMLButtonElement>("#fire")!;
  let stickId: number | undefined, fireId: number | undefined, mouseId: number | undefined;
  let sx = 0, sy = 0;
  let aimFinger: number | undefined;
  let cursor: {x:number; y:number} | undefined;
  function reset() {
    keys.clear();
    stickId = fireId = mouseId = aimFinger = undefined;
    cursor = undefined;
    sx = sy = 0;
    knob.style.transform = "";
    fire.classList.remove("pressed");
  }
  window.addEventListener("keydown", e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "Escape" && !e.repeat) { pause(); return; }
    if (!playing()) return;
    if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.code)) e.preventDefault();
    if (e.code === "KeyE" && !e.repeat) interact();
    if (e.code === "KeyR" && !e.repeat) reload();
    if (e.code === "KeyG" && !e.repeat) throwGrenade(cursor);
    if (e.code === "KeyQ" && !e.repeat) cycleWeapon();
    keys.add(e.code);
  });
  window.addEventListener("keyup", e => keys.delete(e.code));
  function drag(e: PointerEvent) {
    const rect = stick.getBoundingClientRect();
    const radius = rect.width * .32;
    const dx = (e.clientX-rect.left-rect.width/2)/radius;
    const dy = (e.clientY-rect.top-rect.height/2)/radius;
    const scale = Math.max(1,Math.hypot(dx,dy));
    sx = dx/scale; sy = dy/scale;
    knob.style.transform = `translate(${sx*radius}px,${sy*radius}px)`;
  }
  stick.onpointerdown = e => {
    if (!playing() || stickId !== undefined) return;
    stickId = e.pointerId; stick.setPointerCapture(stickId); drag(e);
  };
  stick.onpointermove = e => { if (stickId === e.pointerId) drag(e); };
  fire.onpointerdown = e => {
    if (!playing() || fireId !== undefined) return;
    fireId = e.pointerId; fire.setPointerCapture(fireId); fire.classList.add("pressed");
  };
  canvas.onpointerdown = e => {
    if (!playing() || e.button !== 0) return;
    if (e.pointerType === "touch") {
      if (aimFinger !== undefined) return;
      aimFinger = e.pointerId;
    } else {
      mouseId = e.pointerId;
    }
    canvas.setPointerCapture(e.pointerId);
    cursor = {x:e.clientX,y:e.clientY};
  };
  canvas.onpointermove = e => {
    if (!playing() || (e.pointerType === "touch" && e.pointerId !== aimFinger)) return;
    cursor = {x:e.clientX,y:e.clientY};
  };
  canvas.onpointerleave = e => { if (e.pointerType !== "touch") cursor = undefined; };
  for (const event of ["pointerup","pointercancel","lostpointercapture"] as const) {
    window.addEventListener(event,e => {
      if (stickId === e.pointerId) { stickId = undefined; sx = sy = 0; knob.style.transform = ""; }
      if (fireId === e.pointerId) { fireId = undefined; fire.classList.remove("pressed"); }
      if (aimFinger === e.pointerId) aimFinger = undefined;
      if (mouseId === e.pointerId) mouseId = undefined;
    });
  }
  return {
    reset,
    read() {
      const down = (...codes: string[]) => Number(codes.some(c => keys.has(c)));
      const x = sx + down("KeyD","ArrowRight") - down("KeyA","ArrowLeft");
      const y = sy + down("KeyS","ArrowDown") - down("KeyW","ArrowUp");
      const len = Math.max(1,Math.hypot(x,y));
      return { x:x/len, y:y/len, cursor,
        fire: mouseId !== undefined || fireId !== undefined };
    },
  };
}

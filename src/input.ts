import type { CameraOrbit } from "./camera-orbit";

const movement = new Map([
  ["KeyW", [0, -1]], ["ArrowUp", [0, -1]],
  ["KeyS", [0, 1]], ["ArrowDown", [0, 1]],
  ["KeyA", [-1, 0]], ["ArrowLeft", [-1, 0]],
  ["KeyD", [1, 0]], ["ArrowRight", [1, 0]],
]);

export function createInput(joystick: HTMLElement, thumb: HTMLElement, interact: () => void, toggleCraft: () => void, toggleSleep: () => void, useSnow: () => void, drink: () => void, fuelGrass: () => void, fuelLog: () => void, cookHare: () => void, eatMeal: () => void) {
  const keys = new Set<string>();
  const touch = { x: 0, y: 0 };
  let activePointer: number | undefined;

  function resetStick() {
    activePointer = undefined;
    touch.x = 0;
    touch.y = 0;
    thumb.style.transform = "";
  }

  function moveStick(event: PointerEvent) {
    const bounds = joystick.getBoundingClientRect();
    const radius = bounds.width * 0.30;
    const x = (event.clientX - bounds.left - bounds.width / 2) / radius;
    const y = (event.clientY - bounds.top - bounds.height / 2) / radius;
    const scale = Math.max(1, Math.hypot(x, y));
    touch.x = x / scale;
    touch.y = y / scale;
    thumb.style.transform = `translate(${touch.x * radius}px, ${touch.y * radius}px)`;
  }

  joystick.addEventListener("pointerdown", event => {
    if (activePointer !== undefined || event.button !== 0) return;
    activePointer = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    moveStick(event);
  });
  joystick.addEventListener("pointermove", event => {
    if (event.pointerId === activePointer) moveStick(event);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    joystick.addEventListener(type, event => {
      if (event.pointerId === activePointer) resetStick();
    });
  }

  window.addEventListener("keydown", event => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (movement.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    } else if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
      keys.add(event.code);
    } else if (!event.repeat && event.code === "KeyE") {
      interact();
    } else if (!event.repeat && event.code === "KeyQ") {
      fuelGrass();
    } else if (!event.repeat && event.code === "KeyL") {
      fuelLog();
    } else if (!event.repeat && event.code === "KeyC") {
      cookHare();
    } else if (!event.repeat && event.code === "KeyX") {
      eatMeal();
    } else if (!event.repeat && event.code === "KeyF") {
      toggleCraft();
    } else if (!event.repeat && event.code === "KeyR") {
      toggleSleep();
    } else if (!event.repeat && event.code === "KeyT") {
      useSnow();
    } else if (!event.repeat && event.code === "KeyG") {
      drink();
    }
  });
  window.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => {
    keys.clear();
    resetStick();
  });

  return () => {
    let { x, y } = touch;
    for (const code of keys) {
      const direction = movement.get(code);
      if (!direction) continue;
      x += direction[0];
      y += direction[1];
    }
    const scale = Math.max(1, Math.hypot(x, y));
    return { x: x / scale, y: y / scale, running: keys.has("ShiftLeft") || keys.has("ShiftRight") };
  };
}

export function bindCameraInput(canvas: HTMLCanvasElement, orbit: CameraOrbit, canRotate: () => boolean) {
  let pointer: number | undefined;

  function endDrag() {
    if (pointer === undefined) return;
    const id = pointer;
    pointer = undefined;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.classList.remove("camera-dragging");
    orbit.end();
  }

  function turn(direction: -1 | 1) {
    if (!canRotate()) return;
    endDrag();
    orbit.turn(direction);
  }

  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 || pointer !== undefined || !canRotate()) return;
    event.preventDefault();
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    canvas.classList.add("camera-dragging");
    orbit.begin(event.clientX, event.clientY, canvas.getBoundingClientRect().width);
  });
  canvas.addEventListener("pointermove", event => {
    if (event.pointerId !== pointer) return;
    if (canRotate()) orbit.drag(event.clientX, event.clientY);
    else endDrag();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, event => {
      if (event.pointerId === pointer) endDrag();
    });
  }
  window.addEventListener("blur", endDrag);
  window.addEventListener("keydown", event => {
    if (!event.altKey || event.ctrlKey || event.metaKey || (event.code !== "KeyQ" && event.code !== "KeyE") || !canRotate()) return;
    event.preventDefault();
    if (!event.repeat) turn(event.code === "KeyQ" ? -1 : 1);
  });
  document.querySelector("#camera-left")?.addEventListener("click", () => turn(-1));
  document.querySelector("#camera-right")?.addEventListener("click", () => turn(1));
  return endDrag;
}

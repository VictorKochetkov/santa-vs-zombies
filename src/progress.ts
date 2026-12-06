import { decodeSave, makeSave, saveConflict, type GameSave, type createSaveStore } from "./save";
import { Simulation } from "./simulation";
import { cameraAngle } from "./world";

type Store = ReturnType<typeof createSaveStore>;

export function createProgressMenu(game: Simulation, store: Store, initial: ReturnType<Store["read"]>, facing: () => number) {
  const dialog = document.querySelector<HTMLDialogElement>("#progress-dialog")!;
  const autoStatus = document.querySelector("#autosave-status")!;
  const checkpointStatus = document.querySelector("#checkpoint-status")!;
  const message = document.querySelector("#progress-message")!;
  const loadButton = document.querySelector<HTMLButtonElement>("#load-checkpoint")!;
  const input = document.querySelector<HTMLInputElement>("#import-save")!;
  let activeRaw = initial.raw;
  let autoError = initial.error;
  let reloading = false;
  let lastElapsed = initial.save?.state.elapsed;
  let lastFacing = initial.save?.facing;
  let savedAt = initial.save?.savedAt;
  const formatDate = new Intl.DateTimeFormat("ru", { dateStyle: "short", timeStyle: "medium" });
  const capture = () => makeSave(game.snapshot(), facing());

  function refreshStatus() {
    autoStatus.textContent = autoError ?? (savedAt !== undefined
      ? `Автосохранение · ${formatDate.format(savedAt)}` : "Автосохранение включено");
    const checkpoint = store.read("checkpoint");
    checkpointStatus.textContent = checkpoint.error ?? (checkpoint.save
      ? `Контрольная точка · ${formatDate.format(checkpoint.save.savedAt)}` : "Контрольной точки пока нет");
    loadButton.disabled = !checkpoint.save;
  }

  function autosave(force = false) {
    if (reloading || autoError || (!force && lastElapsed === game.elapsed && lastFacing === facing())) return;
    const save = capture();
    const result = store.write("active", save, activeRaw);
    if (result.raw !== undefined) {
      activeRaw = result.raw;
      lastElapsed = game.elapsed;
      lastFacing = save.facing;
      savedAt = save.savedAt;
    } else {
      autoError = result.error;
      if (!dialog.open) onError(result.error);
    }
    if (dialog.open) refreshStatus();
  }

  let onError = (_error: string) => {};

  function open() {
    if (reloading || dialog.open) return;
    autosave();
    refreshStatus();
    message.textContent = "";
    dialog.showModal();
  }

  function replace(save: GameSave) {
    const result = store.write("active", save);
    if (result.error) {
      open();
      message.textContent = result.error;
      return;
    }
    reloading = true;
    window.location.reload();
  }

  for (const button of document.querySelectorAll("[data-open-progress]")) button.addEventListener("click", open);
  document.querySelector("#close-progress")!.addEventListener("click", () => dialog.close());
  document.querySelector("#save-checkpoint")!.addEventListener("click", () => {
    const result = store.write("checkpoint", capture());
    refreshStatus();
    message.textContent = result.error ?? "Контрольная точка сохранена.";
  });
  loadButton.addEventListener("click", () => {
    const { save, error } = store.read("checkpoint");
    if (save) replace(save);
    else message.textContent = error ?? "Контрольная точка не найдена.";
  });
  document.querySelector("#export-save")!.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(capture())], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "winter-survival.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.querySelector("#open-save-file")!.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const result = decodeSave(await file.text());
      if (!dialog.open || reloading) return;
      if (result.save) replace(result.save);
      else message.textContent = result.error;
    } catch {
      message.textContent = "Не удалось открыть выбранный файл.";
    }
  });

  window.setInterval(() => autosave(), 2000);
  window.addEventListener("pagehide", () => autosave());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) autosave();
  });
  window.addEventListener("storage", event => {
    if (!autoError && event.newValue !== activeRaw && store.read("active").raw !== activeRaw) {
      onError(saveConflict);
      autoError = saveConflict;
    }
    if (dialog.open) refreshStatus();
  });

  return {
    autosave,
    get open() { return dialog.open; },
    setErrorHandler(handler: (error: string) => void) {
      onError = handler;
    },
    restart() {
      if (initial.error && !initial.raw && store.read("active").error) {
        reloading = true;
        window.location.reload();
      } else {
        replace(makeSave(new Simulation().snapshot(), cameraAngle));
      }
    },
  };
}

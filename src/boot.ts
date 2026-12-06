import "./localize-page";
import { tr } from "./locale";

void import("./main").catch(error => {
  document.getElementById("startup-status")!.textContent = tr(
    "Не удалось загрузить игру. Проверь подключение и поддержку WebGL.",
    "Could not load the game. Check your connection and WebGL support.",
  );
  document.getElementById("startup-retry")!.hidden = false;
  console.error(error);
});

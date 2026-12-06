import "./localize-page";
import { tr } from "./locale";

const browser = navigator as Navigator & { userAgentData?: { mobile: boolean; platform: string } };
const { userAgent, userAgentData, maxTouchPoints } = browser;
// iPadOS can report itself as macOS when Safari requests desktop sites.
const mobileDevice = userAgentData?.mobile
  || /^(Android|iOS)$/i.test(userAgentData?.platform ?? "")
  || /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)
  || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
const startupStatus = document.getElementById("startup-status")!;

if (mobileDevice) {
  startupStatus.hidden = true;
  document.getElementById("desktop-only")!.hidden = false;
} else {
  void import("./main").catch(error => {
    startupStatus.textContent = tr(
      "Не удалось загрузить игру. Проверь подключение и поддержку WebGL.",
      "Could not load the game. Check your connection and WebGL support.",
    );
    document.getElementById("startup-retry")!.hidden = false;
    console.error(error);
  });
}

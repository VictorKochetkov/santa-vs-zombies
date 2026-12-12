import { localizePage } from "./localize-page";
import { setPlatformLanguage, tr } from "./locale";
import { connectYandexGames } from "./yandex-games";

const browser = navigator as Navigator & { userAgentData?: { mobile: boolean; platform: string } };
const { userAgent, userAgentData, maxTouchPoints } = browser;
// iPadOS can report itself as macOS when Safari requests desktop sites.
const mobileDevice = userAgentData?.mobile
  || /^(Android|iOS)$/i.test(userAgentData?.platform ?? "")
  || /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)
  || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
const startupStatus = document.getElementById("startup-status")!;

async function boot() {
  const platform = window.parent !== window ? await connectYandexGames() : undefined;
  if (platform) setPlatformLanguage(platform.language);
  localizePage();

  if (mobileDevice) {
    startupStatus.hidden = true;
    document.getElementById("desktop-only")!.hidden = false;
    return;
  }
  const { start } = await import("./main");
  await start(platform);
}

void boot().catch(error => {
  startupStatus.textContent = tr(
    "Не удалось загрузить игру. Проверь подключение и поддержку WebGL.",
    "Could not load the game. Check your connection and WebGL support.",
  );
  document.getElementById("startup-retry")!.hidden = false;
  console.error(error);
});

interface YandexSDK {
  environment: { i18n: { lang: string } };
  features: {
    LoadingAPI?: { ready(): void };
    GameplayAPI?: { start(): void; stop(): void };
  };
  on(event: "game_api_pause" | "game_api_resume", handler: () => void): void;
}

declare global {
  interface Window {
    YaGames?: { init(): Promise<YandexSDK> };
  }
}

export interface YandexGames {
  language: string;
  paused: boolean;
  onPauseChange?: () => void;
  ready(): void;
  setPlaying(playing: boolean): void;
}

export async function connectYandexGames(): Promise<YandexGames | undefined> {
  const script = document.createElement("script");
  script.src = "https://sdk.games.s3.yandex.net/sdk.js";
  script.async = true;

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const sdk = await new Promise<YandexSDK>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error("SDK initialization timed out")), 8000);
      script.onerror = () => reject(new Error("Could not load the Yandex Games SDK script"));
      script.onload = async () => {
        try {
          if (!window.YaGames) throw new Error("YaGames is unavailable");
          resolve(await window.YaGames.init());
        } catch (error) {
          reject(error);
        }
      };
      document.head.append(script);
    });

    let playing = false;
    const game: YandexGames = {
      language: sdk.environment.i18n.lang,
      paused: false,
      ready: () => sdk.features.LoadingAPI?.ready(),
      setPlaying(active) {
        if (active === playing) return;
        playing = active;
        if (playing) sdk.features.GameplayAPI?.start();
        else sdk.features.GameplayAPI?.stop();
      },
    };
    function setPaused(paused: boolean) {
      if (paused === game.paused) return;
      game.paused = paused;
      game.onPauseChange?.();
    }
    // The SDK handles GameplayAPI transitions for its own pause and resume events.
    sdk.on("game_api_pause", () => setPaused(true));
    sdk.on("game_api_resume", () => setPaused(false));
    return game;
  } catch (error) {
    script.remove();
    console.warn("Yandex Games SDK is unavailable", error);
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

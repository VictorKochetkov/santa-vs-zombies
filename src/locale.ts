export function selectLanguage(preferences: readonly string[]) {
  for (const tag of preferences) {
    const language = tag.toLowerCase().split(/[-_]/)[0];
    if (language === "ru" || language === "en") return language;
  }
  return "en";
}

const browser = globalThis.navigator;
export let language = selectLanguage(browser?.languages?.length ? browser.languages : [browser?.language ?? "en"]);

export function setPlatformLanguage(tag: string) {
  language = selectLanguage([tag]);
}

export function tr(ru: string, en: string) {
  return language === "ru" ? ru : en;
}

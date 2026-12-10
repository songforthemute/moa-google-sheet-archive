// Run before first paint on every extension page, including the static guide.
(() => {
  const system = matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  // A guide opened from an unpacked folder has no extension APIs.
  const extension = location.protocol === "chrome-extension:" ? globalThis.chrome : undefined;
  const defaults = { theme: "system", language: "browser", editorScale: "100" };
  const preferences = { ...defaults };
  const seen = new Set();
  function apply() {
    const theme = ["light", "dark"].includes(preferences.theme)
      ? preferences.theme
      : "system";
    const languageMode = ["ko", "en"].includes(preferences.language)
      ? preferences.language
      : "browser";
    const language =
      languageMode === "browser"
        ? /^ko(?:[-_]|$)/i.test(extension?.i18n?.getUILanguage() ?? navigator.language)
          ? "ko"
          : "en"
        : languageMode;
    root.dataset.languageMode = languageMode;
    root.dataset.theme = theme;
    root.dataset.seedColorMode =
      theme === "system" ? "system" : theme + "-only";
    root.dataset.seedUserColorScheme =
      theme === "system" ? (system.matches ? "dark" : "light") : theme;
    const scale = ["80", "120"].includes(String(preferences.editorScale)) ? String(preferences.editorScale) : "100";
    root.dataset.editorScale = scale;
    root.lang = language;
    const page = location.pathname.split("/").pop();
    const titles =
      language === "en"
        ? {
            "popup.html": "Moadugi",
            "panel.html": "Moadugi",
            "options.html": "Moadugi settings",
            "setup.html": "Moadugi developer guide",
            "START-HERE.html": "Get started with Moadugi",
          }
        : {
            "popup.html": "모아두기",
            "panel.html": "모아두기",
            "options.html": "모아두기 설정",
            "setup.html": "모아두기 배포자 가이드",
            "START-HERE.html": "모아두기 시작하기",
          };
    document.title = titles[page] || document.title;
    window.dispatchEvent(new Event("archive-preferences"));
  }
  apply();
  system.addEventListener("change", apply);
  window.addEventListener("languagechange", apply);
  if (!extension?.storage) return;
  extension.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const keys = Object.keys(defaults).filter((key) => key in changes);
    if (!keys.length) return;
    for (const key of keys) {
      seen.add(key);
      preferences[key] = changes[key].newValue ?? defaults[key];
    }
    apply();
  });
  extension.storage.local.get(defaults).then((values) => {
    for (const key of Object.keys(defaults))
      if (!seen.has(key)) preferences[key] = values[key];
    apply();
  });
})();

import { useSyncExternalStore } from "react";
import { translate } from "./i18n.js";
function subscribe(listener) {
  window.addEventListener("archive-preferences", listener);
  return () => window.removeEventListener("archive-preferences", listener);
}
const snapshot = () =>
  document.documentElement.lang +
  "/" +
  (document.documentElement.dataset.theme || "system") +
  "/" +
  (document.documentElement.dataset.languageMode || "browser") + "/" +
  (document.documentElement.dataset.editorScale || "100");
export function usePreferences() {
  const [language, theme, languageMode, editorScale] = useSyncExternalStore(
    subscribe,
    snapshot,
  ).split("/");
  return {
    languageMode,
    editorScale,
    theme,
    t: (message, values) => translate(language, message, values),
  };
}

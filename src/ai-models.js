import catalog from "./ai-catalog.json" with { type: "json" };

export const modelNames = { qwen: "Qwen3.5 2B", gemma: "Gemma 4 E2B IT" };
export const engineNames = { webllm: "WebLLM", wllama: "wllama" };
export const selectionKey = "aiModelSelection";
export function selectPack(selection) {
  const model = Object.hasOwn(modelNames, selection?.model)
    ? selection.model
    : "qwen";
  const engine = Object.hasOwn(engineNames, selection?.engine)
    ? selection.engine
    : "webllm";
  const id = model + "-" + engine;
  const spec = catalog[id];
  return {
    ...spec,
    id,
    model,
    engine,
    revision: spec.base.split("/").at(-2),
    totalBytes: spec.files.reduce((n, file) => n + file.size, 0),
    source: spec.base.replace("/resolve/", "/tree/").replace(/\/$/, ""),
  };
}
export async function currentPack() {
  return selectPack(
    (await chrome.storage.local.get(selectionKey))[selectionKey],
  );
}
export function ggufFolder(pack) {
  return "moa-" + pack.id + "-" + pack.revision;
}
export async function modelDirectory(pack, create = false) {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(
    ggufFolder(pack),
    { create },
  );
}

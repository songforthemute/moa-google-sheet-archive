import { groundedSuggestions } from "./ai-evidence.js";
import {
  packStatus,
  withPack,
  getSuggestionCache,
  saveSuggestionCache,
  sha256,
} from "./ai-pack.js";

function infer(pack, kind, fields, lines, majorChoices, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(chrome.runtime.getURL("ai/infer.js"), {
      type: "module",
    });
    function finish(fn, value) {
      worker.terminate();
      signal.removeEventListener("abort", abort);
      fn(value);
    }
    const abort = () =>
      finish(reject, new DOMException("Cancelled", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = (e) => finish(reject, Error(e.message));
    worker.onmessage = ({ data }) =>
      data.error
        ? finish(reject, Error(data.error))
        : finish(resolve, data.text);
    worker.postMessage({
      selection: { model: pack.model, engine: pack.engine },
      kind, fields,
      lines, majorChoices,
    });
  });
}
const suggestionCacheVersion = 6;

export async function runSuggestions({ pack, kind, fields, lines, allowedChoices, signal }) {
  const suggestions = await withPack(async () => {
    signal.throwIfAborted();
    if (!(await packStatus(pack)).complete)
      throw Error("모델을 먼저 설치해 주세요.");
    const key = await sha256(
      new TextEncoder().encode(JSON.stringify([suggestionCacheVersion, kind, fields, lines, allowedChoices.major])),
    );
    const cache = await getSuggestionCache(pack);
    if (Object.hasOwn(cache, key)) return cache[key];
    const text = await infer(pack, kind, fields, lines, allowedChoices.major, signal);
    signal.throwIfAborted();
    const found = groundedSuggestions(text, fields, lines, allowedChoices.major);
    await saveSuggestionCache(pack, cache, key, found);
    return found;
  });
  signal.throwIfAborted();
  return Object.fromEntries(Object.entries(suggestions).filter(
    ([key, item]) => !allowedChoices[key] || allowedChoices[key].includes(item.value)
  ));
}

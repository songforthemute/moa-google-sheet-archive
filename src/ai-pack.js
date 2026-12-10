import { ModelBusyError } from "./ai-errors.js";
import legacy from "./qwen-files.json" with { type: "json" };
import { ggufFolder, modelDirectory } from "./ai-models.js";
const resultKey = (pack) => "aiSuggestions-" + pack.id + "-" + pack.revision;
const channels = ["webllm/model", "webllm/config"];
const channel = (name) =>
  ["mlc-model-manifest.json", "mlc-chat-config.json"].includes(name)
    ? "webllm/config"
    : "webllm/model";
export const bytesLabel = (n) =>
  n >= 1e9
    ? (n / 1e9).toFixed(2) + " GB"
    : n >= 1e6
      ? (n / 1e6).toFixed(1) + " MB"
      : n >= 1000
        ? Math.ceil(n / 1000) + " KB"
        : n + " B";

async function existingFiles(pack) {
  const urls = new Set();
  for (const group of channels) {
    if (!(await caches.has(group))) continue;
    const cache = await caches.open(group);
    for (const req of await cache.keys())
      if (req.url.startsWith(pack.base)) urls.add(group + "/" + req.url);
  }
  return pack.files.filter((f) =>
    urls.has(channel(f.name) + "/" + pack.base + f.name),
  );
}
async function weights(pack) {
  if (pack.engine !== "wllama") {
    const files = await existingFiles(pack);
    return {
      bytes: files.reduce((n, f) => n + f.size, 0),
      complete: files.length === pack.files.length,
    };
  }
  let bytes = 0;
  try {
    const dir = await modelDirectory(pack);
    const file = await (await dir.getFileHandle(pack.files[0].name)).getFile();
    bytes = file.size;
    await dir.getFileHandle("verified");
    return { bytes, complete: bytes === pack.totalBytes };
  } catch (e) {
    if (e.name !== "NotFoundError") throw e;
  }
  return { bytes, complete: false };
}
export async function legacyBytes() {
  return (await weights(legacy)).bytes;
}
export async function removeLegacy() {
  await deleteFiles(legacy);
  await chrome.storage.session.remove("aiSuggestionCacheV1");
}
export async function packStatus(pack) {
  return {
    ...(await weights(pack)),
    results: await chrome.storage.session.getBytesInUse(resultKey(pack)),
  };
}
export async function hardware(pack) {
  const adapter = await navigator.gpu
    ?.requestAdapter({ powerPreference: "high-performance" })
    .catch(() => null);
  const limits = adapter?.limits;
  const features = !!adapter?.features.has("shader-f16");
  const wasm =
    !!WebAssembly.Suspending &&
    WebAssembly.validate(
      new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15,
        1, 13, 0, 65, 0, 253, 15, 65, 0, 253, 15, 253, 128, 2, 11,
      ]),
    );
  const available =
    pack.engine === "wllama"
      ? wasm && !!navigator.storage.getDirectory
      : !!(
          features &&
          limits.maxBufferSize >= 2 ** 28 &&
          // WebLLM 0.2.89 requests a 1 GiB binding or falls back to 128 MiB.
          // Both embedding tensors exceed the fallback (254,279,680 and 201,326,592 bytes).
          limits.maxStorageBufferBindingSize >= 2 ** 30 &&
          limits.maxComputeWorkgroupStorageSize >= 32768 &&
          limits.maxStorageBuffersPerShaderStage >= 10
        );
  const { quota, usage } = await navigator.storage.estimate();
  const info = adapter?.info || (await adapter?.requestAdapterInfo?.());
  return {
    available,
    wasm,
    maxBuffer: limits?.maxBufferSize,
    bindingLimit: limits?.maxStorageBufferBindingSize,
    gpu: info?.description || info?.vendor || "",
    webgpu: !!adapter,
    features,
    memory: navigator.deviceMemory,
    cores: navigator.hardwareConcurrency,
    free: quota == null || usage == null ? null : Math.max(0, quota - usage),
  };
}
// A settings tab and the editors share this lock. Closing the owning page releases it.
export function withPack(fn) {
  return navigator.locks.request(
    "moa-ai-pack",
    { ifAvailable: true },
    (lock) => {
      if (!lock) throw new ModelBusyError();
      return fn();
    },
  );
}
export async function sha256(data) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export async function installPack(pack, signal, report) {
  const status = await packStatus(pack);
  const { totalBytes } = pack;
  const hw = await hardware(pack);
  if (!hw.available)
    throw Error("이 기기가 선택한 엔진의 요구 조건을 충족하지 않습니다.");
  if (hw.free != null && hw.free < totalBytes - status.bytes)
    throw Error("모델을 저장할 공간이 부족합니다.");
  if (status.complete) return;
  if (pack.engine === "wllama") return installGGUF(pack, signal, report);
  const present = new Set((await existingFiles(pack)).map((f) => f.name));
  const queue = pack.files.filter((file) => !present.has(file.name));
  let transferred = status.bytes,
    lastUpdate = 0;
  report(transferred);
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) stop();
  const addBytes = (n) => {
    transferred += n;
    if (performance.now() - lastUpdate > 200) {
      report(transferred);
      lastUpdate = performance.now();
    }
  };
  let failure;
  async function downloadNext() {
    try {
      while (queue.length) {
        controller.signal.throwIfAborted();
        await downloadFile(pack, queue.shift(), controller.signal, addBytes);
      }
    } catch (error) {
      failure ||= error;
      stop();
    }
  }
  try {
    // Two requests overlap network latency while bounding the memory used for hashing.
    await Promise.all([downloadNext(), downloadNext()]);
    if (failure) throw failure;
    report(totalBytes);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
async function downloadFile(pack, file, signal, addBytes) {
  const url = pack.base + file.name;
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    cache: "no-store",
  });
  if (!response.ok)
    throw Error("모델 다운로드에 실패했습니다. 다시 시도해 주세요.");
  const reader = response.body.getReader();
  const data = new Uint8Array(file.size);
  let received = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (received + chunk.value.length > file.size) {
      await reader.cancel();
      throw Error("파일 검증에 실패했습니다. 다시 다운로드해 주세요.");
    }
    data.set(chunk.value, received);
    received += chunk.value.length;
    addBytes(chunk.value.length);
  }
  if (received !== file.size || (await sha256(data)) !== file.sha256)
    throw Error("파일 검증에 실패했습니다. 다시 다운로드해 주세요.");
  signal.throwIfAborted();
  const cache = await caches.open(channel(file.name));
  await cache.put(
    url,
    new Response(data, { headers: { "Content-Length": String(file.size) } }),
  );
}
async function deleteFiles(pack) {
  for (const group of channels) {
    if (!(await caches.has(group))) continue;
    const cache = await caches.open(group);
    for (const key of await cache.keys())
      if (key.url.startsWith(pack.base)) await cache.delete(key);
  }
}
export async function cleanPack(pack, removeModel) {
  if (removeModel || !(await weights(pack)).complete) {
    if (pack.engine === "wllama") {
      try {
        await (
          await navigator.storage.getDirectory()
        ).removeEntry(ggufFolder(pack), { recursive: true });
      } catch (e) {
        if (e.name !== "NotFoundError") throw e;
      }
    } else await deleteFiles(pack);
  }
  await chrome.storage.session.remove(resultKey(pack));
}
export async function getSuggestionCache(pack) {
  return (
    (await chrome.storage.session.get(resultKey(pack)))[resultKey(pack)] || {}
  );
}
export async function saveSuggestionCache(pack, cache, key, value) {
  const next = Object.fromEntries(Object.entries(cache).slice(-15));
  next[key] = value;
  await chrome.storage.session.set({ [resultKey(pack)]: next });
}

function installGGUF(pack, signal, report) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(chrome.runtime.getURL("ai/download.js"), {
      type: "module",
    });
    const cancel = () => worker.postMessage({ cancel: true });
    function finish(fn, value) {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
      fn(value);
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = (e) => finish(reject, Error(e.message));
    worker.onmessage = ({ data }) => {
      if (data.error)
        finish(
          reject,
          data.cancelled
            ? new DOMException("Cancelled", "AbortError")
            : Error(data.error),
        );
      else if (data.complete) finish(resolve);
      else report(data.done);
    };
    worker.postMessage({ model: pack.model, engine: pack.engine });
  });
}

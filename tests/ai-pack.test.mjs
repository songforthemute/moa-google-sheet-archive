import assert from "node:assert/strict";
import { test } from "node:test";
import { selectPack } from "../src/ai-models.js";
import legacy from "../src/qwen-files.json" with { type: "json" };
const pack = selectPack();
const { totalBytes } = pack;
const cacheKey = "aiSuggestions-" + pack.id + "-" + pack.revision;

import {
  hardware,
  cleanPack,
  installPack,
  packStatus,
  legacyBytes,
  removeLegacy,
} from "../src/ai-pack.js";

function environment(t) {
  const buckets = new Map();
  const session = { [cacheKey]: 36, other: 123 };
  const adapter = {
    features: new Set(["shader-f16"]),
    info: { vendor: "test" },
    limits: {
      maxBufferSize: 2 ** 28,
      maxStorageBufferBindingSize: 2 ** 30,
      maxComputeWorkgroupStorageSize: 32768,
      maxStorageBuffersPerShaderStage: 10,
    },
  };
  const api = {
    caches: {
      has: async (k) => buckets.has(k),
      open: async (k) => {
        if (!buckets.has(k)) buckets.set(k, new Map());
        const bucket = buckets.get(k);
        return {
          keys: async () => [...bucket.keys()].map((url) => ({ url })),
          match: async (url) => bucket.get(url),
          put: async (url, res) => bucket.set(url, res),
          delete: async (req) => bucket.delete(req.url),
        };
      },
    },
    chrome: {
      storage: {
        session: {
          getBytesInUse: async (key) => session[key] || 0,
          remove: async (key) => delete session[key],
        },
      },
    },
    navigator: {
      gpu: { requestAdapter: async () => adapter },
      storage: { estimate: async () => ({ quota: 2e9, usage: 0 }) },
    },
  };
  for (const [key, value] of Object.entries(api)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  return { session, adapter };
}
async function seed(files, base = pack.base) {
  for (const f of files) {
    const group = ["mlc-chat-config.json", "mlc-model-manifest.json"].includes(
      f.name,
    )
      ? "webllm/config"
      : "webllm/model";
    await (await caches.open(group)).put(base + f.name, true);
  }
}
test("cache clearing preserves complete weights, and uninstall preserves unrelated data", async (t) => {
  const { session } = environment(t);
  await seed(pack.files);
  const cache = await caches.open("webllm/model");
  await cache.put("https://elsewhere.invalid/other", true);
  await cleanPack(pack, false);
  assert.deepEqual(await packStatus(pack), {
    complete: true,
    bytes: totalBytes,
    results: 0,
  });
  await cleanPack(pack, true);
  assert.deepEqual(await packStatus(pack), {
    complete: false,
    bytes: 0,
    results: 0,
  });
  assert.equal(await cache.match("https://elsewhere.invalid/other"), true);
  assert.equal(session.other, 123);
});
test("partial downloads report their actual completed bytes and can be cleared", async (t) => {
  environment(t);
  await seed(pack.files.slice(0, 1));
  assert.deepEqual(await packStatus(pack), {
    complete: false,
    bytes: pack.files[0].size,
    results: 36,
  });
  await cleanPack(pack, false);
  assert.equal((await packStatus(pack)).bytes, 0);
});
test("incompatible hardware and insufficient quota stop installation before fetching", async (t) => {
  const { adapter } = environment(t);
  adapter.features.clear();
  assert.equal((await hardware(pack)).available, false);
  await assert.rejects(
    installPack(pack, new AbortController().signal, () => {}),
    /엔진/,
  );
  adapter.features.add("shader-f16");
  navigator.storage.estimate = async () => ({ quota: 200, usage: 199 });
  await assert.rejects(
    installPack(pack, new AbortController().signal, () => {}),
    /공간/,
  );
});
test("wrong bytes are never committed or reported as installed", async (t) => {
  environment(t);
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(new Uint8Array(7)),
  );
  await assert.rejects(
    installPack(pack, new AbortController().signal, () => {}),
    /검증/,
  );
  assert.equal((await packStatus(pack)).bytes, 0);
});

test("AI field evidence prefers the labeled row and rejects fragments of place names", async () => {
  const { groundedSuggestions } = await import("../src/ai-evidence.js");
  const reply = '{"cuisine":"카레","menu":"새우카레(특)","rating":"5"}';
  const lines = ["카레모리", "카레", "음식 분류: 카레", "메뉴: 새우카레(특)"];
  assert.deepEqual(groundedSuggestions(reply, ["cuisine", "menu"], lines), {
    cuisine: { value: "카레", line: "음식 분류: 카레" },
    menu: { value: "새우카레(특)", line: "메뉴: 새우카레(특)" },
  });
  assert.deepEqual(groundedSuggestions(reply, ["cuisine"], ["카레모리"]), {});
  assert.deepEqual(groundedSuggestions("{broken}", ["cuisine"], lines), {});
});

test("only the two current models and engines resolve, with pinned, separate resources", () => {
  const ids = new Set();
  for (const model of ["qwen", "gemma"])
    for (const engine of ["webllm", "wllama"]) {
      const p = selectPack({ model, engine });
      ids.add(p.id);
      assert.match(
        p.source,
        /^https:\/\/huggingface\.co\/(mlc-ai|unsloth)\/.+\/tree\/[0-9a-f]{40}$/,
      );
      assert.equal(p.files.length === 1, engine === "wllama");
      assert.ok(
        p.files.every((f) => f.size > 0 && /^[a-f0-9]{64}$/.test(f.sha256)),
      );
    }
  assert.equal(ids.size, 4);
  assert.equal(
    selectPack({ model: "1.7B", engine: "unknown" }).id,
    "qwen-webllm",
  );
});
test("removing one selection or the old model preserves other installed packs", async (t) => {
  environment(t);
  const other = selectPack({ model: "gemma" });
  await seed(other.files, other.base);
  await seed(pack.files);
  await seed(legacy.files, legacy.base);
  assert.ok(await legacyBytes());
  await removeLegacy();
  assert.equal(await legacyBytes(), 0);
  assert.ok((await packStatus(pack)).complete);
  await cleanPack(pack, true);
  assert.ok((await packStatus(other)).complete);
});

test("both MLC packs exceed WebLLM's 128 MiB runtime fallback", async (t) => {
  const { adapter } = environment(t);
  adapter.limits.maxStorageBufferBindingSize = 2 ** 29;
  assert.equal((await hardware(pack)).available, false);
  assert.equal(
    (await hardware(selectPack({ model: "gemma" }))).available,
    false,
  );
});

test("recommendations reuse cached results and terminate an in-flight worker on cancellation", async t => {
  const { runSuggestions } = await import("../src/ai-run.js");
  const { session } = environment(t);
  await seed(pack.files);
  navigator.locks = { request: async (_name, _options, callback) => callback({}) };
  chrome.storage.session.get = async key => ({ [key]: session[key] });
  chrome.storage.session.set = async values => Object.assign(session, values);
  chrome.runtime = { getURL: path => path };
  delete session[cacheKey];

  let workers = 0;
  let terminated = 0;
  const started = Promise.withResolvers();
  const originalWorker = globalThis.Worker;
  t.after(() => { globalThis.Worker = originalWorker; });
  globalThis.Worker = class {
    postMessage() {
      workers++;
      if (workers === 1) queueMicrotask(() => this.onmessage({ data: { text: '{"title":"괴물"}' } }));
      else started.resolve();
    }
    terminate() { terminated++; }
  };
  const controller = new AbortController();
  const input = { pack, kind: "film", fields: ["title"], lines: ["괴물"], allowedChoices: { major: [] }, signal: controller.signal };
  const first = await runSuggestions(input);
  assert.equal(first.title.value, "괴물");
  assert.deepEqual(await runSuggestions(input), first);
  assert.equal(workers, 1);
  const cached = structuredClone(session[cacheKey]);
  const pending = runSuggestions({ ...input, lines: ["기생충"] });
  await started.promise;
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(terminated, 2);
  assert.deepEqual(session[cacheKey], cached);
});

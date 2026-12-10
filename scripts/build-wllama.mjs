import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// MV3 workers must be packaged scripts. Generate them from the pinned npm release at build time.
export async function buildWllama(dest) {
  const root = "node_modules/@wllama/wllama/esm/";
  const lib = await readFile(root + "index.js", "utf8");
  const exports =
    "export {JSPI_STUB,LLAMA_CPP_WORKER_CODE,OPFS_UTILS_WORKER_CODE,WEBGPU_POLL_PATCH_CODE,RPC_TRANSPORT_WORKER_CODE,WASM_JS_SECTION_NAME}";
  const parts = await import(
    "data:text/javascript;base64," +
      Buffer.from(lib + "\n" + exports).toString("base64")
  );
  const wasm = await readFile(root + "wasm/wllama.wasm");
  const sections = WebAssembly.Module.customSections(
    await WebAssembly.compile(wasm),
    parts.WASM_JS_SECTION_NAME,
  );
  if (sections.length !== 1) throw Error("Missing wllama JS runtime");
  const glue = parts.JSPI_STUB + new TextDecoder().decode(sections[0]);
  const worker = [
    'const RUN_OPTIONS={pathConfig:{"wllama.wasm":new URL("./wllama.wasm",self.location.href).href},nbThread:1,compat:false}',
    'if(new URL(self.location.href).searchParams.has("cpu")) Object.defineProperty(WorkerNavigator.prototype,"gpu",{get:()=>({requestAdapter:async()=>null})})',
    parts.WEBGPU_POLL_PATCH_CODE,
    "function wModuleInit(){" +
      glue.replace("var Module", "var ___Module") +
      ";return Module;}",
    parts.RPC_TRANSPORT_WORKER_CODE,
    parts.LLAMA_CPP_WORKER_CODE,
  ].join(";\n");
  let engine = lib;
  for (const [expr, file] of [
    [
      "createWorker(completeCode)",
      'this.resources.noWebGPU ? "./llama-worker.js?cpu" : "./llama-worker.js"',
    ],
    ["createWorker(OPFS_UTILS_WORKER_CODE)", '"./opfs-worker.js"'],
  ]) {
    if (!engine.includes(expr)) throw Error("Unsupported wllama worker loader");
    engine = engine.replace(
      expr,
      "new Worker(new URL(" + file + ',import.meta.url),{type:"module"})',
    );
  }
  await mkdir(dest, { recursive: true });
  await Promise.all([
    writeFile(dest + "/engine.js", engine),
    writeFile(dest + "/llama-worker.js", worker),
    writeFile(dest + "/opfs-worker.js", parts.OPFS_UTILS_WORKER_CODE),
    copyFile(root + "wasm/wllama.wasm", dest + "/wllama.wasm"),
  ]);
  const catalog = JSON.parse(await readFile("src/ai-catalog.json", "utf8"));
  for (const model of ["qwen", "gemma"]) {
    const data = await readFile(dest + "/../" + model + "-mlc.wasm");
    if (
      createHash("sha256").update(data).digest("hex") !==
      catalog[model + "-webllm"].wasmHash
    )
      throw Error("Unexpected WebLLM binary");
  }
}

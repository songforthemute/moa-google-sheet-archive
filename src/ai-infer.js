import { CreateMLCEngine, prebuiltAppConfig } from "@mlc-ai/web-llm";
import { buildSuggestionPrompt } from "./ai-prompt.js";
import { modelDirectory, selectPack } from "./ai-models.js";

self.onmessage = async ({ data: { selection, kind, fields, lines, majorChoices } }) => {
  const pack = selectPack(selection);
  try {
    const prompt = buildSuggestionPrompt(kind, fields, lines, majorChoices);
    if (!prompt) {
      self.postMessage({ text: "{}" });
      return;
    }
    const { keys: modelFields, messages } = prompt;
    const request = { messages, temperature: 0, max_tokens: 140 };
    let reply;
    if (pack.engine === "webllm") {
      const record = prebuiltAppConfig.model_list.find(
        (r) => r.model_id === pack.modelId,
      );
      const engine = await CreateMLCEngine(pack.modelId, {
        appConfig: {
          model_list: [
            {
              ...record,
              model: pack.base,
              model_lib: new URL(pack.model + "-mlc.wasm", self.location.href)
                .href,
              overrides: { ...record.overrides, context_window_size: 2048 },
            },
          ],
        },
      });
      try {
        reply = await engine.chat.completions.create({
          ...request,
          extra_body: { enable_thinking: false },
        });
      } finally {
        await engine.unload();
      }
    } else {
      const { Wllama } = await import(
        new URL("wllama/engine.js", self.location.href).href
      );
      const engine = new Wllama({
        default: new URL("wllama/wllama.wasm", self.location.href).href,
      });
      const dir = await modelDirectory(pack);
      const file = await (
        await dir.getFileHandle(pack.files[0].name)
      ).getFile();
      const gpu = await navigator.gpu?.requestAdapter().catch(() => null);
      await engine.loadModel([file], {
        n_ctx: 2048,
        n_threads: 1,
        n_parallel: 1,
        n_gpu_layers: gpu ? 99999 : 0,
        rpc_workers: 0,
        reasoning: false,
        default_template_kwargs: { enable_thinking: false },
      });
      try {
        reply = await engine.createChatCompletion({
          ...request,
          cache_prompt: false,
          chat_template_kwargs: { enable_thinking: false },
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "archive",
              strict: true,
              schema: {
                type: "object",
                properties: Object.fromEntries(
                  modelFields.map((k) => [k, { type: "string" }]),
                ),
                additionalProperties: false,
              },
            },
          },
        });
      } finally {
        await engine.exit();
      }
    }
    self.postMessage({ text: reply.choices[0].message.content });
  } catch (error) {
    self.postMessage({ error: String(error.message || error) });
  }
};

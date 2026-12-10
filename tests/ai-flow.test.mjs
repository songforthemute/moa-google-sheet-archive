import assert from "node:assert/strict";
import { test } from "node:test";
import { newArchivePage } from "../src/free-entry.js";
import { inspectTab } from "../src/extract.js";

test("adapter and manual AI inputs share a line and total budget", async t => {
  const url = "https://www.lush.co.kr/m/products/view/286";
  const title = "테스트 퍼퓸";
  const exact = "가".repeat(200);
  const long = "나".repeat(201);
  const lines = [title, exact, long, ...Array.from({ length: 8 }, (_, i) => String(i).repeat(200))];
  const previous = globalThis.chrome;
  t.after(() => { globalThis.chrome = previous; });
  globalThis.chrome = {
    tabs: { get: async () => ({ url }) },
    scripting: { executeScript: async () => [{ frameId: 0, result: { url, title, headings: [title], lines } }] },
  };
  const manual = newArchivePage("buy", "ai", { url, lines }).aiEvidence;
  const adapter = (await inspectTab(1)).aiEvidence;
  assert.deepEqual(adapter, manual);
  assert.deepEqual(manual.slice(0, 3), [title, exact, "나".repeat(199) + "…"]);
  assert.equal(manual.join("\n").length, 1350);
});

test("inference failures carry recovery actions independently of UI copy", async () => {
  const { suggestionFailure, ModelBusyError } = await import("../src/ai-errors.js");
  assert.equal(suggestionFailure(new ModelBusyError()).settings, false);
  assert.equal(suggestionFailure(Error("다른 화면에서 AI를 사용 중입니다.")).settings, true);
});

import assert from "node:assert/strict";
import test from "node:test";
import { groundedSuggestions } from "../src/ai-evidence.js";
import { buildSuggestionPrompt } from "../src/ai-prompt.js";

test("each archive demonstrates a supported suggestion and omission for the requested field", () => {
  for (const [kind, key] of [["buy","brand"],["scent","brand"],["food","area"],["film","genre"]]) {
    const lines = ['사용자 원문 "현재 입력"'];
    const { keys, messages } = buildSuggestionPrompt(kind, [key], lines);
    assert.deepEqual(keys, [key]);
    const parts = messages[0].content.split("\n");
    const outputs = parts.filter(line => line.startsWith("예시 출력 ")).map(line => JSON.parse(line.slice(6)));
    assert.deepEqual(Object.keys(outputs[0]), [key]);
    assert.ok(outputs.slice(1).some(output => Object.keys(output).length === 0));
    assert.deepEqual(JSON.parse(parts.at(-1).slice(6)), {fields:[key], lines});
  }
});

test("major classification examples respect custom sheet options, and prices need no prompt", () => {
  const fields = ["major", "price"];
  const prompt = buildSuggestionPrompt("buy", fields, ["현재 상품"], ["먹거리"]);
  assert.deepEqual(prompt.keys, ["major", "majorSource"]);
  assert.deepEqual(fields, ["major", "price"]);
  const actual = JSON.parse(prompt.messages[0].content.split("\n").at(-1).slice(6));
  assert.deepEqual(actual.majorChoices, ["먹거리"]);
  assert.equal(buildSuggestionPrompt("buy", ["price","list","option","minor"], []), null);
});

test("a model echoing a demonstration cannot apply its values to a different page", () => {
  const lines = ["관객평만 등록되어 있어요."];
  const prompt = buildSuggestionPrompt("film", ["title","genre"], lines);
  const echo = prompt.messages[0].content.split("\n").find(line => line.startsWith("예시 출력 ")).slice(6);
  assert.deepEqual(groundedSuggestions(echo, ["title","genre"], lines), {});
});

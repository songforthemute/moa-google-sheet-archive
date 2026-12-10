import { test } from "node:test";
import assert from "node:assert/strict";

test("closing a tab removes every legacy draft of that tab only", async t => {
  const keys = new Set(["free-entry:7", "draft:7:a", "draft:7:b", "draft:70:a", "free-entry:70", "free-entry:manual", "aiSuggestions-test"]);
  let closeTab;
  const event = { addListener() {} };
  const previous = globalThis.chrome;
  t.after(() => { globalThis.chrome = previous; });
  globalThis.chrome = {
    tabs: { onRemoved: { addListener(fn) { closeTab = fn; } } },
    runtime: { onInstalled: event, onStartup: event, onMessage: event },
    action: { onClicked: event },
    storage: { session: {
      get: async () => Object.fromEntries([...keys].map(key => [key, {}])),
      remove: async names => { for (const key of [names].flat()) keys.delete(key); },
    } },
  };
  await import("../src/worker.js");
  await closeTab(7);
  assert.deepEqual([...keys], ["draft:70:a", "free-entry:70", "free-entry:manual", "aiSuggestions-test"]);
});

test("restoring an older page draft preserves explicit edits and complementary restaurant details", async () => {
  const { mergeRereadDraft } = await import("../src/editor-draft.js");
  const extracted = { kind: "food", place: "새 상호", menu: "", cuisine: "한식", review: "", area: "" };
  const previous = { d: { place: "이전 상호", menu: "국밥", cuisine: "", review: "개인 메모", area: "이전 주소" },
    dirty: ["cuisine", "review"] };
  assert.deepEqual(mergeRereadDraft(extracted, previous), {
    kind: "food", place: "새 상호", menu: "국밥", cuisine: "", review: "개인 메모", area: "",
  });
  assert.equal(extracted.menu, "");
  assert.deepEqual(mergeRereadDraft(extracted, null), extracted);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { translate } from "../src/i18n.js";
import { choices, tabs, labels } from "../src/model.js";
test("English UI labels retain canonical Korean storage values", () => {
  for (const value of [
    ...Object.values(tabs),
    ...Object.values(labels),
    ...Object.entries(choices)
      .filter(([key]) => !["rating", "genre"].includes(key))
      .flatMap(([, v]) => v),
  ]) {
    assert.notEqual(translate("en", value), value, value);
    assert.equal(translate("ko", value), value);
  }
});
test("Saved notification retains original name and literal braces", () => {
  const name = "메모 {tab} <test>";
  const template = "{tab}에 {name} 기록을 저장했습니다.";
  assert.equal(
    translate("en", template, { tab: "Restaurants", name }),
    "Saved " + name + " to Restaurants.",
  );
  assert.equal(
    translate("ko", template, { tab: "맛집", name }),
    "맛집에 " + name + " 기록을 저장했습니다.",
  );
});

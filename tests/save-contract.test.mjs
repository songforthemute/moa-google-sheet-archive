import assert from "node:assert/strict";
import { test } from "node:test";
import { localSave } from "../src/local.js";
import { columns, labels, tabs } from "../src/model.js";
import { saveRecord } from "../src/sheets.js";

// Seed persisted values, including option text already joined to the product name.
// Capture only the observable writes; the double never decides which records match.
function localStore(t, kind, values) {
  const records = values.map(value => ({ kind, values: value, ops: [] }));
  return async message => {
    const saved = localSave(records, message);
    const writes = saved.records.flatMap((entry, index) =>
      entry === records[index] ? [] : [{ row: index + 3, values: entry.values }],
    );
    return { reply: saved.reply, writes, inserted: saved.records.length > records.length };
  };
}

function sheetStore(t, kind, values) {
  const previousChrome = Object.getOwnPropertyDescriptor(globalThis, "chrome");
  globalThis.chrome = {
    runtime: { getManifest: () => ({ oauth2: {} }) },
    identity: { getAuthToken: async () => ({ token: "test" }) },
  };
  t.after(() => {
    if (previousChrome) Object.defineProperty(globalThis, "chrome", previousChrome);
    else delete globalThis.chrome;
  });

  // A leading custom column and reordered headers exercise real header mapping.
  const keys = [...columns[kind]].reverse();
  const headers = ["사용자 열", ...keys.map(key => labels[key])];
  let requests;
  t.mock.method(globalThis, "fetch", async (rawURL, init) => {
    const url = new URL(rawURL);
    if (url.pathname.endsWith("/developerMetadata:search")) return Response.json({});
    if (url.pathname.endsWith(":batchUpdate")) {
      requests.push(...JSON.parse(init.body).requests);
      return Response.json({});
    }
    if (url.pathname.includes("/values/")) {
      assert.ok(decodeURIComponent(url.pathname).includes("'" + tabs[kind] + "'!"));
      const rows = values.map(value => ["", ...keys.map(key => value[key] ?? "")]);
      return Response.json({ values: [[], headers, ...rows] });
    }
    if (url.searchParams.has("ranges")) return Response.json({ sheets: [] });
    if (url.searchParams.has("fields")) {
      const properties = { title: tabs[kind], sheetId: 7, gridProperties: { rowCount: 100 } };
      return Response.json({ sheets: [{ properties }] });
    }
    assert.fail("Unexpected Sheets request: " + url.pathname);
  });

  return async message => {
    requests = [];
    const reply = await saveRecord({ connection: { id: "fixture" }, ...message });
    if (reply.duplicate) assert.deepEqual(requests, [], "confirm duplicates before writing");
    const rows = new Map();
    for (const { updateCells } of requests) {
      if (!updateCells) continue;
      const { startRowIndex, startColumnIndex } = updateCells.range;
      const key = keys[startColumnIndex - 1];
      assert.ok(key, "write only to an archive column");
      const value = updateCells.rows[0].values[0].userEnteredValue;
      if (!rows.has(startRowIndex)) rows.set(startRowIndex, {});
      rows.get(startRowIndex)[key] = value?.stringValue ?? value?.numberValue ?? value?.formulaValue ?? "";
    }
    const writes = Array.from(rows, ([index, fields]) => ({
      row: index + 1,
      values: { ...values[index - 2], ...fields },
    }));
    return { reply, writes, inserted: requests.some(request => request.insertDimension) };
  };
}

const productURL = "https://smartstore.naver.com/sample/products/123";
const purchase = { kind: "buy", name: "셔츠", option: "M", date: "2026-12-10", url: productURL };
const savedShirt = { name: "셔츠 · M", url: productURL };
const film = { kind: "film", title: "괴물", url: "" };
const place = { kind: "food", place: "모아식당", area: "제주시 우평로 19" };
const op = { id: 1, token: "contract-test" };

for (const [name, store] of [["로컬", localStore], ["Sheets", sheetStore]]) {
  const identityCases = [
    ["같은 상품의 다른 옵션은 새 행", savedShirt, { ...purchase, option: "L" }, false],
    ["모바일 상품 링크의 같은 옵션은 중복", savedShirt,
      { ...purchase, url: "https://m.smartstore.naver.com/sample/products/123?tracking=home" }, true],
    ["향수의 다른 용량은 새 행", { name: "퍼퓸 · 30ml", url: "https://www.lush.co.kr/m/products/view/286" },
      { ...purchase, kind: "scent", name: "퍼퓸", option: "100ml", url: "https://www.lush.co.kr/m/products/view/286" }, false],
    ["지도 링크의 장소 ID가 같으면 상호가 바뀌어도 중복",
      { place: "예전 상호", url: "https://map.naver.com/p/entry/place/123" },
      { ...place, url: "https://m.place.naver.com/restaurant/123/menu" }, true],
    ["링크 없는 식당은 상호와 주소로 확인", { ...place }, place, true],
    ["같은 상호의 다른 지점은 새 행", { ...place, area: "서귀포시 중앙로 10" }, place, false],
    ["주소와 링크가 모두 비면 상호만으로 병합하지 않음", { place: place.place }, { ...place, area: "" }, false],
    ["링크 없는 동명 영화는 중복", { title: film.title }, film, true],
    ["다른 제목의 영화는 새 행", { title: "기생충" }, film, false],
  ];
  for (const [scenario, existing, draft, duplicate] of identityCases) {
    test(name + " · " + scenario, async t => {
      const save = store(t, draft.kind, [existing]);
      const { reply, writes, inserted } = await save({ draft, op });
      if (duplicate) {
        assert.equal(reply.duplicate, true);
        assert.equal(reply.row, 3);
        assert.deepEqual(writes, []);
        assert.equal(inserted, false);
      } else {
        assert.equal(reply.ok, true);
        assert.equal(inserted, true);
        assert.deepEqual(writes.map(write => write.row), [4]);
      }
    });
  }

  test(name + " · 마지막 일치 행만 갱신하고 사용자가 지운 값과 보존할 값을 구분", async t => {
    const latest = { ...savedShirt, note: "지울 메모", status: "구매완료", price: 10000 };
    const save = store(t, "buy", [savedShirt, { name: "다른 상품" }, latest]);
    const message = { op, draft: { ...purchase, note: "", status: "구매검토", price: "0" }, dirty: ["note"] };
    const { reply } = await save(message);
    assert.equal(reply.row, 5);
    const updated = await save({ ...message, expected: reply.expected, decision: "update" });
    assert.equal(updated.reply.ok, true);
    assert.equal(updated.inserted, false);
    assert.deepEqual(updated.writes.map(write => write.row), [5]);
    const [{ values }] = updated.writes;
    assert.equal(values.note, "");
    assert.equal(values.status, "구매완료");
    assert.equal(values.price, 0);
  });

  test(name + " · 확인 이후 다른 편집이 있으면 재확인하고 명시적 추가는 새 행에 저장", async t => {
    const existing = { title: film.title, impression: "첫 감상" };
    const save = store(t, "film", [existing]);
    const message = { draft: film, op };
    const first = await save(message);
    assert.equal(first.reply.duplicate, true);
    existing.impression = "다른 창에서 고친 감상";
    const stale = await save({ ...message, decision: "update", expected: first.reply.expected });
    assert.equal(stale.reply.duplicate, true);
    assert.notEqual(stale.reply.expected, first.reply.expected);
    assert.deepEqual(stale.writes, []);
    const appended = await save({ ...message, decision: "append" });
    assert.equal(appended.reply.ok, true);
    assert.equal(appended.inserted, true);
    assert.deepEqual(appended.writes.map(write => write.row), [4]);
  });
}

test("로컬 · 함께 보관하는 구매·향수 기록 중 같은 아카이브만 비교", () => {
  const records = [
    { kind: "buy", values: savedShirt, ops: [] },
    { kind: "scent", values: savedShirt, ops: [] },
  ];
  assert.equal(localSave(records, { draft: purchase, op }).reply.row, 3);
  assert.equal(localSave(records, { draft: { ...purchase, kind: "scent" }, op }).reply.row, 4);
});

for (const [name, store] of [["로컬", localStore], ["Sheets", sheetStore]]) {
  test(name + " · 갱신 시 비어 있는 맛집 정보만 보충하고 직접 지운 값은 반영", async t => {
    const url = "https://place.map.kakao.com/123";
    const save = store(t, "food", [{ place: "이전 상호", url, menu: "저장한 메뉴", review: "개인 후기", visit: "방문완료" }]);
    const draft = { ...place, url, cuisine: "한식", menu: "새 메뉴", review: "", visit: "가고싶은곳" };
    const message = { draft, op, dirty: ["review"] };
    const { reply } = await save(message);
    const updated = await save({ ...message, decision: "update", expected: reply.expected });
    const [{ values }] = updated.writes;
    assert.equal(values.area, draft.area);
    assert.equal(values.cuisine, "한식");
    assert.equal(values.place, draft.place);
    assert.equal(values.menu, "저장한 메뉴");
    assert.equal(values.review, "");
    assert.equal(values.visit, "방문완료");
  });
}

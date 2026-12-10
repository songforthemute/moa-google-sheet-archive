import assert from "node:assert/strict";
import { test } from "node:test";
import { captureArchivePage, newArchivePage } from "../src/free-entry.js";
import { columns, labels, tabs, validateDraft } from "../src/model.js";
import { localSave } from "../src/local.js";
import { connect, findMatch, saveRecord } from "../src/sheets.js";

test("manual records are independent of the page and have no required URL", () => {
  for (const kind of Object.keys(tabs)) {
    const { draft } = newArchivePage(kind, "manual");
    assert.equal(draft.url, "");
    assert.throws(() => validateDraft(draft));
    const field = { food: "place", film: "title", buy: "name", scent: "name" }[
      kind
    ];
    draft[field] = "모아";
    const result = localSave([], { draft, op: { token: kind } });
    assert.equal(result.records[0].values[field], "모아");
    assert.throws(() => validateDraft({ ...draft, url: "javascript:1" }));
  }
});

test("generic links with distinct query or fragment identify different records", () => {
  const map = { place: 0, area: 1, url: 2 };
  const url = "https://example.org/places?id=1#here";
  const rows = [[], [], ["이름", "", url]];
  assert.equal(findMatch(rows, map, { kind: "food", place: "이름", url }), 2);
  for (const other of [url.replace("1", "2"), url.replace("here", "other"), ""])
    assert.equal(
      findMatch(rows, map, { kind: "food", place: "이름", url: other }),
      -1,
    );
  const film = { kind: "film", title: "제목" };
  assert.equal(findMatch([[], [], ["제목"]], { title: 0 }, film), 2);
});

test("film-only Sheets connection and URL-free Google Sheets writes for all archives", async (t) => {
  const oldChrome = globalThis.chrome;
  globalThis.chrome = {
    runtime: { getManifest: () => ({ oauth2: {} }) },
    identity: { getAuthToken: async () => ({ token: "test" }) },
  };
  t.after(() => {
    if (oldChrome) globalThis.chrome = oldChrome;
    else delete globalThis.chrome;
  });
  let kind = "film",
    batch;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    let data;
    if (url.endsWith("/developerMetadata:search")) data = {};
    else if (url.includes("?fields="))
      data = {
        properties: { title: "나의 기록" },
        sheets: [
          {
            properties: {
              title: tabs[kind],
              sheetId: 9,
              gridProperties: { rowCount: 100 },
            },
          },
        ],
      };
    else if (url.includes("/values/")) {
      const header = ["", ...columns[kind].map((k) => labels[k])];
      data = {
        values: decodeURIComponent(url).endsWith("!2:2")
          ? [header]
          : [[], header],
      };
    } else if (url.endsWith(":batchUpdate")) {
      batch = JSON.parse(init.body).requests;
      data = {};
    } else throw Error(url);
    return new Response(JSON.stringify(data));
  });
  const connection = await connect("abcdefghijklmnopqrstu");
  assert.deepEqual(connection.available, ["film"]);
  for (kind of Object.keys(tabs)) {
    const { draft } = newArchivePage(kind, "manual");
    const field =
      kind === "film" ? "title" : kind === "food" ? "place" : "name";
    draft[field] = "모아";
    const result = await saveRecord({
      connection,
      draft,
      op: { id: 1, token: "test" },
    });
    assert.equal(result.gid, 9);
    assert.equal(batch[0].insertDimension.range.startIndex, 2);
    const written = (key) =>
      batch.find(
        (r) =>
          r.updateCells?.range.startColumnIndex ===
          columns[kind].indexOf(key) + 1,
      )?.updateCells.rows[0].values[0];
    assert.equal(written(field).userEnteredValue.stringValue, "모아");
    if (columns[kind].includes("url")) assert.deepEqual(written("url"), {});
  }
});

test("connecting distinguishes a disabled API, access denial and a blank sheet", async (t) => {
  const previous = globalThis.chrome;
  globalThis.chrome = {
    runtime: { getManifest: () => ({ oauth2: {} }) },
    identity: { getAuthToken: async () => ({ token: "test" }) },
  };
  t.after(() => {
    if (previous) globalThis.chrome = previous;
    else delete globalThis.chrome;
  });
  let response;
  t.mock.method(globalThis, "fetch", async () => Response.json(response, {
    status: response.error ? 403 : 200,
  }));
  for (const [data, expected] of [
    [{ error: { details: [{ reason: "SERVICE_DISABLED" }] } }, /Sheets API가 꺼져/],
    [{ error: { errors: [{ reason: "accessNotConfigured" }] } }, /Sheets API가 꺼져/],
    [{ error: { message: "The caller does not have permission" } }, /접근 권한/],
    [{ error: { message: "Quota exceeded" } }, /Quota exceeded/],
    [{ sheets: [{ properties: { title: "시트1" } }] }, /내 아카이브 만들기/],
  ]) {
    response = data;
    await assert.rejects(connect("abcdefghijklmnopqrstu"), expected);
  }
});

test("지도 직접 입력은 선택한 식당의 상세 원문만 가져온다", async t => {
  const url = "https://map.naver.com/p/entry/place/34754223?placePath=%2Fhome";
  const detail = { url: "https://pcmap.place.naver.com/restaurant/34754223/menu",
    title: "카레모리", lines: [], placeName: "카레모리", roadAddress: "황새울로360번길 28",
    menuNames: ["왕새우카레"], cuisine: "카레" };
  const oldChrome = globalThis.chrome;
  globalThis.chrome = {
    tabs: { get: async () => ({ url }) },
    permissions: { contains: async () => true },
    scripting: { executeScript: async () => [
      { frameId: 0, result: {url, title: "네이버 지도", lines: ["주변 장소"]} },
      { frameId: 1, result: detail },
      { frameId: 2, result: {...detail, url: detail.url.replace("34754223","12345"), lines: ["다른 지점 메뉴"]} },
    ] },
  };
  t.after(() => { globalThis.chrome = oldChrome; });
  const target = { id: 7, url };
  const snapshot = await captureArchivePage(target, "food");
  assert.equal(snapshot.url, url);
  assert.deepEqual((await captureArchivePage({...target,url:url + "&c=15"}, "food")).lines, snapshot.lines);
  assert.ok(snapshot.lines.includes("식당명: 카레모리"));
  assert.ok(snapshot.lines.includes("대표 메뉴: 왕새우카레"));
  assert.ok(!snapshot.lines.includes("다른 지점 메뉴"));
  assert.ok(!snapshot.lines.includes("주변 장소"));
  await assert.rejects(captureArchivePage({...target, url: url.replace("34754223", "123")}, "food"), /현재 페이지가 바뀌었거나/);
});

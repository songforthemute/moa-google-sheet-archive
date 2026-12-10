import { test } from "node:test";
import assert from "node:assert/strict";
import { extract } from "../src/extract.js";
import {
  tabs,
  labels,
  columns,
  regionCandidates,
  canonical,
  canOpenArchiveURL,
  sourceOf,
  parseWon,
} from "../src/model.js";
import {
  cellFor,
  mapHeaders,
  findMatch,
  createArchive,
} from "../src/sheets.js";
import { localSave } from "../src/local.js";

const page = (url, title, lines, extra = {}) => ({
  url,
  title,
  lines,
  headings: [],
  buttons: [],
  ...extra,
});
const samples = [
  [
    "쿠팡",
    "https://www.coupang.com/vp/products/123?vendorItemId=33",
    "미주라 통밀 크래커, 385g, 1개 - 비스킷 | 쿠팡",
    [
      "미주라 통밀 크래커, 385g, 1개",
      "6,420원 (10g당 167원)",
      "개당 중량 × 수량",
      "2개",
      "9,700원 쿠폰할인",
    ],
    "6420",
  ],
  [
    "러쉬",
    "https://www.lush.co.kr/m/products/view/286",
    "러쉬 브레스 오브 갓 100ml",
    ["브레스 오브 갓 100ml_퍼퓸", "브레스 오브 갓 100ml", "퍼퓸", "200,000원"],
    "200000",
  ],
  [
    "무인양품",
    "https://mujikorea.co.kr/products/view/97876",
    "더블 지퍼 케이스ㆍ블랙ㆍS",
    [
      "MUJI GIFT CARD0원",
      "더블 지퍼 케이스ㆍ블랙ㆍS",
      "4.9",
      "5,900원",
      "배송정보",
      "3,500원",
    ],
    "5900",
  ],
  [
    "유니클로",
    "https://www.uniqlo.com/kr/ko/products/E461001-000/00",
    "남성 히트텍크루넥T | UNIQLO KR",
    [
      "히트텍크루넥T",
      "컬러: 09 BLACK",
      "사이즈: MEN M",
      "16,900원",
      "장바구니에 담기",
    ],
    "16900",
  ],
  [
    "네이버 스마트스토어",
    "https://smartstore.naver.com/s/products/1",
    "크림 75ml : 셀투덤",
    [
      "크림 75ml",
      "할인 전 가격",
      "50,000",
      "원",
      "19 % 할인 상품 가격",
      "40,500 원",
      "총 금액 81,000원",
    ],
    "40500",
  ],
  [
    "네이버 브랜드스토어",
    "https://brand.naver.com/p/products/1",
    "워크북 : 픽토리",
    [
      "워크북",
      "할인 전 가격 19,000원",
      "10 % 할인 상품 가격 17,100 원",
      "배송비 3,000원",
    ],
    "17100",
  ],
];
for (const [site, url, title, lines, price] of samples)
  test(site + " 표시 가격과 페이지 분류", () => {
    const r = extract(url, [
      page(url, title, lines, {
        headings: [lines.find((x) => title.includes(x))].filter(Boolean),
      }),
    ]);
    assert.equal(r.source, site);
    if (site === "러쉬") {
      assert.equal(r.draft.list, price);
      assert.equal(r.draft.price, "");
      assert.equal(r.hint, "");
    } else {
      assert.equal(r.draft.price, price);
    }
    if (site === "유니클로") assert.equal(r.draft.option, "09 BLACK · MEN M");
    if (site === "무인양품") assert.equal(r.draft.list, "");
    if (site === "네이버 스마트스토어") assert.equal(r.draft.list, "50000");
  });
test("무신사와 서플라이루트는 현재 상품 가격과 선택한 옵션을 저장", () => {
  for (const [source, url, brand, list, price, size] of [
    ["무신사", "https://www.musinsa.com/products/7165203", "디키즈", "179,000원", "144,590원", "32"],
    ["서플라이루트", "https://www.supplyroute.co.kr/product/detail.html?product_no=4626", "건지울른스", "159,000원", "101,400원", "L"],
  ]) {
    const product = { name: "상품", brand, list, price, options: [size], coupon: true };
    const result = extract(url, [page(url, "상품", ["2,500원 최대 적립"], { product })]);
    assert.equal(result.source, source);
    assert.equal(result.draft.option, size);
    assert.equal(result.draft.brand, brand);
    assert.equal(result.draft.list, list.replace(/[,원]/g, ""));
    assert.equal(result.draft.price, price.replace(/[,원]/g, ""));
    assert.match(result.hint, /쿠폰/);
    const plain = extract(url, [page(url, "상품", [], { product: { ...product, price: "", options: [], coupon: false } })]);
    assert.equal(plain.draft.price, "");
    assert.equal(plain.draft.option, "");
    assert.equal(extract(url, [page(url, "Attention Required! | Cloudflare", [])]).draft.name, "");
  }
});

test("상품 상세 링크만 인식하고 서플라이루트 상품 번호로 중복을 구분", () => {
  const base = "https://www.supplyroute.co.kr/product/detail.html?product_no=4626";
  assert.equal(canonical(base + "&cate_no=79&display_group=1"), base);
  assert.equal(canonical("https://supplyroute.co.kr/product/스웨터/4626/"), base);
  assert.notEqual(canonical(base), canonical(base.replace("4626", "4627")));
  assert.equal(sourceOf(base.replace("4626", "wrong")), null);
  assert.equal(sourceOf("https://www.musinsa.com/category/003"), null);
});
test("올리브영 상세 주소와 상품 번호 보존", () => {
  const base = "https://www.oliveyoung.co.kr/store/goods/getGoodsDetail.do?goodsNo=A000000239102";
  assert.equal(sourceOf(base), "올리브영");
  assert.equal(canonical(base + "&dispCatNo=90000010001&trackingCd=Home#detail"), base);
  assert.notEqual(canonical(base), canonical(base.replace("9102", "9103")));
  assert.equal(sourceOf(base.replace("getGoodsDetail", "getGoodsList")), null);
  assert.equal(sourceOf(base.split("?")[0]), null);
  const product = { name: "겔마스크", brand: "메디힐", options: ["PDRN"], list: "36,000원", price: "25,200원" };
  const draft = extract(base, [page(base, "상품 | 올리브영", [], { product })]).draft;
  assert.deepEqual([draft.name, draft.brand, draft.option, draft.list, draft.price], ["겔마스크", "메디힐", "PDRN", "36000", "25200"]);
  assert.equal(extract(base, [page(base, "잠시만 기다리십시오…", [])]).draft.name, "");
});

test("지도 메뉴 프레임과 공식 주소에서만 지역 제안", () => {
  const url = "https://map.naver.com/p/entry/place/123";
  const detail = page(
    "https://pcmap.place.naver.com/restaurant/123/menu",
    "네이버 플레이스",
    [
      "주소",
      "경기 성남시 분당구 황새울로360번길 28",
      "수인분당서현역 1번 출구에서 88m",
    ],
    { cuisine: "카레", buttons: ["왕새우카레\n9,800원", "라하노카레\n12,000원"] },
  );
  const r = extract(url, [page(url, "카레모리 - 네이버지도", []), detail]);
  assert.equal(r.draft.place, "카레모리");
  assert.equal(r.draft.url, url);
  assert.deepEqual(r.regions, ["성남시 분당구", "서현역"]);
  assert.deepEqual(r.menus, ["왕새우카레", "라하노카레"]);
  assert.equal(r.draft.menu, "왕새우카레");
  assert.equal(r.draft.cuisine, "카레");
  assert.equal(r.draft.area, "경기 성남시 분당구 황새울로360번길 28");
});
test("읍·면·리, 도로명·괄호 법정동", () => {
  assert.deepEqual(regionCandidates("경기 양평군 양서면 양수리 123"), [
    "양서면 양수리",
    "양평군 양서면 양수리",
  ]);
  assert.deepEqual(regionCandidates("강원특별자치도 홍천군 홍천읍 갈마로 10"), [
    "홍천군 홍천읍",
  ]);
  assert.deepEqual(
    regionCandidates("서울특별시 중구 세종대로 110 (태평로1가)"),
    ["서울특별시 중구", "중구 태평로1가"],
  );
});
test("가격과 수식 주입 방지", () => {
  assert.equal(parseWon("0"), 0);
  assert.equal(parseWon(""), null);
  assert.throws(() => parseWon("-10"));
  assert.throws(() => parseWon("3,00"));
  assert.deepEqual(cellFor("note", { note: '=IMPORTXML("evil")' }, {}), {
    userEnteredValue: { stringValue: '=IMPORTXML("evil")' },
  });
});
test("기존 헤더의 줄바꿈·재배치와 유실 감지", () => {
  const headers = [
    "",
    ...columns.buy.map((k) => labels[k].replace("(", "\n(")),
  ];
  [headers[1], headers[4]] = [headers[4], headers[1]];
  const m = mapHeaders(headers, "buy");
  assert.equal(m.date, 4);
  assert.equal(m.price, 10);
  assert.match(
    cellFor("discount", {}, m).userEnteredValue.formulaValue,
    /INDEX\(K:K,ROW\(\)\)/,
  );
  assert.throws(() => mapHeaders(headers.slice(0, -1), "buy"));
});
test("중복 URL의 옵션 분리 및 로컬 재시도·갱신", () => {
  const url = "https://www.uniqlo.com/kr/ko/products/01?colorDisplayCode=09";
  assert.notEqual(canonical(url), canonical(url.replace("09", "00")));
  const d = {
    kind: "buy",
    url,
    name: "히트텍",
    option: "블랙",
    status: "구매완료",
    list: "10000",
    price: "9000",
    date: "2026-12-10",
    note: "기존 메모",
  };
  const msg = { draft: d, op: { token: "a" }, dirty: [] };
  const result = localSave([], msg);
  assert.equal(result.records[0].values.discount, "10%");
  assert.equal(localSave(result.records, msg).records.length, 1);
  const fresh = {
    ...msg,
    draft: { ...d, note: "", status: "구매검토", price: "8000" },
    op: { token: "b" },
  };
  const dup = localSave(result.records, fresh);
  assert.equal(dup.reply.duplicate, true);
  const updated = localSave(result.records, {
    ...fresh,
    decision: "update",
    expected: dup.reply.expected,
  });
  assert.equal(updated.records.length, 1);
  assert.equal(updated.records[0].values.status, "구매완료");
  assert.equal(updated.records[0].values.note, "기존 메모");
  assert.equal(updated.records[0].values.price, 8000);
  assert.equal(
    findMatch(
      [[], [], ["x", url]],
      { name: 0, url: 1 },
      { ...d, name: "다른 상품" },
    ),
    -1,
  );
});
test("새 아카이브는 원본 네 탭을 복사하고 실패 후 사본에서만 예시 기록을 한 번 비운다", async () => {
  const original = "1E3yGzaKutUozwyK6vRZb1Wc-AyDmMAW5kBtraHYYk40";
  const id = "new-personal-archive-id";
  const originals = ["buy", "film", "food", "scent"].map((kind, sheetId) => ({ sheetId, title: tabs[kind] }));
  const theme = { primaryFontFamily: "Arial" };
  const stored = {}, sheets = [], copied = [];
  const oldFetch = globalThis.fetch, oldChrome = globalThis.chrome;
  let creates = 0, finalized = 0, interrupt = true;
  globalThis.chrome = {
    runtime: { getManifest: () => ({ oauth2: {} }) },
    identity: { getAuthToken: async () => ({ token: "test" }) },
    storage: { local: { get: async () => structuredClone(stored),
      set: async value => Object.assign(stored, structuredClone(value)) } },
  };
  globalThis.fetch = async (url, options) => {
    const path = new URL(url).pathname.replace("/v4/spreadsheets", "");
    const body = options.body && JSON.parse(options.body);
    if (!path) {
      creates++;
      assert.deepEqual(body.properties.spreadsheetTheme, theme);
      sheets.push(body.sheets[0].properties);
      return Response.json({ spreadsheetId: id });
    }
    if (path === "/" + original)
      return Response.json({ properties: { spreadsheetTheme: theme }, sheets: originals.map(properties => ({ properties })) });
    if (path.startsWith("/" + original + "/")) {
      const source = Number(path.match(/sheets\/(\d+):copyTo$/)[1]);
      assert.equal(body.destinationSpreadsheetId, id);
      if (interrupt && source === 2) {
        interrupt = false;
        throw Error("offline");
      }
      copied.push(source);
      const properties = { sheetId: 10 + source, title: "copy " + source, gridProperties: { rowCount: 100 } };
      sheets.push(properties);
      return Response.json(properties);
    }
    assert.ok(path.startsWith("/" + id));
    if (path.endsWith(":batchUpdate")) {
      finalized++;
      const clears = body.requests.filter(r => r.updateCells).map(r => r.updateCells);
      assert.deepEqual(clears, originals.map(({ sheetId }) => ({
        range: { sheetId: sheetId + 10, startRowIndex: 2 }, fields: "userEnteredValue,note",
      })));
      for (const { updateSheetProperties: edit } of body.requests.filter(r => r.updateSheetProperties))
        Object.assign(sheets.find(s => s.sheetId === edit.properties.sheetId), edit.properties);
      assert.ok(body.requests.some(r => r.deleteSheet?.sheetId === 0));
      sheets.shift();
      throw Error("response lost");
    }
    if (path.includes("/values/")) {
      const title = decodeURIComponent(path.split("/values/")[1]).split("'")[1];
      const kind = Object.keys(tabs).find(k => tabs[k] === title);
      return Response.json({ values: [["", ...columns[kind].map(k => labels[k])]] });
    }
    return Response.json({ properties: { title: "나의 큐레이션 아카이브" }, sheets: sheets.map(properties => ({ properties })) });
  };
  try {
    await assert.rejects(createArchive(), /offline/);
    await assert.rejects(createArchive(), /response lost/);
    const connection = await createArchive();
    assert.deepEqual(connection.gids, { buy: 10, film: 11, food: 12, scent: 13 });
    assert.deepEqual(copied, [0, 1, 2, 3]);
    assert.equal(creates, 1);
    assert.equal(finalized, 1);
  } finally {
    globalThis.chrome = oldChrome;
    globalThis.fetch = oldFetch;
  }
});

test("Google 저장 요청의 삽입 위치·자료형·재시도 처리", async () => {
  const { saveRecord } = await import("../src/sheets.js");
  const original = globalThis.fetch,
    oldChrome = globalThis.chrome;
  let written = false,
    writes = 0;
  const existingRows = [];
  const priceFormat = { horizontalAlignment: "RIGHT", numberFormat: { type: "NUMBER", pattern: '#,##0"원"' } };

  const d = {
    kind: "buy",
    date: "2026-12-10",
    url: "https://mujikorea.co.kr/products/view/97876",
    name: "케이스",
    list: "",
    price: "5900",
    status: "구매검토",
  };
  const op = { id: 123, token: "test-unique" };
  globalThis.chrome = {
    runtime: { getManifest: () => ({ oauth2: {} }) },
    identity: { getAuthToken: async () => ({ token: "testing" }) },
  };
  globalThis.fetch = async (url, opts) => {
    let data;
    if (url.endsWith("/developerMetadata:search"))
      data = written
        ? {
            matchedDeveloperMetadata: [
              { developerMetadata: { metadataValue: op.token } },
            ],
          }
        : {};
    else if (new URL(url).searchParams.has("ranges")) {
      const values = Array.from({ length: 11 }, () => ({}));
      values[10] = { userEnteredFormat: priceFormat };
      data = { sheets: [{ data: [{ startRow: 2, rowData: [{ values }] }] }] };
    } else if (url.includes("?fields="))
      data = {
        sheets: [
          {
            properties: {
              title: "구매 아카이브",
              sheetId: 0,
              gridProperties: { rowCount: 100 },
            },
          },
        ],
      };
    else if (url.includes("/values/"))
      data = {
        values: [
          ["*구매 아카이브"],
          ["", ...columns.buy.map((k) => labels[k])],
          ...existingRows,
        ],
      };
    else if (url.endsWith(":batchUpdate")) {
      const { requests } = JSON.parse(opts.body);
      writes++;
      assert.equal(requests[0].insertDimension.range.startIndex, 2 + existingRows.length);
      const price = requests.find(
        (r) => r.updateCells?.range.startColumnIndex === 10,
      );
      assert.equal(price.updateCells.fields, "userEnteredValue,userEnteredFormat");
      assert.deepEqual(price.updateCells.rows[0].values[0].userEnteredFormat, priceFormat);
      assert.equal(
        price.updateCells.rows[0].values[0].userEnteredValue.numberValue,
        5900,
      );
      assert.equal(
        requests.at(-1).createDeveloperMetadata.developerMetadata.metadataId,
        123,
      );
      written = true;
      throw Error("응답 중 연결 끊김");
    } else throw Error("예상하지 않은 요청");
    return new Response(JSON.stringify(data), { status: 200 });
  };
  try {
    const msg = { connection: { id: "sheet" }, draft: d, op };
    assert.equal((await saveRecord(msg)).ok, true);
    assert.equal((await saveRecord(msg)).ok, true);
    assert.equal(writes, 1);
    existingRows.push(["기존 기록"], [], ["마지막 기록"]);
    written = false;
    assert.equal((await saveRecord(msg)).ok, true);
    assert.equal(writes, 2);
  } finally {
    globalThis.fetch = original;
    globalThis.chrome = oldChrome;
  }
});

test("새 행은 기존 드롭다운을 복사하고 기존 행의 선택지는 덮어쓰지 않는다", async () => {
  const { saveRecord } = await import("../src/sheets.js");
  const previousFetch = globalThis.fetch;
  const previousChrome = globalThis.chrome;
  const draft = {
    kind: "food", url: "https://map.naver.com/p/entry/place/123",
    place: "카레모리", cuisine: "카레", menu: "왕새우카레", area: "경기 성남시 분당구 황새울로360번길 28",
  };
  const rows = [[], ["", ...columns.food.map((k) => labels[k])]];
  let requests;
  globalThis.chrome = {
    runtime: { getManifest: () => ({ oauth2: {} }) },
    identity: { getAuthToken: async () => ({ token: "test" }) },
  };
  globalThis.fetch = async (url, options) => {
    let data = {};
    if (new URL(url).searchParams.has("ranges")) {
      const values = columns.food.map(() => ({}));
      values[1 + columns.food.indexOf("cuisine")] = { dataValidation: { condition: {
        type: "ONE_OF_LIST", values: [{ userEnteredValue: "사용자 분류" }],
      } } };
      data = { sheets: [{ data: [{ startRow: 2, rowData: [{ values }] }] }] };
    } else if (url.includes("?fields=")) {
      data = { sheets: [{ properties: { sheetId: 7, title: "맛집 아카이브", gridProperties: { rowCount: 100 } } }] };
    } else if (url.includes("/values/")) data = { values: rows };
    else if (url.endsWith(":batchUpdate")) requests = JSON.parse(options.body).requests;
    return Response.json(data);
  };
  try {
    const message = { connection: { id: "sheet" }, draft, op: { id: 12, token: "food" } };
    await assert.rejects(saveRecord(message), /드롭다운에 없는 값/);
    draft.cuisine = "사용자 분류";
    await saveRecord(message);
    const cuisineIndex = 1 + columns.food.indexOf("cuisine");
    const copy = requests.find(r => r.copyPaste?.source.startColumnIndex === cuisineIndex).copyPaste;
    assert.equal(copy.pasteType, "PASTE_DATA_VALIDATION");
    assert.equal(copy.source.startRowIndex, 3);
    assert.equal(copy.destination.startRowIndex, 2);
    const rewrites = () => requests.some(r => r.setDataValidation?.range.startColumnIndex === cuisineIndex);
    assert.equal(rewrites(), false);
    rows.push(["", draft.place, draft.area, "사용자 분류", "", "", "", draft.url]);
    await saveRecord({ ...message, decision: "update", expected: JSON.stringify(rows[2]), dirty: ["cuisine"] });
    assert.equal(rewrites(), false);
    assert.equal(requests.some(r => r.copyPaste), false);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.chrome = previousChrome;
  }
});

test("mobile product links resolve to the desktop product identity", () => {
  for (const [mobile, desktop] of [
    ["https://m.brand.naver.com/pictory/products/4108300313", "https://brand.naver.com/pictory/products/4108300313"],
    ["https://m.smartstore.naver.com/celltoderm/products/5686311525", "https://smartstore.naver.com/celltoderm/products/5686311525"],
    ...["/m/G.do?goodsNo=", "/m/goods/getGoodsDetail.do?goodsNo=", "/m/common/snsBridge.do?sndType=goods&sndVal="].map(
      (path) => ["https://m.oliveyoung.co.kr" + path + "A000000239102", "https://www.oliveyoung.co.kr/store/goods/getGoodsDetail.do?goodsNo=A000000239102"]),
    ["https://m.supplyroute.co.kr/product/detail.html?product_no=4626", "https://www.supplyroute.co.kr/product/detail.html?product_no=4626"],
  ]) {
    assert.ok(sourceOf(mobile));
    assert.equal(sourceOf(mobile), sourceOf(desktop));
    assert.equal(canonical(mobile), desktop);
  }
});

test("mobile map app landing keeps the place ID for home and menu lookup", () => {
  const raw = "https://m.map.naver.com/appLink.naver?pinId=34754223&pinType=site&appTargetPage=place&id=34754223";
  const result = extract(raw, [page(raw, "네이버지도", ["네이버지도 앱 설치"])]);
  assert.equal(result.draft.url, "https://map.naver.com/p/entry/place/34754223");
  assert.equal(result.draft.kind, "food");
  assert.equal(result.draft.place, "");
  for (const other of ["https://m.naver.com/", raw.replace("pinType=site", "pinType=bus"), raw.replace("&id=34754223", "&id=123"), "https://m.oliveyoung.co.kr/m/G.do?goodsNo="])
    assert.equal(sourceOf(other), null);
});

test("Kakao place details use the food archive and keep one URL across sections", () => {
  const url = "https://place.map.kakao.com/26799620/?ref=share#menuInfo";
  assert.equal(sourceOf(url), "카카오맵");
  for (const invalid of ["https://place.map.kakao.com/", "https://place.map.kakao.com/search", "https://example.com/26799620"])
    assert.equal(sourceOf(invalid), null);
  const details = { placeName: "돈사돈 본관", cuisine: "육류,고기", roadAddress: "제주특별자치도 제주시 우평로 19 1층",
    menuNames: ["흑돼지 (600G)", "흑돼지 (400G)", "흑돼지 (600G)"] };
  const { draft, menus } = extract(url, [page(url, "돈사돈 본관 | 카카오맵", [], details)]);
  assert.equal(draft.kind, "food");
  assert.equal(draft.place, details.placeName);
  assert.equal(draft.cuisine, details.cuisine);
  assert.equal(draft.area, details.roadAddress);
  assert.equal(draft.url, "https://place.map.kakao.com/26799620");
  assert.deepEqual(menus, ["흑돼지 (600G)", "흑돼지 (400G)"]);
  assert.equal(draft.menu, menus[0]);
  const empty = extract(url, [page(url, "카카오맵", [])]);
  assert.equal(empty.draft.menu, "");
  assert.equal(empty.draft.place, "");
});

test("saved-list labels do not become Naver addresses, home menu order is preserved", () => {
  const url = "https://pcmap.place.naver.com/restaurant/11840561/home";
  const fields = { placeName: "돈사돈 본점", cuisine: "돼지고기구이",
    menuNames: ["제주산 흑돼지2인600g", "제주산 흑돼지400g추가", "제주산 흑돼지2인600g"] };
  const read = (extra) => extract(url, [page(url, "네이버 플레이스", ["주소", "밥집", "에 저장됨"], {...fields, ...extra})]);
  assert.equal(read({}).draft.area, "");
  const result = read({ roadAddress: "제주 제주시 우평로 19" });
  assert.equal(result.address, "제주 제주시 우평로 19");
  assert.deepEqual(result.menus, fields.menuNames.slice(0, 2));
  assert.equal(result.draft.menu, fields.menuNames[0]);
});

test("Google Maps links preserve place identity and only accept Maps routes", () => {
  const raw = "https://www.google.co.kr/maps/place/식당/@37,127,17z/data=!4m3!1s0x12:0xff!2sother?entry=ttu";
  assert.equal(canonical(raw), "https://www.google.com/maps?cid=255");
  assert.equal(sourceOf(raw), "Google 지도");
  assert.equal(sourceOf(canonical(raw)), "Google 지도");
  assert.equal(canOpenArchiveURL("https://maps.app.goo.gl/AbC123"), true);
  for (const bad of ["https://www.google.com/search?q=food", "https://www.google.com/maps/dir/a/b", "https://maps.app.goo.gl.example.com/share", "https://user@maps.app.goo.gl/abc", "https://www.google.com.evil.org/maps/place/x"])
    assert.equal(canOpenArchiveURL(bad), false);
  const api = "https://www.google.com/maps/search/?api=1&query=Food&query_place_id=ChIJabc&hl=en";
  assert.equal(canonical(api), api.replace("&hl=en", ""));
  assert.throws(() => extract(api, [page(api, "Google Maps", ["Reviews", "Restaurants"])]), /장소 상세/);
  const {draft, menus} = extract(api, [page(api, "Food - Google Maps", [], {
    placeName: "Food", cuisine: "한식", roadAddress: "서울 중구 퇴계로 129", menuNames: ["칼국수", "만두", "칼국수"],
  })]);
  assert.equal(draft.kind, "food");
  assert.equal(draft.place, "Food");
  assert.equal(draft.cuisine, "한식");
  assert.equal(draft.area, "서울 중구 퇴계로 129");
  assert.equal(draft.menu, "칼국수");
  assert.deepEqual(menus, ["칼국수", "만두"]);
  assert.ok(!draft.rating);
});

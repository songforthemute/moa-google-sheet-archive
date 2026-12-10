import {
  tabs,
  labels,
  columns,
  choices,
  dateSerial,
  parseWon,
  recordName,
  canonical, sourceOf, pageLink, validateDraft,
} from "./model.js";

const root = "https://sheets.googleapis.com/v4/spreadsheets";
const keyText = (s) => String(s || "").replace(/\s+/g, "");
export function sheetId(input) {
  const s = input.trim();
  if (/^[\w-]{20,}$/.test(s)) return s;
  const u = new URL(s);
  const id =
    u.hostname === "docs.google.com" &&
    u.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]+)/)?.[1];
  if (!id) throw Error("Google 스프레드시트 주소를 확인해 주세요.");
  return id;
}
async function api(path, method = "GET", body) {
  if (!chrome.runtime.getManifest().oauth2)
    throw Error(
      "배포자용 Google OAuth 설정이 필요합니다. 설치 안내의 Google 연결 항목을 확인해 주세요.",
    );
  for (let attempt = 0; attempt < 2; attempt++) {
    const { token } = await chrome.identity.getAuthToken({ interactive: true });
    if (!token) throw Error("Google 연결이 취소됐어요.");
    const res = await fetch(root + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && !attempt) {
      await chrome.identity.removeCachedAuthToken({ token });
      continue;
    }
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 403) {
        const error = data.error;
        const disabled = error?.details?.some(detail => detail.reason === "SERVICE_DISABLED") ||
          error?.errors?.some(entry => entry.reason === "accessNotConfigured");
        if (disabled) throw Error("확장 프로젝트의 Google Sheets API가 꺼져 있어요. 설정의 ‘Google Sheets API 연결 안내’를 확인해 주세요.");
        if (error?.message === "The caller does not have permission")
          throw Error("Google 계정의 접근 권한을 확인해 주세요. 기존 시트에 저장하려면 해당 계정에 편집 권한이 필요해요.");
      }
      if (res.status === 404)
        throw Error("연결된 계정에서 시트를 찾을 수 없어요.");
      throw Error(data.error?.message || "시트 요청에 실패했어요.");
    }
    return data;
  }
}
const a1 = (kind, range) => "'" + tabs[kind] + "'!" + range;
async function values(id, kind, range) {
  return (
    (await api("/" + id + "/values/" + encodeURIComponent(a1(kind, range))))
      .values || []
  );
}
export function mapHeaders(headers, kind) {
  const result = {};
  for (const key of columns[kind]) {
    const hits = headers.flatMap((h, i) =>
      keyText(h) === keyText(labels[key]) ? [i] : [],
    );
    if (hits.length !== 1)
      throw Error(
        tabs[kind] + " 2행의 ‘" + labels[key] + "’ 열을 확인해 주세요.",
      );
    result[key] = hits[0];
  }
  return result;
}
async function meta(id) {
  return api(
    "/" +
      id +
      "?fields=spreadsheetId,properties(title),sheets(properties(sheetId,title,gridProperties(rowCount)))",
  );
}
export async function connect(input) {
  const id = sheetId(input),
    data = await meta(id);
  const available = [];
  const gids = {};
  const dropdowns = {};
  let filmHeadersError;
  for (const kind of Object.keys(tabs)) {
    const sheet = data.sheets.find((s) => s.properties.title === tabs[kind]);
    if (sheet) {
      const header = (await values(id, kind, "2:2"))[0] || [];
      let map;
      try {
        map = mapHeaders(header, kind);
      } catch (error) {
        // Older archives could use any film layout while the other tabs were connected.
        if (kind !== "film") throw error;
        filmHeadersError = error;
        continue;
      }
      const rules = await templateRows(id, kind, [2], map, sheet.properties.gridProperties.rowCount);
      dropdowns[kind] = Object.fromEntries(Object.entries(map).flatMap(([key, col]) => {
        const items = listValues(rules.get(2)?.[col]?.dataValidation);
        return items?.length ? [[key, items]] : [];
      }));
      available.push(kind);
      gids[kind] = sheet.properties.sheetId;
    }
  }
  if (!available.length)
    throw filmHeadersError || Error("아카이브 탭을 찾을 수 없어요. 필요한 탭을 양식에서 복사하거나 ‘내 아카이브 만들기’를 선택해 주세요.");
  return { id, title: data.properties.title, archiveRevision: 2, available, gids, dropdowns };
}
const stringCell = (s) => ({ userEnteredValue: { stringValue: String(s) } });
const originalArchiveId = "1E3yGzaKutUozwyK6vRZb1Wc-AyDmMAW5kBtraHYYk40";
const archiveTitle = "나의 큐레이션 아카이브";
const stagingTitle = "아카이브 준비 중";

export async function createArchive() {
  const storage = chrome.storage.local;
  let { pendingArchive } = await storage.get("pendingArchive");
  if (!pendingArchive) {
    const source = await api("/" + originalArchiveId +
      "?fields=properties(locale,timeZone,spreadsheetTheme),sheets(properties(sheetId,title))");
    const originals = source.sheets.map(s => s.properties).filter(s => Object.values(tabs).includes(s.title));
    if (originals.length !== Object.keys(tabs).length)
      throw Error("원본의 아카이브 탭을 모두 찾을 수 없어요. 원본 시트를 확인해 주세요.");
    const created = await api("", "POST", {
      properties: { ...source.properties, title: stagingTitle },
      sheets: [{ properties: { sheetId: 0, title: stagingTitle } }],
    });
    pendingArchive = { id: created.spreadsheetId, originals, copies: {} };
    await storage.set({ pendingArchive });
  }
  const { id, originals, copies } = pendingArchive;
  if (!id || id === originalArchiveId) throw Error("새 아카이브 주소를 확인해 주세요.");
  const destination = await meta(id);
  const staging = destination.sheets.some(s => s.properties.sheetId === 0 && s.properties.title === stagingTitle);
  if (staging) {
    // Only modify tabs whose IDs Google returned for this create operation.
    const known = new Set([0, ...Object.values(copies)]);
    if (destination.sheets.some(s => !known.has(s.properties.sheetId))) {
      await storage.remove("pendingArchive");
      throw Error("준비 중인 파일에 확인되지 않은 탭이 있어요. ‘내 아카이브 만들기’를 다시 누르면 새 파일에서 시작해요.");
    }
    for (const sheet of originals) {
      if (Object.hasOwn(copies, sheet.title)) continue;
      const copy = await api("/" + originalArchiveId + "/sheets/" + sheet.sheetId + ":copyTo", "POST", {
        destinationSpreadsheetId: id,
      });
      copies[sheet.title] = copy.sheetId;
      await storage.set({ pendingArchive });
    }
    const requests = originals.flatMap(({ title }) => {
      const sheetId = copies[title];
      return [
        { updateSheetProperties: { properties: { sheetId, title }, fields: "title" } },
        { updateCells: { range: { sheetId, startRowIndex: 2 }, fields: "userEnteredValue,note" } },
      ];
    });
    requests.push({ deleteSheet: { sheetId: 0 } },
      { updateSpreadsheetProperties: { properties: { title: archiveTitle }, fields: "title" } });
    await api("/" + id + ":batchUpdate", "POST", { requests });
  }
  // If the previous final batch succeeded but the response was lost, only reconnect.
  const connection = await connect(id);
  if (!originals.every(s => Object.entries(connection.gids).some(([kind, gid]) =>
    tabs[kind] === s.title && gid === copies[s.title])))
    throw Error("새 아카이브의 탭을 확인해 주세요.");
  return connection;
}
const letter = (i) =>
  i < 26
    ? String.fromCharCode(65 + i)
    : letter(Math.floor(i / 26) - 1) + letter(i % 26);
function numeric(n, format) {
  return {
    userEnteredValue: { numberValue: n },
    userEnteredFormat: { numberFormat: format },
  };
}
export function cellFor(key, d, map) {
  if (key === "discount") {
    const ref = (k) =>
      "INDEX(" + letter(map[k]) + ":" + letter(map[k]) + ",ROW())";
    const price = ref("price"),
      list = ref("list");
    return {
      userEnteredValue: {
        formulaValue:
          "=IF(OR(" +
          list +
          '="",' +
          list +
          "=0," +
          price +
          '=""),"",1-' +
          price +
          "/" +
          list +
          ")",
      },
      userEnteredFormat: {
        numberFormat: { type: "PERCENT", pattern: "0%" },
      },
    };
  }
  if (key === "date")
    return numeric(dateSerial(d.date), { type: "DATE", pattern: "yyyy-mm-dd" });
  if (["price", "list"].includes(key)) {
    const n = parseWon(d[key]);
    return n === null ? {} : numeric(n, { type: "NUMBER", pattern: "#,##0" });
  }
  const s = key === "name" ? recordName(d) : d[key];
  return s ? stringCell(s) : {};
}
function eqLink(a, b) {
  try {
    if (!a || !b) return false;
    if (sourceOf(a) && sourceOf(b)) return canonical(a) === canonical(b);
    return !!pageLink(a) && pageLink(a) === pageLink(b);
  } catch {
    return false;
  }
}
export function findMatch(rows, map, d) {
  for (let i = rows.length - 1; i >= 2; i--) {
    const row = rows[i] || [];
    if (d.kind === "film") {
      if (d.title && row[map.title] === d.title) return i;
      continue;
    }
    const name = row[map[d.kind === "food" ? "place" : "name"]];
    if (d.kind === "food" && eqLink(row[map.url], d.url)) return i;
    if (
      name === (d.kind === "food" ? d.place : recordName(d)) &&
      (eqLink(row[map.url], d.url) ||
        (d.kind === "food" && row[map.area] && row[map.area] === d.area))
    )
      return i;
  }
  return -1;
}
async function committed(id, op) {
  const response = await api("/" + id + "/developerMetadata:search", "POST", {
    dataFilters: [{ developerMetadataLookup: { metadataId: op.id } }],
  });
  const meta = response.matchedDeveloperMetadata?.[0]?.developerMetadata;
  if (!meta) return false;
  if (meta.metadataValue !== op.token)
    throw Error("다른 저장 작업과 충돌했어요. 팝업을 다시 열어 주세요.");
  return true;
}
function listValues(rule) {
  if (rule?.condition?.type === "ONE_OF_LIST")
    return rule.condition.values.map(item => item.userEnteredValue);
}
async function templateRows(id, kind, indices, map, rowCount, includeFormat = false) {
  const cellFields = includeFormat ? "dataValidation,userEnteredFormat" : "dataValidation";
  const query = new URLSearchParams({ fields: `sheets(data(startRow,rowData(values(${cellFields}))))` });
  const lastColumn = letter(Math.max(...Object.values(map)));
  const result = new Map();
  for (const index of new Set(indices)) {
    if (index < 2 || index >= rowCount) continue;
    query.append("ranges", a1(kind, "A" + (index + 1) + ":" + lastColumn + (index + 1)));
  }
  if (!query.has("ranges")) return result;
  const data = await api("/" + id + "?" + query);
  for (const block of data.sheets?.[0]?.data || [])
    result.set(block.startRow ?? 0, block.rowData?.[0]?.values || []);
  return result;
}
export async function saveRecord({
  connection,
  draft: d,
  dirty = [],
  op,
  decision,
  expected,
}) {
  validateDraft(d);
  const id = connection.id;
  if (await committed(id, op)) return { ok: true };
  const data = await meta(id),
    sheet = data.sheets.find(
      (s) => s.properties.title === tabs[d.kind],
    )?.properties;
  if (!sheet) throw Error("대상 탭이 없어요. 연결할 시트를 확인해 주세요.");
  const rows = await values(id, d.kind, "1:" + sheet.gridProperties.rowCount);
  const map = mapHeaders(rows[1] || [], d.kind);
  const found = findMatch(rows, map, d),
    existing = rows[found];
  if (
    found >= 0 &&
    (!decision ||
      (decision === "update" && JSON.stringify(existing) !== expected))
  ) {
    return {
      duplicate: true,
      row: found + 1,
      expected: JSON.stringify(existing),
      gid: sheet.sheetId,
    };
  }
  if (decision === "update" && found < 0)
    throw Error("기존 기록의 위치가 바뀌었어요. 다시 확인해 주세요.");
  const update = decision === "update";
  const idx = update ? found : rows.length;
  // Prefer the destination's blank template row, then a known template or adjacent row.
  const exemplars = [idx, 2, idx - 1];
  const templates = await templateRows(id, d.kind, exemplars, map, sheet.gridProperties.rowCount, true);
  const requests = [];
  if (!update) {
    if (idx >= sheet.gridProperties.rowCount)
      requests.push({
        appendDimension: {
          sheetId: sheet.sheetId,
          dimension: "ROWS",
          length: 1,
        },
      });
    // Insert one row atomically. Concurrent writers targeting this index shift each other's records.
    requests.push({
      insertDimension: {
        range: {
          sheetId: sheet.sheetId,
          dimension: "ROWS",
          startIndex: idx,
          endIndex: idx + 1,
        },
        inheritFromBefore: idx > 2,
      },
    });
  }
  const always = ["url", "name", "place", "brand", "list", "price"];
  for (const key of columns[d.kind]) {
    if (
      update &&
      !dirty.includes(key) &&
      !(d.kind === "food" && ["area", "menu", "cuisine"].includes(key) && !existing[map[key]] && d[key]) &&
      !(always.includes(key) && d[key] !== "" && d[key] != null) &&
      key !== "discount"
    )
      continue;
    const cell = cellFor(key, d, map);
    const col = map[key];
    const destinationFormat = templates.get(idx)?.[col]?.userEnteredFormat;
    const templateFormat = !update && (destinationFormat || templates.get(idx - 1)?.[col]?.userEnteredFormat ||
      templates.get(2)?.[col]?.userEnteredFormat);
    let fields = "userEnteredValue";
    if (templateFormat) {
      cell.userEnteredFormat = { ...cell.userEnteredFormat, ...templateFormat };
      fields += ",userEnteredFormat";
    } else if (cell.userEnteredFormat && !destinationFormat?.numberFormat) {
      fields += ",userEnteredFormat.numberFormat";
    } else {
      delete cell.userEnteredFormat;
    }
    const range = {
      sheetId: sheet.sheetId,
      startRowIndex: idx,
      endRowIndex: idx + 1,
      startColumnIndex: map[key],
      endColumnIndex: map[key] + 1,
    };
    const source = exemplars.find(row => templates.get(row)?.[col]?.dataValidation);
    const nativeRule = templates.get(source)?.[col]?.dataValidation;
    const allowed = nativeRule ? listValues(nativeRule) : choices[key];
    if (allowed && d[key] && !allowed.includes(d[key]))
      throw Error("시트의 드롭다운에 없는 값이에요. 설정에서 시트를 다시 연결하고 해당 항목을 선택해 주세요.");
    if (nativeRule && (!update || source !== idx)) {
      // Google copies the native rule (including chip presentation) inside the sheet.
      // insertDimension shifted the source down when it was at or after the insertion.
      const from = source + (!update && source >= idx ? 1 : 0);
      requests.push({ copyPaste: {
        source: { ...range, startRowIndex: from, endRowIndex: from + 1 },
        destination: range, pasteType: "PASTE_DATA_VALIDATION",
      } });
    } else if (!nativeRule && choices[key]) {
      requests.push({ setDataValidation: { range, rule: {
        condition: { type: "ONE_OF_LIST", values: choices[key].map(userEnteredValue => ({ userEnteredValue })) },
        strict: true, showCustomUi: true,
      } } });
    }
    requests.push({ updateCells: { range, rows: [{ values: [cell] }], fields } });
  }
  requests.push({
    createDeveloperMetadata: {
      developerMetadata: {
        metadataId: op.id,
        metadataKey: "archive.save",
        metadataValue: op.token,
        visibility: "PROJECT",
        location: { spreadsheet: true },
      },
    },
  });
  try {
    await api("/" + id + ":batchUpdate", "POST", { requests });
  } catch (error) {
    if (!(await committed(id, op))) throw error;
  }
  return { ok: true, gid: sheet.sheetId };
}

import { adapterForURL } from "./site-registry.js";
import { choices, parseWon } from "./model.js";

const product = ["name", "brand", "option", "list", "price"];
const candidates = {
  buy: [...product, "major", "minor"],
  scent: product,
  food: ["place", "area", "cuisine", "menu"],
  film: ["title", "genre"],
};

export function suggestionFields(draft, dirty, evidenceURL = draft.url) {
  const listOnly = adapterForURL(evidenceURL)?.listPriceOnly || adapterForURL(draft.url)?.listPriceOnly;
  return candidates[draft.kind].filter(key =>
    (draft[key] == null || draft[key] === "") && !dirty.includes(key) &&
    !(key === "price" && listOnly)
  );
}

// Join adjacent label/value nodes before excerpts from separate frames are combined.
const row = /^(상품명|제품명|브랜드|정상가|정가|소비자가|할인\s*전\s*가격|할인가|할인\s*판매가|세일가|톡딜가|선택(?:한|된)?\s*옵션|대분류|중분류|상품\s*분류|카테고리|list price|regular price|sale price|selected option|category)\s*[:：]?$/i;
export function joinProductRows(lines) {
  const joined = [];
  for (let i = 0; i < lines.length; i++) {
    const current = lines[i]?.trim();
    if (/^(?:추천\s*상품|관련\s*상품|함께\s*본\s*상품|상품\s*리뷰|related products|you may also like)$/i.test(current)) break;
    const label = current?.match(row);
    const next = lines[i + 1]?.trim();
    // A standalone navigation label is not a category row.
    if (label && /^(카테고리|category)$/i.test(label[1]) && !/[>›»]/.test(next || "")) continue;
    if (label && next && !row.test(next)) {
      let value = next;
      i++;
      if (/^[\d,]+$/.test(next) && /^(?:원|KRW)$/i.test(lines[i + 1]?.trim())) {
        value += " " + lines[++i].trim();
      }
      joined.push(label[1] + ": " + value);
    } else joined.push(lines[i]);
  }
  return joined;
}

const priceRow = /^(정상가|정가|소비자가|할인\s*전\s*가격|할인가|할인\s*판매가|세일가|톡딜가|list price|regular price|sale price)\s*[:：]?\s*((?:₩|KRW)\s*[\d,]+|[\d,]+\s*(?:원|KRW))$/i;
const sale = /^(할인가|할인\s*판매가|세일가|톡딜가|sale price)$/i;
const optionRow = /^(?:선택(?:한|된)?\s*옵션|selected option)\s*[:：]\s*(.+)$/i;
const categoryRow = /^(대분류|중분류|상품\s*분류|카테고리|category)\s*[:：]\s*(.+)$/i;

// Keep at most one distinct value per field. A range, fee or coupon estimate
// cannot satisfy the full price row, even if the model suggests its digits.
export function productSuggestions(fields, lines, parsed, majorChoices = choices.major) {
  const found = new Map();
  function add(field, value, line, inferred = false) {
    if (!fields.includes(field) || !value || value.length > 160) return;
    if (!found.has(field)) found.set(field, inferred ? { value, line, inferred } : { value, line });
    else if (found.get(field)?.value !== value) found.set(field, null);
  }
  const titleLine = lines.find(line => /^(?:상품명|제품명|product name)\s*[:：]\s*\S/i.test(line));
  const nameEvidence = titleLine || lines.find(line => /^페이지 제목:\s*\S/.test(line));
  const title = nameEvidence?.replace(/^[^:：]+[:：]\s*/, "");
  if (titleLine) add("name", title, titleLine);
  if (title) {
    const storeLine = lines.find(line => /^스토어명: /.test(line));
    const store = storeLine?.slice("스토어명: ".length);
    if (store && store.length > 1 && title.includes(store))
      add("brand", store, storeLine + " · " + nameEvidence, true);
  }
  for (const line of lines) {
    const price = line.match(priceRow);
    if (price) {
      const digits = price[2].replace(/₩|원|KRW|\s/gi, "");
      try {
        add(sale.test(price[1]) ? "price" : "list", String(parseWon(digits)), line);
      } catch { /* Ignore malformed or imprecise amounts. */ }
    }
    const option = line.match(optionRow)?.[1].trim();
    if (option && !/선택해|선택하세요|미선택|선택 없음|선택 안 함|please select|^none$|^[-–]+$/i.test(option))
      add("option", option, line);
    const category = line.match(categoryRow);
    if (!category) continue;
    const path = category[2].split(/\s*[>›»]\s*/).map(s => s.trim()).filter(Boolean);
    if (!path.length || path.some(s => /^(검색(?:\s*폼|하기|어 입력)?|메뉴|로그인|장바구니|search(?: form)?)$/i.test(s))) continue;
    if (category[1] !== "대분류" && (path.length > 1 || category[1] === "중분류" || !majorChoices.includes(path.at(-1))))
      add("minor", path.at(-1), line);
    const exact = path.find(s => majorChoices.includes(s));
    const matches = majorChoices.filter(label => label.split("/").some(part => path.includes(part.trim())));
    if (exact) add("major", exact, line);
    else if (matches.length === 1) add("major", matches[0], line, true);
    else if (majorChoices.includes(parsed.major) && path.includes(parsed.majorSource))
      add("major", parsed.major, line, true);
  }
  if (!found.has("major") && majorChoices.includes(parsed.major) &&
      typeof parsed.majorSource === "string" && parsed.majorSource.trim().length > 1 && title?.includes(parsed.majorSource))
    add("major", parsed.major, nameEvidence, true);
  return Object.fromEntries([...found].filter(([, suggestion]) => suggestion));
}

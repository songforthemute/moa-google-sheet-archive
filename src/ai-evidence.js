import { productSuggestions } from "./ai-product-fields.js";
const contextLabel = {
  title: /(?:영화명|영화 제목|제목|title)/i,
  genre: /(?:장르|genre)/i,
  cuisine: /(?:음식\s*분류|업종|음식\s*종류|카테고리|cuisine|category)/i,
  area: /(?:주소|도로명|address)/i,
  brand: /(?:브랜드|brand)/i,
  menu: /(?:대표\s*메뉴|메뉴|menu|dish)/i,
  name: /(?:상품명|제품명|product name)/i,
  place: /(?:식당명|상호명|place name)/i,
};

export function groundedSuggestions(text, fields, lines, majorChoices) {
  const match = text?.match(/\{[^{}]*\}/);
  let parsed = {};
  if (match) {
    try { parsed = JSON.parse(match[0]); } catch { /* Explicit page rows remain usable. */ }
  }
  const found = productSuggestions(fields, lines, parsed, majorChoices);
  for (const field of fields) {
    if (!Object.hasOwn(contextLabel, field)) continue;
    const value = typeof parsed[field] === "string" ? parsed[field].trim() : "";
    if (!value || value.length > 160) continue;
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const term = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "u");
    const matches = lines.filter(line => term.test(line));
    const labeled = matches.find(line => contextLabel[field]?.test(line));
    const line = labeled || matches.find(line => line === value) || matches[0];
    if (field === "name" && found.name) continue;
    if (field === "brand" && !labeled) {
      const title = matches.find(s => /^(상품명|제품명|페이지 제목|product name)\s*[:：]/i.test(s));
      if (title && !found.brand) found.brand = {value, line: title, inferred: true};
      continue;
    }
    if (line) found[field] = {value, line};
  }
  return found;
}

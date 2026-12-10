import { adapterForURL } from "./site-registry.js";
export { canonical, canOpenArchiveURL, samePlacePage, sourceOf } from "./site-registry.js";

export const tabs = {
  buy: "구매 아카이브",
  scent: "향수 아카이브",
  food: "맛집 아카이브",
  film: "영화 아카이브",
};
export const labels = {
  date: "등록일",
  status: "상태",
  major: "카테고리(대분류)",
  minor: "카테고리(중분류)",
  spending: "소비 성격",
  rating: "평점",
  brand: "브랜드",
  name: "제품명",
  list: "정상가",
  price: "할인가",
  discount: "할인율",
  url: "링크",
  note: "메모",
  place: "식당명",
  area: "지역",
  cuisine: "카테고리(음식)",
  visit: "방문상태",
  menu: "대표메뉴",
  review: "메모(후기)",
  title: "제목",
  genre: "카테고리(장르)",
  impression: "메모(시청소감)",
};
export const columns = {
  buy: [
    "date",
    "status",
    "major",
    "minor",
    "spending",
    "rating",
    "brand",
    "name",
    "list",
    "price",
    "discount",
    "url",
    "note",
  ],
  scent: [
    "date",
    "status",
    "rating",
    "brand",
    "name",
    "list",
    "price",
    "discount",
    "note",
    "url",
  ],
  food: [
    "place",
    "area",
    "cuisine",
    "visit",
    "menu",
    "rating",
    "url",
    "review",
  ],
  film: ["title", "genre", "rating", "impression"],
};
export const choices = {
  status: ["구매검토", "구매완료", "반품", "반복구매"],
  visit: ["가고싶은곳", "방문완료", "재방문확정", "비추천"],
  cuisine: [
    "한식",
    "일식",
    "중식",
    "양식",
    "아시안",
    "카페/디저트",
    "주점/바",
    "기타",
  ],
  major: [
    "가구/인테리어",
    "패션/잡화",
    "전자기기/IT",
    "생활/소모품",
    "식품/음료",
    "취미/컬렉션",
    "기타",
  ],
  spending: ["가성비", "가심비"],
  rating: ["★", "★★", "★★★", "★★★★", "★★★★★"],
  genre: [
    "드라마",
    "액션",
    "범죄/스릴러",
    "SF/판타지",
    "코미디",
    "로맨스",
    "애니메이션",
    "다큐멘터리",
    "공포/미스터리",
    "기타",
  ],
};
export function pageLink(raw) {
  try {
    const url = new URL(raw);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}
export function draftTitle(d) {
  return (d.kind === "film" ? d.title : d.kind === "food" ? d.place : d.name)?.trim() || "";
}
export function validateDraft(d) {
  if (!Object.hasOwn(columns, d.kind) || !draftTitle(d))
    throw Error(d.kind === "film" ? "영화 제목을 입력해 주세요." : d.kind === "food" ? "식당명을 입력해 주세요." : "제품명을 입력해 주세요.");
  if (d.url && !pageLink(d.url)) throw Error("출처 링크를 확인해 주세요.");
}
export function regionCandidates(address = "", near = "") {
  const words = address.split(/\s+/);
  const admin = [];
  for (const w of words) {
    if (/(?:로|길)\d*(?:번길)?$/.test(w) || /^\d/.test(w)) break;
    if (/^[가-힣0-9·]+(?:시|군|구|읍|면|동|리|가)$/.test(w)) admin.push(w);
  }
  const values = [];
  if (admin.length) values.push(admin.slice(-2).join(" "));
  if (admin.length > 2) values.push(admin.join(" "));
  const dong = address.match(/\(([가-힣\d·]+(?:동|리|가))(?:[,)]|\s)/)?.[1];
  if (dong) values.push([...admin.slice(-1), dong].join(" "));
  const station = near
    .match(/([가-힣\d·]+역)\s*\d*번?\s*출구/)?.[1]
    ?.replace(/^(수인분당|신분당|경의중앙|경춘|공항철도|[1-9]호선)/, "");
  if (station) values.push(station);
  return [...new Set(values)];
}
export function parseWon(raw) {
  if (raw == null || String(raw).trim() === "") return null;
  const s = String(raw).trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s))
    throw Error("가격은 0 이상의 원 단위 숫자로 입력해 주세요.");
  const n = Number(s.replaceAll(",", ""));
  if (!Number.isSafeInteger(n)) throw Error("입력한 금액이 너무 큽니다.");
  return n;
}
export function dateSerial(date) {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) throw Error("등록일을 확인해 주세요.");
  return Date.UTC(y, m - 1, d) / 86400000 + 25569;
}
export function baseDraft(url) {
  const now = new Date();
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  return {
    date,
    url,
    status: "구매검토",
    visit: "가고싶은곳",
    kind: adapterForURL(url)?.kind ?? "buy",
    name: "",
    place: "",
    price: "",
    list: "",
    brand: "",
    area: "",
    menu: "",
    option: "",
  };
}
export function recordName(draft) {
  return [draft.name?.trim(), draft.option?.trim()].filter(Boolean).join(" · ");
}

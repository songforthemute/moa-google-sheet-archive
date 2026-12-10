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
function supplyProductId(url) {
  if (url.pathname === "/product/detail.html") {
    const id = url.searchParams.get("product_no");
    return /^\d+$/.test(id || "") ? id : null;
  }
  return url.pathname.match(/^\/product\/[^/]+\/(\d+)(?:\/category\/\d+(?:\/display\/\d+)?)?\/?$/)?.[1];
}
// The mobile map app landing page carries the selected place ID in its query.
function mobileMapPlace(url) {
  if (url.hostname !== "m.map.naver.com" || url.pathname !== "/appLink.naver") return null;
  const query = url.searchParams;
  const id = query.get("pinId");
  return query.get("pinType") === "site" && query.get("appTargetPage") === "place"
    && /^\d+$/.test(id || "") && (!query.has("id") || query.get("id") === id) ? id : null;
}
function oliveProduct(url) {
  const mobile = url.hostname === "m.oliveyoung.co.kr";
  const detail = mobile ? ["/m/G.do", "/m/goods/getGoodsDetail.do"].includes(url.pathname)
    : url.hostname === "www.oliveyoung.co.kr" && url.pathname === "/store/goods/getGoodsDetail.do";
  const bridge = mobile && url.pathname === "/m/common/snsBridge.do" && url.searchParams.get("sndType") === "goods";
  const id = detail ? url.searchParams.get("goodsNo") : bridge ? url.searchParams.get("sndVal") : null;
  return /^[A-Z]\d+$/.test(id || "") ? id : null;
}
const googleMapHosts = ["www.google.com", "google.com", "maps.google.com", "www.google.co.kr", "google.co.kr", "maps.google.co.kr"];
function isGoogleMap(url) {
  if (!googleMapHosts.includes(url.hostname)) return false;
  if (/^\/maps\/(?:place|search)\/[^/]/.test(url.pathname)) return true;
  if (/^\/maps\/search\/?$/.test(url.pathname)) return !!url.searchParams.get("query");
  if (/^\/maps\/?$/.test(url.pathname) || (url.hostname.startsWith("maps.") && url.pathname === "/"))
    return /^\d+$/.test(url.searchParams.get("cid") || "") || !!url.searchParams.get("q");
  return false;
}
// Short share URLs may be opened by the editor. Only their final Maps page is inspected.
export function canOpenArchiveURL(raw) {
  if (sourceOf(raw)) return true;
  try {
    const url = new URL(raw);
    return url.origin === "https://maps.app.goo.gl" && !url.username && !url.password &&
      /^\/[A-Za-z0-9]+\/?$/.test(url.pathname);
  } catch { return false; }
}
export function sourceOf(raw) {
  try {
    const u = new URL(raw),
      host = u.hostname,
      path = u.pathname;
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    if (
      [
        "map.naver.com",
        "pcmap.place.naver.com",
        "m.place.naver.com",
        "naver.me",
      ].includes(host) || mobileMapPlace(u)
    )
      return "네이버 지도";
    if (host === "place.map.kakao.com" && /^\/\d+\/?$/.test(path)) return "카카오맵";
    if (isGoogleMap(u)) return "Google 지도";
    if (oliveProduct(u))
      return "올리브영";
    if (host === "www.musinsa.com" && /^\/products\/\d+\/?$/.test(path))
      return "무신사";
    if (["www.supplyroute.co.kr", "supplyroute.co.kr", "m.supplyroute.co.kr"].includes(host) && supplyProductId(u))
      return "서플라이루트";
    if (["brand.naver.com", "m.brand.naver.com"].includes(host) && /\/products\/\d+/.test(path))
      return "네이버 브랜드스토어";
    if (["smartstore.naver.com", "m.smartstore.naver.com"].includes(host) && /\/products\/\d+/.test(path))
      return "네이버 스마트스토어";
    if (
      ["www.coupang.com", "m.coupang.com", "mc.coupang.com"].includes(host) &&
      /\/products\/\d+|\/ssr\/sdp\/link/.test(path)
    )
      return "쿠팡";
    if (
      ["www.lush.co.kr", "lush.co.kr"].includes(host) &&
      /\/products\/view\//.test(path)
    )
      return "러쉬";
    if (host === "www.uniqlo.com" && /\/kr\/ko\/products\//.test(path))
      return "유니클로";
    if (
      ["mujikorea.co.kr", "www.mujikorea.co.kr"].includes(host) &&
      /\/products\/view\//.test(path)
    )
      return "무인양품";
  } catch {}
  return null;
}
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
export function canonical(raw) {
  const url = new URL(raw);
  if (sourceOf(raw) === "카카오맵") return url.origin + url.pathname.replace(/\/$/, "");
  if (isGoogleMap(url)) {
    const feature = url.pathname.match(/!1s0x[0-9a-f]+(?:%3A|:)0x([0-9a-f]{1,16})(?=!|\/|$)/i);
    const cid = feature ? BigInt("0x" + feature[1]).toString() : url.searchParams.get("cid");
    if (/^\d+$/.test(cid || "")) return "https://www.google.com/maps?cid=" + cid;
    for (const key of ["hl", "entry", "g_ep", "g_st", "utm_source", "utm_medium", "utm_campaign"])
      url.searchParams.delete(key);
    url.hash = "";
    return url.href;
  }
  const mobilePlace = mobileMapPlace(url);
  if (mobilePlace) return "https://map.naver.com/p/entry/place/" + mobilePlace;
  const place = url.pathname.match(/\/(?:place|restaurant)\/(\d+)(?:\/|$)/);
  if (sourceOf(raw) === "네이버 지도" && place)
    return "https://map.naver.com/p/entry/place/" + place[1];
  if (sourceOf(raw) === "서플라이루트") {
    const params = new URLSearchParams({ product_no: supplyProductId(url) });
    if (url.searchParams.get("item_code")) params.set("item_code", url.searchParams.get("item_code"));
    return "https://www.supplyroute.co.kr/product/detail.html?" + params;
  }
  if (sourceOf(raw) === "올리브영")
    return "https://www.oliveyoung.co.kr/store/goods/getGoodsDetail.do?goodsNo=" + oliveProduct(url);
  if (sourceOf(raw) === "무신사") return url.origin + url.pathname.replace(/\/$/, "");
  if (["m.smartstore.naver.com", "m.brand.naver.com"].includes(url.hostname)) url.hostname = url.hostname.slice(2);
  const keep = new URLSearchParams();
  for (const k of [
    "itemId",
    "vendorItemId",
    "colorDisplayCode",
    "sizeDisplayCode",
  ])
    if (url.searchParams.has(k)) keep.set(k, url.searchParams.get(k));
  url.hash = "";
  url.search = keep.toString();
  return url.href;
}
// Naver updates map coordinates and placePath after the selected restaurant has opened.
export function samePlacePage(expected, actual) {
  if (expected === actual) return true;
  if (sourceOf(expected) !== "네이버 지도" || sourceOf(actual) !== "네이버 지도") return false;
  const place = canonical(expected);
  return /^https:\/\/map\.naver\.com\/p\/entry\/place\/\d+$/.test(place) && place === canonical(actual);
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
    kind: ["네이버 지도", "카카오맵", "Google 지도"].includes(sourceOf(url)) ? "food" : "buy",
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

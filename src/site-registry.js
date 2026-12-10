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
function googleURL(url) {
  const feature = url.pathname.match(/!1s0x[0-9a-f]+(?:%3A|:)0x([0-9a-f]{1,16})(?=!|\/|$)/i);
  const cid = feature ? BigInt("0x" + feature[1]).toString() : url.searchParams.get("cid");
  if (/^\d+$/.test(cid || "")) return "https://www.google.com/maps?cid=" + cid;
  for (const key of ["hl", "entry", "g_ep", "g_st", "utm_source", "utm_medium", "utm_campaign"])
    url.searchParams.delete(key);
  url.hash = "";
  return url.href;
}

function productURL(url) {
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

function naverPlaceURL(url) {
  const id = mobileMapPlace(url) || url.pathname.match(/\/(?:place|restaurant)\/(\d+)(?:\/|$)/)?.[1];
  return id ? "https://map.naver.com/p/entry/place/" + id : productURL(url);
}

function supplyURL(url) {
  const params = new URLSearchParams({ product_no: supplyProductId(url) });
  if (url.searchParams.get("item_code")) params.set("item_code", url.searchParams.get("item_code"));
  return "https://www.supplyroute.co.kr/product/detail.html?" + params;
}

function naverStoreURL(url) {
  url.hostname = url.hostname.replace(/^m\./, "");
  return productURL(url);
}

const naverProductPath = url => /\/products\/\d+/.test(url.pathname);
const productViewPath = url => /\/products\/view\//.test(url.pathname);

export const sites = {
  naverMap: {
    label: "네이버 지도", kind: "food",
    hosts: ["map.naver.com", "pcmap.place.naver.com", "m.place.naver.com", "m.map.naver.com", "naver.me"],
    matches: url => url.hostname !== "m.map.naver.com" || Boolean(mobileMapPlace(url)),
    canonical: naverPlaceURL,
  },
  kakaoMap: {
    label: "카카오맵", kind: "food", hosts: ["place.map.kakao.com"],
    matches: url => /^\/\d+\/?$/.test(url.pathname),
    canonical: url => url.origin + url.pathname.replace(/\/$/, ""),
  },
  googleMap: {
    label: "Google 지도", kind: "food", hosts: googleMapHosts, permissionPath: "/maps*",
    matches: isGoogleMap, canonical: googleURL,
  },
  oliveYoung: {
    label: "올리브영", hosts: ["www.oliveyoung.co.kr", "m.oliveyoung.co.kr"],
    matches: oliveProduct, structuredProduct: true,
    canonical: url => "https://www.oliveyoung.co.kr/store/goods/getGoodsDetail.do?goodsNo=" + oliveProduct(url),
  },
  musinsa: {
    label: "무신사", hosts: ["www.musinsa.com"], structuredProduct: true,
    matches: url => /^\/products\/\d+\/?$/.test(url.pathname),
    canonical: url => url.origin + url.pathname.replace(/\/$/, ""),
  },
  supplyRoute: {
    label: "서플라이루트", hosts: ["www.supplyroute.co.kr", "supplyroute.co.kr", "m.supplyroute.co.kr"],
    matches: supplyProductId, structuredProduct: true, canonical: supplyURL,
  },
  naverBrand: {
    label: "네이버 브랜드스토어", hosts: ["brand.naver.com", "m.brand.naver.com"],
    matches: naverProductPath, naverStore: true, canonical: naverStoreURL,
  },
  naverSmart: {
    label: "네이버 스마트스토어", hosts: ["smartstore.naver.com", "m.smartstore.naver.com"],
    matches: naverProductPath, naverStore: true, canonical: naverStoreURL,
  },
  coupang: {
    label: "쿠팡", hosts: ["www.coupang.com", "m.coupang.com", "mc.coupang.com"],
    matches: url => /\/products\/\d+|\/ssr\/sdp\/link/.test(url.pathname),
  },
  lush: {
    label: "러쉬", hosts: ["www.lush.co.kr", "lush.co.kr"], matches: productViewPath,
    listPriceOnly: true, brand: "러쉬",
  },
  uniqlo: {
    label: "유니클로", hosts: ["www.uniqlo.com"],
    matches: url => /\/kr\/ko\/products\//.test(url.pathname), brand: "유니클로",
  },
  muji: {
    label: "무인양품", hosts: ["mujikorea.co.kr", "www.mujikorea.co.kr"],
    matches: productViewPath, brand: "무인양품",
  },
};

const sitesByHost = new Map();
for (const [id, site] of Object.entries(sites)) {
  site.id = id;
  for (const host of site.hosts) sitesByHost.set(host, site);
}

function matchURL(url) {
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const site = sitesByHost.get(url.hostname);
  return site?.matches(url) ? site : null;
}

export function adapterForURL(raw) {
  try { return matchURL(new URL(raw)); }
  catch { return null; }
}

export function canonical(raw) {
  const url = new URL(raw);
  return (matchURL(url)?.canonical || productURL)(url);
}

export function sourceOf(raw) {
  return adapterForURL(raw)?.label ?? null;
}

export const adapterPermissions = Object.values(sites).flatMap(site =>
  site.hosts.map(host => "https://" + host + (site.permissionPath || "/*"))
);

// Short share URLs may be opened by the editor. Only their final Maps page is inspected.
export function canOpenArchiveURL(raw) {
  if (adapterForURL(raw)) return true;
  try {
    const url = new URL(raw);
    return url.origin === "https://maps.app.goo.gl" && !url.username && !url.password &&
      /^\/[A-Za-z0-9]+\/?$/.test(url.pathname);
  } catch { return false; }
}
// Naver updates map coordinates and placePath after the selected restaurant has opened.
export function samePlacePage(expected, actual) {
  if (expected === actual) return true;
  if (adapterForURL(expected) !== sites.naverMap || adapterForURL(actual) !== sites.naverMap) return false;
  const place = canonical(expected);
  return /^https:\/\/map\.naver\.com\/p\/entry\/place\/\d+$/.test(place) && place === canonical(actual);
}

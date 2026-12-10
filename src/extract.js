import { joinProductRows } from "./ai-product-fields.js";
import { baseDraft, canonical, samePlacePage, sourceOf, regionCandidates } from "./model.js";

// This function runs in the page's isolated world. It has no external bindings.
export async function readVisiblePage() {
  const visible = (selector) =>
    [...document.querySelectorAll(selector)].filter(
      (el) => el.getClientRects().length,
    );
  const clean = (el) =>
    el.innerText?.trim() || el.getAttribute("aria-label") || "";
  // Restrict prices and chosen options to this product's purchase section.
  const firstText = (selector) => visible(selector).map(clean).find(Boolean) || "";
  if (location.hostname === "place.map.kakao.com") {
    const menuSelector = ".section_product .list_goods .tit_item";
    const ready = () => {
      if (!document.querySelector(".unit_info .tit_place")) return false;
      if (location.hash === "#menuInfo") return !!document.querySelector(menuSelector);
      if (location.hash && location.hash !== "#home") return true;
      return !!document.querySelector(".ico_address") &&
        (!document.querySelector('a[href="#menuInfo"]') || !!document.querySelector(menuSelector));
    };
    // A hash navigation can finish before Kakao renders the new section.
    if (!ready()) await new Promise((resolve) => {
      const finish = () => { observer.disconnect(); clearTimeout(timer); resolve(); };
      const observer = new MutationObserver(() => { if (ready()) finish(); });
      const timer = setTimeout(finish, 2500);
      observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    });
    const meta = (key) => document.querySelector('meta[property="og:' + key + '"]')?.content.trim() || "";
    const labelText = (selector) => {
      const node = document.querySelector(selector)?.cloneNode(true);
      node?.querySelectorAll(".screen_out").forEach((label) => label.remove());
      return node?.textContent.trim() || "";
    };
    const addressBlock = document.querySelector(".ico_address")?.closest(".unit_default");
    const address = addressBlock?.querySelector(".row_detail .txt_detail")?.textContent.trim();
    // The menu tab omits the address block but retains the place's sharing address.
    const description = meta("description");
    const sharedAddress = /(?:로|길)\s*\d+(?:-\d+)?(?:\s|$)/.test(description) ? description : "";
    return {
      url: location.href, title: document.title,
      lines: [firstText(".unit_info"), firstText(".section_product"), addressBlock?.innerText].filter(Boolean).join("\n").split(/\n+/),
      placeName: labelText(".unit_info .tit_place") || meta("title"),
      cuisine: labelText(".unit_info .info_cate"),
      roadAddress: (address || sharedAddress).replace(/\s*\(우\)\s*\d{5}$/, "").trim(),
      menuNames: visible(menuSelector).map(clean).filter(Boolean),
    };
  }
  if (["www.oliveyoung.co.kr", "m.oliveyoung.co.kr"].includes(location.hostname)) {
    const header = '[class*="GoodsDetailInfo_goods-info__"] ';
    const before = firstText(header + '[data-qa-name="text-product-original-price"]');
    const display = firstText(header + '[class*="GoodsDetailInfo_price__"]');
    const advertised = display.replace(/\s*~$/, "").trim();
    const rows = visible('[class*="OptionSelector_selected-item__"]').map((row) => ({
      name: row.querySelector('[class*="OptionSelector_selected-item-tit__"]')?.innerText.trim(),
      unit: row.querySelector('[class*="OptionSelector_price-box__"]')?.innerText.trim(),
    }));
    const units = [...new Set(rows.map((row) => row.unit))];
    const differentPrices = rows.length > 0 && (units.length !== 1 || !units[0]);
    const unitPrice = rows.length ? (differentPrices ? "" : units[0]) : advertised;
    // The struck-through header can describe the lowest-priced variant.
    const sameAsHeader = unitPrice.replace(/\s/g, "") === advertised.replace(/\s/g, "");
    return {
      url: location.href, title: document.title,
      lines: firstText(header.trim()).split(/\n+/),
      hasOptions: visible('[class*="OptionSelector_btn-option__"]').length > 0,
      product: {
        name: firstText(header + 'h3[class*="GoodsDetailInfo_title__"]'),
        brand: firstText(header + '[class*="TopUtils_btn-brand__"]'),
        list: before ? (sameAsHeader ? before : "") : unitPrice,
        price: before ? unitPrice : "",
        options: rows.map((row) => row.name).filter(Boolean),
        hint: differentPrices ? "선택한 옵션의 가격을 확인하고 저장할 금액을 입력해 주세요."
          : !rows.length && display.includes("~") ? "옵션별 시작가예요. 옵션을 고른 뒤 다시 읽으면 해당 단가를 가져와요." : "",
      },
    };
  }
  if (location.hostname === "www.musinsa.com") {
    const desktop = !!firstText('[class*="FixedArea__Inner"] span[class*="GoodsName-sc-"]');
    const area = desktop ? '[class*="FixedArea__Inner"] ' : '[class*="TotalWrap__Inner"] ';
    const box = area + (desktop ? '[class*="Price__PriceTotalWrap"] ' : '[class*="Price__PriceTitle"] ');
    const priceText = firstText(box.trimEnd());
    const regular = firstText(box + '.line-through') || firstText(box + 'del');
    const current = firstText(box + '[class*="Price__CalculatedPrice"]');
    const discounted = !!regular || /\d+\s*%|쿠폰적용가/.test(priceText);
    return {
      url: location.href, title: document.title,
      lines: firstText(area.trim()).split(/\n+/),
      hasOptions: visible(area + '[aria-label="선택 목록 열기"]').length > 0,
      product: {
        name: firstText(area + 'span[class*="GoodsName-sc-"]'),
        brand: firstText(area + '[class*="Brand__BrandName"]'),
        list: discounted ? regular : current || priceText,
        price: discounted ? current : "",
        options: visible(area + '[class*="SelectedOptionItem__OptionName"]').map(clean),
        coupon: priceText.includes("쿠폰"),
      },
    };
  }
  if (["www.supplyroute.co.kr", "supplyroute.co.kr", "m.supplyroute.co.kr"].includes(location.hostname)) {
    const box = ".info-area .price-info ";
    const optionRows = visible("#totalProducts tr.option_product .product > span").map(clean);
    const selects = visible('select[id^="product_option_id"]');
    const selected = selects.filter((el) => el.value && !/^[*]+$/.test(el.value))
      .map((el) => el.selectedOptions[0]?.textContent.trim()).filter((s) => s && !/옵션을 선택|^-+$/.test(s));
    return {
      url: location.href, title: document.title, hasOptions: selects.length > 0,
      lines: firstText(".info-area").split(/\n+/),
      product: {
        name: firstText(".info-area .name"),
        brand: firstText(".info-area .brand"),
        list: firstText(box + ".main-price"),
        price: firstText(box + ".discount-price"),
        options: optionRows.length ? optionRows : selected,
        coupon: firstText(box.trimEnd()).includes("쿠폰"),
      },
    };
  }
  const text = (document.body?.innerText || "").slice(0, 90000);
  return {
    url: location.href,
    title: document.title,
    headings: visible("h1,h2,h3").map(clean).filter(Boolean).slice(0, 25),
    lines: text
      .split(/\n+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 800),
    buttons: visible('button,[role="button"],a')
      .map(clean)
      .filter((x) => x.length < 150 && /[0-9],[0-9]{3}\s*원/.test(x))
      .slice(0, 150),
    hasOptions: visible('select,[role="combobox"],button').some((el) =>
      /옵션 선택|색상 선택|사이즈 선택|옵션을 선택/.test(clean(el)),
    ),
    selected: visible("select")
      .map((el) => el.selectedOptions?.[0]?.textContent?.trim())
      .filter(
        (x) => x && x.length < 90 && !/선택|검색|정렬|카테고리|수량/.test(x),
      )
      .slice(0, 4),
  };
}
// Runs in the isolated world of the active Maps tab.
export async function readGooglePlace() {
  function selectedCard() {
    const desktop = [...document.querySelectorAll('[role="main"]')].find((el) =>
      el.getClientRects().length && el.querySelector("h1") &&
      !el.querySelector('[role="feed"]') &&
      el.querySelector('[data-item-id="address"], button[jsaction*=".category"], [role="tablist"]'));
    if (desktop) return desktop;
    return [...document.querySelectorAll('[jsaction*="pane.dragPane"]')].find((el) =>
      el.getClientRects().length && el.querySelector("h1.DUwDvf")?.getClientRects().length);
  }
  if (!selectedCard()) await new Promise((resolve) => {
    const finish = () => { observer.disconnect(); clearTimeout(timer); resolve(); };
    const observer = new MutationObserver(() => { if (selectedCard()) finish(); });
    const timer = setTimeout(finish, 3500);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  });
  const card = selectedCard();
  const address = card?.querySelector('[data-item-id="address"]');
  const names = card?.querySelectorAll(
    '[itemtype$="/MenuItem"] [itemprop="name"], ' +
    ':is([aria-label="Popular dishes" i],[aria-label="Menu" i],[aria-label="인기 메뉴"],[aria-label="메뉴"]) [role="listitem"] :is(h3,[role="heading"])'
  ) || [];
  return {
    url: location.href, title: document.title,
    lines: (card?.innerText || "").split(/\n+/).slice(0, 100),
    placeName: card?.querySelector("h1")?.innerText.trim() || "",
    cuisine: card?.querySelector('button[jsaction*=".category"]')?.innerText.trim() ||
      card?.querySelector("h1.DUwDvf")?.closest(".lMbq3e")?.querySelector(".skqShb .fontBodyMedium > span:first-child > span > span")?.innerText.trim() || "",
    roadAddress: address?.querySelector(".fontBodyMedium")?.innerText.trim() ||
      address?.getAttribute("aria-label")?.replace(/^(?:주소|Address)\s*:\s*/i, "").trim() || "",
    menuNames: [...names].filter((el) => el.getClientRects().length).map((el) => el.innerText.trim()).filter(Boolean),
  };
}
// Also used on the public home/menu HTML. Keep this function self-contained for Chrome injection.
export function readNaverPlace(root = document) {
  const live = root === document;
  const text = (el) => el?.textContent.trim() || "";
  const label = [...root.querySelectorAll("strong .place_blind")].find((el) => text(el) === "주소");
  const row = label?.closest("strong")?.parentElement;
  const menuNames = [...root.querySelectorAll(
    '[data-nlog-area="plc_qmn.menuview"], [data-nlog-area="plc_qmn.imgmenu"] .JfbYN, [data-nlog-area$=".menu"] .lZCdr'
  )].filter((el) => !live || el.getClientRects().length).map(text).filter(Boolean);
  return {
    url: location.href, title: document.title,
    lines: live ? (root.body?.innerText || "").split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 800) : [],
    placeName: text(root.querySelector(".PbnXW")),
    cuisine: text(root.querySelector(".mwWcl")),
    roadAddress: text(row?.querySelector(".pz7wy")),
    menuNames,
  };
}
const cleanTitle = (s) =>
  s?.replace(/\s*[-|:]\s*(무인양품|UNIQLO KR|쿠팡|네이버지도).*$/, "").trim() ||
  "";
function mainName(page, source) {
  if (source.startsWith("네이버")) return page.title.split(/\s+:\s+/)[0].trim();
  if (source === "쿠팡")
    return (
      page.headings.find((h) => page.title.startsWith(h)) ||
      page.title.split(/\s+-\s+/)[0]
    );
  if (source === "러쉬")
    return (
      page.headings.find((h) => h.includes("_"))?.split("_")[0] ||
      page.title.replace(/^러쉬\s*/, "")
    );
  if (source === "유니클로")
    return (
      page.headings.find((h) => page.title.includes(h)) ||
      cleanTitle(page.title)
    );
  return cleanTitle(page.title);
}
function menuOptions(page) {
  if (page.menuNames?.length) return [...new Set(page.menuNames)];
  if (!/\/menu(?:[/?#]|$)/.test(page.url)) return [];
  const names = (page.buttons || []).flatMap((text) => {
    const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    const name = lines.find((line) => line !== "대표" && line !== "인기");
    if (!name || !lines.some((line) => /^[\d,]+\s*원$/.test(line))) return [];
    return [name];
  });
  return [...new Set(names)];
}
const placePath = (url) => new URL(url).pathname.match(/\/(restaurant|place)\/(\d+)(?:\/|$)/);
export function extract(raw, frames) {
  const source = sourceOf(raw);
  if (!source)
    throw Error(unsupportedError);
  const result = {
    source,
    draft: baseDraft(canonical(raw)),
    address: "",
    regions: [],
    menus: [],
    hint: "",
  };
  const d = result.draft;
  result.hasOptions = frames.some((p) => p.hasOptions);
  const page = frames.find((p) => p.url === raw) || frames[0];
  if (
    !page ||
    /access denied|에러페이지|접속 불가|로봇 확인|로그인\s*[:|] 네이버/i.test(
      page.title,
    )
  ) {
    result.hint =
      "페이지 상세를 읽지 못했어요. 이름과 필요한 값을 입력해 주세요.";
    return result;
  }
  if (source === "Google 지도" && !page.placeName)
    throw Error("Google 지도에서 저장할 식당의 장소 상세를 열어 주세요.");
  if (source === "카카오맵" || source === "Google 지도") {
    d.place = page.placeName === source ? "" : page.placeName || "";
    d.cuisine = page.cuisine || "";
    result.address = d.area = page.roadAddress || "";
    // Maps may display the detail card before replacing the original search URL.
    if (source === "Google 지도") {
      const link = new URL(d.url);
      if ((link.pathname.includes("/search/") || link.searchParams.has("q")) &&
          !link.searchParams.has("query_place_id")) {
        const search = new URL("https://www.google.com/maps/search/");
        search.searchParams.set("api", "1");
        search.searchParams.set("query", [d.place, d.area].filter(Boolean).join(" "));
        d.url = search.href;
      }
    }
    result.regions = regionCandidates(d.area);
    result.menus = [...new Set(page.menuNames || [])];
    d.menu = result.menus[0] || "";
    if (!d.place) result.hint = "페이지 상세를 읽지 못했어요. 이름과 필요한 값을 입력해 주세요.";
    return result;
  }
  if (d.kind === "food") {
    const wanted = placePath(d.url)?.[2];
    const detail = frames.find((p) => {
      const match = placePath(p.url);
      return /^(pcmap|m)\.place\.naver\.com$/.test(new URL(p.url).hostname)
        && match && (!wanted || match[2] === wanted);
    });
    result.needsDetailAccess =
      !detail && new URL(raw).hostname === "map.naver.com";
    const link = detail?.url || d.url;
    if (!/\/(?:place|restaurant)\/\d+/.test(new URL(link).pathname))
      throw Error("지도에서 저장할 식당을 하나 선택해 주세요.");
    d.url = canonical(link);
    d.place = detail?.placeName || page.title.replace(/\s*-\s*네이버\s*지도$/, "").trim();
    if (/^(?:네이버\s*(?:지도|플레이스)|장소)$/.test(d.place)) d.place = "";
    if (detail) {
      const lines = detail.lines;
      const back = lines.indexOf("이전 페이지");
      d.place ||=
        (back >= 0 && lines[back + 1]?.length < 60 ? lines[back + 1] : "") ||
        detail.headings?.find((x) => !x.startsWith("네이버")) ||
        "";
      const idx = lines.indexOf("주소");
      const addressLine = idx >= 0 ? lines[idx + 1] || "" : "";
      result.address = detail.roadAddress || (/(?:로|길)\s*\d+/.test(addressLine) ? addressLine : "");
      d.cuisine = detail.cuisine || "";
      result.regions = regionCandidates(
        result.address,
        lines.find((x) => /역\s*\d+번 출구/.test(x)) || "",
      );
      d.area = result.address;
      result.menus = menuOptions(detail);
      d.menu = result.menus[0] || "";
    } else
      result.hint =
        "식당 상세 권한을 허용하면 주소와 메뉴 후보도 읽을 수 있어요.";
    return result;
  }
  if (["무신사", "서플라이루트", "올리브영"].includes(source)) {
    const info = page.product;
    if (!info?.name) {
      result.hint = "페이지 상세를 읽지 못했어요. 이름과 필요한 값을 입력해 주세요.";
      return result;
    }
    const amount = (text) => text?.trim().match(/^([\d,]+)\s*원$/)?.[1].replaceAll(",", "") || "";
    d.name = info.name;
    d.brand = info.brand;
    d.list = amount(info.list);
    d.price = amount(info.price);
    d.option = [...new Set(info.options)].join(" · ");
    result.hint = info.hint || "";
    if (info.coupon && d.price) result.hint = "페이지의 쿠폰 적용가예요. 내 적용 금액을 확인해 주세요.";
    if (!result.hint && !d.list && !d.price) result.hint = "판매가를 확인할 수 없어요. 필요하면 직접 입력해 주세요.";
    return result;
  }
  const displayPriceField = source === "러쉬" ? "list" : "price";
  d.name = mainName(page, source);
  if (!d.name) return result;
  const all = page.lines;
  const start = all.findIndex(
    (line) =>
      line === d.name ||
      line.startsWith(d.name + "_") ||
      (line.includes(d.name) && line.length < d.name.length + 12),
  );
  const lines = start < 0 ? [] : all.slice(start, start + 55);
  const area = lines.join(" ");
  const priceMatch = (re) => area.match(re)?.[1]?.replaceAll(",", "") || "";
  if (source.startsWith("네이버")) {
    d.list = priceMatch(/할인\s*전\s*가격\s*([\d,]+)\s*원/);
    d.price =
      priceMatch(/(?:할인\s*)?상품\s*가격\s*([\d,]+)\s*원/) ||
      priceMatch(/판매가\s*([\d,]+)\s*원/);
    d.option = (page.selected || []).join(" · ");
    const brandIndex = all.findIndex((line) => line === "브랜드");
    if (brandIndex >= 0 && all[brandIndex + 1]?.length < 60)
      d.brand = all[brandIndex + 1];
    if (result.hasOptions && !d.option)
      result.hint =
        "선택 옵션이 있는 상품이에요. 옵션과 해당 금액을 확인해 주세요.";
  } else {
    if (["러쉬", "유니클로", "무인양품"].includes(source)) d.brand = source;
    // Stop before the options grid, shipping fees, related goods and review prices.
    const stop = lines.findIndex((x) =>
      /^(?:개당 중량|배송정보|장바구니에 담기|상품 리뷰|배송 :)/.test(x),
    );
    const section = stop < 0 ? lines : lines.slice(0, stop);
    const values = section
      .map((x) => x.match(/^([\d,]+)\s*원(?:\s*\([^)]*당[^)]*\))?$/)?.[1])
      .filter(Boolean);
    const unique = [...new Set(values)];
    if (unique.length === 1) d[displayPriceField] = unique[0].replaceAll(",", "");
    else if (unique.length > 1)
      result.hint = "가격이 여러 개 표시돼요. 적용할 금액을 입력해 주세요.";
    if (source === "유니클로")
      d.option = ["컬러", "사이즈"]
        .map((k) =>
          section
            .find((x) => x.startsWith(k + ":"))
            ?.split(":")
            .slice(1)
            .join(":")
            .trim(),
        )
        .filter(Boolean)
        .join(" · ");
    if (source === "러쉬" && /퍼퓸|향수/.test(lines.slice(0, 9).join(" ")))
      d.kind = "scent";
  }
  if (!d[displayPriceField] && !result.hint)
    result.hint = "판매가를 확인할 수 없어요. 필요하면 직접 입력해 주세요.";
  return result;
}
// Read the same place's public HTML when its home and menu are rendered on separate tabs.
async function placeDocument(base, path) {
  try {
    const url = base + "/" + path;
    const response = await fetch(url, {
      credentials: "omit", signal: AbortSignal.timeout(4500),
    });
    if (!response.ok || !response.url.startsWith(base + "/")) return null;
    const template = document.createElement("template");
    template.innerHTML = await response.text();
    return template.content;
  } catch {
    return null;
  }
}
async function completePlace(result, frames) {
  const d = result.draft;
  const id = placePath(d.url)?.[2];
  if (!id) return;
  const detail = frames.find((p) =>
    /^(pcmap|m)\.place\.naver\.com$/.test(new URL(p.url).hostname) && placePath(p.url)?.[2] === id);
  const type = detail ? placePath(detail.url)[1] : "restaurant";
  const base = "https://pcmap.place.naver.com/" + type + "/" + id;
  const [home, menu] = await Promise.all([
    !d.cuisine || !result.address || !d.place || !result.menus.length ? placeDocument(base, "home?from=map&svcName=map_pcv5") : null,
    detail?.url && /\/menu(?:[/?#]|$)/.test(detail.url) && result.menus.length
      ? null : placeDocument(base, "menu/list"),
  ]);
  if (home) {
    const info = readNaverPlace(home);
    d.place ||= info.placeName;
    d.cuisine ||= info.cuisine;
    if (!result.menus.length) result.menus = [...new Set(info.menuNames)];
    if (!result.address) {
      result.address = info.roadAddress;
      result.regions = regionCandidates(result.address);
      d.area = result.address;
    }
  }
  if (menu) {
    const names = readNaverPlace(menu).menuNames;
    result.menus = [...new Set([...result.menus, ...names])];
  }
  d.menu = result.menus[0] || "";
  if (d.cuisine && d.area && result.menus.length) {
    result.needsDetailAccess = false;
    result.hint = "";
  }
}
export const mapOrigin = "https://pcmap.place.naver.com/*";
export const unsupportedError = "지원하는 쇼핑몰의 상품 또는 네이버 지도·카카오맵·Google 지도 식당 상세를 열어 주세요.";
export async function inspectTab(tabId, expectedURL) {
  const tab = await chrome.tabs.get(tabId);
  if (!sourceOf(tab.url))
    throw Error(unsupportedError);
  const source = sourceOf(tab.url);
  const map = source === "네이버 지도";
  const reader = map ? readNaverPlace : source === "Google 지도" ? readGooglePlace : readVisiblePage;
  const withFrames =
    map && (await chrome.permissions.contains({ origins: [mapOrigin] }));
  let frames;
  try {
    frames = await chrome.scripting.executeScript({
      target: { tabId, allFrames: withFrames },
      func: reader,
    });
  } catch (e) {
    if (!withFrames) throw e;
    frames = await chrome.scripting.executeScript({
      target: { tabId },
      func: reader,
    });
  }
  const main = frames.find((f) => f.frameId === 0)?.result;
  if (expectedURL && main && !samePlacePage(expectedURL, main.url))
    throw Error("현재 페이지가 바뀌었거나 읽을 수 없어요. 다시 열어 주세요.");
  if (!main || !sourceOf(main.url))
    throw Error("페이지가 바뀌었어요. 상품을 연 뒤 다시 읽어 주세요.");
  const pages = [
    main,
    ...frames.filter((f) => f.frameId !== 0 && f.result).map((f) => f.result),
  ];
  const result = extract(main.url, pages);
  if (map) await completePlace(result, pages);
  // The map shell can contain unrelated markers. Use the selected detail or its home/menu fallback.
  const placeId = map && placePath(result.draft.url)?.[2];
  const relevant = map ? pages.filter(p => placeId && placePath(p.url)?.[2] === placeId &&
    /^(pcmap|m)\.place\.naver\.com$/.test(new URL(p.url).hostname)) : [main];
  const lines = [];
  if (map) {
    const { place, cuisine, area } = result.draft;
    if (place) lines.push("식당명: " + place);
    if (cuisine) lines.push("음식 분류: " + cuisine);
    if (area) lines.push("도로명 주소: " + area);
    if (result.menus.length) lines.push("대표 메뉴: " + result.menus[0]);
  }
  for (const p of relevant) {
    if (result.draft.kind === "food") {
      lines.push(p.placeName, p.cuisine, p.roadAddress, ...(p.menuNames || []), ...(p.headings || []), p.title, ...(p.lines || []));
    } else {
      lines.push(p.product?.name && "상품명: " + p.product.name, p.product?.brand && "브랜드: " + p.product.brand, p.headings?.[0], p.title, ...joinProductRows(p.lines || []), ...(p.headings || []));
    }
  }
  let length = 0;
  result.aiEvidence = [];
  for (const line of new Set(lines.map(s => s?.trim()).filter(Boolean))) {
    if (line.length > 200) continue;
    if (length + line.length > 1350) break;
    result.aiEvidence.push(line);
    length += line.length + 1;
  }
  return result;
}

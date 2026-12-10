import { adapterForURL, sites } from "./site-registry.js";
import { evidenceLines, maxEvidenceLineLength } from "./evidence-lines.js";
import { joinProductRows } from "./ai-product-fields.js";
import { inspectTab } from "./extract.js";
import { baseDraft, pageLink, samePlacePage } from "./model.js";

export function newArchivePage(kind, mode, snapshot) {
  const url = snapshot?.url || "";
  return {
    mode,
    source: mode === "ai" ? new URL(url).hostname : "직접 입력",
    draft: { ...baseDraft(url), kind },
    aiEvidence: evidenceLines((kind === "buy" || kind === "scent") ? joinProductRows(snapshot?.lines || []) : snapshot?.lines || []),
    regions: [],
    menus: [],
  };
}

// Runs on an explicit request in the top frame. Never read free-text form values.
export function readArchiveText(expectedURL, kind, maxLineLength) {
  if (expectedURL && location.href !== expectedURL) return null;
  if (!["http:", "https:"].includes(location.protocol)) return null;
  const lines = [];
  function add(text) {
    const line = (text || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxLineLength + 1);
    if (line && line !== lines.at(-1)) {
      lines.push(line);
    }
  }
  const excluded =
    'script,style,noscript,template,input,textarea,select,[contenteditable]:not([contenteditable="false"]),[hidden],[inert],[aria-hidden="true"],nav,footer';
  const displayed = el => !el.closest('[hidden],[inert],[aria-hidden="true"]') &&
    (el.checkVisibility?.({ checkVisibilityCSS: true, checkOpacity: true }) ?? !!el.getClientRects().length);
  const visible = el => !el.closest(excluded) && displayed(el);
  const product = kind === "buy" || kind === "scent";
  const kakao = product && location.hostname === "store.kakao.com" && /\/products\/\d+/.test(location.pathname);
  const detail = kakao && document.querySelector(".box_prdinfo");
  const main = detail ||
    document.querySelector("main,article,[role=main]") || document.body;
  if (!main) return null;
  add(document.title);
  const heading = main.querySelector("h1");
  if (heading && !heading.querySelector(excluded) && visible(heading))
    add(heading.innerText);
  if (product) {
    const name = detail ? detail.querySelector(".txt_prdname .txt_name") : main.querySelector('[itemtype$="/Product"] [itemprop="name"]');
    const title = name && visible(name) && !name.querySelector(excluded) && name.textContent.trim().replace(/^상품명\s*[:：]\s*/, "");
    if (title) add("상품명: " + title);
    else {
      const pageTitle = document.querySelector('meta[property="og:title"]')?.content || document.title;
      if (pageTitle) add("페이지 제목: " + pageTitle);
    }
    if (kakao) {
      const store = document.querySelector(".store_intro .tit_intro");
      if (store && displayed(store)) add("스토어명: " + store.textContent.trim());
      const path = [...document.querySelectorAll(".store_path .link_path")]
        .filter(displayed).map(el => el.textContent.trim()).filter(label => label && label !== "톡딜 홈");
      if (path.length) add("카테고리: " + path.join(" > "));
    }
    const breadcrumb = Array.from(document.querySelectorAll(
      'nav[aria-label*="breadcrumb" i], [role="navigation"][aria-label*="breadcrumb" i], nav[aria-label*="현재 위치"]'
    )).find(displayed);
    if (breadcrumb) {
      const categories = Array.from(breadcrumb.querySelectorAll("a[href]"))
        .filter(el => displayed(el) && el.href !== location.href && !el.hasAttribute("aria-current"))
        .map(el => el.innerText.trim()).filter(text => text && !/^(홈|home|전체)$/i.test(text));
      if (categories.length) add("카테고리: " + categories.join(" > "));
    }
    const options = [];
    for (const select of main.querySelectorAll("select[aria-label],select[name]")) {
      if (!displayed(select) || select.multiple || !select.value) continue;
      const label = select.getAttribute("aria-label") || select.name;
      if (!/^(색상|컬러|사이즈|용량|옵션|colou?r|size|capacity|option)$/i.test(label.trim())) continue;
      const selected = select.selectedOptions[0];
      const value = selected?.textContent.trim();
      if (value && !selected.disabled && !/선택|please select|choose|^-+$/i.test(value))
        options.push(value);
    }
    if (options.length) add("선택 옵션: " + options.join(" · "));
  }
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (
    let node, count = 0;
    lines.length < 80 &&
    count < 8000 &&
    (node = walker.nextNode());
    count++
  ) {
    const el = node.parentElement;
    if (node.textContent.trim() && el && visible(el)) add(node.textContent);
  }
  return { url: location.href, lines };
}
export async function captureArchivePage(target, kind) {
  if (kind === "food" && adapterForURL(target.url) === sites.naverMap) {
    const place = await inspectTab(target.id, target.url);
    if (!samePlacePage(target.url, (await chrome.tabs.get(target.id)).url))
      throw Error("현재 페이지가 바뀌었거나 읽을 수 없어요. 다시 열어 주세요.");
    if (!place.aiEvidence.length)
      throw Error("장소 상세를 읽지 못했어요. 식당 정보가 표시된 뒤 다시 시도해 주세요.");
    return { url: target.url, lines: place.aiEvidence };
  }
  let result;
  try {
    const frames = await chrome.scripting.executeScript({
      target: { tabId: target.id },
      func: readArchiveText,
      args: [target.url || "", kind, maxEvidenceLineLength],
    });
    result = frames[0]?.result;
  } catch {
    throw Error(
      "페이지를 읽을 수 없어요. 일반 웹페이지에서 확장 아이콘을 다시 누르거나 직접 입력해 주세요.",
    );
  }
  if (
    !result ||
    !pageLink(result.url) ||
    (target.url && result.url !== target.url)
  )
    throw Error("현재 페이지가 바뀌었거나 읽을 수 없어요. 다시 열어 주세요.");
  if (!result.lines.length)
    throw Error("읽을 수 있는 페이지 텍스트가 없어요. 직접 입력해 주세요.");
  return result;
}

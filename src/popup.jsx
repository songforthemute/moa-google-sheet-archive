import { ArchiveStart } from "./archive-start.jsx";
import { newArchivePage, captureArchivePage } from "./free-entry.js";
import { useAIAvailability } from "./ai-availability.js";
import { AISuggest } from "./ai-suggest.jsx";
import { usePreferences } from "./preferences.js";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Text, Chip, Slider } from "@seed-design/react";
import {
  IconArrowLeftLine as ArrowLeft,
  IconSquareSplitedVerticalLeftLine as PanelIcon,
  IconChevronDownSmallLine as ChevronDown,
  IconGearLine as Settings,
  IconPlusLine as Plus,
  IconPencilLine as Pencil,
  IconFlaskLine as Flask,
  IconArrowClockwiseCircularLine as RotateCw,
  IconBookmarkLine as BookmarkPlus,
  IconChevronRightSmallLine as ChevronRight,
  IconLocationpinLine as MapPin,
  IconShoppingbagLine as ShoppingBag,
  IconCheckmarkLine as Check,
  IconSquare2StackedLine as Copy,
  IconArrowUpRightLine as ExternalLink,
  IconDocumentLine as Link2,
} from "@karrotmarket/react-monochrome-icon";
import { Logo, Button, IconButton, Input, Select, request, sheetURL } from "./common.jsx";
import {
  columns, validateDraft, draftTitle, pageLink, sourceOf,
  choices,
  tabs,
  parseWon,
  recordName,
  canOpenArchiveURL,
} from "./model.js";
import { inspectTab, mapOrigin, unsupportedError } from "./extract.js";

import "@seed-design/css/recipes/slider.css";
import { EditorTarget, inPanel } from "./editor-target.jsx";
import { localConnection } from "./local.js";
const devDefault = localConnection;
function operation() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0];
  return { id: (n % 2147483646) + 1, token: crypto.randomUUID() };
}
function discount(d) {
  try {
    const l = parseWon(d.list),
      p = parseWon(d.price);
    return l && p !== null ? Number(((1 - p / l) * 100).toFixed(2)) + "%" : "";
  } catch {
    return "";
  }
}
function clipboardRow(d) {
  const values = { ...d, discount: discount(d), name: recordName(d) };
  return columns[d.kind]
    .map((k) => {
      let s = String(values[k] ?? "").replace(/[\t\r\n]+/g, " ");
      return /^[=+@-]/.test(s) ? "'" + s : s;
    })
    .join("\t");
}
function Popup({ target, openURL }) {
  const [choosing, setChoosing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [suggestionRevision, setSuggestionRevision] = useState(0);
  const ai = useAIAvailability();
  const [autoAI, setAutoAI] = useState(false);
  const customKey = "free-entry:" + (target?.id ?? "manual");
  const [inputURL, setInputURL] = useState("");
  const [urlError, setUrlError] = useState("");
  const [modeError, setModeError] = useState("");
  const [switching, setSwitching] = useState(false);
  const { t, editorScale } = usePreferences();
  const [page, setPage] = useState(null),
    [rawDraft, setD] = useState(null),
    [dirty, setDirty] = useState([]),
    [connection, setConnection] = useState(null);
  const [op, setOp] = useState(operation),
    [busy, setBusy] = useState("read"),
    [error, setError] = useState(""),
    [feedback, setFeedback] = useState(null),
    [duplicate, setDuplicate] = useState(null),
    [saved, setSaved] = useState(null);
  const [grant, setGrant] = useState(false);
  const mounted = useRef(true);
  const cache = useRef(""),
    state = useRef(),
    lock = useRef(false);
  const sheetLists = connection?.dropdowns?.[rawDraft?.kind] || {};
  const options = { ...choices, ...sheetLists };
  // Keep the extracted value as evidence, even when the sheet accepts a different vocabulary.
  const d = rawDraft && { ...rawDraft };
  if (d) for (const key of Object.keys(options)) {
    if (d[key] && !options[key].includes(d[key])) d[key] = "";
  }
  state.current = { d: rawDraft, dirty, op };
  const localOrLinked = value => value?.id === devDefault.id ? devDefault : value || devDefault;
  const available = connection?.available || [];
  const kinds = connection && connection.id !== devDefault.id && !connection.archiveRevision
    ? [...new Set([...available, "film"])] : available;
  async function beginEntry(kind, mode) {
    setError("");
    setFeedback(null);
    setBusy("start");
    try {
      if (!kinds.includes(kind)) throw Error("저장할 아카이브를 선택해 주세요.");
      if (kind === "film" && !available.includes(kind)) {
        const refreshed = await request({type:"refreshTabs", id:connection.id});
        if (!refreshed.available.includes(kind)) throw Error("영화 아카이브 탭의 이름과 2행 열 제목을 확인해 주세요.");
      }
      let snapshot;
      if (mode === "ai") {
        if (ai.reason) return;
        snapshot = await captureArchivePage(target, kind);
      }
      if (!mounted.current) return;
      const next = newArchivePage(kind,mode,snapshot);
      const nextOp = operation();
      await chrome.storage.session.set({[customKey]:{d:next.draft,page:next,dirty:[],op:nextOp}});
      cache.current = customKey;
      setSaved(null); setDuplicate(null); setGrant(false); setDirty([]); setOp(nextOp);
      setConfirmReset(false); setChoosing(false); setAutoAI(mode==="ai"); setPage(next); setD(next.draft);
    } catch (e) { setError(e.message); }
    finally { setBusy(""); }
  }
  async function restoreOrRead() {
    const prev = (await chrome.storage.session.get(customKey))[customKey];
    if (prev?.page && (prev.page.mode === "manual" || (target?.url && (prev.page.manualEntry ? prev.page.sourceURL : prev.page.draft.url) === target.url))) {
      cache.current = customKey;
      setOp(prev.op); setDirty(prev.dirty); setPage(prev.page); setD(prev.d); setBusy("");
      if (prev.page.needsDetailAccess)
        setGrant(!(await chrome.permissions.contains({ origins: [mapOrigin] })));
    } else await read();
  }
  async function read() {
    setBusy("read");
    setError("");
    setFeedback(null);
    setDuplicate(null);
    try {
      if (!target?.id) throw Error("활성 탭을 찾을 수 없어요.");
      const next = await inspectTab(target.id);
      if (page?.manualEntry) {
        next.manualEntry = page.manualEntry;
        next.sourceURL = page.sourceURL;
      }
      const key = next.manualEntry ? customKey : "draft:" + target.id + ":" + next.draft.url;
      const previous =
        key === cache.current
          ? state.current
          : (await chrome.storage.session.get(key))[key];
      if (!mounted.current) return;
      if (cache.current === customKey && key !== customKey) await chrome.storage.session.remove(customKey);
      cache.current = key;
      const draft = { ...next.draft };
      if (previous?.d) {
        for (const field of previous.dirty) draft[field] = previous.d[field];
        // A place's home and menu tabs expose different details.
        if (draft.kind === "food")
          for (const field of ["place", "menu", "cuisine"])
            if (!previous.dirty.includes(field)) draft[field] ||= previous.d[field];
      }
      setGrant(
        next.needsDetailAccess &&
          !(await chrome.permissions.contains({ origins: [mapOrigin] })),
      );
      setDirty(previous?.dirty || []);
      setOp(previous?.op || operation());
      setPage(next);
      setD(draft);
    } catch (e) {
      setError(e.message);
      if (!page) { setPage(null); setD(null); }
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    mounted.current = true;
    if (target && !target.loading) restoreOrRead().catch(e => { setError(e.message); setBusy(""); });
    chrome.storage.local.get("connection").then((x) => setConnection(localOrLinked(x.connection)));
    const change = (changes, area) => {
      if (area === "local" && changes.connection)
        setConnection(localOrLinked(changes.connection.newValue));
    };
    chrome.storage.onChanged.addListener(change);
    return () => { mounted.current = false; chrome.storage.onChanged.removeListener(change); };
  }, []);
  useEffect(() => {
    if (rawDraft && cache.current && !saved)
      chrome.storage.session
        .set({ [cache.current]: { d: rawDraft, dirty, op, ...(page?.mode || page?.manualEntry ? {page} : {}) } })
        .catch(() => {});
  }, [rawDraft, dirty, op, saved, page]);
  function clearMessages() {
    setError("");
    setFeedback(null);
    setDuplicate(null);
    setConfirmReset(false);
  }
  function editFields(values) {
    setD(prev => ({ ...prev, ...values }));
    setDirty(prev => [...new Set([...prev, ...Object.keys(values)])]);
    clearMessages();
  }
  function edit(field, value) {
    editFields({ [field]: value });
  }
  function resetField(key) {
    setD(prev => ({ ...prev, [key]: page.draft[key] ?? "" }));
    setDirty(prev => prev.filter(field => field !== key));
    clearMessages();
  }
  function resetAll() {
    setD({ ...page.draft, kind: d.kind });
    setDirty(d.kind === page.draft.kind ? [] : ["kind"]);
    setAutoAI(false);
    setSuggestionRevision(n => n + 1);
    clearMessages();
  }
  const adapterSource = page?.mode === "manual" && sourceOf(target?.url);
  async function applyAdapter() {
    setBusy("adapter");
    clearMessages();
    try {
      const next = await inspectTab(target.id);
      const needsGrant = next.needsDetailAccess && !(await chrome.permissions.contains({ origins: [mapOrigin] }));
      if (!mounted.current) return;
      const manual = state.current;
      const isProduct = ["buy", "scent"].includes(next.draft.kind);
      const kind = isProduct
        ? [manual.d.kind, next.draft.kind, "buy", "scent"].find(k => ["buy", "scent"].includes(k) && kinds.includes(k))
        : next.draft.kind;
      if (!kinds.includes(kind)) throw Error("이 페이지에 맞는 아카이브 탭을 먼저 연결해 주세요.");
      const compatible = [...columns[kind], ...(["buy", "scent"].includes(kind) ? ["option"] : [])];
      const keep = manual.dirty.filter(key => compatible.includes(key) && key !== "url");
      const draft = { ...next.draft, kind };
      for (const key of keep) draft[key] = manual.d[key];
      next.draft = { ...next.draft, kind };
      next.manualEntry = { ...manual, page };
      next.sourceURL = target.url;
      setAutoAI(false); setOp(operation()); setGrant(needsGrant); setDirty(keep); setD(draft); setPage(next);
    } catch (e) { if (mounted.current) setError(e.message); }
    finally { if (mounted.current) setBusy(""); }
  }
  function returnToManual() {
    const manual = page.manualEntry;
    setD(manual.d); setDirty(manual.dirty); setOp(manual.op); setPage(manual.page);
    setGrant(false); setAutoAI(false); clearMessages();
  }
  const food = d?.kind === "food";
  const film = d?.kind === "film";
  const prepared = !!(d && draftTitle(d));
  function validate() {
    validateDraft(d);
    if (!food && !film) {
      parseWon(d.list);
      parseWon(d.price);
    }
  }
  async function save(decision) {
    if (lock.current) return;
    lock.current = true;
    setBusy("save");
    setError("");
    setFeedback(null);
    try {
      validate();
      const r = await request({
        type: "save",
        id: connection.id,
        draft: d,
        op,
        dirty,
        decision,
        expected: duplicate?.expected,
      });
      if (r.duplicate) {
        setDuplicate(r);
        return;
      }
      setSaved({ ...r, connectionId: connection.id });
      await chrome.storage.session.remove(cache.current);
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  async function copy() {
    setFeedback(null);
    try {
      validate();
      await navigator.clipboard.writeText(clipboardRow(d));
      const connected = connection && connection.id !== localConnection.id;
      setFeedback({
        message: "행을 복사했어요. 드롭다운이 있는 새 행의 B열에 값만 붙여넣으세요.",
        href: connected ? sheetURL(connection.id, connection.gids?.[d.kind]) : "https://docs.google.com/spreadsheets/u/0/",
        label: connected ? "시트 열기" : "내 시트 목록",
      });
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  const resetButton = (key, label) => dirty.includes(key) && (
    <button type="button" className="fieldReset" aria-label={t("{field} 초기화", { field: t(label) })}
      title={t("{field} 초기화", { field: t(label) })} onClick={() => resetField(key)}>
      <RotateCw size={13} aria-hidden="true" />{t("초기화")}
    </button>
  );
  const field = (key, label, props = {}) => (
    <div className="editableField">
      <Input required={["name","place","title"].includes(key)} label={label} value={d[key]}
        onChange={v => edit(key, v)} {...props} />
      {resetButton(key, label)}
    </div>
  );
  const sel = (key, label, optional = false) => (
    <div className="editableField">
      <Select label={label} value={d[key]} items={options[key]} optional={optional || !d[key]}
        onChange={v => edit(key, v)} />
      {resetButton(key, label)}
    </div>
  );
  async function submitURL(event) {
    event.preventDefault();
    const url = inputURL.trim();
    if (!canOpenArchiveURL(url)) {
      setUrlError("지원하는 쇼핑몰이나 지도에서 HTTPS 링크를 복사해 주세요.");
      event.currentTarget.querySelector("input")?.focus();
      return;
    }
    setUrlError("");
    setBusy("read");
    try {
      await openURL(url);
    } catch (e) {
      setUrlError(e.message);
      setBusy("");
    }
  }
  async function switchSurface() {
    if (switching || !target) return;
    setSwitching(true);
    setModeError("");
    try {
      if (inPanel) {
        const { closeSelf } = await request({ type: "usePopup", windowId: target.windowId });
        if (closeSelf) window.close();
      } else {
        await request({ type: "usePanel", windowId: target.windowId, tabId: target.id });
        window.close();
      }
    } catch (e) {
      setModeError(e.message);
    } finally {
      setSwitching(false);
    }
  }
  const modeLabel = t(inPanel ? "오버레이로 전환" : "사이드바로 전환");
  const settings = () => chrome.runtime.openOptionsPage();
  const isLocal = connection?.id === localConnection.id;
  const savedLocally = saved?.connectionId === localConnection.id;
  const targetAvailable = connection?.available?.includes(d?.kind);
  const view = saved && !choosing ? "result" : choosing || !page || !d ? (busy === "read" ? "loading" : "start") : "editor";
  const heading = useRef(null);
  const screen = view === "editor" ? view + ":" + op.token : view;
  const previousScreen = useRef(screen);
  useEffect(() => {
    if (previousScreen.current !== screen && previousScreen.current !== "loading") {
      const title = heading.current;
      title?.closest("main")?.scrollTo(0, 0);
      title?.focus({ preventScroll: true });
    }
    previousScreen.current = screen;
  }, [screen]);
  const backToManual = view === "editor" && page.manualEntry;
  const backFromStart = view === "start" && choosing && page;
  const backLabel = backToManual ? "기존 직접 입력으로 돌아가기" : "돌아가기";
  const suggestions = view === "editor" && (
    <AISuggest key={op.token + d.kind + suggestionRevision} autoStart={autoAI} availability={ai}
      evidenceURL={page.mode === "manual" ? target?.url : undefined}
      readEvidence={page.mode === "manual" && target?.id != null && (!target.url || pageLink(target.url))
        ? async () => {
          const snapshot = await captureArchivePage(target, d.kind);
          return newArchivePage(d.kind, "ai", snapshot).aiEvidence;
        } : undefined}
      allowedChoices={options} draft={d} dirty={dirty} evidence={page.aiEvidence || []} onApply={editFields} />
  );
  function newEntry() {
    setChoosing(true);
    setError("");
  }
  return (
    <div className={inPanel ? "popup sidePanel" : "popup"}>
      <header className="bar">
        {backToManual || backFromStart ? (
          <Button className="backNav" size="small" variant="ghost" aria-label={t(backLabel)} title={t(backLabel)}
            disabled={!!busy} onClick={backToManual ? returnToManual : () => { setChoosing(false); setError(""); }}>
            <ArrowLeft size={18} aria-hidden="true" /><span>{t(backToManual ? "직접 입력으로" : "돌아가기")}</span>
          </Button>
        ) : (
          <div className="brand"><Logo /><span className="brandName">{t("모아두기")}</span></div>
        )}
        <div className="barActions">
          <select className="editorScale" aria-label={t("편집 화면 배율")} title={t("편집 화면 배율")}
            value={editorScale} onChange={e => chrome.storage.local.set({editorScale:e.target.value}).catch(err => setModeError(err.message))}>
            {["80", "100", "120"].map(value => <option key={value} value={value}>{value}%</option>)}
          </select>
          {view === "editor" && <IconButton icon={Plus} label={t("새 기록 작성")} disabled={!!busy} onClick={newEntry}/>}
          {view !== "editor" && !saved && connection && !isLocal && <IconButton icon={ExternalLink} label={t("새 탭에서 시트 열기")}
            onClick={() => chrome.tabs.create({ url: sheetURL(connection.id) })}/>}
          <Button className="surfaceSwitch" variant="ghost" aria-label={modeLabel} title={modeLabel}
            disabled={!target || switching || busy === "save"} onClick={switchSurface}>
            <PanelIcon size={18} aria-hidden="true"/><span>{modeLabel}</span>
          </Button>
          <IconButton icon={Settings} label={t("설정")} onClick={settings}/>
        </div>
      </header>
      {modeError && <p role="status" className="notice">{t(modeError)}</p>}
      {view === "result" ? (
        <main key="result" className="empty resultView">
          <span className="successIcon">
            <Check />
          </span>
          <Text as="h1" textStyle="screenTitle" tabIndex={-1} ref={heading}>
            {savedLocally ? t("테스트 기록을 저장했어요") : t("저장했어요")}
          </Text>
          <p>
            {t("{name} · {tab}", {
              tab: t(tabs[d.kind]),
              name: food || film ? draftTitle(d) : recordName(d),
            })}
          </p>
          <Button variant="neutralSolid"
            onClick={() =>
              savedLocally
                ? settings()
                : chrome.tabs.create({
                    url: sheetURL(saved.connectionId, saved.gid),
                  })
            }
          >
            {savedLocally ? t("테스트 기록 보기") : t("새 탭에서 시트 열기")}{" "}
            <ExternalLink size={15} />
          </Button>
          <Button variant="ghost" onClick={newEntry}>{t("새 기록 작성")}</Button>
        </main>
      ) : view !== "editor" ? (
        <main key="start" className="pane startView">
          <div className="headline">
            <Text as="h1" textStyle="screenTitle" tabIndex={-1} ref={heading}>{view === "loading" ? t("페이지 읽는 중…") : t("새 기록 작성")}</Text>
          </div>
          {busy !== "read" && (
            <>
              <ArchiveStart aiReason={ai.reason} target={target} kinds={kinds} busy={!!busy} onStart={beginEntry}/>
              {error && error !== unsupportedError && <p className="error" role="alert">{t(error)}</p>}
              <form className="urlEntry linkReader" onSubmit={submitURL} noValidate>
                <Input label="상품·장소 링크" type="url" value={inputURL} invalid={!!urlError} aria-describedby={urlError ? "link-error" : undefined}
                  placeholder="https://…" onChange={(v) => { setInputURL(v); setUrlError(""); }} />
                {urlError && <p id="link-error" className="fieldError" role="alert">{t(urlError)}</p>}
                <Button type="submit" variant="neutralWeak" disabled={!!busy || !inputURL.trim()}>
                  {t("링크 열고 읽기")}
                </Button>
              </form>
              {(!choosing || sourceOf(target?.url)) && <Button className="retryButton" variant="ghost" disabled={!!busy} onClick={() => {setChoosing(false); setSaved(null); read();}}>{t("다시 읽기")}</Button>}
            </>
          )}
        </main>
      ) : (
        <>
          {adapterSource && (
            <section className="adapterPrompt">
              <div>
                <strong>{t("{source} 페이지인 것 같아요. 적용할까요?", { source: t(adapterSource) })}</strong>
                <p>{t(["네이버 지도", "카카오맵", "Google 지도"].includes(adapterSource)
                  ? "맛집 아카이브로 열고 장소 정보를 채워요." : "상품 정보를 읽어 아카이브에 채워요.")}</p>
              </div>
              <Button size="small" variant="neutralSolid" disabled={!!busy} onClick={applyAdapter}>
                {t("페이지 정보 적용")}
              </Button>
            </section>
          )}
          <main className="pane editorPane">
            <section className="headline">
              <div className="titleline">
                <Text as="h1" textStyle="screenTitle" tabIndex={-1} ref={heading}>
                  {film ? t("영화 저장") : food ? t("장소 저장") : t("상품 저장")}
                </Text>
                <div className="source">
                  <span className="sourceIcon">
                    {page.mode === "manual" ? <Pencil size={14}/> : page.mode === "ai" ? <Flask size={14}/> : food ? <MapPin size={14}/> : <ShoppingBag size={14}/>}
                  </span>
                  {t(page.source)}
                </div>
              </div>

              {!page.mode && <Button
                variant="ghost" size="small"
                disabled={!!busy}
                onClick={() => read()}
              >
                <RotateCw size={14} />
                {t("다시 읽기")}
              </Button>}
            </section>
            <div className="destination">
              <span>
                <BookmarkPlus size={16} />
                {t("저장할 탭")}
              </span>
              {page.mode || food ? (
                <strong>{t(tabs[d.kind])}</strong>
              ) : (
                <select
                  aria-label={t("저장할 탭")}
                  value={d.kind}
                  onChange={(e) => edit("kind", e.target.value)}
                >
                  <option value="buy">{t(tabs.buy)}</option>
                  <option value="scent">{t(tabs.scent)}</option>
                </select>
              )}
            </div>
            {suggestions}
            {page.hint && <p className="notice compact">{t(page.hint)}</p>}
            {grant && (
              <Button
                size="small"
                onClick={async () => {
                  try {
                    if (
                      await chrome.permissions.request({ origins: [mapOrigin] })
                    )
                      await read();
                    else setFeedback({ message: "식당명과 지역을 직접 입력할 수 있어요." });
                  } catch (e) {
                    setError(e.message);
                  }
                }}
              >
                {t("주소·메뉴 읽기 허용")}
              </Button>
            )}
            {film ? <div className="group">
              {field("title","영화 제목")}
              {sel("genre","장르",true)}
            </div> : food ? (
              <>
                <div className="group">
                  {field("place", "식당명")}
                  {field("area", "저장할 지역", {
                    placeholder: page.source === "Google 지도" ? "지도에 표시된 주소" : "도로명 주소",
                  })}
                  {page.address && page.address !== d.area && (
                    <button type="button" className="restoreAddress textbtn"
                      onClick={() => edit("area", page.address)}>
                      <RotateCw size={14} aria-hidden="true" />
                      {t(page.source === "Google 지도" ? "지도 주소로 복원" : "도로명 주소로 복원")} · {page.address}
                    </button>
                  )}
                  {page.regions.length > 0 && (
                    <div className="chips">
                      {page.regions.map((x) => (
                        <Chip.Button
                          type="button"
                          size="small"
                          variant={d.area === x ? "solid" : "outlineWeak"}
                          aria-pressed={d.area === x}
                          data-checked={d.area === x ? "" : undefined}
                          onClick={() => edit("area", d.area === x ? page.address : x)}
                          key={x}
                        >
                          <Chip.Label data-checked={d.area === x ? "" : undefined}>{x}</Chip.Label>
                        </Chip.Button>
                      ))}
                    </div>
                  )}
                  {sel("cuisine", "음식 분류", true)}
                  {((page.draft.cuisine || rawDraft.cuisine) && !options.cuisine.includes(page.draft.cuisine || rawDraft.cuisine)) && (
                    <p className="fieldHelp">{t("페이지 음식 분류: {source}. 저장할 분류는 시트 목록에서 선택해 주세요.", { source: page.draft.cuisine || rawDraft.cuisine })}</p>
                  )}
                  <div className={page.menus.length ? "menuField hasChoices" : "menuField"}>
                    {field("menu", "대표 메뉴", { placeholder: "메뉴 선택 또는 직접 입력" })}
                    {page.menus.length > 0 && (
                      <div className="menuPicker" title={t("메뉴 목록")}>
                        <ChevronDown size={18} aria-hidden="true" />
                        <select aria-label={t("메뉴 목록")} value={page.menus.includes(d.menu) ? d.menu : ""}
                          onChange={(e) => edit("menu", e.target.value)}>
                          <option value="" disabled>{t("메뉴 목록")}</option>
                          {page.menus.map((name) => <option key={name}>{name}</option>)}
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="group">
                  {field("name", "제품명")}
                  {field("brand", "브랜드")}
                  {field("option", "선택 옵션", {
                    placeholder: "색상, 사이즈, 용량 등",
                  })}
                </div>
                <section className="priceblock">
                  <div className="pair">
                    {field("list", "정상가", {
                      inputMode: "numeric",
                      suffix: "원",
                      placeholder: "미표시",
                    })}
                    {field("price", "할인가", {
                      inputMode: "numeric",
                      suffix: "원",
                      placeholder: page.source === "러쉬" ? "미표시" : "판매가 입력",
                    })}
                  </div>
                  <div className="discount">
                    <span>{t("할인율")}</span>
                    <strong>{discount(d) || "—"}</strong>
                  </div>
                </section>
                {d.kind === "buy" && (
                  <div className="pair">
                    {sel("major", "대분류", true)}
                    {sheetLists.minor ? sel("minor", "중분류", true) : field("minor", "중분류")}
                  </div>
                )}
              </>
            )}
            {page.mode === "manual" && !film && field("url","출처 링크 (선택)",{type:"url",placeholder:"https://…"})}
            {pageLink(d.url) && <div className="url">
              <Link2 size={14} aria-hidden="true" />
              <a href={d.url} target="_blank" rel="noreferrer">{t("원본 페이지 열기")}</a>
            </div>}
            <section className="group" aria-labelledby="personal-title">
              <h2 id="personal-title" className="personalTitle">{t(food ? "방문 기록" : "나의 기록")}</h2>
              {food && sel("visit", "방문 상태")}
              {!food && !film && <>
                {field("date", "등록일", { type: "date" })}
                <div className={d.kind === "buy" ? "pair" : "group"}>
                  {sel("status", "구매 상태")}
                  {d.kind === "buy" && sel("spending", "소비 성격", true)}
                </div>
              </>}
              <div className="field">
                <div className="ratingLabel">
                  <Text textStyle="t5Medium">{t("내 평점")}</Text>
                  <div className="ratingActions"><span>{d.rating || t("선택 안 함")}</span>{resetButton("rating", "내 평점")}</div>
                </div>
                <Slider.Root min={0} max={options.rating.length} step={1} values={[options.rating.indexOf(d.rating) + 1]}
                  getAriaLabel={() => t("내 평점")}
                  getAriaValuetext={(n) => n ? options.rating[n - 1] : t("선택 안 함")}
                  onValuesChange={([n]) => edit("rating", options.rating[n - 1] || "")}>
                  <Slider.Control>
                    <Slider.Track><Slider.Range /></Slider.Track>
                    <Slider.Thumb thumbIndex={0} />
                  </Slider.Control>
                </Slider.Root>
              </div>
              {field(film ? "impression" : food ? "review" : "note", film ? "시청 소감" : food ? "후기" : "메모", {multiline:true})}
            </section>
            {confirmReset ? <div className="resetPrompt">
              <strong>{t("수정한 항목을 모두 초기화할까요?")}</strong>
              <p>{t(page.mode ? "이 기록을 처음 열었을 때의 입력값으로 돌아가요." : "페이지에서 읽은 값과 기본값으로 돌아가요.")}</p>
              <div className="settingActions">
                <Button size="small" onClick={() => setConfirmReset(false)}>{t("취소")}</Button>
                <Button size="small" variant="neutralSolid" onClick={resetAll}>{t("모두 초기화")}</Button>
              </div>
            </div> : <Button size="small" variant="ghost" className="resetAll" disabled={!!busy || !dirty.some(key => key !== "kind")}
              onClick={() => setConfirmReset(true)}><RotateCw size={14} />{t("전체 초기화")}</Button>}
          </main>
          <footer>
            {error && (
              <div className="error" role="alert">
                {t(error)}
              </div>
            )}
            {feedback && (
              <div className="feedback copyFeedback" role="status">
                <span>{t(feedback.message)}</span>
                {feedback.href && <a href={feedback.href} target="_blank" rel="noreferrer">
                  {t(feedback.label)} <ExternalLink size={13} aria-hidden="true" />
                </a>}
              </div>
            )}
            <div className="footnote">
              {connection && !isLocal ? (
                <a className="sheetName sheetLink" href={sheetURL(connection.id, connection.gids?.[d.kind])}
                  target="_blank" rel="noreferrer" title={t("새 탭에서 시트 열기")}
                  aria-label={connection.title + " · " + t("새 탭에서 시트 열기")}>
                  <span>{connection.title}</span><ExternalLink size={13} aria-hidden="true" />
                </a>
              ) : <span className="sheetName">{t(isLocal ? connection.title : "연결된 시트 없음")}</span>}
              <Button variant="ghost" size="small" onClick={settings}>
                {connection ? t("연결 관리") : t("설정 열기")}
                <ChevronRight size={12} aria-hidden="true"/>
              </Button>
            </div>
            {duplicate ? (
              <div className="duplicate">
                <strong>
                  {isLocal
                    ? t("같은 테스트 기록이 있어요")
                    : t("{row}행에 같은 기록이 있어요", { row: duplicate.row })}
                </strong>
                <p>{t("기존 기록을 수정할까요, 새 행에 저장할까요?")}</p>
                <div className="actions">
                  <Button disabled={!!busy} onClick={() => save("append")}>
                    {t("새 행 추가")}
                  </Button>
                  <Button
                    variant="brandSolid"
                    disabled={!!busy}
                    onClick={() => save("update")}
                  >
                    {t("기존 기록 수정")}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="actions">
                  <IconButton variant="neutralWeak" size="large" icon={Copy} label={t("행 복사")}
                    disabled={!prepared || !!busy} onClick={copy}/>
                  {connection && targetAvailable ? (
                    <Button
                      variant="brandSolid"
                      size="large"
                      aria-busy={busy === "save"}
                      disabled={!prepared || !!busy}
                      onClick={() => save()}
                    >
                      <BookmarkPlus size={17} />
                      {busy === "save"
                        ? t("저장 중…")
                        : isLocal
                          ? t("테스트 기록 저장")
                          : t("시트에 저장")}
                    </Button>
                  ) : (
                    <Button
                      variant="brandSolid"
                      size="large"
                      onClick={settings}
                    >
                      <Link2 size={17} />
                      {connection
                        ? t("대상 탭 연결하기")
                        : t("저장할 시트 연결")}
                    </Button>
                  )}
                </div>
              </>
            )}
          </footer>
        </>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<EditorTarget editor={Popup} />);

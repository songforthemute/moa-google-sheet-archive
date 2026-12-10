import { AISettings } from "./ai-settings.jsx";
import { usePreferences } from "./preferences.js";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@seed-design/css/recipes/segmented-control.css";
import { Text, SegmentedControl } from "@seed-design/react";
import {
  IconArrowUpRightLine as ArrowUpRight,
  IconBookOpenLine as BookOpen,
  IconPlusLine as Plus,
  IconCheckmarkLine as Check,
} from "@karrotmarket/react-monochrome-icon";
import { Logo, Button, Input, Select, request, sheetURL } from "./common.jsx";
import { localConnection } from "./local.js";
import { tabs, labels, choices } from "./model.js";

const sections = [
  ["destination", "저장 위치"],
  ["appearance", "화면 설정"],
  ["device-ai", "이 기기의 AI"],
  ["records", "테스트 기록"],
];

function Preference({ label, value, items, onChange }) {
  const { t } = usePreferences();
  return (
    <div className="prefRow">
      <strong>{t(label)}</strong>
      <SegmentedControl.Root
        aria-label={t(label)}
        value={value}
        onValueChange={onChange}
      >
        <SegmentedControl.Indicator />
        {items.map(([id, name]) => (
          <SegmentedControl.Item key={id} value={id}>
            <SegmentedControl.ItemHiddenInput />
            {t(name)}
          </SegmentedControl.Item>
        ))}
      </SegmentedControl.Root>
    </div>
  );
}

function Options() {
  const { languageMode, theme, editorScale, t } = usePreferences();
  const [connection, setConnection] = useState(null),
    [url, setUrl] = useState(""),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [records, setRecords] = useState([]);
  const [surface, setSurface] = useState("popup");
  const oauth = chrome.runtime.getManifest().oauth2;
  const configured = Boolean(oauth);
  const projectNumber = oauth?.client_id?.match(/^(\d+)-/)?.[1];
  const apiSettingsURL = "https://console.cloud.google.com/apis/library/sheets.googleapis.com" +
    (projectNumber ? "?project=" + projectNumber : "");
  useEffect(() => {
    const refresh = () =>
      chrome.storage.local
        .get(["connection", "testRecords", "surface"])
        .then((x) => {
          setConnection(x.connection?.id === localConnection.id ? localConnection : x.connection || localConnection);
          setRecords(x.testRecords || []);
          setSurface(x.surface === "panel" ? "panel" : "popup");
        });
    refresh();
    chrome.storage.onChanged.addListener(refresh);
    return () => chrome.storage.onChanged.removeListener(refresh);
  }, []);
  async function changePreference(key, value) {
    try {
      setError("");
      if (key === "surface") {
        await request({ type: "setDefaultSurface", surface: value });
      } else {
        await chrome.storage.local.set({ [key]: value });
      }
    } catch (e) {
      setError(e.message);
    }
  }
  async function run(type) {
    setBusy(type);
    setError("");
    try {
      const next = await request({ type, input: url.trim() });
      setConnection(type === "disconnect" ? localConnection : next);
      setUrl("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }
  const [active, setActive] = useState("destination");
  useEffect(() => {
    const update = () => {
      const top = window.innerWidth <= 700 ? 108 : 20;
      const current = sections
        .filter(
          ([id]) =>
            document.getElementById(id)?.getBoundingClientRect().top <= top,
        )
        .at(-1);
      setActive(current?.[0] || "destination");
    };
    const observer = new ResizeObserver(update);
    observer.observe(document.querySelector(".settingsContent"));
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  const linked = connection && connection.id !== localConnection.id;
  return (
    <div className="options">
      <header className="settingsBar">
        <div>
          <div className="brand">
            <Logo />
            {t("모아두기")}
          </div>
          <a href="START-HERE.html" target="_blank" rel="noreferrer">
            <BookOpen size={16} />
            {t("설정 안내")}
            <ArrowUpRight size={14} />
          </a>
        </div>
      </header>
      <div className="settingsLayout">
        <aside className="settingsIndex">
          <Text as="h1" textStyle="screenTitle">
            {t("설정")}
          </Text>
          <nav aria-label={t("설정")}>
            {sections.map(([id, name]) => (
              <a
                key={id}
                href={"#" + id}
                aria-current={active === id ? "location" : undefined}
              >
                {t(name)}
              </a>
            ))}
          </nav>
        </aside>
        <main className="settingsContent">
          <section
            id="destination"
            className="settingsSection"
            aria-labelledby="destination-title"
          >
            <h2 id="destination-title">{t("저장 위치")}</h2>
            <div className="currentDestination">
              <span className="destinationIcon">
                {linked ? <Check size={20} /> : <BookOpen size={20} />}
              </span>
              <div>
                <span>{t("현재 저장 위치")}</span>
                <strong>
                  {connection
                    ? linked
                      ? connection.title
                      : t("이 기기 · 테스트 기록")
                    : "…"}
                </strong>
              </div>
            </div>
            {linked && (
              <div className="subsection">
                <p>{connection.available.map((k) => t(tabs[k])).join(" · ")}</p>
                <div className="settingActions">
                  <Button
                    onClick={() =>
                      chrome.tabs.create({ url: sheetURL(connection.id) })
                    }
                  >
                    {t("새 탭에서 시트 열기")}
                    <ArrowUpRight size={15} />
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={!!busy}
                    onClick={() => run("disconnect")}
                  >
                    {t("연결 해제")}
                  </Button>
                </div>
              </div>
            )}
            {!configured && (
              <aside className="notice">
                <strong>{t("Google 연결을 설정해 주세요")}</strong>
                <p>
                  {t(
                    "이 개발 빌드에서는 이 기기에 테스트 기록을 저장하고 편집한 행을 복사할 수 있어요. 직접 저장을 켜려면 배포자가 Google OAuth 클라이언트를 등록해야 합니다.",
                  )}
                </p>
                <a href="setup.html" target="_blank" rel="noreferrer">
                  {t("배포자 설정 안내 ↗")}
                </a>
              </aside>
            )}
            <form
              className="subsection"
              onSubmit={(e) => {
                e.preventDefault();
                if (configured && !busy && url.trim()) run("connect");
              }}
            >
              <h3>{t("기존 시트 연결")}</h3>
              <p>
                {t(
                  "연결할 Google 계정으로 편집할 수 있는 시트의 링크를 붙여 넣으세요.",
                )}
              </p>
              <p>{t("사용할 탭 이름은 {names} 중 하나여야 해요. 2행의 열 이름도 해당 아카이브 양식과 같아야 해요.", {
                names: Object.values(tabs).join(" · "),
              })}</p>
              <p>{t("빈 시트의 주소를 그대로 쓰려면 기존 아카이브에서 필요한 탭을 이 문서로 복사하고 원래 탭 이름을 유지해 주세요.")}</p>
              <Input
                label="Google 시트 링크"
                placeholder="https://docs.google.com/spreadsheets/d/…"
                value={url}
                onChange={setUrl}
              />
              <Button
                type="submit"
                variant="neutralSolid"
                disabled={!configured || !!busy || !url.trim()}
              >
                {t(busy === "connect" ? "연결 확인 중…" : "이 시트 연결하기")}
              </Button>
            </form>
            <div className="listAction">
              <div>
                <h3>{t("새 아카이브")}</h3>
                <p>
                  {t(
                    "원본의 구매·영화·맛집·향수 탭을 내 Google 계정에 복사해요. 드롭다운과 서식은 그대로 두고 예시 기록을 비운 뒤 연결해요.",
                  )}
                </p>
              </div>
              <Button
                disabled={!configured || !!busy}
                onClick={() => run("create")}
              >
                <Plus size={16} />
                {t(busy === "create" ? "만드는 중…" : "내 아카이브 만들기")}
              </Button>
            </div>
            {configured && (
              <aside className="subsection" aria-labelledby="sheets-api-help">
                <h3 id="sheets-api-help">{t("Google Sheets API 연결 안내")}</h3>
                <p>{t("배포자는 이 확장의 Google Cloud 프로젝트에서 Google Sheets API를 한 번 켜 주세요. 사용자는 API가 켜진 뒤 다시 연결하면 돼요.")}</p>
                <div className="settingActions">
                  <a href={apiSettingsURL} target="_blank" rel="noreferrer">{t("Sheets API 설정 열기")}</a>
                  <a href="setup.html#cloud" target="_blank" rel="noreferrer">{t("배포자 설정 가이드")}</a>
                </div>
              </aside>
            )}
          </section>
          {error && (
            <p role="alert" className="error stickyError">
              {t(error)}
            </p>
          )}
          <section
            id="appearance"
            className="settingsSection"
            aria-labelledby="appearance-title"
          >
            <h2 id="appearance-title">{t("화면 설정")}</h2>
            <div className="settingRows">
              <Preference
                label="기본 모드"
                value={surface}
                items={[
                  ["popup", "오버레이"],
                  ["panel", "사이드바"],
                ]}
                onChange={(v) => changePreference("surface", v)}
              />
              <p className="prefHint">
                {t("사용 중 모드를 전환하면 다음에도 그 모드로 열려요.")}
              </p>
              <Preference
                label="편집 화면 배율"
                value={editorScale}
                items={["80", "100", "120"].map(value => [value, value + "%"])}
                onChange={value => changePreference("editorScale", value)}
              />
              <p className="prefHint">{t("오버레이와 사이드바의 글자와 버튼 크기를 함께 바꿔요.")}</p>
              <Preference
                label="테마"
                value={theme}
                items={[
                  ["system", "시스템"],
                  ["light", "라이트"],
                  ["dark", "다크"],
                ]}
                onChange={(v) => changePreference("theme", v)}
              />
              <Select
                label="표시 언어"
                value={languageMode}
                items={[
                  ["browser", "Chrome 표시 언어 따르기"],
                  ["ko", "한국어"],
                  ["en", "English"],
                ]}
                onChange={(v) => changePreference("language", v)}
              />
            </div>
          </section>
          <AISettings />
          <section
            id="records"
            className="settingsSection"
            aria-labelledby="records-title"
          >
            <h2 id="records-title">{t("테스트 기록")}</h2>
            <p>{t("이 기기에 저장한 상품과 장소를 확인할 수 있어요.")}</p>
            {linked && (
              <Button disabled={!!busy} onClick={() => run("local")}>
                {t("로컬 테스트 사용")}
              </Button>
            )}
            <div className="samples">
              <a
                href="https://www.lush.co.kr/m/products/view/286"
                target="_blank"
                rel="noreferrer"
              >
                {t("러쉬 상품 열기 ↗")}
              </a>
              <a
                href="https://naver.me/54LbF6DJ"
                target="_blank"
                rel="noreferrer"
              >
                {t("네이버 지도 식당 열기 ↗")}
              </a>
            </div>
            <div className="records">
              <strong>
                {t("저장한 테스트 기록")} · {records.length}
              </strong>
              {records
                .slice()
                .reverse()
                .map((r) => (
                  <details key={r.ops[0]}>
                    <summary>
                      {r.values.name || r.values.place || r.values.title}{" "}
                      <small>{t(tabs[r.kind])}</small>
                    </summary>
                    <dl>
                      {Object.entries(r.values)
                        .filter(([, v]) => v != null && v !== "")
                        .map(([key, v]) => (
                          <React.Fragment key={key}>
                            <dt>{t(labels[key])}</dt>
                            <dd>
                              {choices[key]?.includes(v) ? t(v) : String(v)}
                            </dd>
                          </React.Fragment>
                        ))}
                    </dl>
                  </details>
                ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<Options />);

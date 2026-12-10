import React, { useEffect, useRef, useState } from "react";
import { ExperimentalBadge } from "./ai-badge.jsx";
import { Button } from "./common.jsx";
import { usePreferences } from "./preferences.js";
import { suggestionFields } from "./ai-product-fields.js";
import { runSuggestions } from "./ai-run.js";
import { suggestionFailure } from "./ai-errors.js";
import { AIAction, AISettingsLink } from "./ai-action.jsx";
import { choices, labels } from "./model.js";
export function AISuggest({ draft, dirty, evidence, evidenceURL, readEvidence, onApply, autoStart = false, availability, allowedChoices = choices }) {
  const { t } = usePreferences();
  const [busy, setBusy] = useState(false);
  const { pack } = availability;
  const [items, setItems] = useState({}),
    [message, setMessage] = useState(null);
  const [excluded, setExcluded] = useState([]);
  const controller = useRef(null);
  const firstRequest = useRef(autoStart);
  const evidenceKey = JSON.stringify(evidence);
  useEffect(() => {
    setItems({});
    setMessage(null);
    return () => controller.current?.abort();
  }, [pack, evidenceKey]);
  const fields = suggestionFields(draft, dirty, evidenceURL);
  const reason = availability.reason || (busy && "기기에서 찾는 중…")
    || (!evidence.length && !readEvidence && "이 기록에는 추천에 사용할 페이지 원문이 없어요.")
    || (!fields.length && "추천할 빈 항목이 없어요.");
  useEffect(() => {
    if (firstRequest.current && !reason) {
      firstRequest.current = false;
      suggest();
    }
  }, [reason]);
  async function suggest() {
    if (reason || controller.current) return;
    setBusy(true);
    setMessage(null);
    setItems({});
    const abort = new AbortController();
    controller.current = abort;
    try {
      let lines = evidence;
      if (readEvidence) {
        try {
          lines = await readEvidence();
        } catch (e) {
          if (!abort.signal.aborted) setMessage({ text: e.message });
          return;
        }
      }
      abort.signal.throwIfAborted();
      const applicable = await runSuggestions({ pack, kind: draft.kind, fields, lines, allowedChoices, signal: abort.signal });
      abort.signal.throwIfAborted();
      setExcluded([]);
      setItems(applicable);
      if (!Object.keys(applicable).length)
        setMessage({ text: "원문에서 확실한 후보를 찾지 못했어요." });
    } catch (e) {
      if (!abort.signal.aborted && e.name !== "AbortError")
        setMessage(suggestionFailure(e));
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }
  const visible = fields.filter(key => items[key] &&
    (!allowedChoices[key] || allowedChoices[key].includes(items[key].value)));
  const selected = visible.filter(key => !excluded.includes(key));
  function applySelected() {
    onApply(Object.fromEntries(selected.map(key => [key, items[key].value])));
    setItems({});
    setMessage({ text: "선택한 추천을 적용했어요. 저장 전에 수정할 수 있어요." });
  }
  return (
    <>
      <div className="editorAIBar settingActions" role="group" aria-label={t("AI 추천")}>
        <AIAction size="small" settingsHelp={Boolean(availability.reason)} reason={reason} onClick={event => {
          event.currentTarget.closest("main")?.scrollTo(0, 0);
          suggest();
        }}>
          {t(busy ? "기기에서 찾는 중…" : "AI로 빈 항목 찾기")}
        </AIAction>
        <ExperimentalBadge />
        {busy && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => controller.current?.abort()}
          >
            {t("취소")}
          </Button>
        )}
      </div>
      {(visible.length > 0 || message) && <section className="aiSuggest" aria-label={t("AI 추천")}>
        {visible.length > 0 && <>
          <p className="fieldHelp">{t("빼고 싶은 항목은 체크를 해제하세요.")}</p>
          {visible.map(key => (
            <label className="suggestionItem" key={key}>
              <input type="checkbox" checked={!excluded.includes(key)}
                onChange={() => setExcluded(prev => prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key])} />
              <span>{t(key === "option" ? "선택 옵션" : labels[key])}{items[key].inferred && " · " + t("추정")}</span>
              <strong>{items[key].value}</strong>
              <blockquote aria-label={t("페이지 원문")}>{items[key].line}</blockquote>
            </label>
          ))}
          <Button size="small" variant="neutralSolid" disabled={!selected.length || !!availability.reason} onClick={applySelected}>
            {t(selected.length === visible.length ? "추천 전체 적용 ({count})" : "선택한 추천 적용 ({count})", { count: selected.length })}
          </Button>
        </>}
        {message && <p role="status">{t(message.text)}{" "}
          {message.settings && <AISettingsLink />}</p>}
      </section>}
    </>
  );
}

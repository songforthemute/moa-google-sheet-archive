import React, { useEffect, useRef, useState } from "react";
import { ExperimentalBadge } from "./ai-badge.jsx";
import { Button } from "./common.jsx";
import { usePreferences } from "./preferences.js";
import { suggestionFields } from "./ai-product-fields.js";
import { groundedSuggestions } from "./ai-evidence.js";
import { AIAction, AISettingsLink } from "./ai-action.jsx";
import { choices, labels } from "./model.js";
import {
  packStatus,
  withPack,
  getSuggestionCache,
  saveSuggestionCache,
  sha256,
} from "./ai-pack.js";

function infer(pack, kind, fields, lines, majorChoices, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(chrome.runtime.getURL("ai/infer.js"), {
      type: "module",
    });
    function finish(fn, value) {
      worker.terminate();
      signal.removeEventListener("abort", abort);
      fn(value);
    }
    const abort = () =>
      finish(reject, new DOMException("Cancelled", "AbortError"));
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = (e) => finish(reject, Error(e.message));
    worker.onmessage = ({ data }) =>
      data.error
        ? finish(reject, Error(data.error))
        : finish(resolve, data.text);
    worker.postMessage({
      selection: { model: pack.model, engine: pack.engine },
      kind, fields,
      lines, majorChoices,
    });
  });
}
export function AISuggest({ draft, dirty, evidence, evidenceURL, readEvidence, onApply, autoStart = false, availability, allowedChoices = choices }) {
  const { t } = usePreferences();
  const [busy, setBusy] = useState(false);
  const { pack } = availability;
  const [items, setItems] = useState({}),
    [message, setMessage] = useState("");
  const [excluded, setExcluded] = useState([]);
  const controller = useRef(null);
  const firstRequest = useRef(autoStart);
  const evidenceKey = JSON.stringify(evidence);
  useEffect(() => {
    setItems({});
    setMessage("");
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
    setMessage("");
    setItems({});
    const abort = new AbortController();
    controller.current = abort;
    try {
      let lines = evidence;
      if (readEvidence) {
        try {
          lines = await readEvidence();
        } catch (e) {
          if (!abort.signal.aborted) setMessage(e.message);
          return;
        }
      }
      abort.signal.throwIfAborted();
      const suggestions = await withPack(async () => {
        abort.signal.throwIfAborted();
        if (!(await packStatus(pack)).complete)
          throw Error("모델을 먼저 설치해 주세요.");
        const key = await sha256(
          new TextEncoder().encode(JSON.stringify([6, draft.kind, fields, lines, allowedChoices.major])),
        );
        const cache = await getSuggestionCache(pack);
        if (Object.hasOwn(cache, key)) return cache[key];
        const text = await infer(pack, draft.kind, fields, lines, allowedChoices.major, abort.signal);
        const found = groundedSuggestions(text, fields, lines, allowedChoices.major);
        await saveSuggestionCache(pack, cache, key, found);
        return found;
      });
      abort.signal.throwIfAborted();
      const applicable = Object.fromEntries(Object.entries(suggestions).filter(
        ([key, item]) => !allowedChoices[key] || allowedChoices[key].includes(item.value)
      ));
      setExcluded([]);
      setItems(applicable);
      if (!Object.keys(applicable).length)
        setMessage("원문에서 확실한 후보를 찾지 못했어요.");
    } catch (e) {
      if (!abort.signal.aborted && e.name !== "AbortError")
        setMessage(
          e.message === "다른 화면에서 AI를 사용 중입니다."
            ? e.message
            : "AI 실행에 실패했습니다. 설정에서 호환성과 설치 상태를 확인해 주세요.",
        );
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
    setMessage("선택한 추천을 적용했어요. 저장 전에 수정할 수 있어요.");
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
        {message && <p role="status">{t(message)}{" "}
          {message.startsWith("AI 실행에 실패") && <AISettingsLink />}</p>}
      </section>}
    </>
  );
}

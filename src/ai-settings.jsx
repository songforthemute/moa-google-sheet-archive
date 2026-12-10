import React, { useEffect, useRef, useState } from "react";
import "@seed-design/css/recipes/switch.css";
import "@seed-design/css/recipes/switchmark.css";
import { Switch } from "@seed-design/react";
import { ExperimentalBadge } from "./ai-badge.jsx";
import {
  currentPack,
  modelNames,
  engineNames,
  selectionKey,
  selectPack,
} from "./ai-models.js";
import { Button, Select } from "./common.jsx";
import { usePreferences } from "./preferences.js";
import {
  bytesLabel,
  cleanPack,
  hardware,
  installPack,
  legacyBytes,
  removeLegacy,
  packStatus,
  withPack,
} from "./ai-pack.js";

export function AISettings() {
  const [pack, setPack] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      changed = false;
    const update = (changes, area) => {
      if (area === "local" && changes[selectionKey]) {
        changed = true;
        setPack(selectPack(changes[selectionKey].newValue));
      }
    };
    chrome.storage.onChanged.addListener(update);
    currentPack()
      .then((p) => {
        if (active && !changed) setPack(p);
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(update);
    };
  }, []);
  const { t } = usePreferences();
  const ready = Boolean(pack || error);
  useEffect(() => {
    if (ready && location.hash === "#device-ai") {
      document.getElementById("device-ai").scrollIntoView({ block: "start" });
      document.getElementById("ai-title").focus({ preventScroll: true });
    }
  }, [ready]);
  return (
    <section
      id="device-ai"
      className="settingsSection"
      aria-labelledby="ai-title"
    >
      <div className="aiSectionTitle">
        <h2 id="ai-title" tabIndex={-1}>{t("이 기기의 AI")}</h2>
        <ExperimentalBadge />
      </div>
      {error && <p role="alert">{error}</p>}
      {pack && <ModelSettings key={pack.id} pack={pack} />}
    </section>
  );
}
function ModelSettings({ pack }) {
  const { totalBytes } = pack;
  const [oldBytes, setOldBytes] = useState(0);
  const choose = (key, value) =>
    chrome.storage.local
      .set({
        [selectionKey]: {
          model: pack.model,
          engine: pack.engine,
          [key]: value,
        },
      })
      .catch((e) => setMessage(e.message));
  const { t } = usePreferences();
  const [status, setStatus] = useState(null),
    [hw, setHw] = useState(null);
  const [action, setAction] = useState(""),
    [done, setDone] = useState(0),
    [message, setMessage] = useState("");
  const controller = useRef(null);
  const [enabled, setEnabled] = useState(true);
  const refresh = async () => {
    const [current, old] = await Promise.all([packStatus(pack), legacyBytes()]);
    setStatus(current);
    setOldBytes(old);
  };
  useEffect(() => {
    const update = () => refresh().catch((e) => setMessage(e.message));
    update();
    chrome.storage.local
      .get("aiEnabled")
      .then(({ aiEnabled }) => setEnabled(aiEnabled !== false));
    const channel = new BroadcastChannel("moa-ai");
    channel.onmessage = update;
    const changed = (changes, area) => {
      if (
        area === "session" &&
        Object.keys(changes).some((k) => k.startsWith("aiSuggestions-"))
      )
        update();
      if (area === "local" && changes.aiEnabled)
        setEnabled(changes.aiEnabled.newValue !== false);
    };
    chrome.storage.onChanged.addListener(changed);
    window.addEventListener("focus", update);
    return () => {
      channel.close();
      chrome.storage.onChanged.removeListener(changed);
      window.removeEventListener("focus", update);
      controller.current?.abort();
    };
  }, []);
  async function run(name) {
    setAction(name);
    setMessage("");
    try {
      if (name === "check") setHw(await hardware(pack));
      else if (name === "install") {
        setDone(status?.bytes || 0);
        controller.current = new AbortController();
        await withPack(() =>
          installPack(pack, controller.current.signal, setDone),
        );
        setMessage("모델을 설치했습니다.");
      } else if (name === "legacy") {
        await withPack(removeLegacy);
        setMessage("모델을 삭제했습니다.");
      } else {
        await withPack(() => cleanPack(pack, name === "delete"));
        setMessage(
          name === "delete"
            ? "모델을 삭제했습니다."
            : "AI 캐시를 삭제했습니다.",
        );
      }
    } catch (e) {
      setMessage(
        e.name === "AbortError" ? "다운로드를 중지했습니다." : e.message,
      );
    } finally {
      if (name !== "check") {
        const channel = new BroadcastChannel("moa-ai");
        channel.postMessage("changed");
        channel.close();
      }
      controller.current = null;
      try {
        await refresh();
      } catch (e) {
        setMessage(e.message);
      }
      setAction("");
    }
  }
  const state =
    action === "install"
      ? "다운로드 중"
      : status?.complete
        ? "설치됨"
        : status?.bytes
          ? "일부 다운로드됨"
          : "설치 안 됨";
  const spaceNeeded = totalBytes - (status?.bytes || 0);
  const lacksSpace = hw?.free != null && hw.free < spaceNeeded;
  const details = hw && [
    ["GPU", hw.gpu || "—"],
    [
      "WebGPU / FP16",
      [hw.webgpu, hw.features]
        .map((ok) => t(ok ? "지원" : "미지원"))
        .join(" / "),
    ],
    ["논리 CPU", hw.cores || "—"],
    ["브라우저 추정 RAM", hw.memory ? hw.memory + " GB" : "—"],
    ["GPU 버퍼 한도", hw.maxBuffer ? bytesLabel(hw.maxBuffer) : "—"],
    [
      "저장 버퍼 바인딩 한도",
      hw.bindingLimit ? bytesLabel(hw.bindingLimit) : "—",
    ],
    ["브라우저 저장 가능 공간", hw.free == null ? "—" : bytesLabel(hw.free)],
    ...(pack.engine === "webllm"
      ? [["예상 GPU 메모리", pack.model === "qwen" ? "2.25 GB" : "3.39 GB"]]
      : [["WASM JSPI / Relaxed SIMD", t(hw.wasm ? "지원" : "미지원")]]),
  ];
  return (
    <>
      <div className="aiExplanation">
        <p>
          {t(
            "AI가 페이지에서 빈 항목의 후보를 찾아요. 잘못 고를 수 있으니 적용하기 전에 원문과 비교해 주세요.",
          )}
        </p>
        <p>
          {t(
            "추천은 이 기기에서 실행돼요. 페이지 내용과 추천 결과는 외부 AI 서버로 보내지 않아요.",
          )}
        </p>
      </div>
      <div className="aiChoices">
        <Select
          label="모델"
          value={pack.model}
          items={Object.entries(modelNames)}
          disabled={!!action}
          onChange={(v) => choose("model", v)}
        />
        <Select
          label="실행 엔진"
          value={pack.engine}
          items={Object.entries(engineNames)}
          disabled={!!action}
          onChange={(v) => choose("engine", v)}
        />
      </div>
      <p>
        {t(
          "모델을 설치하려면 인터넷 연결이 필요해요. 엔진마다 사용하는 모델 파일이 달라요.",
        )}
      </p>
      <div className="modelInfo">
        <div>
          <h3>
            {modelNames[pack.model]} · {engineNames[pack.engine]}
          </h3>
          <p>
            {t("다운로드 크기")} · {bytesLabel(totalBytes)}
            <br />
            {t("다운로드 출처")} ·{" "}
            <a href={pack.source} target="_blank" rel="noreferrer">
              Hugging Face · {pack.engine === "webllm" ? "mlc-ai" : "unsloth"}
            </a>
          </p>
        </div>
        {status && <span className="modelState">{t(state)}</span>}
      </div>
      <div className="settingActions">
        <Button disabled={!!action} onClick={() => run("check")}>
          {t("호환성 및 사양 확인")}
        </Button>
        {status &&
          !status.complete &&
          hw?.available &&
          action !== "install" && (
            <Button
              variant="neutralSolid"
              disabled={!!action || lacksSpace}
              onClick={() => run("install")}
            >
              {t(status.bytes ? "이어서 다운로드" : "모델 다운로드")}
            </Button>
          )}
      </div>
      {hw && (
        <div className="deviceDetails" role="status">
          <h3>
            {t(hw.available ? "엔진 요구 조건 충족" : "엔진 요구 조건 미충족")}
          </h3>
          <dl>
            {details.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt>{t(k)}</dt>
                <dd>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          <p>{t("실제 여유 GPU 메모리는 브라우저에서 확인할 수 없어요.")}</p>
          {lacksSpace && (
            <p className="error">{t("모델을 저장할 공간이 부족합니다.")}</p>
          )}
        </div>
      )}
      {action === "install" && (
        <div className="downloadProgress">
          <label>
            {t("모델 다운로드")} · {Math.floor((done / totalBytes) * 100)}%
            <progress value={done} max={totalBytes} />
          </label>
          <Button size="small" onClick={() => controller.current?.abort()}>
            {t("다운로드 중지")}
          </Button>
        </div>
      )}
      {status?.complete && (
        <Switch.Root
          className="modelSwitch"
          checked={enabled}
          onCheckedChange={(value) =>
            chrome.storage.local
              .set({ aiEnabled: value })
              .catch((err) => setMessage(err.message))
          }
        >
          <Switch.Label>{t("편집 화면에서 AI 추천 사용")}</Switch.Label>
          <Switch.HiddenInput />
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Root>
      )}
      {status && (
        <div className="diskRows">
          <div>
            <span>{t("모델 파일")}</span>
            <strong>{bytesLabel(status.bytes)}</strong>
            {status.complete && (
              <Button
                size="small"
                disabled={!!action}
                onClick={() => run("delete")}
              >
                {t("모델 삭제")}
              </Button>
            )}
          </div>
          <div>
            <span>{t("추천 캐시")}</span>
            <strong>{bytesLabel(status.results)}</strong>
            {!!(status.results || (status.bytes && !status.complete)) && (
              <Button
                size="small"
                disabled={!!action}
                onClick={() => run("clear")}
              >
                {t("AI 캐시 삭제")}
              </Button>
            )}
          </div>
        </div>
      )}
      {!!(status?.results || (status?.bytes && !status.complete)) && (
        <p>
          {t(
            "캐시 삭제는 임시 추천과 미완료 다운로드를 지웁니다. 설치가 끝난 모델은 모델 삭제로 지울 수 있어요.",
          )}
        </p>
      )}
      {oldBytes > 0 && (
        <div className="settingActions">
          <span>
            {t("이전 모델 파일")} · {bytesLabel(oldBytes)}
          </span>
          <Button
            size="small"
            disabled={!!action}
            onClick={() => run("legacy")}
          >
            {t("이전 모델 삭제")}
          </Button>
        </div>
      )}
      {message && (
        <p role="status" className="modelMessage">
          {t(message)}
        </p>
      )}
    </>
  );
}

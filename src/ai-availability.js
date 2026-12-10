import { useEffect, useState } from "react";
import { selectPack, selectionKey } from "./ai-models.js";
import { hardware, packStatus } from "./ai-pack.js";

const checking = { reason: "모델 상태를 확인하고 있어요." };

async function checkAvailability() {
  const prefs = await chrome.storage.local.get([selectionKey, "aiEnabled"]);
  if (prefs.aiEnabled === false) return { reason: "AI 설정에서 추천을 켜 주세요." };
  const pack = selectPack(prefs[selectionKey]);
  const status = await packStatus(pack);
  if (!status.complete) {
    return { reason: status.bytes ? "모델 다운로드를 마쳐 주세요." : "AI 설정에서 사용할 모델을 설치해 주세요." };
  }
  if (!(await hardware(pack)).available) {
    return { reason: "이 기기에서 선택한 엔진을 쓸 수 없어요. AI 설정에서 호환성을 확인해 주세요." };
  }
  return { pack, reason: "" };
}

export function useAIAvailability() {
  const [state, setState] = useState(checking);
  useEffect(() => {
    let version = 0;
    async function refresh() {
      const request = ++version;
      setState(checking);
      let next;
      try {
        next = await checkAvailability();
      } catch {
        next = { reason: "모델 상태를 확인할 수 없어요. AI 설정을 확인해 주세요." };
      }
      if (version === request) setState(next);
    }
    const changed = (changes, area) => {
      if (area === "local" && (changes.aiEnabled || changes[selectionKey])) refresh();
    };
    const channel = new BroadcastChannel("moa-ai");
    channel.onmessage = refresh;
    chrome.storage.onChanged.addListener(changed);
    refresh();
    return () => {
      version++;
      channel.close();
      chrome.storage.onChanged.removeListener(changed);
    };
  }, []);
  return state;
}

import React, { useState } from "react";
import {
  RadioGroup,
  RadioGroupField,
  RadioSelectBox,
} from "@seed-design/react";
import {
  IconFlaskLine,
  IconPencilLine,
} from "@karrotmarket/react-monochrome-icon";
import "@seed-design/css/recipes/field.css";
import "@seed-design/css/recipes/field-label.css";
import "@seed-design/css/recipes/select-box.css";
import "@seed-design/css/recipes/select-box-group.css";
import "@seed-design/css/recipes/radiomark.css";
import { AIAction } from "./ai-action.jsx";
import { Button } from "./common.jsx";
import { tabs, pageLink } from "./model.js";
import { usePreferences } from "./preferences.js";

export function ArchiveStart({ kinds, target, busy, onStart, aiReason }) {
  const [kind, setKind] = useState("");
  const { t } = usePreferences();
  const canRead = target?.id != null && (!target.url || !!pageLink(target.url));
  const ready = !busy && kinds.includes(kind);
  const reason = aiReason || (!canRead && "일반 웹페이지에서 AI 추천을 사용할 수 있어요.")
    || (!kinds.includes(kind) && "저장할 아카이브를 먼저 선택해 주세요.")
    || (busy && "페이지를 준비하고 있어요.");
  return (
    <div className="archiveStart">
      <RadioGroupField.Root
        name="archive-kind"
        value={kind}
        onValueChange={setKind}
        disabled={busy}
      >
        <RadioGroupField.Label weight="bold">
          {t("저장할 아카이브")}
        </RadioGroupField.Label>
        <RadioSelectBox.Group columns={2}>
          {kinds.map((id) => (
            <RadioSelectBox.Item
              key={id}
              value={id}
              layout="horizontal"
              footerVisibility="always"
            >
              <RadioSelectBox.Trigger>
                <RadioSelectBox.Label>{t(tabs[id])}</RadioSelectBox.Label>
                <RadioGroup.ItemControl size="medium" tone="neutral">
                  <RadioGroup.ItemIndicator />
                </RadioGroup.ItemControl>
              </RadioSelectBox.Trigger>
              <RadioSelectBox.HiddenInput aria-label={t(tabs[id])} />
            </RadioSelectBox.Item>
          ))}
        </RadioSelectBox.Group>
      </RadioGroupField.Root>
      <div className="entryActions">
        <Button
          variant="neutralSolid"
          disabled={!ready}
          onClick={() => onStart(kind, "manual")}
        >
          <IconPencilLine size={16} aria-hidden="true" />
          {t("직접 입력")}
        </Button>
        <AIAction
          reason={reason} settingsHelp={Boolean(aiReason)}
          onClick={() => onStart(kind, "ai")}
        >
          <IconFlaskLine size={16} aria-hidden="true" />
          {t("AI 추천받기 (실험)")}
        </AIAction>
      </div>
      {!canRead && (
        <p className="fieldHelp">
          {t("이 페이지에서는 직접 입력할 수 있어요.")}
        </p>
      )}
    </div>
  );
}

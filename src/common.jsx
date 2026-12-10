import { usePreferences } from "./preferences.js";
import React from "react";
import { ActionButton, Icon, Text, TextField } from "@seed-design/react";
import {
  IconBookmarkFill,
  IconChevronDownSmallLine,
} from "@karrotmarket/react-monochrome-icon";
import "@seed-design/css/recipes/text.css";
import "@seed-design/css/recipes/chip.css";
import "@seed-design/css/recipes/action-button.css";
import "@seed-design/css/recipes/text-input.css";
import "./style.css";

export function Button({ variant = "neutralWeak", size = "medium", ...rest }) {
  return <ActionButton type="button" variant={variant} size={size} {...rest} />;
}
export function IconButton({ label, icon: Glyph, variant = "ghost", size = "medium", ...props }) {
  return <Button layout="iconOnly" variant={variant} size={size} title={label} aria-label={label} {...props}>
    <Icon svg={<Glyph aria-hidden="true" />} />
  </Button>;
}
export function Logo() {
  return (
    <span className="logo">
      <IconBookmarkFill size={18} aria-hidden="true" />
    </span>
  );
}
export function Input({ label, value, onChange, suffix, extra, multiline = false, invalid = false, required = false, ...props }) {
  const { t } = usePreferences();
  const [focused, setFocused] = React.useState(false);
  const raw = value ?? "";
  const Control = multiline ? TextField.Textarea : TextField.Input;
  const display =
    suffix === "원" && !focused && /^\d+$/.test(raw)
      ? Number(raw).toLocaleString("ko-KR")
      : raw;
  return (
    <label className="field">
      <Text as="span" textStyle="t5Medium" className="labelrow">
        {t(label)}
        {required && <span className="requiredLabel">{t("필수")}</span>}
        {extra}
      </Text>
      <TextField.Root variant="outline" size="medium" invalid={invalid} required={required}>
        <Control
          aria-label={t(label)}
          {...props}
          placeholder={props.placeholder ? t(props.placeholder) : undefined}
          value={display}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <TextField.SuffixText>{t(suffix)}</TextField.SuffixText>}
      </TextField.Root>
    </label>
  );
}
export function Select({ label, value, items, onChange, disabled = false, optional = false, emptyLabel = "선택 안 함" }) {
  const { t } = usePreferences();
  return (
    <label className="field">
      <Text textStyle="t5Medium">{t(label)}</Text>
      <span className="select">
        <select
          disabled={disabled}
          aria-label={t(label)}
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
        >
          {optional && <option value="">{t(emptyLabel)}</option>}
          {items.map((x) => {
            const [id, name] = Array.isArray(x) ? x : [x, x];
            return (
              <option key={id} value={id}>
                {t(name)}
              </option>
            );
          })}
        </select>
        <IconChevronDownSmallLine size={16} aria-hidden="true" />
      </span>
    </label>
  );
}
export async function request(msg) {
  const r = await chrome.runtime.sendMessage(msg);
  if (!r || r.error)
    throw Error(r?.error || "확장과 연결할 수 없어요. 다시 열어 주세요.");
  return r.value;
}
export function sheetURL(id, gid) {
  return (
    "https://docs.google.com/spreadsheets/d/" +
    id +
    "/edit" +
    (gid != null ? "#gid=" + gid : "")
  );
}

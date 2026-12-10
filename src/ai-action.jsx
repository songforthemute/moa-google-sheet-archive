import React, { useEffect, useId, useState } from "react";
import {
  autoUpdate, flip, offset, safePolygon, shift, useDismiss, useFloating,
  useFocus, useHover, useInteractions,
} from "@floating-ui/react";
import { Button } from "./common.jsx";
import { usePreferences } from "./preferences.js";

export function AISettingsLink() {
  const { t } = usePreferences();
  return <a href="options.html#device-ai" target="_blank" rel="noreferrer">{t("AI 설정 열기")}</a>;
}

export function AIAction({ reason, children, onClick, size, settingsHelp = true }) {
  const { t } = usePreferences();
  const description = useId();
  const [open, setOpen] = useState(false);
  const disabled = Boolean(reason);
  const shown = disabled && open;
  const { refs, floatingStyles, context } = useFloating({
    open: shown, onOpenChange: setOpen, placement: "bottom", strategy: "fixed",
    middleware: [offset(5), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const hover = useHover(context, { enabled: disabled, mouseOnly: true, handleClose: safePolygon() });
  const focus = useFocus(context, { enabled: disabled });
  const dismiss = useDismiss(context, { enabled: disabled });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss]);
  useEffect(() => {
    if (!disabled) setOpen(false);
  }, [disabled]);
  return (
    <div className="aiAction" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <Button ref={refs.setReference} size={size}
        aria-disabled={disabled || undefined} data-disabled={disabled ? "" : undefined}
        aria-describedby={disabled ? description : undefined}
        {...getReferenceProps({ onClick: disabled ? () => setOpen(true) : onClick })}>
        {children}
      </Button>
      {disabled && !shown && <span id={description} hidden>{t(reason)}</span>}
      {shown && (
        <div className="aiActionHelp" ref={refs.setFloating} style={floatingStyles}
          {...getFloatingProps({onKeyDown: event => {
            if (event.key === "Escape") refs.domReference.current?.focus();
          }})}>
          <p id={description} role="tooltip">{t(reason)}</p>
          {settingsHelp && <AISettingsLink />}
        </div>
      )}
    </div>
  );
}

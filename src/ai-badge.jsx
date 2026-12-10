import React from "react";
import { Badge } from "@seed-design/react";
import { IconFlaskLine } from "@karrotmarket/react-monochrome-icon";
import "@seed-design/css/recipes/badge.css";
import { usePreferences } from "./preferences.js";

export function ExperimentalBadge() {
  const { t } = usePreferences();
  return (
    <Badge.Root tone="informative" variant="outline">
      <Badge.Prefix><IconFlaskLine size={14} aria-hidden="true" /></Badge.Prefix>
      <Badge.Label>{t("실험 기능")}</Badge.Label>
    </Badge.Root>
  );
}

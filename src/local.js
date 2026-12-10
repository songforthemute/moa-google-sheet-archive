import { columns, validateDraft, parseWon, recordName } from "./model.js";
import { findMatch } from "./sheets.js";

export const localConnection = {
  id: "local-test",
  title: "이 기기 · 테스트 기록",
  available: Object.keys(columns),
};
export function localSave(
  records,
  { draft: d, op, decision, dirty = [], expected },
) {
  validateDraft(d);
  if (records.some((r) => r.ops.includes(op.token)))
    return { reply: { ok: true }, records };
  const keys = columns[d.kind],
    map = Object.fromEntries(keys.map((k, i) => [k, i]));
  const rows = [
    [],
    [],
    ...records.map((r) =>
      r.kind === d.kind ? keys.map((k) => r.values[k]) : [],
    ),
  ];
  const found = findMatch(rows, map, d);
  const ix = found - 2;
  if (
    found >= 2 &&
    (!decision ||
      (decision === "update" &&
        JSON.stringify(records[ix].values) !== expected))
  ) {
    return {
      reply: {
        duplicate: true,
        row: found + 1,
        expected: JSON.stringify(records[ix].values),
      },
      records,
    };
  }
  if (decision === "update" && found < 2)
    throw Error("기록이 바뀌었어요. 다시 저장해 주세요.");
  const previous = decision === "update" ? records[ix] : null;
  const values = { ...previous?.values };
  for (const k of keys) {
    if (k === "discount") continue;
    if (
      previous &&
      !dirty.includes(k) &&
      !(d.kind === "food" && ["area", "menu", "cuisine"].includes(k) && !values[k] && d[k]) &&
      !(
        ["url", "name", "place", "brand", "list", "price"].includes(k) &&
        d[k] !== "" &&
        d[k] != null
      )
    )
      continue;
    values[k] =
      k === "name"
        ? recordName(d)
        : ["price", "list"].includes(k)
          ? parseWon(d[k])
          : d[k] || "";
  }
  if (keys.includes("discount"))
    values.discount =
      values.list && values.price != null
        ? Number(((1 - values.price / values.list) * 100).toFixed(2)) + "%"
        : "";
  const entry = {
    kind: d.kind,
    values,
    ops: [...(previous?.ops || []), op.token],
  };
  const next = previous
    ? records.map((r, i) => (i === ix ? entry : r))
    : [...records, entry];
  return { reply: { ok: true }, records: next };
}

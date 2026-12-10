import { shouldUpdateField } from "./record-update.js";
import { columns, validateDraft, parseWon, recordName } from "./model.js";
import { matchesRecord } from "./record-identity.js";

// The editor displays local records using the same numbering as the archive template.
const firstDisplayedRecordRow = 3;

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
  const keys = columns[d.kind];
  const matchIndex = records.findLastIndex(
    record => record.kind === d.kind && matchesRecord(record.values, d),
  );
  if (
    matchIndex >= 0 &&
    (!decision ||
      (decision === "update" &&
        JSON.stringify(records[matchIndex].values) !== expected))
  ) {
    return {
      reply: {
        duplicate: true,
        row: matchIndex + firstDisplayedRecordRow,
        expected: JSON.stringify(records[matchIndex].values),
      },
      records,
    };
  }
  if (decision === "update" && matchIndex < 0)
    throw Error("기록이 바뀌었어요. 다시 저장해 주세요.");
  const previous = decision === "update" ? records[matchIndex] : null;
  const values = { ...previous?.values };
  for (const k of keys) {
    if (k === "discount") continue;
    if (previous && !shouldUpdateField(k, d, values[k], dirty)) continue;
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
    ? records.map((r, i) => (i === matchIndex ? entry : r))
    : [...records, entry];
  return { reply: { ok: true }, records: next };
}

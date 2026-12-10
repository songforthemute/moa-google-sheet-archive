export const maxEvidenceLineLength = 200;
const maxEvidenceLength = 1350;

export function evidenceLines(candidates) {
  const lines = [];
  const seen = new Set();
  let remaining = maxEvidenceLength;
  for (const candidate of candidates) {
    const text = candidate?.trim().replace(/\s+/g, " ");
    if (!text) continue;
    const line = text.length > maxEvidenceLineLength
      ? text.slice(0, maxEvidenceLineLength - 1) + "…"
      : text;
    if (seen.has(line)) continue;
    seen.add(line);
    if (lines.length) remaining--; // Include the newline between excerpts.
    if (remaining <= 0) break;
    if (line.length > remaining) {
      lines.push(line.slice(0, remaining - 1) + "…");
      break;
    }
    lines.push(line);
    remaining -= line.length;
  }
  return lines;
}

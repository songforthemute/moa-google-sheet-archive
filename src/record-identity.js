import { adapterForURL } from "./site-registry.js";
import { canonical, pageLink, recordName } from "./model.js";

function sameRecordLink(a, b) {
  try {
    if (!a || !b) return false;
    if (adapterForURL(a) && adapterForURL(b)) return canonical(a) === canonical(b);
    return !!pageLink(a) && pageLink(a) === pageLink(b);
  } catch {
    return false;
  }
}

// Stored product names include the option text; incoming drafts keep it separate.
export function matchesRecord(stored, draft) {
  if (draft.kind === "film") return Boolean(draft.title) && stored.title === draft.title;
  if (draft.kind === "food") {
    if (sameRecordLink(stored.url, draft.url)) return true;
    return stored.place === draft.place && Boolean(stored.area) && stored.area === draft.area;
  }
  return stored.name === recordName(draft) && sameRecordLink(stored.url, draft.url);
}

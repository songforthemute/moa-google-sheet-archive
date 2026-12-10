const refreshWhenPresent = new Set(["url", "name", "place", "brand", "list", "price"]);
const fillMissingFoodFields = new Set(["area", "menu", "cuisine"]);

export function shouldUpdateField(key, draft, storedValue, dirty) {
  if (dirty.includes(key)) return true;
  const incoming = draft[key];
  if (refreshWhenPresent.has(key)) return incoming !== "" && incoming != null;
  return draft.kind === "food" && fillMissingFoodFields.has(key) && !storedValue && Boolean(incoming);
}

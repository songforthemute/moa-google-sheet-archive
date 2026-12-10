export function mergeRereadDraft(extracted, previous) {
  const draft = { ...extracted };
  if (!previous?.d) return draft;
  for (const field of previous.dirty) draft[field] = previous.d[field];
  if (draft.kind === "food") {
    // The home and menu tabs expose complementary details about the same restaurant.
    for (const field of ["place", "menu", "cuisine"]) {
      if (!previous.dirty.includes(field)) draft[field] ||= previous.d[field];
    }
  }
  return draft;
}

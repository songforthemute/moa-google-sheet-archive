// These keys are also used by drafts saved by older extension versions.
export const manualDraftKey = tabId => "free-entry:" + (tabId ?? "manual");
const pagePrefix = tabId => "draft:" + tabId + ":";
export const pageDraftKey = (tabId, url) => pagePrefix(tabId) + url;

export async function loadDraft(key) {
  return (await chrome.storage.session.get(key))[key];
}

export function storeDraft(key, snapshot) {
  return chrome.storage.session.set({ [key]: snapshot });
}

export function removeDraft(key) {
  return chrome.storage.session.remove(key);
}

export async function removeTabDrafts(tabId) {
  const session = chrome.storage.session;
  const keys = session.getKeys ? await session.getKeys() : Object.keys(await session.get(null));
  const prefix = pagePrefix(tabId);
  const owned = keys.filter(key => key === manualDraftKey(tabId) || key.startsWith(prefix));
  if (owned.length) await session.remove(owned);
}

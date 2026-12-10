import React, { useEffect, useState } from "react";

export const inPanel = location.pathname.endsWith("/panel.html");

// Mount a fresh editor for each document. In a panel the active tab can change
// without closing the extension. A popup can also read a pasted URL in another tab.
export function EditorTarget({ editor: Editor }) {
  const [target, setTarget] = useState(null);
  const [chosenTab, setChosenTab] = useState(null);
  useEffect(() => {
    let disposed = false;
    let sequence = 0;
    let windowId;
    let timer;
    async function refresh() {
      const version = ++sequence;
      const tab = chosenTab != null
        ? await chrome.tabs.get(chosenTab).catch(() => null)
        : (await chrome.tabs.query({ active: true, windowId }))[0];
      if (disposed || sequence !== version) return;
      clearTimeout(timer);
      const next = { windowId, id: tab?.id, url: tab?.url, loading: tab?.status === "loading" };
      setTarget(next);
      // Some sites keep loading third-party resources after the form is readable.
      if (next.loading) {
        timer = setTimeout(() => {
          if (!disposed && sequence === version) setTarget({ ...next, loading: false });
        }, 8000);
      }
    }
    const activated = (info) => {
      if (info.windowId === windowId && chosenTab == null) refresh();
    };
    const updated = (id, change, tab) => {
      const selected = chosenTab != null ? id === chosenTab : tab.active;
      if (selected && tab.windowId === windowId && (change.status || change.url)) refresh();
    };
    const removed = (id) => { if (id === chosenTab) setChosenTab(null); };
    chrome.windows.getCurrent().then((win) => {
      if (disposed) return;
      // A separate popup window edits the source window's active tab.
      const sourceWindow = new URLSearchParams(location.search).get("sourceWindow");
      windowId = !inPanel && /^\d+$/.test(sourceWindow || "") ? Number(sourceWindow) : win.id;
      chrome.tabs.onActivated.addListener(activated);
      chrome.tabs.onUpdated.addListener(updated);
      chrome.tabs.onRemoved.addListener(removed);
      refresh();
    });
    return () => {
      disposed = true;
      clearTimeout(timer);
      chrome.tabs.onActivated.removeListener(activated);
      chrome.tabs.onUpdated.removeListener(updated);
      chrome.tabs.onRemoved.removeListener(removed);
    };
  }, [chosenTab]);
  async function openURL(url) {
    const created = await chrome.tabs.create({ windowId: target.windowId, url, active: inPanel });
    if (!inPanel) setChosenTab(created.id);
  }
  return (
    <Editor key={JSON.stringify([target?.id, target?.url, target?.loading])}
      target={target} openURL={openURL} />
  );
}

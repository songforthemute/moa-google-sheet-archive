import { removeTabDrafts } from "./draft-session.js";
import { connect, createArchive, saveRecord } from "./sheets.js";

import { localSave, localConnection } from "./local.js";

const supportsPanel = () => typeof chrome.sidePanel?.open === "function";
const panelUnavailable = "이 브라우저 환경에서는 사이드 패널을 열 수 없어요. 팝업을 계속 사용하거나 데스크톱 Chrome 116 이상에서 열어 주세요.";

async function setToolbar(surface) {
  await chrome.action.setPopup({ popup: surface === "panel" && supportsPanel() ? "" : "popup.html" });
}
// Serialize toolbar and preference changes across settings pages and browser windows.
let surfaceQueue = Promise.resolve();
function changeSurface(task) {
  const next = surfaceQueue.then(task);
  surfaceQueue = next.catch(() => {});
  return next;
}
async function rememberSurface(surface) {
  if (surface !== "popup" && surface !== "panel") throw Error("올바른 기본 모드를 선택해 주세요.");
  if (surface === "panel" && !supportsPanel()) throw Error(panelUnavailable);
  await setToolbar(surface);
  try {
    await chrome.storage.local.set({ surface });
  } catch (error) {
    await restoreToolbar();
    throw error;
  }
}
async function restoreToolbar() {
  const { surface } = await chrome.storage.local.get("surface");
  await setToolbar(surface);
}
chrome.runtime.onInstalled.addListener(() => changeSurface(restoreToolbar));
chrome.runtime.onStartup.addListener(() => changeSurface(restoreToolbar));
chrome.action.onClicked.addListener((tab) => {
  if (supportsPanel()) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
  } else {
    setToolbar("popup").catch(console.error);
  }
});

chrome.tabs.onRemoved.addListener(id => removeTabDrafts(id).catch(console.error));

let queue = Promise.resolve();
async function openPanel(msg) {
  if (!supportsPanel()) throw Error(panelUnavailable);
  // Chrome requires the originating click. Open before any storage work or queue.
  await chrome.sidePanel.open({ windowId: msg.windowId });
  if (msg.tabId != null) await chrome.tabs.update(msg.tabId, { active: true });
  await changeSurface(() => rememberSurface("panel"));
  return true;
}
async function openOverlay({ windowId }) {
  await setToolbar("popup");
  try {
    let closeSelf = true;
    if (typeof chrome.sidePanel?.close === "function") {
      try {
        await chrome.sidePanel.close({ windowId });
        closeSelf = false;
      } catch {
        // The originating panel can close itself after a separate window opens.
      }
    }

    // A toolbar popup dismisses on blur. Never open it before closing the panel.
    if (!closeSelf && typeof chrome.action.openPopup === "function") {
      try {
        await chrome.action.openPopup({ windowId });
      } catch {
        await openOverlayWindow(windowId);
      }
    } else {
      await openOverlayWindow(windowId);
    }
    await chrome.storage.local.set({ surface: "popup" });
    return { closeSelf };
  } catch (error) {
    await restoreToolbar();
    throw error;
  }
}
function openOverlayWindow(windowId) {
  return chrome.windows.create({
    type: "popup", focused: true, width: 424, height: 650,
    url: chrome.runtime.getURL("popup.html?sourceWindow=" + windowId),
  });
}
async function handle(msg) {
  const { connection } = await chrome.storage.local.get("connection");
  if (msg.type === "local") {
    await chrome.storage.local.set({ connection: localConnection });
    return localConnection;
  }
  if (
    msg.type === "save" &&
    msg.id === localConnection.id &&
    (!connection || connection.id === msg.id)
  ) {
    const { testRecords = [] } = await chrome.storage.local.get("testRecords");
    const result = localSave(testRecords, msg);
    await chrome.storage.local.set({ testRecords: result.records });
    return result.reply;
  }
  if (msg.type === "save") {
    if (!connection || connection.id !== msg.id)
      throw Error("연결된 시트가 바뀌었어요. 팝업을 다시 열어 주세요.");
    return saveRecord({ ...msg, connection });
  }
  if (msg.type === "refreshTabs") {
    if (!connection || connection.id !== msg.id) throw Error("연결된 시트가 바뀌었어요. 팝업을 다시 열어 주세요.");
    const next = await connect(connection.id);
    await chrome.storage.local.set({connection:next});
    return next;
  }
  if (msg.type === "disconnect") {
    await chrome.storage.local.remove(["connection", "pendingArchive"]);
    await chrome.identity.clearAllCachedAuthTokens();
    return {};
  }
  const next =
    msg.type === "create" ? await createArchive() : await connect(msg.input);
  await chrome.storage.local.set({ connection: next });
  await chrome.storage.local.remove("pendingArchive");
  return next;
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (
    sender.id !== chrome.runtime.id ||
    !sender.url?.startsWith(chrome.runtime.getURL("")) ||
    !["save", "refreshTabs", "connect", "create", "disconnect", "local", "usePanel", "usePopup", "setDefaultSurface"].includes(msg.type)
  )
    return;
  let task;
  if (msg.type === "usePanel") {
    task = openPanel(msg);
  } else if (msg.type === "usePopup") {
    task = changeSurface(() => openOverlay(msg));
  } else if (msg.type === "setDefaultSurface") {
    task = changeSurface(() => rememberSurface(msg.surface));
  } else {
    task = queue.then(() => handle(msg));
    queue = task.catch(() => {});
  }
  task.then(
    (value) => reply({ value }),
    (e) => reply({ error: e.message }),
  );
  return true;
});

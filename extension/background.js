// Clicking the toolbar icon opens the Peers Leads side panel.
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {})
})
chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {})
})

// Tell the panel when the user moves to another LinkedIn page, so it can refresh.
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url || info.status === 'complete') {
    chrome.runtime.sendMessage({ type: 'tab-changed', tabId, url: tab.url }).catch(() => {})
  }
})
chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.runtime.sendMessage({ type: 'tab-changed', tabId }).catch(() => {})
})

const state = {
  isRecording: false,
  actionCount: 0,
  currentTabId: null
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'GET_STATE':
      sendResponse(state);
      break;
      
    case 'START_RECORDING':
      state.isRecording = true;
      state.actionCount = 0;
      state.currentTabId = sender.tab?.id || message.tabId;
      updateBadge('recording');
      sendResponse({ success: true, state });
      break;
      
    case 'STOP_RECORDING':
      state.isRecording = false;
      updateBadge('idle');
      sendResponse({ success: true, state });
      break;
      
    case 'INCREMENT_ACTION':
      state.actionCount++;
      updateBadge('recording');
      sendResponse({ success: true, actionCount: state.actionCount });
      break;
      
    case 'GET_SCRIPT':
      chrome.storage.local.get(['lastScript'], (result) => {
        sendResponse(result.lastScript || null);
      });
      return true;
      
    case 'SAVE_SCRIPT':
      chrome.storage.local.set({ lastScript: message.script }, () => {
        sendResponse({ success: true });
      });
      return true;
  }
});

function updateBadge(status) {
  const text = status === 'recording' ? String(state.actionCount || '') : '';
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: status === 'recording' ? '#ff0000' : '#666666' });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ 
    settings: {
      autoGenerateSelectors: true,
      includeMetadata: true,
      maxActionsPerScript: 1000
    }
  });
});

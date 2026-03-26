let currentScript = null;
let currentTabId = null;

document.addEventListener('DOMContentLoaded', async () => {
  await initState();
  setupEventListeners();
});

async function initState() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTabId = tab.id;
  
  try {
    const result = await chrome.tabs.sendMessage(tab.id, { type: 'GET_STATE' });
    updateUI(result || { isRecording: false, actionCount: 0 });
  } catch (e) {
    updateUI({ isRecording: false, actionCount: 0 });
  }
  
  try {
    const { lastScript } = await chrome.storage.local.get(['lastScript']);
    if (lastScript) {
      currentScript = lastScript;
      document.getElementById('viewScriptBtn').disabled = false;
      document.getElementById('playBtn').disabled = false;
      updateScriptInfo(lastScript);
    }
  } catch (e) {}
}

function setupEventListeners() {
  document.getElementById('recordBtn').addEventListener('click', toggleRecording);
  document.getElementById('viewScriptBtn').addEventListener('click', viewScript);
  document.getElementById('playBtn').addEventListener('click', playScript);
  
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'STATE_UPDATE') {
      updateUI(message.state);
    }
  });
}

async function toggleRecording() {
  const btn = document.getElementById('recordBtn');
  const isRecording = btn.classList.contains('active');
  
  if (isRecording) {
    await stopRecording();
  } else {
    await startRecording();
  }
}

async function startRecording() {
  try {
    await chrome.tabs.sendMessage(currentTabId, { type: 'START_RECORDING' });
    updateUI({ isRecording: true, actionCount: 0 });
  } catch (e) {
    alert('无法开始录制，请刷新页面后重试');
  }
}

async function stopRecording() {
  try {
    const response = await chrome.tabs.sendMessage(currentTabId, { type: 'STOP_RECORDING' });
    if (response && response.script) {
      currentScript = response.script;
      document.getElementById('viewScriptBtn').disabled = false;
      document.getElementById('playBtn').disabled = false;
      updateScriptInfo(currentScript);
    }
    updateUI({ isRecording: false, actionCount: 0 });
  } catch (e) {
    alert('无法停止录制');
  }
}

function updateUI(state) {
  const btn = document.getElementById('recordBtn');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const actionCount = document.getElementById('actionCount');
  
  if (state.isRecording) {
    btn.textContent = '停止录制';
    btn.classList.add('active');
    statusDot.classList.add('recording');
    statusText.textContent = '录制中...';
  } else {
    btn.textContent = '开始录制';
    btn.classList.remove('active');
    statusDot.classList.remove('recording');
    statusText.textContent = '空闲';
  }
  
  actionCount.textContent = state.actionCount || 0;
}

function updateScriptInfo(script) {
  if (!script) return;
  
  const pageUrl = document.getElementById('pageUrl');
  const duration = document.getElementById('duration');
  
  try {
    const url = new URL(script.metadata.url);
    pageUrl.textContent = url.pathname.length > 20 
      ? url.pathname.slice(0, 20) + '...' 
      : url.pathname;
  } catch {
    pageUrl.textContent = script.metadata.url.slice(0, 20) + '...';
  }
  
  const seconds = Math.round(script.metadata.duration / 1000);
  duration.textContent = seconds + '秒';
}

async function viewScript() {
  if (!currentScript) {
    const { lastScript } = await chrome.storage.local.get(['lastScript']);
    currentScript = lastScript;
  }
  
  if (currentScript) {
    const json = JSON.stringify(currentScript, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    chrome.tabs.create({ url, active: true });
  }
}

async function playScript() {
  if (!currentScript) {
    const { lastScript } = await chrome.storage.local.get(['lastScript']);
    currentScript = lastScript;
  }
  
  if (currentScript) {
    try {
      await chrome.tabs.sendMessage(currentTabId, { 
        type: 'PLAY_SCRIPT', 
        script: currentScript 
      });
      window.close();
    } catch (e) {
      alert('回放失败，请刷新页面后重试');
    }
  }
}

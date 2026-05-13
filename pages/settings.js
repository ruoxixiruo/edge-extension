// Settings page logic

document.addEventListener('DOMContentLoaded', async () => {
  // Load current settings
  const result = await chrome.storage.local.get('app_settings');
  if (result.app_settings && result.app_settings.apiKey) {
    document.getElementById('api-key').value = result.app_settings.apiKey;
    showStatus('已载入已储存的 API Key', 'success');
  }

  // Save button
  document.getElementById('btn-save').addEventListener('click', save);

  // Toggle visibility
  document.getElementById('toggle-vis').addEventListener('click', () => {
    const input = document.getElementById('api-key');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  // Word list button
  document.getElementById('btn-wordlist').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/wordlist.html') });
  });
});

async function save() {
  const apiKey = document.getElementById('api-key').value.trim();

  if (!apiKey) {
    showStatus('请输入 API Key', 'error');
    return;
  }

  if (!apiKey.startsWith('sk-')) {
    showStatus('API Key 格式可能不正确（应以 sk- 开头），请检查', 'error');
    return;
  }

  await chrome.storage.local.set({
    app_settings: { apiKey }
  });

  showStatus('✅ API Key 已成功储存', 'success');
}

function showStatus(msg, type) {
  const el = document.getElementById('status-msg');
  el.textContent = msg;
  el.className = 'status-msg ' + type;
  if (type === 'success') {
    setTimeout(() => {
      el.textContent = '';
    }, 3000);
  }
}

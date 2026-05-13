// Content script entry point
// Coordinates overlay, DOM text extraction, and DeepSeek translation

let resultPopup = null;

// ── Initialize on page load ───────────────────────────────

(function init() {
  console.log('[WordOCR v2] Content script loaded on:', window.location.href);

  if (typeof initFloating === 'function') {
    initFloating();
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleBackgroundMessage(message).then(sendResponse);
    return true;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.vocabulary_words) {
      if (typeof updateFloating === 'function') updateFloating();
    }
  });
})();

async function handleBackgroundMessage(message) {
  if (message.action === 'openOverlay') {
    await startFlow();
    return { status: 'done' };
  }
  return {};
}

// ── Main Flow ─────────────────────────────────────────────

async function startFlow() {
  try {
    // Show overlay on live page, wait for user to draw rectangle
    const result = await showOverlay();
    if (!result) return; // cancelled

    if (result.word || result.phrase) {
      const text = result.word || result.phrase;
      // Reliable detection: only very wide selections (>400px) are sentences
      const isSentence = result.width > 400;
      console.log('[WordOCR] w=%d h=%d → %s', result.width, result.height, isSentence ? 'SENTENCE' : 'WORD');

      showResultPopup('...', 'AI 查询中...', false);

      if (isSentence) {
        await translateAndSave(result.phrase);
      } else {
        await enrichAndSave(text);
      }
    } else {
      showResultPopup('✗', '未找到英文文字，请在文字上选取', true);
    }
  } catch (err) {
    console.error('[WordOCR] Flow error:', err);
    showResultPopup('✗', '发生错误: ' + err.message, true);
  }
}

async function translateAndSave(phrase) {
  console.log('[WordOCR] translateAndSave sending:', phrase);
  const result = await chrome.runtime.sendMessage({
    action: 'translatePhrase',
    text: phrase
  });
  console.log('[WordOCR] translateAndSave received:', result);

  if (result.error) {
    if (result.needSettings) {
      showResultPopup('⚙', '请先设定 API Key', true);
    } else {
      showResultPopup('✗', result.error, true);
    }
    return;
  }

  showResultPopup('译文', result.translation, false);
}

async function enrichAndSave(word) {
  console.log('[WordOCR] enrichAndSave sending:', word);
  const result = await chrome.runtime.sendMessage({
    action: 'enrichWord',
    word: word.toLowerCase()
  });
  console.log('[WordOCR] enrichAndSave received:', result);

  if (result.error) {
    if (result.needSettings) {
      showResultPopup('⚙', '请先设定 API Key', true);
    } else {
      showResultPopup('✗', result.error, true);
    }
    return;
  }

  // Save and display
  await saveWordToStorage(result);
  showResultPopup(result.word, result.translation, false);
}

// ── Storage ───────────────────────────────────────────────

async function saveWordToStorage(wordData) {
  const res = await chrome.storage.local.get('vocabulary_words');
  const words = res.vocabulary_words || [];
  const existingIndex = words.findIndex(w => w.word === wordData.word);
  const now = Date.now();

  if (existingIndex >= 0) {
    const existing = words[existingIndex];
    words[existingIndex] = { ...existing, ...wordData, pinned: existing.pinned || false, updatedAt: now };
  } else {
    words.unshift({ id: crypto.randomUUID(), ...wordData, pinned: false, createdAt: now, updatedAt: now });
  }

  await chrome.storage.local.set({ vocabulary_words: words });
}

// ── Result Popup ──────────────────────────────────────────

function showResultPopup(title, subtitle, isError) {
  removeResultPopup();

  const popup = document.createElement('div');
  popup.id = '__ocr_result_popup__';
  Object.assign(popup.style, {
    position: 'fixed', top: '16px', right: '16px', zIndex: '2147483647',
    background: isError ? '#3d1313' : '#1a1a2e',
    color: '#e0e0e0', padding: '14px 20px', borderRadius: '10px',
    fontFamily: 'system-ui, sans-serif', cursor: 'pointer',
    boxShadow: '0 4px 24px rgba(0,0,0,0.4)', minWidth: '120px', maxWidth: '340px',
    textAlign: 'center', wordBreak: 'break-word',
    opacity: '0', transition: 'opacity 0.2s'
  });

  const titleEl = document.createElement('div');
  Object.assign(titleEl.style, {
    fontSize: '22px', fontWeight: '700',
    color: isError ? '#ff6b6b' : '#ffd700', marginBottom: '2px'
  });
  titleEl.textContent = title;

  const subEl = document.createElement('div');
  Object.assign(subEl.style, {
    fontSize: '15px', color: isError ? '#ff9999' : '#aaa',
    marginTop: subtitle ? '4px' : '0'
  });
  subEl.textContent = subtitle;

  popup.appendChild(titleEl);
  popup.appendChild(subEl);

  // Click to dismiss
  popup.addEventListener('click', () => removeResultPopup());

  document.body.appendChild(popup);
  requestAnimationFrame(() => { popup.style.opacity = '1'; });

  // Success messages auto-close after 3s; errors stay until clicked
  if (!isError) {
    setTimeout(() => removeResultPopup(), 3500);
  }

  resultPopup = popup;
}

function removeResultPopup() {
  if (resultPopup) {
    const el = resultPopup;
    resultPopup = null;  // clear reference immediately
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => { el.remove(); }, 200);
  }
}

// Background Service Worker v2
// Roles: context menu, keyboard shortcut, message hub, DeepSeek API

// ── Context Menu ──────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'ocr-word',
      title: 'OCR 选取英文单字',
      contexts: ['page']
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'ocr-word') triggerOCR(tab);
});

// ── Keyboard Shortcut ─────────────────────────────────────

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'activate-ocr') triggerOCR(tab);
});

// ── Message Hub ───────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target && message.target !== 'background') return false;
  handleMessage(message).then(sendResponse);
  return true;
});

async function handleMessage(message) {
  switch (message.action) {
    case 'enrichWord':
      console.log('[WordOCR] Received enrichWord:', message.word);
      return await callDeepSeek(message.word);

    case 'translatePhrase':
      console.log('[WordOCR] Received translatePhrase:', message.text?.substring(0, 80));
      return await translateWithDeepSeek(message.text);

    case 'getWords':
      return await getWordsFromStorage();

    case 'deleteWord':
      return await deleteFromStorage(message.wordId);

    case 'togglePin':
      return await togglePinStorage(message.wordId);

    case 'getSettings':
      return await getAppSettings();

    case 'saveSettings':
      return await saveAppSettings(message.settings);

    case 'getFloatingState':
      return await getFloatState();

    case 'setFloatingState':
      return await setFloatState(message.state);

    default:
      return { error: 'Unknown action: ' + message.action };
  }
}

// ── OCR Flow ──────────────────────────────────────────────

async function triggerOCR(tab) {
  const tabId = tab?.id;
  if (!tabId) return;

  try {
    try {
      await chrome.tabs.sendMessage(tabId, { action: 'openOverlay' });
    } catch {
      // Content script not loaded — inject it
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/overlay.js', 'content/floating.js', 'content/content.js']
      });
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ['content/content.css']
      });
      await chrome.tabs.sendMessage(tabId, { action: 'openOverlay' });
    }
  } catch (err) {
    console.error('[WordOCR] triggerOCR failed:', err.message);
  }
}

// ── DeepSeek API (text only) ──────────────────────────────

async function callDeepSeek(word) {
  console.log('[WordOCR] callDeepSeek:', word);

  const settings = await getAppSettings();
  if (!settings.apiKey) {
    console.warn('[WordOCR] No API key configured');
    return { error: 'No API key configured', needSettings: true };
  }

  if (!word || word.length < 2) {
    return { error: 'Invalid word' };
  }

  const prompt = `Given the English word "${word}", provide a JSON response with:

- "word": the English word
- "translation": Chinese translation (Traditional Chinese, 繁體中文)
- "partOfSpeech": part of speech (e.g., noun, verb, adjective)
- "example": a natural English example sentence using the word
- "exampleTranslation": Chinese translation of the example (Traditional Chinese, 繁體中文)

Respond with ONLY valid JSON, no other text. Format:
{"word":"example","translation":"範例","partOfSpeech":"noun","example":"This is an example.","exampleTranslation":"這是一個範例。"}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + settings.apiKey
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }]
      }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    console.log('[WordOCR] DeepSeek response status:', response.status);

    if (!response.ok) {
      const errText = await response.text();
      console.error('[WordOCR] DeepSeek error response:', errText.substring(0, 300));
      throw new Error('API ' + response.status + ': ' + errText.substring(0, 200));
    }

    const data = await response.json();
    console.log('[WordOCR] DeepSeek choices:', data.choices?.length);
    const resultText = data.choices[0].message.content;
    console.log('[WordOCR] DeepSeek raw output:', resultText.substring(0, 200));

    const parsed = extractJSON(resultText);
    if (!parsed) throw new Error('Failed to parse JSON from API response: ' + resultText.substring(0, 100));

    console.log('[WordOCR] Parsed result:', parsed);
    return {
      word: parsed.word || word,
      translation: parsed.translation || '',
      partOfSpeech: parsed.partOfSpeech || '',
      example: parsed.example || '',
      exampleTranslation: parsed.exampleTranslation || ''
    };
  } catch (err) {
    console.error('[WordOCR] DeepSeek error:', err.message);
    if (err.name === 'AbortError') {
      return { error: 'API request timeout' };
    }
    return { error: err.message };
  }
}

// ── DeepSeek Translation (phrases / sentences) ────────────

async function translateWithDeepSeek(text) {
  console.log('[WordOCR] translateWithDeepSeek:', text?.substring(0, 80));

  const settings = await getAppSettings();
  if (!settings.apiKey) {
    return { error: 'No API key configured', needSettings: true };
  }

  if (!text || text.length < 2) {
    return { error: 'Invalid text' };
  }

  const prompt = `Translate the following English text to Traditional Chinese (繁體中文). Reply with ONLY a JSON object, no other text:
{"translation":"<繁體中文翻譯>"}

Text: "${text}"`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);

    const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + settings.apiKey
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }]
      }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const errText = await response.text();
      throw new Error('API ' + response.status + ': ' + errText.substring(0, 200));
    }

    const data = await response.json();
    const resultText = data.choices[0].message.content;
    console.log('[WordOCR] Translation raw:', resultText?.substring(0, 200));

    const parsed = extractJSON(resultText);
    if (!parsed) throw new Error('Failed to parse JSON from API response: ' + resultText?.substring(0, 100));

    return parsed;
  } catch (err) {
    console.error('[WordOCR] Translation error:', err.message);
    if (err.name === 'AbortError') return { error: 'API request timeout' };
    return { error: err.message };
  }
}

// ── JSON Extraction Helper ────────────────────────────────

function extractJSON(text) {
  if (!text) return null;

  // Strategy 1: Extract from markdown code blocks
  const mdMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (mdMatch) {
    try { return JSON.parse(mdMatch[1].trim()); } catch {}
  }

  // Strategy 2: Find balanced {...} pairs using brace counting
  const startIdx = text.indexOf('{');
  if (startIdx === -1) return null;

  let braceCount = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') braceCount++;
    if (ch === '}') {
      braceCount--;
      if (braceCount === 0) {
        const candidate = text.substring(startIdx, i + 1);
        try { return JSON.parse(candidate); } catch { return null; }
      }
    }
  }

  // Strategy 3: JSON was truncated by max_tokens — try to repair
  if (braceCount > 0) {
    let fixed = text.substring(startIdx);

    // Count unclosed strings
    let quotes = 0;
    let escd = false;
    for (const ch of fixed) {
      if (escd) { escd = false; continue; }
      if (ch === '\\') { escd = true; continue; }
      if (ch === '"') quotes++;
    }

    // If odd number of quotes, the last string is unclosed
    if (quotes % 2 !== 0) fixed += '"';
    // Close remaining braces (usually just 1)
    fixed += '}'.repeat(braceCount);

    try { return JSON.parse(fixed); } catch {}
  }

  return null;
}

// ── Storage ───────────────────────────────────────────────

async function getWordsFromStorage() {
  const result = await chrome.storage.local.get('vocabulary_words');
  return result.vocabulary_words || [];
}

async function deleteFromStorage(wordId) {
  const words = await getWordsFromStorage();
  await chrome.storage.local.set({ vocabulary_words: words.filter(w => w.id !== wordId) });
  return { success: true };
}

async function togglePinStorage(wordId) {
  const words = await getWordsFromStorage();
  const word = words.find(w => w.id === wordId);
  if (word) { word.pinned = !word.pinned; word.updatedAt = Date.now(); }
  await chrome.storage.local.set({ vocabulary_words: words });
  return { success: true, words };
}

async function getAppSettings() {
  const result = await chrome.storage.local.get('app_settings');
  return result.app_settings || { apiKey: '' };
}

async function saveAppSettings(settings) {
  await chrome.storage.local.set({ app_settings: settings });
  return { success: true };
}

async function getFloatState() {
  const result = await chrome.storage.local.get('floating_state');
  return result.floating_state || { minimized: false, visible: true };
}

async function setFloatState(state) {
  await chrome.storage.local.set({ floating_state: state });
  return { success: true };
}

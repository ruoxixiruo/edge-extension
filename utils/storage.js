// Storage utility for chrome.storage.local

const WORDS_KEY = 'vocabulary_words';
const SETTINGS_KEY = 'app_settings';
const FLOATING_KEY = 'floating_state';

async function getWords() {
  const result = await chrome.storage.local.get(WORDS_KEY);
  return result[WORDS_KEY] || [];
}

async function saveWord(wordData) {
  const words = await getWords();
  const existingIndex = words.findIndex(w => w.word === wordData.word);

  const now = Date.now();
  if (existingIndex >= 0) {
    // Update existing word, preserve pinned state and original timestamp
    const existing = words[existingIndex];
    words[existingIndex] = {
      ...existing,
      ...wordData,
      pinned: existing.pinned || false,
      updatedAt: now
    };
  } else {
    words.unshift({
      id: crypto.randomUUID(),
      ...wordData,
      pinned: false,
      createdAt: now,
      updatedAt: now
    });
  }

  await chrome.storage.local.set({ [WORDS_KEY]: words });
  return words;
}

async function deleteWord(wordId) {
  const words = await getWords();
  const filtered = words.filter(w => w.id !== wordId);
  await chrome.storage.local.set({ [WORDS_KEY]: filtered });
  return filtered;
}

async function togglePin(wordId) {
  const words = await getWords();
  const word = words.find(w => w.id === wordId);
  if (word) {
    word.pinned = !word.pinned;
    word.updatedAt = Date.now();
  }
  await chrome.storage.local.set({ [WORDS_KEY]: words });
  return words;
}

async function getSettings() {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return result[SETTINGS_KEY] || { apiKey: '' };
}

async function saveSettings(settings) {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

async function getFloatingState() {
  const result = await chrome.storage.local.get(FLOATING_KEY);
  return result[FLOATING_KEY] || { minimized: false, visible: true };
}

async function saveFloatingState(state) {
  await chrome.storage.local.set({ [FLOATING_KEY]: state });
}

async function getPinnedWords() {
  const words = await getWords();
  return words.filter(w => w.pinned);
}

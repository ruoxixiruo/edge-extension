// Word list page logic

let allWords = [];
let currentSort = 'pinned';
let searchQuery = '';
let deleteTargetId = null;

// ── Initialize ────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  await loadWords();

  // Search
  document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    renderCards();
  });

  // Sort buttons
  document.querySelectorAll('.sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentSort = btn.dataset.sort;
      renderCards();
    });
  });

  // Settings button
  document.getElementById('btn-settings').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/settings.html') });
  });

  // Delete dialog
  document.getElementById('dialog-cancel').addEventListener('click', closeDialog);
  document.getElementById('dialog-confirm').addEventListener('click', confirmDelete);
});

// Listen for storage changes to auto-refresh
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.vocabulary_words) {
    allWords = changes.vocabulary_words.newValue || [];
    renderCards();
  }
});

// ── Load ──────────────────────────────────────────────────

async function loadWords() {
  const result = await chrome.storage.local.get('vocabulary_words');
  allWords = result.vocabulary_words || [];
  renderCards();
}

// ── Render ────────────────────────────────────────────────

function renderCards() {
  const grid = document.getElementById('card-grid');
  const empty = document.getElementById('empty-state');

  let words = [...allWords];

  // Filter by search
  if (searchQuery) {
    words = words.filter(w =>
      w.word.toLowerCase().includes(searchQuery) ||
      w.translation.includes(searchQuery) ||
      (w.partOfSpeech && w.partOfSpeech.toLowerCase().includes(searchQuery))
    );
  }

  // Sort
  words.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    if (currentSort === 'newest') return (b.createdAt || 0) - (a.createdAt || 0);
    if (currentSort === 'alpha') return a.word.localeCompare(b.word);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  // Update count
  document.getElementById('word-count').textContent = `${allWords.length} 个单字`;

  if (words.length === 0) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
  } else {
    empty.classList.add('hidden');
    grid.innerHTML = words.map(w => createCardHTML(w)).join('');
    attachCardListeners();
  }
}

function createCardHTML(w) {
  return `
    <div class="card ${w.pinned ? 'pinned' : ''}" data-word-id="${w.id}">
      <div class="card-header">
        <div>
          <span class="word-main">${escapeHtml(w.word)}</span>
          ${w.partOfSpeech ? `<span class="pos-tag">${escapeHtml(w.partOfSpeech)}</span>` : ''}
        </div>
      </div>
      <div class="translation">${escapeHtml(w.translation || '')}</div>
      ${w.example ? `
        <div class="example-section">
          <div class="example-en">${escapeHtml(w.example)}</div>
          ${w.exampleTranslation ? `<div class="example-zh">${escapeHtml(w.exampleTranslation)}</div>` : ''}
        </div>
      ` : ''}
      <div class="card-actions">
        <button class="card-btn pin-btn ${w.pinned ? 'active' : ''}" data-action="pin" data-word-id="${w.id}">
          ${w.pinned ? '📌 已钉选' : '📌 钉选'}
        </button>
        <button class="card-btn delete-btn" data-action="delete" data-word-id="${w.id}">
          🗑 删除
        </button>
      </div>
    </div>
  `;
}

function attachCardListeners() {
  document.querySelectorAll('.card-btn[data-action="pin"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const wordId = btn.dataset.wordId;
      const word = allWords.find(w => w.id === wordId);
      if (word) {
        word.pinned = !word.pinned;
        word.updatedAt = Date.now();
        await chrome.storage.local.set({ vocabulary_words: allWords });
        renderCards();
      }
    });
  });

  document.querySelectorAll('.card-btn[data-action="delete"]').forEach(btn => {
    btn.addEventListener('click', () => {
      deleteTargetId = btn.dataset.wordId;
      document.getElementById('confirm-dialog').classList.remove('hidden');
    });
  });
}

// ── Delete ────────────────────────────────────────────────

function closeDialog() {
  document.getElementById('confirm-dialog').classList.add('hidden');
  deleteTargetId = null;
}

async function confirmDelete() {
  if (deleteTargetId) {
    allWords = allWords.filter(w => w.id !== deleteTargetId);
    await chrome.storage.local.set({ vocabulary_words: allWords });
    closeDialog();
    renderCards();
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

// Floating pinned-words window injected into pages via Shadow DOM

let floatingHost = null;
let floatingShadow = null;
let isMinimized = false;
let isVisible = true;
let pinnedWords = [];

// ── Initialize ────────────────────────────────────────────

function initFloating() {
  if (document.getElementById('__ocr_floating_host__')) return;

  loadFloatingState().then(() => {
    createFloatingDOM();
    loadPinnedWords();
  });
}

async function loadFloatingState() {
  const result = await chrome.storage.local.get('floating_state');
  const state = result.floating_state || {};
  isMinimized = state.minimized || false;
  isVisible = state.visible !== false;
}

async function saveFloatingState() {
  await chrome.storage.local.set({
    floating_state: { minimized: isMinimized, visible: isVisible }
  });
}

// ── Create DOM ────────────────────────────────────────────

function createFloatingDOM() {
  // Remove old host if exists
  const old = document.getElementById('__ocr_floating_host__');
  if (old) old.remove();

  floatingHost = document.createElement('div');
  floatingHost.id = '__ocr_floating_host__';
  Object.assign(floatingHost.style, {
    position: 'fixed',
    bottom: '20px',
    right: '20px',
    zIndex: '2147483645',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
    display: isVisible ? 'block' : 'none'
  });

  floatingShadow = floatingHost.attachShadow({ mode: 'open' });

  render();
  document.body.appendChild(floatingHost);
}

function render() {
  if (!floatingShadow) return;

  floatingShadow.innerHTML = `
    <style>
      .float-container {
        width: 280px;
        background: #16213e;
        border-radius: 12px;
        box-shadow: 0 4px 24px rgba(0,0,0,0.4);
        overflow: hidden;
        transition: all 0.3s ease;
      }
      .float-container.minimized {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        cursor: pointer;
      }
      .float-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 14px;
        background: #0f3460;
        cursor: move;
        user-select: none;
      }
      .minimized .float-header {
        padding: 0;
        justify-content: center;
        width: 48px;
        height: 48px;
      }
      .float-title {
        color: #e0e0e0;
        font-size: 13px;
        font-weight: 600;
      }
      .minimized .float-title {
        display: none;
      }
      .float-badge {
        background: #e94560;
        color: #fff;
        border-radius: 50%;
        width: 22px;
        height: 22px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 12px;
        font-weight: 700;
      }
      .float-actions {
        display: flex;
        gap: 6px;
      }
      .minimized .float-actions {
        display: none;
      }
      .float-btn {
        background: none;
        border: none;
        color: #aaa;
        cursor: pointer;
        font-size: 14px;
        padding: 2px 4px;
        border-radius: 4px;
        line-height: 1;
      }
      .float-btn:hover {
        color: #fff;
        background: rgba(255,255,255,0.1);
      }
      .float-body {
        max-height: 240px;
        overflow-y: auto;
        padding: 6px 0;
      }
      .minimized .float-body {
        display: none;
      }
      .float-empty {
        color: #666;
        font-size: 12px;
        text-align: center;
        padding: 16px;
      }
      .float-word-card {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 8px 14px;
        border-bottom: 1px solid rgba(255,255,255,0.05);
        transition: background 0.15s;
      }
      .float-word-card:hover {
        background: rgba(255,255,255,0.05);
      }
      .float-word {
        color: #ffd700;
        font-weight: 600;
        font-size: 14px;
      }
      .float-trans {
        color: #aaa;
        font-size: 12px;
        max-width: 140px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .float-unpin-btn {
        background: none;
        border: none;
        color: #666;
        cursor: pointer;
        font-size: 12px;
        padding: 2px 4px;
        border-radius: 4px;
      }
      .float-unpin-btn:hover {
        color: #e94560;
        background: rgba(233,69,96,0.15);
      }
    </style>
    <div class="float-container ${isMinimized ? 'minimized' : ''}" id="float-container">
      <div class="float-header" id="float-header">
        <span class="float-title">📌 钉选单字</span>
        <span class="float-badge" id="float-badge">${pinnedWords.length}</span>
        <div class="float-actions">
          <button class="float-btn" id="float-min-btn" title="缩小">▁</button>
          <button class="float-btn" id="float-close-btn" title="关闭">✕</button>
        </div>
      </div>
      <div class="float-body" id="float-body">
        ${renderWordCards()}
      </div>
    </div>
  `;

  // Attach event listeners
  const container = floatingShadow.getElementById('float-container');
  const header = floatingShadow.getElementById('float-header');
  const minBtn = floatingShadow.getElementById('float-min-btn');
  const closeBtn = floatingShadow.getElementById('float-close-btn');

  // Toggle minimized
  minBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMinimize();
  });

  // Click on minimized to expand
  container.addEventListener('click', (e) => {
    if (isMinimized && e.target === container || e.target === header) {
      toggleMinimize();
    }
  });

  // Close
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    isVisible = false;
    floatingHost.style.display = 'none';
    saveFloatingState();
  });

  // Dragging
  setupDrag(header);

  // Unpin buttons
  floatingShadow.querySelectorAll('.float-unpin-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const wordId = btn.dataset.wordId;
      unpinWord(wordId);
    });
  });
}

function renderWordCards() {
  if (pinnedWords.length === 0) {
    return '<div class="float-empty">尚无钉选单字<br>在单字列表中钉选单字</div>';
  }
  return pinnedWords.slice(0, 6).map(w => `
    <div class="float-word-card">
      <div>
        <div class="float-word">${escapeHtml(w.word)}</div>
        <div class="float-trans">${escapeHtml(w.translation)}</div>
      </div>
      <button class="float-unpin-btn" data-word-id="${w.id}" title="取消钉选">✕</button>
    </div>
  `).join('');
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ── Drag ──────────────────────────────────────────────────

function setupDrag(header) {
  let isDragging = false;
  let offsetX, offsetY;

  header.addEventListener('mousedown', (e) => {
    if (e.target.tagName === 'BUTTON') return;
    isDragging = true;
    const rect = floatingHost.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    floatingHost.style.transition = 'none';
  });

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    floatingHost.style.right = 'auto';
    floatingHost.style.bottom = 'auto';
    floatingHost.style.left = (e.clientX - offsetX) + 'px';
    floatingHost.style.top = (e.clientY - offsetY) + 'px';
  });

  document.addEventListener('mouseup', () => {
    isDragging = false;
  });
}

// ── Minimize ──────────────────────────────────────────────

function toggleMinimize() {
  isMinimized = !isMinimized;
  saveFloatingState();
  render();
}

// ── Load & Update ─────────────────────────────────────────

async function loadPinnedWords() {
  const result = await chrome.storage.local.get('vocabulary_words');
  const words = result.vocabulary_words || [];
  pinnedWords = words.filter(w => w.pinned);
  if (floatingShadow) render();
}

async function updateFloating() {
  await loadPinnedWords();
}

async function unpinWord(wordId) {
  const result = await chrome.storage.local.get('vocabulary_words');
  const words = result.vocabulary_words || [];
  const word = words.find(w => w.id === wordId);
  if (word) word.pinned = false;
  await chrome.storage.local.set({ vocabulary_words: words });
  await loadPinnedWords();
}

// Expose for external show/hide control
function showFloating() {
  isVisible = true;
  if (floatingHost) {
    floatingHost.style.display = 'block';
  }
  saveFloatingState();
  loadPinnedWords();
}

function hideFloating() {
  isVisible = false;
  if (floatingHost) {
    floatingHost.style.display = 'none';
  }
  saveFloatingState();
}

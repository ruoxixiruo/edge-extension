// Transparent overlay for word selection on live page
// User draws a rectangle, we extract text directly from DOM at that position

function showOverlay() {
  return new Promise((resolve) => {
    let startX, startY, rectEl;
    let isDrawing = false;
    let resolved = false;

    // Create overlay container
    const overlay = document.createElement('div');
    overlay.id = '__ocr_overlay__';
    Object.assign(overlay.style, {
      position: 'fixed',
      top: '0', left: '0',
      width: '100vw', height: '100vh',
      zIndex: '2147483646',
      cursor: 'crosshair',
      userSelect: 'none',
      background: 'rgba(0,0,0,0.3)'
    });

    // Selection rectangle
    rectEl = document.createElement('div');
    Object.assign(rectEl.style, {
      position: 'absolute',
      border: '3px solid #ffd700',
      background: 'rgba(255,215,0,0.12)',
      pointerEvents: 'none',
      display: 'none'
    });
    overlay.appendChild(rectEl);

    // Hint text
    const hint = document.createElement('div');
    hint.textContent = '拖曳选取英文单字 | ESC 取消';
    Object.assign(hint.style, {
      position: 'absolute', bottom: '24px', left: '50%', transform: 'translateX(-50%)',
      color: '#fff', fontSize: '14px', fontFamily: 'system-ui, sans-serif',
      background: 'rgba(0,0,0,0.7)', padding: '8px 16px', borderRadius: '20px',
      pointerEvents: 'none'
    });
    overlay.appendChild(hint);

    // ── Event handlers ──────────────────────────────────

    function onMouseDown(e) {
      if (e.button !== 0) return;
      isDrawing = true;
      startX = e.clientX;
      startY = e.clientY;
      rectEl.style.display = 'block';
      rectEl.style.left = startX + 'px';
      rectEl.style.top = startY + 'px';
      rectEl.style.width = '0px';
      rectEl.style.height = '0px';
    }

    function onMouseMove(e) {
      if (!isDrawing) return;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      rectEl.style.left = x + 'px';
      rectEl.style.top = y + 'px';
      rectEl.style.width = w + 'px';
      rectEl.style.height = h + 'px';
    }

    function onMouseUp(e) {
      if (!isDrawing) return;
      isDrawing = false;

      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);

      if (w < 10 || h < 10) return;

      // Hide overlay to access the page content underneath
      overlay.style.display = 'none';
      const extracted = extractTextFromRect(x, y, w, h);

      cleanup();
      resolved = true;
      resolve({ x, y, width: w, height: h, word: extracted.word, phrase: extracted.phrase });
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') { cleanup(); resolved = true; resolve(null); }
    }

    function onContextMenu(e) {
      e.preventDefault();
      cleanup();
      resolved = true;
      resolve(null);
    }

    function cleanup() {
      overlay.removeEventListener('mousedown', onMouseDown);
      overlay.removeEventListener('mousemove', onMouseMove);
      overlay.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('keydown', onKeyDown);
      overlay.removeEventListener('contextmenu', onContextMenu);
      overlay.remove();
    }

    overlay.addEventListener('mousedown', onMouseDown);
    overlay.addEventListener('mousemove', onMouseMove);
    overlay.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keydown', onKeyDown);
    overlay.addEventListener('contextmenu', onContextMenu);

    document.body.appendChild(overlay);
  });
}

// ── DOM Text Extraction ──────────────────────────────────

function extractTextFromRect(rectX, rectY, rectW, rectH) {
  const centerX = rectX + rectW / 2;
  const centerY = rectY + rectH / 2;

  // 1. Horizontal scan across the rectangle to find the word that spans most of it
  const midY = rectY + rectH / 2;
  const samples = 15;
  const votes = {};
  for (let i = 0; i <= samples; i++) {
    const sx = rectX + (rectW * i) / samples;
    const w = tryGetWordAtPoint(sx, midY);
    if (w) votes[w] = (votes[w] || 0) + 1;
  }
  const word = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  // 2. Build phrase from the containing text element (for sentence translation)
  let phrase = '';
  const el = document.elementFromPoint(centerX, centerY);
  if (el) {
    let parent = el;
    for (let i = 0; i < 5 && parent; i++) {
      if (['P', 'DIV', 'ARTICLE', 'SECTION', 'LI', 'TD', 'H1', 'H2', 'H3', 'SPAN'].includes(parent.tagName)) {
        const t = (parent.textContent || '').trim();
        if (t.length > 10) { phrase = t.substring(0, 600); break; }
      }
      parent = parent.parentElement;
    }
  }
  if (!phrase) phrase = tryGetTextAtPoint(centerX, centerY) || '';

  // 3. Last resort: elementFromPoint
  if (!word && !phrase) {
    const el = document.elementFromPoint(centerX, centerY);
    if (el) {
      const text = (el.textContent || '').trim();
      if (text) {
        phrase = text.substring(0, 200);
        const m = text.match(/[a-zA-Z]{2,}/);
        if (m) word = m[0].toLowerCase();
      }
    }
  }

  console.log('[WordOCR] word:', word, 'phrase:', phrase?.substring(0, 60));
  return { word, phrase };
}

// Get the SINGLE WORD at a specific point
function tryGetWordAtPoint(x, y) {
  try {
    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(x, y);
      if (range && range.startContainer.nodeType === Node.TEXT_NODE) {
        const text = range.startContainer.textContent;
        const offset = range.startOffset;
        // Extract the word at this exact offset
        const pos = Math.max(0, Math.min(offset, text.length));
        const before = text.substring(0, pos);
        const after = text.substring(pos);
        const beforeMatch = before.match(/([a-zA-Z]+)$/);
        const afterMatch = after.match(/^([a-zA-Z]+)/);
        const w = (beforeMatch ? beforeMatch[1] : '') + (afterMatch ? afterMatch[1] : '');
        if (w && w.length >= 2) return w.toLowerCase();
      }
    }
  } catch {}
  return null;
}

function rectsOverlap(a, b) {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

function tryGetTextAtPoint(x, y) {
  try {
    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(x, y);
      if (range && range.startContainer.nodeType === Node.TEXT_NODE) {
        return getTextSnippetAtOffset(range.startContainer.textContent, range.startOffset);
      }
    }
    if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos && pos.offsetNode && pos.offsetNode.nodeType === Node.TEXT_NODE) {
        return getTextSnippetAtOffset(pos.offsetNode.textContent, pos.offset);
      }
    }
  } catch {}
  return null;
}

function getTextSnippetAtOffset(text, offset) {
  if (!text) return null;
  const pos = Math.max(0, Math.min(offset, text.length));

  // Expand to include surrounding context (a few words before and after)
  const start = Math.max(0, pos - 40);
  const end = Math.min(text.length, pos + 40);
  let snippet = text.substring(start, end);

  // Trim to word boundaries
  snippet = snippet.replace(/^[^a-zA-Z0-9]+/, '').replace(/[^a-zA-Z0-9]+$/, '');

  return snippet || null;
}

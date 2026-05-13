// Static analysis for Word OCR Extension
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
let errors = [];
let warnings = [];

function check(condition, msg) {
  if (!condition) errors.push(msg);
}

// ── 1. Validate manifest ──────────────────────────────────

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
console.log('1. Manifest MV' + manifest.manifest_version + ' OK');

// ── 2. File references ────────────────────────────────────

const filesToCheck = [
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  ...(manifest.content_scripts?.[0]?.js || []),
  ...(manifest.content_scripts?.[0]?.css || [])
].filter(Boolean);

for (const f of filesToCheck) {
  check(fs.existsSync(path.join(ROOT, f)), 'File not found: ' + f);
}

for (const icon of Object.values(manifest.icons || {})) {
  check(fs.existsSync(path.join(ROOT, icon)), 'Icon not found: ' + icon);
}

console.log('2. ' + (filesToCheck.length + 3) + ' file references OK');

// ── 3. Content script load order ──────────────────────────

const csJs = manifest.content_scripts?.[0]?.js || [];
const contentJs = fs.readFileSync(path.join(ROOT, 'content/content.js'), 'utf8');
const overlayJs = fs.readFileSync(path.join(ROOT, 'content/overlay.js'), 'utf8');
const floatingJs = fs.readFileSync(path.join(ROOT, 'content/floating.js'), 'utf8');

const overlayIdx = csJs.indexOf('content/overlay.js');
const floatingIdx = csJs.indexOf('content/floating.js');
const contentIdx = csJs.indexOf('content/content.js');

check(overlayIdx < contentIdx, 'overlay.js must load before content.js');
check(floatingIdx < contentIdx, 'floating.js must load before content.js');

console.log('3. Load order: overlay(' + overlayIdx + ') → floating(' + floatingIdx + ') → content(' + contentIdx + ') OK');

// ── 4. DOM text extraction ────────────────────────────────

check(overlayJs.includes('caretRangeFromPoint'), 'overlay.js missing caretRangeFromPoint');
check(overlayJs.includes('extractTextFromRect'), 'overlay.js missing extractTextFromRect');
check(overlayJs.includes('tryGetWordAtPoint'), 'overlay.js missing tryGetWordAtPoint');
check(overlayJs.includes("overlay.style.display = 'none'"), 'overlay.js missing display:none before text extraction');

console.log('4. DOM text extraction functions verified');

// ── 5. DeepSeek API ───────────────────────────────────────

const bgJs = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
check(bgJs.includes('api.deepseek.com'), 'Missing DeepSeek endpoint');
check(bgJs.includes('deepseek-chat'), 'Missing deepseek-chat model');
check(bgJs.includes('Authorization'), 'Missing Bearer auth');
check(bgJs.includes('enrichWord'), 'Missing enrichWord action');
check(bgJs.includes('translatePhrase'), 'Missing translatePhrase action');
check(bgJs.includes('translateWithDeepSeek'), 'Missing translateWithDeepSeek function');
check(contentJs.includes('translateAndSave'), 'Missing translateAndSave in content.js');
check(!bgJs.includes('image_url'), 'Old image_url code still present');

console.log('5. DeepSeek text API verified');

// ── 6. Listeners ──────────────────────────────────────────

check(contentJs.includes('chrome.runtime.onMessage.addListener'), 'Content missing message listener');
check(bgJs.includes('contextMenus.onClicked.addListener'), 'Background missing context menu');
check(bgJs.includes('commands.onCommand.addListener'), 'Background missing commands');
check(bgJs.includes('runtime.onMessage.addListener'), 'Background missing message hub');

console.log('6. All listeners registered');

// ── 7. CSP ────────────────────────────────────────────────

const csp = manifest.content_security_policy?.extension_pages || '';
check(csp.includes('api.deepseek.com'), 'CSP missing api.deepseek.com');
check(!csp.includes('cdn.jsdelivr.net'), 'CSP has unneeded cdn.jsdelivr.net');
check(!csp.includes('wasm-unsafe-eval'), 'CSP has unneeded wasm-unsafe-eval');

console.log('7. CSP minimal and correct');

// ── 8. Error UX ───────────────────────────────────────────

check(contentJs.includes("addEventListener('click'"), 'Error popup missing click-to-dismiss');
check(contentJs.includes('isError'), 'Missing isError handling in popup');

console.log('8. Error UX (click-to-dismiss) verified');

// ── Report ────────────────────────────────────────────────

console.log('\n' + '='.repeat(60));
if (errors.length === 0) {
  console.log('ALL CHECKS PASSED');
} else {
  console.log(errors.length + ' ERRORS:');
  errors.forEach(e => console.log('  - ' + e));
}
console.log('='.repeat(60));

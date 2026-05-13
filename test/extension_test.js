// Playwright test script for the Edge Extension
const { chromium } = require('playwright');
const path = require('path');

const EXTENSION_PATH = path.resolve(__dirname, '..');

async function main() {
  console.log('Launching Chromium with extension...\n');

  const context = await chromium.launchPersistentContext('', {
    headless: false,
    args: [
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`
    ]
  });

  // Collect console messages from all pages
  const messages = [];
  context.on('page', (page) => {
    page.on('console', (msg) => {
      messages.push({ type: msg.type(), text: msg.text(), url: page.url() });
    });
    page.on('pageerror', (err) => {
      messages.push({ type: 'pageError', text: err.message, url: page.url() });
    });
  });

  // Wait for the extension background page to be ready
  // In MV3, the service worker is the background
  let serviceWorker;
  const swTarget = await context.waitForEvent('serviceworker');
  serviceWorker = swTarget;
  console.log('Service worker registered:', swTarget.url());

  // Give extension time to initialize
  await new Promise(r => setTimeout(r, 1000));

  // Create a test page with English text
  const page = await context.newPage();
  await page.setContent(`
    <!DOCTYPE html>
    <html><body>
      <h1>Test Page</h1>
      <p>This is an example English word on the page.</p>
    </body></html>
  `);

  console.log('Test page loaded:', page.url());

  // Wait for content script to initialize
  await new Promise(r => setTimeout(r, 1500));

  // Check for the floating window (content script indicator)
  const floatingHost = await page.evaluate(() => {
    return !!document.getElementById('__ocr_floating_host__');
  });
  console.log('Floating host injected:', floatingHost);

  // Print all collected messages
  console.log('\n--- Console Messages ---');
  for (const msg of messages) {
    console.log(`[${msg.type}] ${msg.text}`);
  }

  // Check for errors
  const errors = messages.filter(m => m.type === 'error' || m.type === 'pageError');
  const wordOcrMsgs = messages.filter(m => m.text.includes('[WordOCR]'));

  console.log('\n--- Summary ---');
  console.log('Total console messages:', messages.length);
  console.log('WordOCR messages:', wordOcrMsgs.length);
  console.log('Errors:', errors.length);

  if (errors.length > 0) {
    console.log('ERRORS FOUND:');
    errors.forEach(e => console.log(' ', e.text));
  }

  if (wordOcrMsgs.length > 0) {
    console.log('WordOCR messages found - extension is running!');
  } else if (errors.length === 0) {
    console.log('No WordOCR messages but also no errors - extension may be idle');
  }

  await context.close();
  console.log('\nDone.');
}

main().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});

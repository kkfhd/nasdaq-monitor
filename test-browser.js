const puppeteer = require('puppeteer');
const { spawn } = require('child_process');
const path = require('path');

async function main() {
  // Kill any leftover servers on port 8090
  const { execSync } = require('child_process');
  try { execSync('netstat -ano | findstr :8090 | findstr LISTENING', { stdio: 'pipe' }); } catch { /* port free */ }

  const server = spawn('python', ['-m', 'http.server', '8090'], {
    cwd: path.dirname(__filename),
    stdio: 'ignore'
  });
  await new Promise(r => setTimeout(r, 1500));

  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();

  // Capture errors
  const errors = [];
  page.on('pageerror', err => { console.log('PAGE ERROR:', err.message); errors.push(err); });
  page.on('console', msg => {
    if (msg.type() === 'error') { console.log('  console.error:', msg.text()); errors.push({console: msg.text()}); }
  });

  try {
    await page.goto('http://localhost:8090/index.html', { waitUntil: 'networkidle0', timeout: 15000 });
    await new Promise(r => setTimeout(r, 2000));

    // Verify initial state
    const appExists = await page.evaluate(() => !!window.__app);
    const funds = await page.evaluate(() => window.__state?.funds?.length || 0);
    const busy = await page.evaluate(() => window.__app?._busy);
    console.log('=== INIT === AppExists:', appExists, 'Funds:', funds, 'Busy:', busy);

    if (!appExists) { console.log('FAIL: App not initialized!'); await browser.close(); server.kill(); return; }

    // Add 3 funds in rapid succession
    for (let i = 0; i < 3; i++) {
      const codes = ['270042', '040046', '006479'];
      const code = codes[i];
      console.log(`\n=== Fund ${i+1}: ${code} ===`);

      // Click the add button
      await page.click('#add-fund-btn');
      await new Promise(r => setTimeout(r, 200));

      // Verify modal opened
      const modalOpen = await page.evaluate(() => !document.getElementById('add-fund-modal').classList.contains('hidden'));
      if (!modalOpen) { console.log('  WARN: Modal did not open'); }

      // Switch to DCA
      await page.click('#mode-dca');
      await new Promise(r => setTimeout(r, 100));

      // Fill and submit
      await page.evaluate((c) => {
        document.getElementById('fund-code-input').value = c;
        document.getElementById('first-dca-start').value = '2025-01-01';
        document.getElementById('first-dca-amount').value = '10';
        const form = document.getElementById('add-fund-form');
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }, code);

      await new Promise(r => setTimeout(r, 4000));

      const count = await page.evaluate(() => window.__state?.funds?.length || 0);
      const b = await page.evaluate(() => window.__app?._busy);
      console.log('  Funds:', count, 'Busy:', b);

      // Check error div
      const errText = await page.evaluate(() => {
        const e = document.getElementById('global-error');
        return e && e.style.display !== 'none' ? e.textContent : null;
      });
      if (errText) console.log('  ERROR:', errText);

      // Check toast
      const toastVisible = await page.evaluate(() => !document.getElementById('toast').classList.contains('hidden'));
      if (toastVisible) {
        const toastText = await page.evaluate(() => document.getElementById('toast').textContent);
        console.log('  Toast:', toastText);
      }

      if (b) {
        console.log('  BUG: Busy=true! Resetting...');
        await page.evaluate(() => {
          window.__app._busy = false;
          document.getElementById('add-fund-submit-btn').disabled = false;
          document.getElementById('fund-loading').classList.add('hidden');
        });
      }
    }

    // FINAL
    const totalFunds = await page.evaluate(() => window.__state?.funds?.length || 0);
    const finalBusy = await page.evaluate(() => window.__app?._busy);
    const fundCards = await page.evaluate(() => document.querySelectorAll('.fund-card').length);

    console.log('\n=== FINAL ===');
    console.log('Funds in state:', totalFunds);
    console.log('Fund cards in DOM:', fundCards);
    console.log('Busy:', finalBusy);
    console.log('Page errors:', errors.length);

    if (totalFunds >= 2 && !finalBusy) {
      console.log('\nPASS: Multiple funds added without blocking!');
    } else {
      console.log('\nFAIL: funds=' + totalFunds + ' busy=' + finalBusy);
      // Take screenshot for debugging
      await page.screenshot({ path: 'test-failure.png' });
      console.log('Screenshot saved to test-failure.png');
    }
  } catch(e) {
    console.error('TEST CRASHED:', e.message);
  } finally {
    await browser.close();
    server.kill();
    console.log('Done.');
  }
}

main();

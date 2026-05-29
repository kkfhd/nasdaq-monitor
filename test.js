// Comprehensive test: simulate adding multiple funds
const { JSDOM } = require('jsdom');
const fs = require('fs');

const html = fs.readFileSync('index.html', 'utf8');

const dom = new JSDOM(html, {
  url: 'http://localhost:8088/index.html',
  runScripts: 'dangerously',
  pretendToBeVisual: true
});

const { window } = dom;
const { document } = window;

const errors = [];
window.console.error = (...args) => { errors.push(args.join(' ')); };

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function test() {
  await sleep(1000);

  console.log('=== Test 1: Initial state ===');
  if (!window.state) { console.log('FAIL: state not initialized'); return; }
  console.log('Funds:', window.state.funds.length);
  console.log('Busy:', window.App._busy);
  if (errors.length > 0) console.log('Errors:', errors);

  const addBtn = document.getElementById('add-fund-btn');
  const form = document.getElementById('add-fund-form');

  // Test: Add 3 funds in rapid succession
  for (let i = 0; i < 3; i++) {
    const codes = ['270042', '040046', '006479'];
    const code = codes[i];
    console.log(`\n=== Round ${i+1}: Adding ${code} ===`);

    addBtn.click();
    await sleep(100);

    const modal = document.getElementById('add-fund-modal');
    console.log('Modal open:', !modal.classList.contains('hidden'));

    // Use DCA mode
    document.getElementById('mode-dca').click();
    await sleep(50);

    document.getElementById('fund-code-input').value = code;
    document.getElementById('first-dca-start').value = '2025-01-01';
    document.getElementById('first-dca-amount').value = '10';

    console.log('Busy before submit:', window.App._busy);

    const submitEvent = new window.Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submitEvent);
    await sleep(2000);

    console.log('Funds count:', window.state.funds.length);
    console.log('Busy after submit:', window.App._busy);
    console.log('Modal hidden:', modal.classList.contains('hidden'));

    if (window.App._busy) {
      console.log('BUG: Busy flag stuck at true!');
      // Force reset
      window.App._busy = false;
      const sbtn = document.getElementById('add-fund-submit-btn');
      if (sbtn) sbtn.disabled = false;
    }
  }

  console.log('\n=== FINAL ===');
  console.log('Total funds:', window.state.funds.length);
  console.log('Busy:', window.App._busy);
  console.log('Errors:', errors.length);
  if (errors.length > 0) errors.forEach(e => console.log(' ', e));

  const globalErr = document.getElementById('global-error');
  if (globalErr && globalErr.style.display !== 'none') {
    console.log('Global error div:', globalErr.textContent);
  }

  if (window.state.funds.length === 3 && !window.App._busy) {
    console.log('\nPASS: All 3 funds added, no blocking!');
  } else {
    console.log('\nFAIL: Expected 3 funds and busy=false, got', window.state.funds.length, 'funds, busy=', window.App._busy);
  }
}

test().catch(e => console.error('CRASH:', e.message));

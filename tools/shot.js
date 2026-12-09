// Captures iPhone : node tools/shot.js <url> <out.png> [portrait|landscape] [script js à exécuter]
const { chromium, devices } = require('playwright');
(async () => {
  const [url, out, orient = 'portrait', js] = process.argv.slice(2);
  const b = await chromium.launch();
  const d = { ...devices['iPhone 13'] };
  if (orient === 'landscape') d.viewport = { width: d.viewport.height, height: d.viewport.width };
  const p = await (await b.newContext(d)).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(500);
  if (js) { await p.evaluate(js); await p.waitForTimeout(1200); }
  await p.screenshot({ path: out });
  if (errs.length) console.log('ERREURS:', errs.join('\n'));
  await b.close();
})();

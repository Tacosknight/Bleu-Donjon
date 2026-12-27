'use strict';
// Sonde temporaire : dans quels cas un appui qui suit un glissement ne donne pas de clic.
const { test, devices } = require('@playwright/test');
const PAGE = '<meta name=viewport content="width=device-width,initial-scale=1"><body style="margin:0"><canvas width=800 height=600 style="touch-action:none;display:block"></canvas><button style="width:200px;height:80px">B</button><script>n=0;document.querySelector("button").onclick=()=>n++</script>';
test('sonde', async ({ browser }) => {
  const { defaultBrowserType: _, ...ipad } = devices['iPad Mini landscape'];
  const out = [`version ${browser.version()}`];
  for (const [name, prior, wait, gap, rest] of [['sans glissement', false, 0, 0, 0], ['rapide puis 0 ms', true, 0, 0, 0], ['rapide puis 150 ms', true, 150, 0, 0], ['rapide puis 400 ms', true, 400, 0, 0], ['rapide puis 1500 ms', true, 1500, 0, 0], ['lent, sans arrêt', true, 0, 16, 0], ['lent, arrêt 120 ms', true, 0, 16, 120], ['rapide, arrêt 120 ms', true, 0, 0, 120]]) {
    const results = [];
    for (let i = 0; i < 3; i++) {
      const context = await browser.newContext(ipad), page = await context.newPage();
      await page.setContent(PAGE);
      const cdp = await context.newCDPSession(page);
      const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
      if (prior) {
        await send('touchStart', [{ x: 300, y: 300, id: 0 }]);
        for (let k = 1; k <= 8; k++) { await send('touchMove', [{ x: 300 + k * 12, y: 300 + k * 6, id: 0 }]); if (gap) await page.waitForTimeout(gap); }
        if (rest) await page.waitForTimeout(rest);
        await send('touchEnd', []);
      }
      if (wait) await page.waitForTimeout(wait);
      await page.locator('button').tap();
      await page.waitForTimeout(400);
      const first = await page.evaluate(() => n);
      await page.locator('button').tap();
      await page.waitForTimeout(400);
      results.push(`${first}/${await page.evaluate(() => n)}`);
      await context.close();
    }
    out.push(`${name} : ${results.join(' ')}`);
  }
  console.log(`SONDE ${out.join(' | ')}`);
});

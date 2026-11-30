// History chart performance under 4x CPU throttle, measured on the test build.
// Usage: npm run perf   (builds dist-test/ and serves it), or node e2e/perf.cjs [appBaseUrl]
// Headless Chromium rasterizes the 2D canvas in software on the main thread, so 'all main-thread tasks'
// includes raster work a desktop GPU would do elsewhere; 'script' is the comparable number.
//
// (a)/(b) per appended sample at 3,600 and 86,400 samples: CDP Performance metrics deltas over K samples,
//         each appended through the real reducer (window.__atorchHistory, test build only) and followed by
//         two animation frames, so the chart's setData/draw frame is included.
// (c) pointer scrub across the Energy plot: frames delivered, long tasks, script time per move.
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { createServer } = require('./serve.cjs');

const SIZES = [3600, 86400];
const K = 60;
const MOVES = 200;

const metrics = async (cdp) => {
  const { metrics: list } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(list.map((m) => [m.name, m.value]));
};
const delta = (a, b, key) => (b[key] - a[key]) * 1000; // ms

async function appUrl() {
  if (process.argv[2]) return { url: process.argv[2], close: () => {} };
  const server = createServer(path.resolve(__dirname, '../dist-test'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

(async () => {
  const app = await appUrl();
  const APP = app.url;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  await page.goto(`${APP}?state=live&meter=usb`);
  await page.waitForFunction(() => !!window.__atorchHistory);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => {
    window.__longTasks = [];
    new PerformanceObserver((list) => window.__longTasks.push(...list.getEntries().map((e) => e.duration))).observe({ type: 'longtask', buffered: false });
  });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  for (const size of SIZES) {
    const loadStart = Date.now();
    await page.evaluate((n) => window.__atorchHistory.load(n), size);
    await frames();
    const loadMs = Date.now() - loadStart;
    await page.waitForTimeout(500);

    // (a)/(b): K appends, each with two frames.
    await page.evaluate(() => (window.__longTasks.length = 0));
    const before = await metrics(cdp);
    const sync = await page.evaluate(async (k) => {
      const times = [];
      for (let i = 0; i < k; i++) {
        const t0 = performance.now();
        window.__atorchHistory.append();
        times.push(performance.now() - t0);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      times.sort((x, y) => x - y);
      return { median: times[Math.floor(k / 2)], max: times[k - 1] };
    }, K);
    const after = await metrics(cdp);
    const long = await page.evaluate(() => window.__longTasks.slice());
    console.log(
      `(${size === 3600 ? 'a' : 'b'}) ${size} samples, 4x throttle, ${K} appends: ` +
        `script ${(delta(before, after, 'ScriptDuration') / K).toFixed(2)} ms/sample, ` +
        `all main-thread tasks ${(delta(before, after, 'TaskDuration') / K).toFixed(2)} ms/sample ` +
        `(layout ${(delta(before, after, 'LayoutDuration') / K).toFixed(2)}, style ${(delta(before, after, 'RecalcStyleDuration') / K).toFixed(2)}); ` +
        `dispatch+React sync part median ${sync.median.toFixed(2)} ms, max ${sync.max.toFixed(2)} ms; ` +
        `long tasks ${long.length}${long.length ? ` (max ${Math.max(...long).toFixed(0)} ms)` : ''}; initial load+draw ${loadMs} ms`,
    );

    // (c): scrub across the Energy plot.
    const box = await page.locator('.chart-row[data-key="wh"] .plot').boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 20, y);
    await frames();
    await page.evaluate(() => {
      window.__longTasks.length = 0;
      window.__frames = 0;
      const tick = () => {
        window.__frames++;
        window.__raf = requestAnimationFrame(tick);
      };
      window.__raf = requestAnimationFrame(tick);
      window.__scrubStart = performance.now();
    });
    const m0 = await metrics(cdp);
    for (let i = 0; i < MOVES; i++) await page.mouse.move(box.x + 20 + ((box.width - 80) * i) / (MOVES - 1), y);
    await frames();
    const m1 = await metrics(cdp);
    const scrub = await page.evaluate(() => {
      cancelAnimationFrame(window.__raf);
      const seconds = (performance.now() - window.__scrubStart) / 1000;
      return { frames: window.__frames, seconds, long: window.__longTasks.slice(), label: document.getElementById('chart-time').textContent };
    });
    await page.mouse.move(box.x + box.width / 2, box.y - 40);
    console.log(
      `(c) scrub at ${size} samples, ${MOVES} pointer moves in ${scrub.seconds.toFixed(2)} s: ${scrub.frames} frames ` +
        `(${(scrub.frames / scrub.seconds).toFixed(0)} fps), script ${(delta(m0, m1, 'ScriptDuration') / MOVES).toFixed(2)} ms/move, ` +
        `tasks ${(delta(m0, m1, 'TaskDuration') / MOVES).toFixed(2)} ms/move, long tasks ${scrub.long.length}` +
        `${scrub.long.length ? ` (max ${Math.max(...scrub.long).toFixed(0)} ms)` : ''}; last label "${scrub.label}"`,
    );
  }
  await browser.close();
  app.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

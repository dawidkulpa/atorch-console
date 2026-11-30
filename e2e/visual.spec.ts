import { expect, test } from './fixtures';

const STATUSES = ['unsupported', 'idle', 'picking', 'cancelled', 'waiting', 'live', 'lost', 'failed'];
const VIEWPORTS = [
  { name: '1440', width: 1440, height: 1000 },
  { name: '390', width: 390, height: 844 },
];

interface View {
  state: string;
  meter: string;
  /** Sample pinned with the keyboard. */
  cursor?: number;
  /** Samples near the largest values of the meter kind. */
  max?: boolean;
}
const VIEWS: View[] = [
  ...STATUSES.map((state) => ({ state, meter: 'usb' })),
  { state: 'live', meter: 'ac' },
  { state: 'live', meter: 'dc' },
  { state: 'lost', meter: 'ac' },
  { state: 'lost', meter: 'dc' },
  { state: 'live', meter: 'usb', cursor: 120 },
  ...['usb', 'ac', 'dc'].map((meter) => ({ state: 'live', meter, max: true })),
];

for (const vp of VIEWPORTS) {
  test.describe(`visual ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    for (const { state, meter, cursor, max } of VIEWS) {
      const name = `${state}-${meter}${cursor === undefined ? '' : `-cursor${cursor}`}${max ? '-max' : ''}-${vp.name}`;
      test(name, async ({ page }) => {
        await page.goto(`/?state=${state}&meter=${meter}${max ? '&values=max' : ''}`);
        if (cursor !== undefined) {
          // Home pins the first sample, each ArrowRight steps one sample; then leave no focus ring.
          const inspect = page.locator('#inspect');
          await inspect.focus();
          await inspect.press('Home');
          for (let i = 0; i < cursor; i++) await inspect.press('ArrowRight');
          await expect(page.locator('#chart-time')).toHaveText(/^At cursor · /);
          await inspect.blur();
        }
        // Charts are drawn by uPlot after layout; wait for fonts and two frames.
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        // No reading or chart value is wider than its box.
        const overflowing = await page
          .locator('.read-value, .chart-value')
          .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));
        expect(overflowing).toEqual([]);
        await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
      });
    }
  });
}

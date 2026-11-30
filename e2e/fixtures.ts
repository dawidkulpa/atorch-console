import { test as base, expect, Page } from '@playwright/test';
import path from 'node:path';

/** Real report captured from a UD24_BLE (src/service/atorch-packet/ud24-capture.spec.ts): 5.06 V, 0.12 A. */
export const USB_REPORT = 'FF5501030001FA00000C0003E30000024801090109001D00061B193C0BB8000003DD009B';
/** AC and DC reports from the packet specs (packet-meter-ac.spec.ts, packet-meter-dc.spec.ts). */
export const AC_REPORT = 'FF55010100090400000E0000040000000000006401F40085002F00000A093C0000000039'; // 230.80 V, 0.014 A, 0.40 W
export const DC_REPORT = 'FF55010200011A00003C0004D40000002000006400000000002600590D363C00000000F0'; // 28.20 V, 0.060 A, 1.69 W

export interface BtState {
  pickerCalls: number;
  written: string[];
  disconnectCalls: number;
}

const FAKE = path.resolve(__dirname, 'fake-bluetooth.js');

type Fixtures = { fakeBt: boolean; guard: void };

export const test = base.extend<Fixtures>({
  /** Set to false for the 'unsupported browser' test. */
  fakeBt: [true, { option: true }],
  /** Every test: no console errors, no page errors, no CSP violations. */
  guard: [
    async ({ page, fakeBt }, use) => {
      const problems: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
      });
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      await page.addInitScript(() => {
        (window as unknown as { __csp: string[] }).__csp = [];
        document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
      });
      if (fakeBt) await page.addInitScript({ path: FAKE });
      else await page.addInitScript(() => delete (Object.getPrototypeOf(navigator) as { bluetooth?: unknown }).bluetooth);
      await use();
      const csp = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp).catch(() => []);
      expect(problems, 'console errors').toEqual([]);
      expect(csp, 'CSP violations').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Page elements, found by role, label or the app's own ids and data attributes. */
export const ui = {
  status: (page: Page) => page.locator('#status'),
  action: (page: Page) => page.locator('#connect'),
  notice: (page: Page) => page.locator('#notice'),
  heading: (page: Page) => page.getByRole('heading', { level: 1 }),
  meterName: (page: Page) => page.locator('#meter-name'),
  /** Latest-readings tile: 'Voltage', 'Current' or 'Power'. */
  readout: (page: Page, name: string) =>
    page.getByRole('region', { name: 'Latest readings' }).locator('.reading').filter({ has: page.getByRole('heading', { name, exact: true }) }),
  /** Meter-readings value, by row key (src/session/format.ts LedgerKey). */
  ledger: (page: Page, key: string) => page.locator(`#meter-ledger [data-read="${key}"]`),
  /** History chart row, by series key: v, a, w, ah, wh. */
  chart: (page: Page, key: string) => page.locator(`.chart-row[data-key="${key}"]`),
  csv: (page: Page) => page.getByRole('button', { name: 'Download CSV' }),
  inspect: (page: Page) => page.locator('#inspect'),
  controls: (page: Page) => page.getByRole('region', { name: 'Meter controls' }),
  /** Device or reset button in Meter controls, by accessible name. */
  control: (page: Page, name: string) => ui.controls(page).getByRole('button', { name, exact: true }),
  settings: (page: Page) => page.getByRole('region', { name: 'AC / DC settings' }),
  price: (page: Page) => page.getByLabel('Price / kWh'),
  setPrice: (page: Page) => page.getByRole('button', { name: 'Set price' }),
  backlight: (page: Page) => page.getByLabel('Backlight time (s)'),
  setBacklight: (page: Page) => page.getByRole('button', { name: 'Set backlight' }),
  resetDialog: (page: Page) => page.getByRole('dialog'),
  cancelReset: (page: Page) => ui.resetDialog(page).getByRole('button', { name: 'Cancel' }),
  confirmReset: (page: Page) => page.locator('#confirm-reset'),
};

export const bt = {
  choose: (page: Page, name = 'UD24_BLE') => page.evaluate((n) => (window as never as { __bt: { choose(n: string): void } }).__bt.choose(n), name),
  reject: (page: Page, name: string) => page.evaluate((n) => (window as never as { __bt: { reject(n: string): void } }).__bt.reject(n), name),
  /** Waits until the app subscribed (startNotifications resolved), like a real meter that only notifies then. */
  notify: async (page: Page, hex: string) => {
    await page.waitForFunction(() => (window as never as { __bt: { state: { notifying: boolean } } }).__bt.state.notifying);
    await page.evaluate((h) => (window as never as { __bt: { notify(h: string): void } }).__bt.notify(h), hex);
  },
  drop: (page: Page) => page.evaluate(() => (window as never as { __bt: { drop(): void } }).__bt.drop()),
  set: (page: Page, flag: 'failConnect' | 'failNotify' | 'failWrite', value = true) =>
    page.evaluate(([f, v]) => ((window as never as { __bt: { state: Record<string, boolean> } }).__bt.state[f as string] = v as boolean), [flag, value]),
  state: (page: Page) => page.evaluate(() => (window as never as { __bt: { state: BtState } }).__bt.state),
  /** One meter report (20-byte chunks); the app shows it as soon as its last chunk arrives. */
  report: async (page: Page, hex: string) => {
    await bt.notify(page, hex);
  },
  written: async (page: Page) => (await bt.state(page)).written,
};

/** Connect meter → choose → first report: ends in 'live'. */
export async function goLive(page: Page, report = USB_REPORT) {
  await page.goto('/');
  await ui.action(page).click();
  await bt.choose(page);
  await bt.report(page, report);
  await expect(ui.status(page)).toHaveText('Live');
}

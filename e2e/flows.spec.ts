import fs from 'node:fs';
import path from 'node:path';
import { Locator, Page } from '@playwright/test';
import { AC_REPORT, DC_REPORT, USB_REPORT, bt, expect, goLive, test, ui } from './fixtures';

const { status, action, notice } = ui;
/** Every meter command and setting control; all are disabled unless a meter is live. */
const allControls = (page: Page): Locator[] => [
  ...['Setup', 'Enter', 'Press plus on meter', 'Press minus on meter'].map((name) => ui.control(page, name)),
  ...['Reset capacity (Ah)', 'Reset energy (Wh)', 'Reset timer', 'Reset all'].map((name) => ui.control(page, name)),
  ...settingControls(page),
];
const settingControls = (page: Page): Locator[] => [ui.price(page), ui.setPrice(page), ui.backlight(page), ui.setBacklight(page)];

/** Expected command bytes, built independently of the app: FF55 + [0x11, type, code, value u32 BE] + checksum. */
function command(type: number, code: number, value = 0) {
  const payload = Buffer.alloc(7);
  payload.writeUInt8(0x11, 0);
  payload.writeUInt8(type, 1);
  payload.writeUInt8(code, 2);
  payload.writeUInt32BE(value, 3);
  const sum = payload.reduce((a, b) => (a + b) & 0xff, 0) ^ 0x44;
  return Buffer.concat([Buffer.from([0xff, 0x55]), payload, Buffer.from([sum])]).toString('hex');
}
const USB = 3;
const AC = 1;

test.describe('unsupported browser', () => {
  test.use({ fakeBt: false });
  test('shows the notice and disables Connect meter', async ({ page }) => {
    await page.goto('/');
    await expect(status(page)).toHaveText('Unsupported browser');
    await expect(action(page)).toBeDisabled();
    await expect(notice(page)).toContainText('Web Bluetooth isn’t available here');
  });
});

test('idle → picking → waiting → live with the real UD24 report', async ({ page }) => {
  await page.goto('/');
  await expect(status(page)).toHaveText('Disconnected');
  await expect(action(page)).toHaveText('Connect meter');
  await expect(action(page)).toBeEnabled();
  await expect(notice(page)).toContainText('No meter connected');
  await expect(ui.csv(page)).toBeDisabled();

  await action(page).click();
  await expect(status(page)).toHaveText('Selecting device');
  await expect(action(page)).toHaveText('Cancel connection');
  await expect(notice(page)).toContainText('Choose your meter');

  await bt.choose(page, 'UD24_BLE');
  await expect(status(page)).toHaveText('Waiting for data');
  await expect(ui.meterName(page)).toContainText('UD24_BLE');

  await bt.report(page, USB_REPORT);
  await expect(status(page)).toHaveText('Live');
  await expect(action(page)).toHaveText('Disconnect');
  await expect(ui.heading(page)).toHaveText('Live measurements');
  await expect(ui.readout(page, 'Voltage')).toContainText('5.06');
  await expect(ui.readout(page, 'Current')).toContainText('0.12');
  await expect(ui.readout(page, 'Power')).toContainText('0.61');
  await expect(ui.readout(page, 'Voltage')).toContainText('10 mV steps');
  await expect(ui.ledger(page, 'temp')).toContainText('29');
  for (const key of ['v', 'a', 'w', 'ah', 'wh']) {
    await expect(ui.chart(page, key)).toBeVisible();
    await expect(ui.chart(page, key).locator('canvas').first()).toBeVisible();
  }
  await expect(ui.csv(page)).toBeEnabled();
  expect((await bt.state(page)).pickerCalls).toBe(1);
});

test('AC: readouts say "Meter reading", no capacity chart', async ({ page }) => {
  await goLive(page, AC_REPORT);
  await expect(ui.readout(page, 'Voltage')).toContainText('230.80');
  await expect(ui.readout(page, 'Current')).toContainText('0.014');
  await expect(ui.chart(page, 'a')).toContainText('0.014 A');
  await expect(ui.readout(page, 'Voltage')).toContainText('Meter reading');
  await expect(ui.chart(page, 'ah')).toBeHidden();
});

test('picker cancelled → Picker cancelled, then retry works', async ({ page }) => {
  await page.goto('/');
  await action(page).click();
  await bt.reject(page, 'NotFoundError');
  await expect(status(page)).toHaveText('Picker cancelled');
  await expect(notice(page)).toContainText('No meter selected');
  await expect(action(page)).toHaveText('Connect meter');
  await action(page).click();
  await expect(status(page)).toHaveText('Selecting device');
});

test('Cancel connection while picking → Picker cancelled', async ({ page }) => {
  await page.goto('/');
  await action(page).click();
  await action(page).click();
  await expect(status(page)).toHaveText('Picker cancelled');
});

test('picker fails with another error → Connection failed, Retry connection', async ({ page }) => {
  await page.goto('/');
  await action(page).click();
  await bt.reject(page, 'SecurityError');
  await expect(status(page)).toHaveText('Connection failed');
  await expect(action(page)).toHaveText('Retry connection');
  await expect(notice(page)).toContainText('Couldn’t connect to the meter');
});

test('GATT connect failure → Connection failed', async ({ page }) => {
  await page.goto('/');
  await bt.set(page, 'failConnect');
  await action(page).click();
  await bt.choose(page);
  await expect(status(page)).toHaveText('Connection failed');
  await expect(action(page)).toHaveText('Retry connection');
});

test('startNotifications failure → Connection failed', async ({ page }) => {
  await page.goto('/');
  await bt.set(page, 'failNotify');
  await action(page).click();
  await bt.choose(page);
  await expect(status(page)).toHaveText('Connection failed');
});

/** Freezes Date.now() in the page (timers keep running), so the gap rule does not depend on runner speed. */
async function freezeTime(page: Page, offsetMs = 0) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(now + offsetMs);
}

test('meter drops → Connection lost, samples kept, CSV enabled; a reconnect after more than 1.3 s adds a gap', async ({ page }) => {
  await goLive(page);
  await freezeTime(page);
  await bt.drop(page);
  await expect(status(page)).toHaveText('Connection lost');
  await expect(action(page)).toHaveText('Reconnect');
  await expect(notice(page)).toContainText('Connection to the meter was lost');
  await expect(ui.heading(page)).toHaveText('Last measurements');
  await expect(ui.readout(page, 'Voltage')).toContainText('5.06');
  await expect(ui.csv(page)).toBeEnabled();
  for (const control of [ui.control(page, 'Setup'), ui.control(page, 'Reset energy (Wh)'), ui.setPrice(page)]) await expect(control).toBeDisabled();

  await freezeTime(page, 1600);
  await action(page).click();
  await bt.choose(page);
  await bt.report(page, USB_REPORT);
  await expect(status(page)).toHaveText('Live');
  // Pin the newest sample, then step back: the row before it is the gap (no values).
  await ui.inspect(page).click();
  await ui.inspect(page).press('ArrowLeft');
  await expect(ui.chart(page, 'v')).toContainText('— V');
  await ui.inspect(page).press('ArrowLeft');
  await expect(ui.chart(page, 'v')).toContainText('5.06 V');
});

test('a reconnect within 1.3 s leaves no gap', async ({ page }) => {
  await goLive(page);
  await freezeTime(page);
  await bt.drop(page);
  await expect(status(page)).toHaveText('Connection lost');
  await action(page).click();
  await bt.choose(page);
  await bt.report(page, USB_REPORT);
  await expect(status(page)).toHaveText('Live');
  await ui.inspect(page).click();
  await ui.inspect(page).press('ArrowLeft');
  await expect(ui.chart(page, 'v')).toContainText('5.06 V');
});

test('user Disconnect → Disconnected, never "lost"', async ({ page }) => {
  await goLive(page);
  await action(page).click();
  await expect(status(page)).toHaveText('Disconnected');
  // The browser also fires gattserverdisconnected for a disconnect the app asked for; give it time.
  await page.waitForTimeout(300);
  await expect(status(page)).toHaveText('Disconnected');
  await expect(notice(page)).not.toContainText('lost');
  await expect(ui.heading(page)).toHaveText('Last measurements');
  await expect(ui.csv(page)).toBeEnabled();
  expect((await bt.state(page)).disconnectCalls).toBeGreaterThan(0);
});

test('controls are disabled unless live', async ({ page }) => {
  await page.goto('/');
  for (const control of allControls(page)) await expect(control).toBeDisabled();
  await expect(ui.controls(page)).toContainText('Controls are available when readings are live.');
  await action(page).click();
  await bt.choose(page);
  await expect(status(page)).toHaveText('Waiting for data');
  for (const control of allControls(page)) await expect(control).toBeDisabled();
});

test('USB: Setup writes the CommandSet bytes and toasts; settings are disabled', async ({ page }) => {
  await goLive(page);
  await expect(ui.control(page, 'Setup')).toBeEnabled();
  for (const control of settingControls(page)) await expect(control).toBeDisabled();
  await expect(ui.settings(page)).toContainText('Unavailable on this USB meter.');
  await ui.control(page, 'Setup').click();
  await expect(page.getByRole('status').filter({ hasText: 'Pressed Setup on the meter.' })).toBeVisible();
  expect(await bt.written(page)).toEqual([command(USB, 0x31)]);
  await ui.control(page, 'Press plus on meter').click();
  await ui.control(page, 'Press minus on meter').click();
  await ui.control(page, 'Enter').click();
  await expect.poll(() => bt.written(page)).toEqual([command(USB, 0x31), command(USB, 0x33), command(USB, 0x34), command(USB, 0x32)]);
});

test('USB: a failed write toasts the failure copy', async ({ page }) => {
  await goLive(page);
  await bt.set(page, 'failWrite');
  await ui.control(page, 'Enter').click();
  await expect(page.getByRole('status').filter({ hasText: 'Couldn’t reach the meter.' })).toBeVisible();
});

test('USB: reset asks for confirmation; Cancel writes nothing, Reset writes the bytes', async ({ page }) => {
  await goLive(page);
  await ui.control(page, 'Reset energy (Wh)').click();
  const dialog = ui.resetDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Reset energy?');
  await ui.cancelReset(page).click();
  await expect(dialog).toBeHidden();
  expect(await bt.written(page)).toEqual([]);

  await ui.control(page, 'Reset energy (Wh)').click();
  await ui.confirmReset(page).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => bt.written(page)).toEqual([command(USB, 0x01)]);
  await expect(page.getByRole('status').filter({ hasText: 'Reset sent: energy.' })).toBeVisible();

  for (const [name, code] of [['Reset capacity (Ah)', 0x02], ['Reset timer', 0x03], ['Reset all', 0x05]] as const) {
    await ui.control(page, name).click();
    await ui.confirmReset(page).click();
    await expect.poll(async () => (await bt.written(page)).slice(-1)[0]).toBe(command(USB, code));
  }
});

test('AC: settings enabled, Set price writes the price command, only Wh and all resets', async ({ page }) => {
  await goLive(page, AC_REPORT);
  for (const control of settingControls(page)) await expect(control).toBeEnabled();
  await expect(ui.control(page, 'Reset capacity (Ah)')).toBeDisabled();
  await expect(ui.control(page, 'Reset timer')).toBeDisabled();
  await expect(ui.control(page, 'Reset energy (Wh)')).toBeEnabled();
  await ui.price(page).fill('0.85');
  await ui.setPrice(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Price sent to the meter.' })).toBeVisible();
  expect(await bt.written(page)).toEqual([command(AC, 0x22, 85)]);
  await ui.backlight(page).fill('30');
  await ui.setBacklight(page).click();
  await expect.poll(() => bt.written(page)).toEqual([command(AC, 0x22, 85), command(AC, 0x21, 30)]);
});

test('DC: milliampere current, capacity chart and settings; only Wh and all resets', async ({ page }) => {
  await goLive(page, DC_REPORT);
  await expect(ui.readout(page, 'Voltage')).toContainText('28.20');
  await expect(ui.readout(page, 'Current')).toContainText('0.060');
  await expect(ui.readout(page, 'Power')).toContainText('1.692');
  await expect(ui.chart(page, 'ah')).toBeVisible();
  for (const control of settingControls(page)) await expect(control).toBeEnabled();
  await expect(ui.control(page, 'Reset capacity (Ah)')).toBeDisabled();
  await expect(ui.control(page, 'Reset timer')).toBeDisabled();
  await expect(ui.control(page, 'Reset energy (Wh)')).toBeEnabled();
  await expect(ui.control(page, 'Reset all')).toBeEnabled();
});

test('a pinned sample is released when the samples shrink below it or the meter kind changes', async ({ page }) => {
  const load = (count: number, kind = 'usb') =>
    page.evaluate(([n, k]) => (window as never as { __atorchHistory: { load(n: number, k: string): void } }).__atorchHistory.load(n as number, k as string), [count, kind] as const);
  const time = page.locator('#chart-time');
  await page.goto('/?state=live&meter=usb');
  await load(200);
  await ui.inspect(page).click();
  await expect(time).toHaveText('At cursor · 03:19');
  await load(100);
  await expect(ui.inspect(page)).toHaveText('Inspect samples');
  await load(300);
  await expect(time).toHaveText('Latest · 04:59');
  await expect(ui.inspect(page)).toHaveText('Inspect samples');

  await ui.inspect(page).click();
  await expect(time).toHaveText('At cursor · 04:59');
  await load(300, 'ac');
  await expect(time).toHaveText('Latest · 04:59');
  await expect(ui.inspect(page)).toHaveText('Inspect samples');
});

test('Download CSV: header matches the reference CSV, one row per recorded sample', async ({ page }) => {
  await goLive(page);
  for (let i = 0; i < 3; i++) await bt.notify(page, USB_REPORT);
  const [download] = await Promise.all([page.waitForEvent('download'), ui.csv(page).click()]);
  expect(download.suggestedFilename()).toBe('atorch-usb-session.csv');
  const text = fs.readFileSync((await download.path()) as string, 'utf8');
  const reference = fs.readFileSync(path.resolve(__dirname, '../src/session/__golden__/usb.csv'), 'utf8');
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe(reference.split(/\r?\n/)[0]);
  expect(lines.length - 1).toBe(4); // first report from goLive + three more
  expect(lines.slice(1).map((l) => Number(l.split(',')[0]))).toEqual([0, 1, 2, 3]);
  expect(lines[1]).toContain('5.06,0.12,0.61');
});

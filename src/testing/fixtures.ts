/**
 * Deterministic sample data for tests: the CSV reference files in src/session/__golden__ and the
 * test-build session states (testStates.ts) are generated from it.
 */
import { DECIMALS, MeterKind, Sample } from '../session/types';

const MODES = {
  usb: { name: 'UD24_BLE', volts: 5.07, amps: 0.14, end: 0.07, cap: 1.011 as number | null, wh: 5.92 },
  ac: { name: 'Atorch AC meter', volts: 230, amps: 0.35, end: 0.29, cap: null as number | null, wh: 116.45 },
  dc: { name: 'Atorch DC meter', volts: 12.06, amps: 0.34, end: 0.27, cap: 0.782 as number | null, wh: 9.41 },
};
export const FIXTURE_DEVICE_NAME: Record<MeterKind, string> = {
  usb: MODES.usb.name,
  ac: MODES.ac.name,
  dc: MODES.dc.name,
};
const INITIAL_TIMER = 6 * 3600 + 39 * 60 + 13;
const PRICE = 0.3;
const BACKLIGHT = 60;
const round = (n: number, d: number) => Number(n.toFixed(d));

/**
 * 241 samples (t = 0…240) of a four-minute session for the given kind: a slowly falling current with
 * small voltage jitter, counters that end at the totals in MODES and a meter timer starting at 6:35:13.
 */
export function fixtureSamples(kind: MeterKind): Sample[] {
  const m = MODES[kind];
  let raw = { ah: 0 as number | null, wh: 0, duration: INITIAL_TIMER };
  const reading = (t: number, accumulate: boolean): Sample => {
    const phase = Math.min(7, Math.floor(t / 33));
    const mod = t > 0 && (t * 7) % 37 < 4 ? 1 : 0;
    const amp = t >= 240 ? m.end + (t % 57 >= 25 && t % 57 < 29 ? 0.01 : 0) : Math.max(m.end, m.amps - 0.01 * phase - 0.01 * mod);
    const jitter = t % 62;
    const volts = m.volts + (t >= 240 && t % 62 < 4 ? 0 : jitter >= 36 && jitter < 45 ? 0.01 : jitter >= 17 && jitter < 23 ? -0.01 : 0);
    const v = round(volts, 2);
    const a = round(amp, 2);
    const acPower = [77.18, 75.06, 72.81, 70.66, 68.45, 66.21, 64.03, 64.03];
    const w = kind === 'ac' ? round(acPower[phase] - (mod && amp > m.end ? 2.04 : 0), 2) : round(v * a, 2);
    if (accumulate && t > 0) {
      if (m.cap != null && raw.ah != null) raw.ah += a / 3600;
      raw.wh += w / 3600;
    }
    return {
      t,
      v,
      a,
      w,
      ...(m.cap == null ? {} : { ah: raw.ah == null ? null : round(raw.ah, 3) }),
      wh: round(raw.wh, 2),
      temp: 29,
      duration: raw.duration,
      backlight: BACKLIGHT,
      ...(kind === 'usb' ? { dPlus: 2.66, dMinus: 2.65 } : { price: PRICE, fee: round((raw.wh * PRICE) / 1000, 4) }),
      ...(kind === 'ac' ? { pf: 0.96, frequency: 50 } : {}),
    };
  };
  for (let t = 0; t <= 240; t++) reading(t, true);
  raw = { ah: m.cap == null ? null : m.cap - (raw.ah ?? 0), wh: m.wh - raw.wh, duration: INITIAL_TIMER - 240 };
  return Array.from({ length: 241 }, (_, t) => {
    if (t > 0) raw.duration++;
    return reading(t, true);
  });
}

/** Offsets that lift the fixture session to realistic maxima: DC about 1000 W, 99,999 Wh, 9,999 Ah; AC 3600 W; USB 120 W. */
const MAX_OFFSET: Record<MeterKind, { v: number; a: number; w?: number; ah: number; wh: number }> = {
  dc: { v: 20, a: 30.84, ah: 9998, wh: 99_990 },
  ac: { v: 0, a: 15.3, w: 3523, ah: 0, wh: 99_880 },
  usb: { v: 15, a: 5.84, ah: 98.9, wh: 9990 },
};

/** fixtureSamples(kind) near the largest values a meter of that kind shows (layout tests). */
export function fixtureMaxSamples(kind: MeterKind): Sample[] {
  const o = MAX_OFFSET[kind];
  const dp = DECIMALS[kind];
  return fixtureSamples(kind).map((s) => {
    const v = round((s.v ?? 0) + o.v, dp.v);
    const a = round((s.a ?? 0) + o.a, dp.a);
    const w = o.w === undefined ? round(v * a, dp.w) : round((s.w ?? 0) + o.w, dp.w);
    return { ...s, v, a, w, ...(s.ah == null ? {} : { ah: round(s.ah + o.ah, dp.ah) }), wh: round((s.wh ?? 0) + o.wh, dp.wh) };
  });
}

/**
 * Types shared by the session state, its thunks and the console components.
 * User-facing text lives in src/session/copy.ts.
 */

/** Meter family from the report's device-type byte (offset 0x03): 0x01 ac, 0x02 dc, 0x03 usb. */
export type MeterKind = 'ac' | 'dc' | 'usb';

/**
 * Connection state shown by the status pill, main button and notice.
 *
 * Transition table (actions.ts implements it, actions.spec.ts tests every row; any other event in a state is ignored):
 *   unsupported : (terminal; set at startup when navigator.bluetooth is missing)
 *   idle|cancelled|failed|lost --connectMeter()--> picking
 *   picking   --picker resolved (device chosen)--> waiting   (deviceName set; GATT connect runs in 'waiting')
 *   picking   --picker rejected, DOMException.name === 'NotFoundError'--> cancelled
 *   picking   --cancelPicking()--> cancelled  (the pending requestDevice result is then ignored: attempt token)
 *   picking   --picker rejected, any other error--> failed
 *   waiting   --GATT connect/notify failed--> failed
 *   waiting   --first meter report--> live
 *   waiting|live --gattserverdisconnected not requested by the user--> lost
 *   waiting|live --disconnectMeter()--> idle   (samples kept)
 *   live      --report--> live (sample appended)
 * Branch on DOMException.name only, never on message text.
 */
export type ConnectionStatus = 'unsupported' | 'idle' | 'picking' | 'cancelled' | 'waiting' | 'live' | 'lost' | 'failed';

/**
 * One recorded report.
 *
 * Time rule: `t` = whole seconds since the session's first sample:
 *   t = max(previous.t + 1, Math.round((now - sessionStart) / 1000)); first sample t = 0.
 *   So t is strictly increasing (uPlot needs that) even when reports arrive faster than 1/s.
 * Gap rule: exactly one gap row ({ t: previous.t + 1, every measurement field null }) is inserted only
 *   when recording resumes in 'live' after the status left 'live' (lost/idle/...) for more than 1300 ms.
 *   A late report while staying 'live' never creates a gap.
 * Fields a meter kind does not report are undefined (not null). `duration` is the meter timer in
 *   seconds (packet `duration` 'HHH:MM:SS' converted). Values are in display units (V, A, W, Ah, Wh, °C).
 */
export interface Sample {
  t: number;
  v: number | null; // volts
  a: number | null; // amperes
  w: number | null; // watts
  ah?: number | null; // amp-hours (DC, USB; never AC)
  wh: number | null; // watt-hours
  temp?: number | null; // °C
  duration?: number | null; // meter timer, seconds
  backlight?: number | null; // seconds
  dPlus?: number | null; // USB D+ volts
  dMinus?: number | null; // USB D− volts
  price?: number | null; // per kWh (AC, DC)
  fee?: number | null; // (AC, DC)
  frequency?: number | null; // Hz (AC)
  pf?: number | null; // power factor (AC)
}

export interface SessionState {
  status: ConnectionStatus;
  /** BLE device name from the picker; set when entering 'waiting'. Kept after disconnect ("Last meter: …"). */
  deviceName?: string;
  /** Set by the first report; kept after disconnect. A report of a different kind clears `samples` first. */
  meterKind?: MeterKind;
  /** Recorded samples of this page session, oldest first; cleared only by a reload or a meter-kind change. No length cap. */
  samples: Sample[];
  /** Date.now() of the first sample; used by the time rule. */
  startedAt?: number;
  /** Date.now() when the status last left 'live'; used by the gap rule. */
  leftLiveAt?: number;
}

/** Redux root slice key for SessionState. */
export const SESSION_SLICE = 'session' as const;

/** Chart series in display order; AC has no 'ah'. */
export type SeriesKey = 'v' | 'a' | 'w' | 'ah' | 'wh';
export const SERIES: ReadonlyArray<{ key: SeriesKey; name: string; unit: string; cssVar: string }> = [
  { key: 'v', name: 'Voltage', unit: 'V', cssVar: '--v' },
  { key: 'a', name: 'Current', unit: 'A', cssVar: '--a' },
  { key: 'w', name: 'Power', unit: 'W', cssVar: '--w' },
  { key: 'ah', name: 'Capacity', unit: 'Ah', cssVar: '--ah' },
  { key: 'wh', name: 'Energy', unit: 'Wh', cssVar: '--wh' },
];

/**
 * Decimals shown for each measurement (readouts, charts, axis ticks, CSV), per meter kind, so no digit
 * the meter reports is lost (resolutions from src/service/atorch-packet):
 *   usb: 10 mV, 10 mA, power V × A, 1 mAh, 10 mWh
 *   dc:  100 mV, 1 mA, power V × A rounded to 1 mW, 10 mAh, 10 Wh
 *   ac:  100 mV, 1 mA, power 100 mW (reported), 10 Wh
 */
export const DECIMALS: Record<MeterKind, Record<SeriesKey, number>> = {
  usb: { v: 2, a: 2, w: 2, ah: 3, wh: 2 },
  dc: { v: 2, a: 3, w: 3, ah: 3, wh: 2 },
  ac: { v: 2, a: 3, w: 2, ah: 3, wh: 2 },
};

/** Decimals for `key`; before the first report (no kind yet) the USB values apply. */
export const decimals = (kind: MeterKind | undefined, key: SeriesKey) => DECIMALS[kind ?? 'usb'][key];

/** Resets offered per kind, in button order. */
export const RESETS: Record<MeterKind, ReadonlyArray<'ah' | 'wh' | 'duration' | 'all'>> = {
  usb: ['ah', 'wh', 'duration', 'all'],
  ac: ['wh', 'all'],
  dc: ['wh', 'all'],
};

/** Price and backlight settings exist on AC and DC only. */
export const HAS_SETTINGS: Record<MeterKind, boolean> = { usb: false, ac: true, dc: true };

/**
 * Commands. sendMeterCommand(block) resolves when the GATT write succeeded and rejects otherwise.
 * The meter's ReplyPacket is not awaited (old firmware does not always answer); the UI toasts on
 * resolve/reject with the strings in copy.ts.
 */

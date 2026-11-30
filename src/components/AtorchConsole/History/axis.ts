/**
 * Chart axes: Y range and ticks, X domain and grid, time labels.
 * The caller passes the running min/max kept by ChartData instead of scanning every row, so each
 * call is O(1) however long the session is.
 */
import { elapsed, pad } from '../../../session/format';
import { decimals, MeterKind, SeriesKey } from '../../../session/types';

export interface AxisRange {
  min: number;
  max: number;
  /** Y tick values: low, optional middle, high. */
  vals: number[];
}

/** Y scale and ticks for values between `lo` and `hi`; the smallest tick step is the displayed resolution. */
export function axisRange(key: SeriesKey, kind: MeterKind | undefined, lo: number, hi: number): AxisRange {
  const tick = 10 ** -decimals(kind, key);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: tick * 10, vals: [0, tick * 10] };
  const approx = Math.max(1, (hi - lo) / (2 * tick));
  const factor = 10 ** Math.floor(Math.log10(approx + 1e-9));
  const unit = ([1, 2, 5, 10].find((n) => n * factor >= approx - 1e-9) ?? 10) * factor * tick;
  const low = Math.floor((lo + tick * 0.001) / unit) * unit;
  const high = Math.ceil((hi - tick * 0.001) / unit) * unit;
  const min = high - low < unit * 0.9 ? low - unit : low;
  const max = high - low < unit * 0.9 ? high + unit : high;
  const vals = [min];
  const steps = Math.round((max - min) / unit);
  if (steps > 1 && steps % 2 === 0) vals.push(min + (steps * unit) / 2);
  vals.push(max);
  const padding = Math.max(tick * 0.2, (max - min) * 0.11);
  return { min: min - padding, max: max + padding, vals };
}

/** X domain end and grid step in seconds for a session whose last sample is at `lastT`. */
export function domain(lastT: number): { end: number; unit: number } {
  const unit = lastT <= 300 ? 60 : lastT <= 900 ? 180 : lastT <= 3600 ? 600 : lastT <= 14400 ? 1800 : 3600;
  return { end: Math.max(lastT, 60), unit };
}

/** 'H:MM' (hours, minutes) for long sessions. */
const hoursMinutes = (s: number) => `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}`;

/**
 * X axis label. Sessions up to an hour use MM:SS; longer ones label the whole axis H:MM,
 * so one axis never mixes the two formats.
 */
export const axisTime = (s: number, lastT: number) => (domain(lastT).end > 3600 ? hoursMinutes(s) : elapsed(s));

/**
 * Session time in the history meta, inspect bar and announcement: MM:SS until the session's minutes
 * would reach four digits (1000 min), then H:MM for every time in the panel, so the meta and a pinned
 * time never mix formats.
 */
export const sessionTime = (s: number, lastT: number) => (lastT >= 60_000 ? hoursMinutes(s) : elapsed(s));

/**
 * Time of one sample in the inspect bar and the cursor announcement: like sessionTime, but the long
 * format keeps seconds (H:MM:SS), so every arrow-key step changes the label.
 */
export const cursorTime = (s: number, lastT: number) => (lastT >= 60_000 ? `${hoursMinutes(s)}:${pad(s % 60)}` : elapsed(s));

/** Grid steps a long axis may use, in seconds; all are whole minutes and divide or multiply an hour. */
const TIME_UNITS = [60, 120, 180, 300, 600, 900, 1200, 1800, 3600, 7200, 10_800, 14_400, 21_600, 43_200, 86_400];
/** Approximate width of one 11 px monospace character, and the free space wanted between two labels. */
const CHAR_PX = 7;
const LABEL_GAP_PX = 16;

/**
 * X grid positions. With the plot width in CSS pixels, the domain() step is widened to the next entry
 * of TIME_UNITS until neighbouring labels cannot overlap; short sessions on a normal plot keep the
 * domain() step.
 */
export function timeSplits(lastT: number, widthPx?: number): number[] {
  const { end } = domain(lastT);
  let { unit } = domain(lastT);
  if (widthPx !== undefined && widthPx > 0) {
    const minSpacing = axisTime(end, lastT).length * CHAR_PX + LABEL_GAP_PX;
    const fits = (step: number) => (widthPx * step) / end >= minSpacing;
    for (const step of TIME_UNITS) {
      if (step < unit) continue;
      unit = step;
      if (fits(step)) break;
    }
    if (!fits(unit)) unit = end; // wider than a day per label: first and last only
  }
  return Array.from({ length: Math.floor(end / unit) + 1 }, (_, i) => i * unit);
}

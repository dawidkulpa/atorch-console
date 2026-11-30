/** Formatting helpers for the readouts, meter readings and history panel. */
import { Sample } from './types';

export const pad = (n: number, w = 2) => String(n).padStart(w, '0');
/** 'MM:SS' session elapsed time. Minutes keep growing past 59. */
export const elapsed = (s: number) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
/** Meter timer 'H:MM:SS' without leading zeros in the hours ('6:39:13', not the packet's '006:39:13'). */
export const timer = (s: number) => `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
/** Packet duration string 'HHH:MM:SS' -> seconds. */
export const parseDuration = (text: string): number => {
  const [h, m, s] = text.split(':').map(Number);
  return h * 3600 + m * 60 + s;
};

/** Meter-readings row key (`d` = D+ / D− pair). */
export type LedgerKey = 'd' | 'temp' | 'duration' | 'backlight' | 'frequency' | 'pf' | 'price' | 'fee';

/** Meter-readings value text. Missing value -> '—'. */
export function display(row: Sample | undefined, key: LedgerKey): string {
  if (!row) return '—';
  if (key === 'd') {
    return row.dPlus == null || row.dMinus == null ? '—' : `${row.dPlus.toFixed(2)} V / ${row.dMinus.toFixed(2)} V`;
  }
  const value = row[key];
  if (value == null) return '—';
  switch (key) {
    case 'temp':
      // Fahrenheit next to Celsius, as the previous UI showed both.
      return `${value} °C · ${Number(((value * 9) / 5 + 32).toFixed(1))} °F`;
    case 'duration':
      return timer(value);
    case 'backlight':
      return value === 0 ? '0 s · Always off' : value === 60 ? '60 s · Always on' : `${value} s`;
    case 'frequency':
      return `${value.toFixed(1)} Hz`;
    case 'fee':
      return value.toFixed(4);
    default:
      return value.toFixed(2);
  }
}

/** Meter-readings rows per kind, in order. */
export const LEDGER: Record<'usb' | 'ac' | 'dc', ReadonlyArray<[string, LedgerKey]>> = {
  usb: [['D+ / D−', 'd'], ['Temperature', 'temp'], ['Meter timer', 'duration'], ['Backlight', 'backlight']],
  ac: [
    ['Frequency', 'frequency'],
    ['Power factor', 'pf'],
    ['Price / kWh', 'price'],
    ['Fee', 'fee'],
    ['Temperature', 'temp'],
    ['Meter timer', 'duration'],
    ['Backlight', 'backlight'],
  ],
  dc: [['Price / kWh', 'price'], ['Fee', 'fee'], ['Temperature', 'temp'], ['Meter timer', 'duration'], ['Backlight', 'backlight']],
};

/** Meter type label. */
export const KIND_LABEL = { usb: 'USB power meter', ac: 'AC power meter', dc: 'DC power meter' } as const;

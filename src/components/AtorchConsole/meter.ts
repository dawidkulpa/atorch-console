import { MeterKind } from '../../session/types';

/** Device-type byte used by command packets: 0x01 ac, 0x02 dc, 0x03 usb (see src/session/types.ts). */
export const TYPE_CODE: Record<MeterKind, number> = { ac: 1, dc: 2, usb: 3 };

export type ResetKey = 'ah' | 'wh' | 'duration' | 'all';
/** Reset buttons in display order. */
export const RESET_BUTTONS: ReadonlyArray<{ key: ResetKey; text: string; aria?: string }> = [
  { key: 'ah', text: 'Reset Ah', aria: 'Reset capacity (Ah)' },
  { key: 'wh', text: 'Reset Wh', aria: 'Reset energy (Wh)' },
  { key: 'duration', text: 'Reset timer' },
  { key: 'all', text: 'Reset all' },
];
export const RESET_LABEL: Record<ResetKey, string> = { ah: 'capacity', wh: 'energy', duration: 'timer', all: 'all counters' };

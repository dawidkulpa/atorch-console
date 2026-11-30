/** CSV export of the session; columns, order and decimals (DECIMALS in types.ts) are fixed by the reference files in __golden__. */
import { DECIMALS, MeterKind, Sample } from './types';

type Column = [header: string, key: keyof Sample, decimals: number];

function columns(kind: MeterKind): Column[] {
  const dp = DECIMALS[kind];
  return [
    ['voltage_v', 'v', dp.v],
    ['current_a', 'a', dp.a],
    ['power_w', 'w', dp.w],
    ...(kind === 'ac' ? [] : [['capacity_ah', 'ah', dp.ah] as Column]),
    ['energy_wh', 'wh', dp.wh],
    ['temperature_c', 'temp', 0],
    ['meter_duration_seconds', 'duration', 0],
    ['backlight_seconds', 'backlight', 0],
    ...(kind === 'usb'
      ? ([['usb_d_plus_v', 'dPlus', 2], ['usb_d_minus_v', 'dMinus', 2]] as Column[])
      : ([
          ['price_per_kwh', 'price', 2],
          ['fee', 'fee', 4],
          ...(kind === 'ac' ? [['frequency_hz', 'frequency', 1], ['power_factor', 'pf', 2]] : []),
        ] as Column[])),
  ];
}

export const csvFileName = (kind: MeterKind) => `atorch-${kind}-session.csv`;

export function toCsv(samples: Sample[], kind: MeterKind): string {
  const cols = columns(kind);
  const rows = samples
    .filter((s) => s.v != null)
    .map((s) => `${s.t},${cols.map(([, key, dp]) => (s[key] == null ? '' : (s[key] as number).toFixed(dp))).join(',')}`);
  return [`elapsed_seconds,${cols.map((c) => c[0]).join(',')}`, ...rows].join('\r\n') + '\r\n';
}

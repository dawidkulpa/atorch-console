import React from 'react';
import { useSelector } from 'react-redux';
import { selectLatest, selectMeterKind } from '../../session/selectors';
import { decimals, MeterKind } from '../../session/types';

/** Significant digits a tile shows at most; with LONG_CHARS characters or more a narrow screen uses a smaller font (app.css). */
const TILE_DIGITS = 5;
const LONG_CHARS = 6;

/** The value with the kind's decimals, fewer once it has more than TILE_DIGITS digits (0.270 A, 961.52 W, 3600.0 W). */
function tileText(value: number, kind: MeterKind | undefined, key: 'v' | 'a' | 'w') {
  const integerDigits = Math.max(1, Math.floor(Math.log10(Math.abs(value))) + 1);
  return value.toFixed(Math.min(decimals(kind, key), Math.max(0, TILE_DIGITS - integerDigits)));
}

const TILES: ReadonlyArray<{
  key: 'v' | 'a' | 'w';
  label: string;
  unit: string;
  note: (kind: MeterKind) => string;
}> = [
  { key: 'v', label: 'Voltage', unit: 'V', note: (k) => (k === 'usb' ? '10 mV steps' : 'Meter reading') },
  { key: 'a', label: 'Current', unit: 'A', note: (k) => (k === 'usb' ? '10 mA steps' : 'Meter reading') },
  { key: 'w', label: 'Power', unit: 'W', note: (k) => (k === 'ac' ? 'Reported by the meter' : 'Voltage × current') },
];

export const Readouts: React.FC = () => {
  const latest = useSelector(selectLatest);
  const kind = useSelector(selectMeterKind);
  return (
    <section className='panel readouts' aria-label='Latest readings'>
      {TILES.map((tile) => {
        const value = latest?.[tile.key];
        const text = value == null ? '—' : tileText(value, kind, tile.key);
        return (
          <div className='reading' key={tile.key}>
            <h2 className='read-label'>{tile.label}</h2>
            <p className='read-value' data-long={text.length >= LONG_CHARS || undefined}>
              <span id={`read-${tile.key}`}>{text}</span>
              <small>{tile.unit}</small>
            </p>
            <p className='read-note'>{kind ? tile.note(kind) : ''}</p>
          </div>
        );
      })}
    </section>
  );
};

/**
 * Session history panel: header with CSV export, inspect bar with the shared cursor, five stepped
 * uPlot charts and the totals note.
 *
 * Only this component subscribes to selectSamples. React renders the text; the plots are drawn by
 * HistoryPlots outside React (append-only data, at most one setData per animation frame).
 */
import 'uplot/dist/uPlot.min.css';
import React, { CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSelector, useStore } from 'react-redux';
import { AnyAction, Store } from 'redux';
import { toCsv, csvFileName } from '../../../session/csv';
import { selectMeterKind, selectSamples, selectStatus, WithSession } from '../../../session/selectors';
import { ConnectionStatus, decimals, MeterKind, Sample, SeriesKey, SERIES } from '../../../session/types';
import { Icon } from '../../Icons';
import { cursorTime, sessionTime } from './axis';
import { HistoryPlots } from './plots';

type Series = (typeof SERIES)[number];

const CURSOR_KEYS = ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'];
const NO_CAPACITY: ReadonlySet<SeriesKey> = new Set<SeriesKey>(['ah']);
const ALL_SERIES: ReadonlySet<SeriesKey> = new Set<SeriesKey>();

/** Capacity is charted for meters that report it: USB and DC. */
const hasCapacity = (kind: MeterKind | undefined) => kind === 'usb' || kind === 'dc';

const valueText = (row: Sample | undefined, { key, unit }: Series, kind: MeterKind | undefined) => {
  const value = row?.[key];
  return value != null ? `${value.toFixed(decimals(kind, key))} ${unit}` : `— ${unit}`;
};

function timeLabel(row: Sample | undefined, lastT: number, pinned: boolean, status: ConnectionStatus) {
  if (!row) return status === 'waiting' ? 'Waiting for the first meter report' : 'No session samples yet';
  return `${pinned ? 'At cursor' : status === 'live' ? 'Latest' : 'Last received'} · ${cursorTime(row.t, lastT)}`;
}

function downloadCsv(samples: Sample[], kind: MeterKind) {
  const blob = new Blob([toCsv(samples, kind)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = csvFileName(kind);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

interface ChartRowProps {
  series: Series;
  hidden: boolean;
  value: string;
  plotRef: (key: SeriesKey, el: HTMLDivElement | null) => void;
  onPointerMove: (key: SeriesKey, event: React.PointerEvent) => void;
  onPointerLeave: () => void;
  onClick: (key: SeriesKey, event: React.MouseEvent) => void;
}

/** One chart row; re-renders only when its value label or visibility changes. */
const ChartRow = React.memo<ChartRowProps>(({ series, hidden, value, plotRef, onPointerMove, onPointerLeave, onClick }) => {
  const { key } = series;
  const ref = useCallback((el: HTMLDivElement | null) => plotRef(key, el), [plotRef, key]);
  return (
    <div className='chart-row' data-key={key} style={{ '--series': `var(${series.cssVar})` } as CSSProperties} hidden={hidden}>
      <div className='chart-key'>
        <h3 className='chart-name'>
          <span className='swatch' />
          {series.name}
        </h3>
        <span className='chart-value mono'>{value}</span>
      </div>
      <div
        className='plot'
        aria-hidden='true'
        ref={ref}
        onPointerMove={(event) => onPointerMove(key, event)}
        onPointerLeave={onPointerLeave}
        onClick={(event) => onClick(key, event)}
      />
    </div>
  );
});
ChartRow.displayName = 'ChartRow';

export const History: React.FC = () => {
  const store = useStore() as Store<WithSession, AnyAction>;
  const samples = useSelector(selectSamples);
  const status = useSelector(selectStatus);
  const kind = useSelector(selectMeterKind);
  const [selected, setSelected] = useState<number | null>(null);
  const [selectedKind, setSelectedKind] = useState(kind);
  const [hovered, setHovered] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [plots] = useState(() => new HistoryPlots());
  const samplesRef = useRef(samples);
  const selectedRef = useRef(selected);
  const hoveredRef = useRef(hovered);

  const count = samples.length;
  // A pinned sample belongs to the samples it was pinned in: drop it when they shrink below it or the
  // meter kind changes (the session restarts), so a later sample with the same index is not pinned.
  if (selectedKind !== kind || (selected !== null && count <= selected)) {
    setSelectedKind(kind);
    setSelected(null);
  }
  const last = count ? samples[count - 1] : undefined;
  const capacity = hasCapacity(kind);
  const pinned = selected !== null && selected < count ? selected : null;
  const shown = hovered !== null && hovered < count ? hovered : pinned;
  const row = shown !== null ? samples[shown] : last;

  useLayoutEffect(() => {
    samplesRef.current = samples;
    selectedRef.current = selected;
    hoveredRef.current = hovered;
  });

  useEffect(() => () => plots.destroy(), [plots]);
  useEffect(() => plots.update(samples, kind, capacity ? ALL_SERIES : NO_CAPACITY), [plots, samples, kind, capacity]);
  useEffect(() => plots.setCursor(shown), [plots, shown]);

  const rowsRef = useCallback((el: HTMLDivElement | null) => plots.observe(el), [plots]);
  const plotRef = useCallback((key: SeriesKey, el: HTMLDivElement | null) => plots.setElement(key, el), [plots]);

  /** Pin a sample (or return to the latest one with null) and announce it to screen readers. */
  const pin = useCallback(
    (index: number | null) => {
      const all = samplesRef.current;
      const kindNow = selectMeterKind(store.getState());
      selectedRef.current = index;
      hoveredRef.current = null;
      setSelected(index);
      setHovered(null);
      const target = index !== null ? all[index] : undefined;
      setAnnouncement(
        target
          ? `Sample at ${cursorTime(target.t, all[all.length - 1].t)}. ${SERIES.filter((s) => s.key !== 'ah' || hasCapacity(kindNow))
              .map((s) => `${s.name} ${valueText(target, s, kindNow)}`)
              .join('. ')}`
          : 'Showing the latest sample.',
      );
    },
    [store],
  );

  const onPointerMove = useCallback(
    (key: SeriesKey, event: React.PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const index = plots.indexAt(key, event.clientX);
      if (index !== hoveredRef.current) {
        hoveredRef.current = index;
        setHovered(index);
      }
    },
    [plots],
  );
  const onPointerLeave = useCallback(() => {
    if (hoveredRef.current !== null) {
      hoveredRef.current = null;
      setHovered(null);
    }
  }, []);
  const onClick = useCallback(
    (key: SeriesKey, event: React.MouseEvent) => {
      const index = plots.indexAt(key, event.clientX);
      if (index !== null) pin(index);
    },
    [plots, pin],
  );

  const onInspect = () => pin(selectedRef.current === null ? count - 1 : null);
  const onInspectKey = (event: React.KeyboardEvent) => {
    if (!count || !CURSOR_KEYS.includes(event.key)) return;
    event.preventDefault();
    const base = pinned ?? count - 1;
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    pin(event.key === 'Escape' ? null : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : Math.max(0, Math.min(count - 1, base + step)));
  };
  const onCsv = () => {
    if (count && kind) downloadCsv(samples, kind);
  };

  return (
    <section className='panel history' id='history' aria-labelledby='history-title' data-empty={String(!last)}>
      <div className='history-top'>
        <div>
          <h2 id='history-title'>Session history</h2>
          <p id='history-meta'>
            {last ? `${sessionTime(last.t, last.t)} elapsed${status === 'live' ? ' · 1 sample/s' : ' · Recording paused'}` : 'Readings from this page session'}
          </p>
        </div>
        <div className='history-export'>
          <button className='export' id='csv' type='button' aria-describedby='session-lifetime' disabled={!last} onClick={onCsv}>
            <Icon name='download' />
            Download CSV
          </button>
          <p id='session-lifetime'>History clears on reload.</p>
        </div>
      </div>
      <div className='sample-tools'>
        <div className='sample-label'>
          <span id='chart-time' className='sample-time mono'>
            {timeLabel(row, last?.t ?? 0, shown !== null, status)}
          </span>
          <span id='sample-hint' className='sample-hint' hidden={!count}>
            {pinned === null ? 'Click or tap a chart to pin a sample.' : 'Use arrow keys or tap a chart.'}
          </span>
        </div>
        <button
          id='inspect'
          className='scrub'
          type='button'
          aria-pressed={pinned !== null}
          aria-describedby='cursor-help'
          disabled={!last}
          onClick={onInspect}
          onKeyDown={onInspectKey}
        >
          {pinned === null ? 'Inspect samples' : status === 'live' ? 'Return to live' : 'Clear cursor'}
        </button>
        <span className='sr-only' id='cursor-help'>
          Use left and right arrow keys to move the shared cursor. Press Escape to return to the latest reading.
        </span>
        <span className='sr-only' id='cursor-announcement' role='status'>
          {announcement}
        </span>
      </div>
      <div className='chart-rows' id='chart-rows' hidden={!last} ref={rowsRef}>
        {SERIES.map((series) => (
          <ChartRow
            key={series.key}
            series={series}
            hidden={series.key === 'ah' && !capacity}
            value={valueText(row, series, kind)}
            plotRef={plotRef}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            onClick={onClick}
          />
        ))}
      </div>
      <p className='totals-note' id='totals-note' hidden={!last}>
        {capacity ? 'Capacity and energy are meter totals since the last reset.' : 'Energy is the meter’s total since the last reset.'}
      </p>
    </section>
  );
};

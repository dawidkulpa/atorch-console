/**
 * The five history plots: uPlot instances driven outside React, so a new sample never re-renders the
 * chart rows.
 *
 * Performance contract: data columns grow by append (ChartData), uPlot draws about
 * one point per pixel column (levels.ts) and gets setData at most once per animation frame, nothing is drawn while the page is hidden (one catch-up
 * frame on visibilitychange), and the shared cursor only repaints from cached paths.
 */
import uPlot from 'uplot';
import { decimals, MeterKind, Sample, SeriesKey, SERIES } from '../../../session/types';
import { axisRange, axisTime, domain, timeSplits } from './axis';
import { ChartData } from './chartData';
import { nearestIndex } from './levels';

const FONT = '11px ui-monospace, Menlo, monospace';
/** Y axis: space between plot and labels, smallest width, free space after the longest label (CSS px). */
const Y_GAP = 7;
const Y_MIN_SIZE = 51;
const Y_END_PX = 2;

let charWidth: number | undefined;
/** Width of one character of the (monospace) axis font, measured once. */
function fontCharWidth(): number {
  if (charWidth === undefined) {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return 7;
    ctx.font = FONT;
    charWidth = ctx.measureText('0000000000').width / 10;
  }
  return charWidth;
}
const LAST_KEY = SERIES[SERIES.length - 1].key;

interface Slot {
  el?: HTMLDivElement;
  u?: uPlot;
  kind?: MeterKind;
  size?: { width: number; height: number };
}

/** AC power is an independent reading, drawn linear; everything else is stepped. */
const isLinear = (key: SeriesKey, kind: MeterKind | undefined) => key === 'w' && kind === 'ac';

const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export class HistoryPlots {
  readonly data = new ChartData();
  private slots: Record<SeriesKey, Slot> = { v: {}, a: {}, w: {}, ah: {}, wh: {} };
  private samples: readonly Sample[] = [];
  private kind?: MeterKind;
  private hidden = new Set<SeriesKey>();
  /** Shared cursor: sample index, null = latest. */
  private cursor: number | null = null;
  private dataDirty = false;
  private sizeDirty = false;
  private cursorDirty = false;
  private frame = 0;
  private observer?: ResizeObserver;
  /** Y axis width shared by all plots, so their plot areas and time grids stay aligned. */
  private yAxisSize = Y_MIN_SIZE;

  constructor() {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Attach the element whose size the plots follow (ResizeObserver on #chart-rows). */
  observe(container: HTMLElement | null) {
    this.observer?.disconnect();
    if (!container) return;
    this.observer = new ResizeObserver(() => {
      this.sizeDirty = true;
      this.schedule();
    });
    this.observer.observe(container);
  }

  setElement(key: SeriesKey, el: HTMLDivElement | null) {
    const slot = this.slots[key];
    if (slot.el === el) return;
    this.destroyPlot(key);
    slot.el = el ?? undefined;
    this.dataDirty = true;
    this.schedule();
  }

  update(samples: readonly Sample[], kind: MeterKind | undefined, hidden: ReadonlySet<SeriesKey>) {
    this.samples = samples;
    this.kind = kind;
    this.hidden = new Set(hidden);
    this.dataDirty = true;
    this.schedule();
  }

  setCursor(index: number | null) {
    if (index === this.cursor) return;
    this.cursor = index;
    this.cursorDirty = true;
    this.schedule();
  }

  /** Sample index under clientX of a pointer on plot `key`, or null outside the plot area. */
  indexAt(key: SeriesKey, clientX: number): number | null {
    const { el, u } = this.slots[key];
    if (!el || !u || !this.data.length) return null;
    const x = clientX - el.getBoundingClientRect().left;
    const { left, width } = u.bbox;
    const ratio = window.devicePixelRatio;
    if (x < left / ratio - 3 || x > (left + width) / ratio + 3) return null;
    // uPlot draws decimated columns (levels.ts), so map the pointer to a time, then to the closest
    // sample of the full data.
    const index = nearestIndex(this.data.xs, u.posToVal(x - left / ratio, 'x'));
    return index >= 0 ? index : null;
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.observer?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const { key } of SERIES) this.destroyPlot(key);
  }

  /** Run pending work now (tests and the frame callback). */
  flush = () => {
    this.frame = 0;
    if (document.hidden) return;
    if (this.dataDirty || this.sizeDirty) this.render();
    else if (this.cursorDirty) for (const { key } of SERIES) this.slots[key].u?.redraw(false, false);
    this.dataDirty = this.sizeDirty = this.cursorDirty = false;
  };

  private onVisibility = () => {
    if (!document.hidden) this.schedule();
  };

  private schedule() {
    if (this.frame || document.hidden) return;
    this.frame = requestAnimationFrame(this.flush);
  }

  private destroyPlot(key: SeriesKey) {
    const slot = this.slots[key];
    slot.u?.destroy();
    slot.u = undefined;
    slot.kind = undefined;
  }

  /** Sync appended samples into the columns and redraw every visible plot (O(1) axis ranges). */
  private render() {
    const { data } = this;
    if (this.dataDirty) data.sync(this.samples);
    const { end } = domain(data.lastT);
    const yAxisSize = this.measureYAxis();
    const resized = yAxisSize !== this.yAxisSize;
    this.yAxisSize = yAxisSize;
    // Sizes are read only after a resize or for a new plot (a read after React's commit forces layout),
    // and all of them before any plot writes to the DOM (no layout thrash).
    const sizes = SERIES.map(({ key }) => {
      const slot = this.slots[key];
      if (slot.el && (this.sizeDirty || !slot.u || slot.kind !== this.kind)) {
        slot.size = { width: Math.floor(slot.el.clientWidth), height: Math.floor(slot.el.clientHeight) };
      }
      return slot.el ? slot.size : undefined;
    });
    SERIES.forEach(({ key }, i) => {
      const slot = this.slots[key];
      const size = sizes[i];
      if (!slot.el || !size || !data.length || this.hidden.has(key) || slot.kind !== this.kind) this.destroyPlot(key);
      if (!slot.el || !size || !data.length || this.hidden.has(key)) return;
      if (!slot.u) {
        slot.u = this.makePlot(key, slot.el, size);
        slot.kind = this.kind;
      }
      const u = slot.u;
      const range = axisRange(key, this.kind, data.lo[key], data.hi[key]);
      u.batch(() => {
        // setSize also recomputes the axis sizes when only the shared y axis width changed.
        if (resized || u.width !== size.width || u.height !== size.height) u.setSize(size);
        u.setData(data.view(key, u.bbox.width ? u.bbox.width / window.devicePixelRatio : size.width, !isLinear(key, this.kind)), false);
        u.setScale('x', { min: 0, max: end });
        u.setScale('y', { min: range.min, max: range.max });
      });
    });
  }

  /** Width that fits the longest y tick label of every visible plot. */
  private measureYAxis(): number {
    const { data } = this;
    let chars = 0;
    for (const { key } of SERIES) {
      if (this.hidden.has(key) || !this.slots[key].el) continue;
      const dp = decimals(this.kind, key);
      for (const value of axisRange(key, this.kind, data.lo[key], data.hi[key]).vals) chars = Math.max(chars, value.toFixed(dp).length);
    }
    return Math.max(Y_MIN_SIZE, Math.ceil(Y_GAP + chars * fontCharWidth() + Y_END_PX));
  }

  /** Create the uPlot instance for one series. */
  private makePlot(key: SeriesKey, el: HTMLDivElement, size: { width: number; height: number }): uPlot {
    const last = key === LAST_KEY;
    const grid = { show: true, stroke: color('--grid'), width: 1 };
    const muted = color('--muted');
    const border = color('--border');
    const stroke = color(`--${key}`);
    const surface = color('--surface');
    const kind = this.kind;
    const linear = isLinear(key, kind);
    const dp = decimals(kind, key);
    const options: uPlot.Options = {
      width: size.width,
      height: size.height,
      padding: [5, 0, last ? 4 : 5, 18],
      legend: { show: false },
      select: { show: false, left: 0, top: 0, width: 0, height: 0 },
      cursor: { show: false },
      scales: { x: { time: false }, y: { auto: false } },
      series: [
        {},
        {
          stroke,
          width: 1.55,
          fill: `color-mix(in oklch, ${stroke} 11%, transparent)`,
          spanGaps: false,
          points: { show: false },
          paths: linear ? uPlot.paths.linear!() : uPlot.paths.stepped!({ align: 1 }),
        },
      ],
      axes: [
        {
          side: 2,
          stroke: muted,
          border: { show: true, stroke: border, width: 1 },
          font: FONT,
          size: last ? 20 : 0,
          gap: 4,
          ticks: { show: false },
          grid,
          // Same width on all five plots, so the grids stay aligned.
          splits: (u) => timeSplits(this.data.lastT, u.bbox.width / window.devicePixelRatio),
          values: (_u, splits) => (last ? splits.map((s) => axisTime(s, this.data.lastT)) : splits.map(() => '')),
        },
        {
          side: 1,
          stroke: muted,
          border: { show: false },
          font: FONT,
          size: () => this.yAxisSize,
          gap: Y_GAP,
          ticks: { show: false },
          grid,
          splits: () => axisRange(key, kind, this.data.lo[key], this.data.hi[key]).vals,
          values: (_u, splits) => splits.map((n) => n.toFixed(dp)),
        },
      ],
      hooks: { draw: [(u) => this.drawCursor(u, key, stroke, muted, surface)] },
    };
    return new uPlot(options, [[], []], el);
  }

  /** Draw hook: dashed line at a pinned/hovered sample, dot at the shown value. */
  private drawCursor(u: uPlot, key: SeriesKey, stroke: string, muted: string, surface: string) {
    const { data } = this;
    const index = this.cursor !== null && this.cursor < data.length ? this.cursor : null;
    const i = index ?? data.length - 1;
    const value = data.ys[key][i];
    if (i < 0 || value == null) return;
    const { ctx, bbox } = u;
    const x = u.valToPos(data.xs[i], 'x', true);
    const y = u.valToPos(value, 'y', true);
    const px = window.devicePixelRatio;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    ctx.save();
    if (index !== null) {
      ctx.strokeStyle = muted;
      ctx.lineWidth = px;
      ctx.setLineDash([3 * px, 3 * px]);
      ctx.beginPath();
      ctx.moveTo(x, bbox.top);
      ctx.lineTo(x, bbox.top + bbox.height);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = stroke;
    ctx.strokeStyle = surface;
    ctx.lineWidth = px * 1.3;
    ctx.beginPath();
    ctx.arc(x, y, 3.4 * px, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

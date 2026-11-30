/**
 * uPlot data buffers for the session history.
 *
 * The store's `samples` array is replaced on every report (immer), but its existing elements keep their
 * identity. sync() uses that to append only the new samples to the column arrays uPlot draws from, and
 * keeps a running min/max per series so the axis range never rescans the history.
 */
import { Sample, SeriesKey, SERIES } from '../../../session/types';
import { MinMaxLevels } from './levels';

export type SyncResult = 'unchanged' | 'append' | 'rebuild';

type Columns = Record<SeriesKey, (number | null)[]>;

const emptyColumns = (): Columns => ({ v: [], a: [], w: [], ah: [], wh: [] });
const emptyLevels = (): Record<SeriesKey, MinMaxLevels> => ({
  v: new MinMaxLevels(),
  a: new MinMaxLevels(),
  w: new MinMaxLevels(),
  ah: new MinMaxLevels(),
  wh: new MinMaxLevels(),
});

export class ChartData {
  /** Sample times (seconds); uPlot's x column. */
  xs: number[] = [];
  /** One y column per series; null = gap or not reported. */
  ys: Columns = emptyColumns();
  /** Min/max levels per series for drawing (see levels.ts). */
  levels = emptyLevels();
  /** Running minimum / maximum of the non-null values per series (Infinity / -Infinity when none). */
  lo: Record<SeriesKey, number> = { v: Infinity, a: Infinity, w: Infinity, ah: Infinity, wh: Infinity };
  hi: Record<SeriesKey, number> = { v: -Infinity, a: -Infinity, w: -Infinity, ah: -Infinity, wh: -Infinity };

  private first?: Sample;
  private last?: Sample;

  get length() {
    return this.xs.length;
  }

  get lastT() {
    return this.xs.length ? this.xs[this.xs.length - 1] : 0;
  }

  /** Bring the columns in line with `samples`; appends when the old samples are a prefix, else rebuilds. */
  sync(samples: readonly Sample[]): SyncResult {
    const n = this.xs.length;
    const isPrefix = n > 0 && samples.length >= n && samples[0] === this.first && samples[n - 1] === this.last;
    if (isPrefix && samples.length === n) return 'unchanged';
    if (n === 0 && samples.length === 0) return 'unchanged';
    let result: SyncResult = 'append';
    if (!isPrefix) {
      this.reset();
      result = 'rebuild';
    }
    for (let i = this.xs.length; i < samples.length; i++) this.push(samples[i]);
    this.first = samples[0];
    this.last = samples[samples.length - 1];
    return result;
  }

  private reset() {
    // New arrays (not length = 0): uPlot may still hold the old ones until the next setData.
    this.xs = [];
    this.ys = emptyColumns();
    this.levels = emptyLevels();
    for (const { key } of SERIES) {
      this.lo[key] = Infinity;
      this.hi[key] = -Infinity;
    }
    this.first = this.last = undefined;
  }

  /** Columns of series `key` for a plot `width` pixels wide (about one point per pixel; see levels.ts). */
  view(key: SeriesKey, width: number, stepped: boolean): [number[], (number | null)[]] {
    return this.levels[key].decimate(this.xs, this.ys[key], width, stepped);
  }

  private push(sample: Sample) {
    const i = this.xs.length;
    this.xs.push(sample.t);
    for (const { key } of SERIES) {
      const value = sample[key] ?? null;
      this.ys[key].push(value);
      this.levels[key].push(this.ys[key], i);
      if (value !== null) {
        if (value < this.lo[key]) this.lo[key] = value;
        if (value > this.hi[key]) this.hi[key] = value;
      }
    }
  }
}

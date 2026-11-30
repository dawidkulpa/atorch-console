/**
 * Min/max levels, so long sessions stay smooth to draw.
 *
 * A plot is only a few hundred pixels wide, but a day of samples is 86,400 points per series; building
 * and filling that path on every sample costs hundreds of milliseconds. Level k keeps, for each run of
 * 2^k consecutive samples, the index of its minimum and maximum, updated on append in O(levels).
 * decimate() then picks the coarsest level that has at most one run per two pixels and emits each
 * run's extremes in time order (plus the very first and last sample), so steps, spikes and dips stay
 * visible while the path has about one point per pixel. Runs that contain a gap (null) are split down to the samples
 * around the gap, so gaps keep breaking the line exactly where they are.
 */
const MAX_LEVEL = 20; // 2^20 samples ≈ 12 days at 1 sample/s

interface Level {
  iMin: number[];
  iMax: number[];
  hasNull: boolean[];
}

export class MinMaxLevels {
  private levels: Level[] = Array.from({ length: MAX_LEVEL + 1 }, () => ({ iMin: [], iMax: [], hasNull: [] }));

  /** Record sample `i` (the next index) of column `ys`. */
  push(ys: readonly (number | null)[], i: number) {
    const value = ys[i];
    for (let k = 1; k <= MAX_LEVEL; k++) {
      const level = this.levels[k];
      const run = i >> k;
      if (run === level.iMin.length) {
        level.iMin.push(-1);
        level.iMax.push(-1);
        level.hasNull.push(false);
      }
      if (value === null) {
        level.hasNull[run] = true;
        continue;
      }
      const lo = level.iMin[run];
      const hi = level.iMax[run];
      if (lo < 0 || value < (ys[lo] as number)) level.iMin[run] = i;
      if (hi < 0 || value > (ys[hi] as number)) level.iMax[run] = i;
    }
  }

  /**
   * Columns for a plot `width` pixels wide: the samples themselves up to `width` of them, else at most
   * `width / 2` runs of at most 2 points each. With
   * `stepped`, a point that repeats the previous value is dropped (it adds only a collinear horizontal
   * segment) unless it is the last point or ends a line before a gap; flat stretches then cost nothing.
   */
  decimate(xs: number[], ys: (number | null)[], width: number, stepped: boolean): [number[], (number | null)[]] {
    const n = xs.length;
    const target = Math.max(1, Math.floor(width));
    if (n <= target && !stepped) return [xs, ys];
    const outX: number[] = [];
    const outY: (number | null)[] = [];
    let previous = -1;
    let held = -1;
    const emit = (i: number) => {
      if (i === previous || i === held) return;
      const y = ys[i];
      if (stepped && y !== null) {
        const last = outY.length ? outY[outY.length - 1] : null;
        if (last !== null && y === last) {
          held = i; // same value: keep only if it turns out to end a line
          return;
        }
      }
      if (held >= 0 && y === null) {
        outX.push(xs[held]);
        outY.push(ys[held]);
      }
      held = -1;
      outX.push(xs[i]);
      outY.push(y);
      previous = i;
    };
    // Emit run `run` of level `k`; a run with a gap is split into its halves down to single samples,
    // so a gap costs a few points per level instead of the whole run.
    const emitRun = (k: number, run: number) => {
      const start = run * 2 ** k;
      if (start >= n) return;
      if (k === 0) {
        emit(start);
        return;
      }
      const level = this.levels[k];
      if (level.hasNull[run]) {
        emitRun(k - 1, 2 * run);
        emitRun(k - 1, 2 * run + 1);
        return;
      }
      // A run is at most two pixels wide: its extremes in time order are what the eye can see.
      const a = level.iMin[run];
      const b = level.iMax[run];
      emit(Math.min(a, b));
      emit(Math.max(a, b));
    };
    if (n <= target) {
      for (let i = 0; i < n; i++) emit(i);
    } else {
      let k = 1;
      // Runs of two pixels give two points each: about one point per pixel, as many as the raw data at n = width.
      while (k < MAX_LEVEL && Math.ceil(n / 2 ** k) > target / 2) k++;
      emit(0);
      const runs = Math.ceil(n / 2 ** k);
      for (let run = 0; run < runs; run++) emitRun(k, run);
      emit(n - 1);
    }
    if (held >= 0) {
      outX.push(xs[held]);
      outY.push(ys[held]);
    }
    return [outX, outY];
  }
}

/** Index of the sample whose time is closest to `t` (xs ascending); -1 when empty. */
export function nearestIndex(xs: readonly number[], t: number): number {
  if (!xs.length) return -1;
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && t - xs[lo - 1] <= xs[lo] - t ? lo - 1 : lo;
}

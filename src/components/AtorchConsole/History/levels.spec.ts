import { expect } from 'chai';
import { MinMaxLevels, nearestIndex } from './levels';

function build(ys: (number | null)[]) {
  const levels = new MinMaxLevels();
  const xs: number[] = [];
  const column: (number | null)[] = [];
  ys.forEach((y, i) => {
    xs.push(i);
    column.push(y);
    levels.push(column, i);
  });
  return { levels, xs, column };
}

// Deterministic pseudo-random walk with a few gaps.
function walk(n: number): (number | null)[] {
  let seed = 7;
  let y = 5;
  return Array.from({ length: n }, (_, i) => {
    seed = (seed * 16807) % 2147483647;
    if (i % 997 === 500) return null;
    y += ((seed % 5) - 2) * 0.01;
    return Number(y.toFixed(2));
  });
}

describe('MinMaxLevels.decimate', () => {
  it('returns the input columns when they fit the width', () => {
    const { levels, xs, column } = build([1, 2, 3]);
    const [x, y] = levels.decimate(xs, column, 10, false);
    expect(x).to.equal(xs);
    expect(y).to.equal(column);
  });

  it('drops repeated values of a stepped line but keeps line ends and gap edges', () => {
    const { levels, xs, column } = build([1, 1, 1, 2, 2, null, 3, 3, 3]);
    const [x, y] = levels.decimate(xs, column, 100, true);
    expect(x).to.deep.equal([0, 3, 4, 5, 6, 8]);
    expect(y).to.deep.equal([1, 2, 2, null, 3, 3]);
    // A linear line keeps every point.
    expect(levels.decimate(xs, column, 100, false)[0]).to.equal(xs);
  });

  it('keeps every run extreme, the ends and every gap, in time order, within about one point per pixel', () => {
    const n = 20_000;
    const width = 300;
    const { levels, xs, column } = build(walk(n));
    for (const stepped of [false, true]) {
      const [x, y] = levels.decimate(xs, column, width, stepped);
      expect(x.length).to.be.at.most(width + 2 + 2 * 8 * Math.ceil(n / 997));
      for (let i = 1; i < x.length; i++) expect(x[i]).to.be.greaterThan(x[i - 1]);
      expect(x[0]).to.equal(0);
      expect(x[x.length - 1]).to.equal(n - 1);
      expect(y[y.length - 1]).to.equal(column[n - 1]);
      const values = column.filter((v): v is number => v !== null);
      const kept = y.filter((v): v is number => v !== null);
      expect(Math.min(...kept)).to.equal(Math.min(...values));
      expect(Math.max(...kept)).to.equal(Math.max(...values));
      const gaps = xs.filter((t) => column[t] === null);
      for (const t of gaps) expect(y[x.indexOf(t)]).to.equal(null);
      // Every emitted point is a real sample.
      x.forEach((t, i) => expect(y[i]).to.equal(column[t]));
    }
  });

  it('stays correct while samples are appended', () => {
    const all = walk(5000);
    const levels = new MinMaxLevels();
    const xs: number[] = [];
    const column: (number | null)[] = [];
    all.forEach((v, i) => {
      xs.push(i);
      column.push(v);
      levels.push(column, i);
      if (i % 777 === 0 && i > 0) {
        const [, y] = levels.decimate(xs, column, 100, true);
        const values = column.filter((c): c is number => c !== null);
        const kept = y.filter((c): c is number => c !== null);
        expect(Math.max(...kept)).to.equal(Math.max(...values));
        expect(Math.min(...kept)).to.equal(Math.min(...values));
      }
    });
  });
});

describe('nearestIndex', () => {
  it('finds the closest sample time', () => {
    const xs = [0, 1, 2, 5, 9];
    expect(nearestIndex(xs, -3)).to.equal(0);
    expect(nearestIndex(xs, 1.4)).to.equal(1);
    expect(nearestIndex(xs, 3.4)).to.equal(2);
    expect(nearestIndex(xs, 3.6)).to.equal(3);
    expect(nearestIndex(xs, 100)).to.equal(4);
    expect(nearestIndex([], 1)).to.equal(-1);
  });
});

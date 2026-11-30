import { expect } from 'chai';
import { Sample } from '../../../session/types';
import { axisRange, axisTime, cursorTime, domain, sessionTime, timeSplits } from './axis';
import { ChartData } from './chartData';

const sample = (t: number, v: number | null, ah?: number | null): Sample => ({ t, v, a: v, w: v, wh: v, ...(ah === undefined ? {} : { ah }) });

describe('ChartData', () => {
  it('appends only the new samples when the old ones are a prefix', () => {
    const data = new ChartData();
    const a = [sample(0, 5), sample(1, 6)];
    expect(data.sync(a)).to.equal('rebuild');
    const xs = data.xs;
    expect(data.sync([...a, sample(2, 4)])).to.equal('append');
    expect(data.xs).to.equal(xs);
    expect(data.xs).to.deep.equal([0, 1, 2]);
    expect(data.ys.v).to.deep.equal([5, 6, 4]);
    expect(data.lo.v).to.equal(4);
    expect(data.hi.v).to.equal(6);
  });

  it('reports unchanged for the same samples', () => {
    const data = new ChartData();
    const a = [sample(0, 5)];
    data.sync(a);
    expect(data.sync([...a])).to.equal('unchanged');
    expect(new ChartData().sync([])).to.equal('unchanged');
  });

  it('rebuilds into new arrays when the history was replaced', () => {
    const data = new ChartData();
    data.sync([sample(0, 5), sample(1, 9)]);
    const xs = data.xs;
    expect(data.sync([sample(0, 1)])).to.equal('rebuild');
    expect(data.xs).not.to.equal(xs);
    expect(data.xs).to.deep.equal([0]);
    expect(data.hi.v).to.equal(1);
    expect(data.sync([])).to.equal('rebuild');
    expect(data.length).to.equal(0);
  });

  it('keeps gaps and unreported fields as null and out of the range', () => {
    const data = new ChartData();
    data.sync([sample(0, 5), sample(1, null, null), sample(2, 7)]);
    expect(data.ys.v).to.deep.equal([5, null, 7]);
    expect(data.ys.ah).to.deep.equal([null, null, null]);
    expect(data.lo.v).to.equal(5);
    expect(data.lo.ah).to.equal(Infinity);
  });
});

describe('axis', () => {
  it('pads a flat voltage to one step either side', () => {
    const r = axisRange('v', 'usb', 5.07, 5.07);
    expect(r.vals.map((n) => n.toFixed(2))).to.deep.equal(['5.06', '5.07', '5.08']);
    expect(r.min).to.be.lessThan(5.06);
    expect(r.max).to.be.greaterThan(5.08);
  });

  it('rounds a wider range to a 1-2-5 unit', () => {
    const r = axisRange('w', 'ac', 64.03, 77.18);
    expect(r.vals.map((n) => n.toFixed(2))).to.deep.equal(['60.00', '70.00', '80.00']);
  });

  it('steps AC and DC current in milliamperes', () => {
    const r = axisRange('a', 'dc', 0.06, 0.06);
    expect(r.vals.map((n) => n.toFixed(3))).to.deep.equal(['0.059', '0.060', '0.061']);
    expect(axisRange('a', 'usb', 0.12, 0.12).vals.map((n) => n.toFixed(2))).to.deep.equal(['0.11', '0.12', '0.13']);
  });

  it('falls back to a fixed range without values', () => {
    expect(axisRange('ah', 'usb', Infinity, -Infinity).vals).to.have.length(2);
  });

  it('scales the time grid with the session length', () => {
    expect(domain(10)).to.deep.equal({ end: 60, unit: 60 });
    expect(timeSplits(240)).to.deep.equal([0, 60, 120, 180, 240]);
    expect(domain(3600).unit).to.equal(600);
    expect(domain(86_400).unit).to.equal(3600);
  });

  it('keeps the one-minute grid for short sessions on a normal plot', () => {
    expect(timeSplits(240, 730)).to.deep.equal([0, 60, 120, 180, 240]);
    expect(timeSplits(240, 270)).to.deep.equal([0, 60, 120, 180, 240]);
  });

  it('widens the grid step so labels never overlap', () => {
    for (const lastT of [3600, 14_400, 86_399, 86_400, 400_000, 2_000_000]) {
      for (const width of [120, 270, 730, 1400]) {
        const splits = timeSplits(lastT, width);
        const { end } = domain(lastT);
        const spacing = splits.length > 1 ? (width * (splits[1] - splits[0])) / end : Infinity;
        expect(spacing, `${lastT}s at ${width}px`).to.be.at.least(axisTime(end, lastT).length * 7 + 16);
        expect(splits[0]).to.equal(0);
      }
    }
    expect(timeSplits(86_400, 730)).to.deep.equal([0, 7200, 14_400, 21_600, 28_800, 36_000, 43_200, 50_400, 57_600, 64_800, 72_000, 79_200, 86_400]);
  });

  it('labels the axis MM:SS up to an hour and H:MM beyond', () => {
    expect(axisTime(240, 240)).to.equal('04:00');
    expect(axisTime(3600, 3600)).to.equal('60:00');
    expect(axisTime(1800, 3601)).to.equal('0:30');
    expect(axisTime(85_500, 86_400)).to.equal('23:45');
  });

  it('keeps MM:SS in the text until the session reaches four-digit minutes', () => {
    expect(sessionTime(240, 240)).to.equal('04:00');
    expect(sessionTime(59_999, 59_999)).to.equal('999:59');
    expect(sessionTime(600, 59_999)).to.equal('10:00');
    expect(sessionTime(60_000, 60_000)).to.equal('16:40');
    expect(sessionTime(59_133, 86_399)).to.equal('16:25');
    expect(sessionTime(86_399, 86_399)).to.equal('23:59');
  });

  it('keeps seconds in the inspect-bar time once the panel uses the long format', () => {
    expect(cursorTime(120, 240)).to.equal('02:00');
    expect(cursorTime(59_999, 59_999)).to.equal('999:59');
    expect(cursorTime(54_549, 86_399)).to.equal('15:09:09');
    expect(cursorTime(54_550, 86_399)).to.equal('15:09:10');
    expect(cursorTime(5, 86_399)).to.equal('0:00:05');
    expect(cursorTime(86_399, 86_399)).to.equal('23:59:59');
  });
});

import { assert } from 'chai';
import 'mocha';
import { readFileSync } from 'fs';
import { join } from 'path';
import { csvFileName, toCsv } from './csv';
import { fixtureSamples } from '../testing/fixtures';
import { MeterKind } from './types';

describe('csv', () => {
  for (const kind of ['usb', 'ac', 'dc'] as MeterKind[]) {
    it(`${kind} equals the reference CSV byte for byte`, () => {
      const reference = readFileSync(join(__dirname, '__golden__', `${kind}.csv`), 'utf8');
      assert.equal(toCsv(fixtureSamples(kind), kind), reference);
    });
  }
  it('skips gap rows', () => {
    const rows = fixtureSamples('dc').slice(0, 2);
    const gap = { t: 1, v: null, a: null, w: null, ah: null, wh: null };
    const csv = toCsv([rows[0], gap, { ...rows[1], t: 2 }], 'dc');
    assert.deepEqual(csv.split('\r\n').map((l) => l.split(',')[0]), ['elapsed_seconds', '0', '2', '']);
  });
  it('names the file by kind', () => {
    assert.equal(csvFileName('usb'), 'atorch-usb-session.csv');
  });
});

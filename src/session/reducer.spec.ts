import { assert } from 'chai';
import 'mocha';
import { deviceSelected, reportReceived, sessionReducer, statusChanged } from './reducer';
import { ConnectionStatus, MeterKind, Sample, SessionState } from './types';

const base = (patch: Partial<SessionState> = {}): SessionState => ({ status: 'idle', samples: [], ...patch });
const sample = (v = 5): Omit<Sample, 't'> => ({ v, a: 1, w: v, ah: 0, wh: 0 });
const reduce = (state: SessionState, ...actions: Parameters<typeof sessionReducer>[1][]) =>
  actions.reduce((s, a) => sessionReducer(s, a), state);
const change = (status: ConnectionStatus, at = 0) => statusChanged({ status, at });
const report = (at: number, kind: MeterKind = 'usb', v = 5) => reportReceived({ kind, sample: sample(v), at });

describe('session reducer: transition table', () => {
  for (const from of ['idle', 'cancelled', 'failed', 'lost'] as const) {
    it(`${from} -> picking`, () => {
      assert.equal(reduce(base({ status: from }), change('picking')).status, 'picking');
    });
  }
  it('picking -> waiting with device name', () => {
    const s = reduce(base({ status: 'picking' }), deviceSelected({ name: 'UD24' }), change('waiting'));
    assert.equal(s.status, 'waiting');
    assert.equal(s.deviceName, 'UD24');
  });
  it('picking -> cancelled / failed', () => {
    assert.equal(reduce(base({ status: 'picking' }), change('cancelled')).status, 'cancelled');
    assert.equal(reduce(base({ status: 'picking' }), change('failed')).status, 'failed');
  });
  it('waiting -> failed', () => {
    assert.equal(reduce(base({ status: 'waiting' }), change('failed')).status, 'failed');
  });
  it('waiting -> live on first report', () => {
    const s = reduce(base({ status: 'waiting' }), report(1000));
    assert.equal(s.status, 'live');
    assert.deepEqual(s.samples.map((x) => x.t), [0]);
    assert.equal(s.meterKind, 'usb');
    assert.equal(s.startedAt, 1000);
  });
  for (const from of ['waiting', 'live'] as const) {
    it(`${from} -> lost`, () => assert.equal(reduce(base({ status: from }), change('lost')).status, 'lost'));
    it(`${from} -> idle keeps samples`, () => {
      const s = reduce(base({ status: from, samples: [{ t: 0, ...sample() }] }), change('idle'));
      assert.equal(s.status, 'idle');
      assert.lengthOf(s.samples, 1);
    });
  }
  it('live -> live appends a sample', () => {
    const s = reduce(base({ status: 'waiting' }), report(0), report(1000), report(2000));
    assert.deepEqual(s.samples.map((x) => x.t), [0, 1, 2]);
  });
  it('ignores every other event', () => {
    const all: ConnectionStatus[] = ['unsupported', 'idle', 'picking', 'cancelled', 'waiting', 'live', 'lost', 'failed'];
    const allowed: Record<string, string[]> = {
      idle: ['picking'], cancelled: ['picking'], failed: ['picking'], lost: ['picking'],
      picking: ['waiting', 'cancelled', 'failed'], waiting: ['failed', 'lost', 'idle'], live: ['lost', 'idle'], unsupported: [],
    };
    for (const from of all) {
      for (const to of all) {
        if (allowed[from].includes(to)) continue;
        assert.equal(reduce(base({ status: from }), change(to)).status, from, `${from} -> ${to}`);
      }
    }
  });
  it('ignores reports unless waiting or live', () => {
    for (const status of ['unsupported', 'idle', 'picking', 'cancelled', 'lost', 'failed'] as const) {
      const s = reduce(base({ status }), report(0));
      assert.equal(s.status, status);
      assert.lengthOf(s.samples, 0);
    }
  });
  it('ignores a device name outside picking', () => {
    assert.isUndefined(reduce(base({ status: 'idle' }), deviceSelected({ name: 'x' })).deviceName);
  });
});

describe('session reducer: time rule', () => {
  it('first sample is t=0 and later t = round(elapsed seconds)', () => {
    const s = reduce(base({ status: 'waiting' }), report(10_000), report(12_000), report(15_400));
    assert.deepEqual(s.samples.map((x) => x.t), [0, 2, 5]);
  });
  it('is strictly increasing when reports arrive faster than 1/s', () => {
    const s = reduce(base({ status: 'waiting' }), report(0), report(100), report(200), report(300), report(2000));
    assert.deepEqual(s.samples.map((x) => x.t), [0, 1, 2, 3, 4]);
  });
});

describe('session reducer: gap rule', () => {
  const live = () => reduce(base({ status: 'waiting' }), report(0), report(1000));
  it('inserts one gap row when live resumes after more than 1300 ms', () => {
    const s = reduce(live(), change('lost', 1000), change('picking', 1500), change('waiting', 2000), report(2400, 'usb', 6));
    assert.deepEqual(s.samples.map((x) => x.t), [0, 1, 2, 3]);
    const gap = s.samples[2];
    assert.deepEqual([gap.v, gap.a, gap.w, gap.wh, gap.ah], [null, null, null, null, null]);
    assert.equal(s.samples[3].v, 6);
  });
  it('gap row has no ah for AC', () => {
    let s = reduce(base({ status: 'waiting' }), report(0, 'ac'));
    s = reduce(s, change('idle', 500), change('picking', 600), change('waiting', 700), report(5000, 'ac'));
    assert.notProperty(s.samples[1], 'ah');
  });
  it('no gap when live resumes within 1300 ms', () => {
    const s = reduce(live(), change('lost', 1000), change('picking', 1100), change('waiting', 1200), report(2300));
    assert.lengthOf(s.samples, 3);
  });
  it('no gap for a late report while staying live', () => {
    const s = reduce(live(), report(9000));
    assert.lengthOf(s.samples, 3);
    assert.equal(s.samples[2].t, 9);
  });
  it('time after a gap keeps strictly increasing t', () => {
    const s = reduce(live(), change('idle', 1000), change('picking', 1100), change('waiting', 1200), report(3000));
    assert.deepEqual(s.samples.map((x) => x.t), [0, 1, 2, 3]);
  });
});

describe('session reducer: kind change', () => {
  it('clears samples and restarts the clock', () => {
    let s = reduce(base({ status: 'waiting' }), report(0, 'usb'), report(1000, 'usb'));
    s = reduce(s, change('idle', 1500), change('picking', 1600), change('waiting', 1700), report(60_000, 'ac'));
    assert.equal(s.meterKind, 'ac');
    assert.deepEqual(s.samples.map((x) => x.t), [0]);
    assert.equal(s.startedAt, 60_000);
  });
});

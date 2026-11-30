import { assert } from 'chai';
import 'mocha';
import { statusChanged } from '../session/reducer';
import { configureTestStore, sessionLoaded } from './store';

describe('test store', () => {
  it('sessionLoaded replaces the session slice', () => {
    const store = configureTestStore();
    store.dispatch(sessionLoaded({ status: 'lost', samples: [{ t: 0, v: 5, a: 1, w: 5, wh: 0 }], meterKind: 'usb' }));
    assert.equal(store.getState().session.status, 'lost');
    assert.lengthOf(store.getState().session.samples, 1);
  });
  it('passes every other action to the production reducer', () => {
    const store = configureTestStore();
    store.dispatch(sessionLoaded({ status: 'idle', samples: [] }));
    store.dispatch(statusChanged({ status: 'picking', at: 0 }));
    assert.equal(store.getState().session.status, 'picking');
  });
});

import { assert } from 'chai';
import 'mocha';
import { applyMiddleware, legacy_createStore as createStore, combineReducers } from 'redux';
import { thunk } from 'redux-thunk';
import { cancelPicking, connectMeter, disconnectMeter, sendMeterCommand } from './actions';
import { FakeDevice, installFakeBluetooth } from './fake-bluetooth';
import { sessionReducer } from './reducer';
import { SESSION_SLICE } from './types';

const USB_REPORT = 'FF5501030001CD00007F003CC80000554E0009000A00000047300D3C000000000000008F';
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('session actions', () => {
  let bt: ReturnType<typeof installFakeBluetooth>;
  const makeStore = () => {
    return createStore(
      combineReducers({ [SESSION_SLICE]: sessionReducer }),
      { [SESSION_SLICE]: { status: 'idle' as const, samples: [] } },
      applyMiddleware(thunk),
    );
  };
  const status = (store: ReturnType<typeof makeStore>) => store.getState().session.status;
  /** One report in two 20-byte BLE chunks: the service emits it as soon as it is complete. */
  const report = (device: FakeDevice) => {
    const bytes = Buffer.from(USB_REPORT, 'hex');
    device.characteristic.notify(bytes.subarray(0, 20));
    device.characteristic.notify(bytes.subarray(20));
  };

  beforeEach(() => {
    bt = installFakeBluetooth();
  });
  afterEach(() => bt.restore());

  it('chosen -> waiting -> live on first report', async () => {
    const store = makeStore();
    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    assert.equal(status(store), 'picking');
    const device = new FakeDevice();
    bt.picker().resolve(device);
    await done;
    assert.equal(status(store), 'waiting');
    assert.equal(store.getState().session.deviceName, 'UD24_BLE');
    report(device);
    assert.equal(status(store), 'live');
    assert.equal(store.getState().session.meterKind, 'usb');
    assert.lengthOf(store.getState().session.samples, 1);
    await store.dispatch(disconnectMeter() as never);
  });

  it('NotFoundError -> cancelled', async () => {
    const store = makeStore();
    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    bt.picker().reject(new DOMException('User cancelled', 'NotFoundError'));
    await done;
    assert.equal(status(store), 'cancelled');
  });

  it('other picker error -> failed, whatever the message says', async () => {
    const store = makeStore();
    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    bt.picker().reject(new DOMException('User cancelled the requestDevice() chooser.', 'SecurityError'));
    await done;
    assert.equal(status(store), 'failed');
  });

  it('GATT failure -> failed', async () => {
    const store = makeStore();
    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    const device = new FakeDevice();
    device.failConnect = true;
    bt.picker().resolve(device);
    await done;
    assert.equal(status(store), 'failed');
    assert.equal(device.disconnectCalls, 1);
  });

  it('notification failure -> failed', async () => {
    const store = makeStore();
    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    const device = new FakeDevice();
    device.characteristic.failNotify = true;
    bt.picker().resolve(device);
    await done;
    assert.equal(status(store), 'failed');
  });

  it('cancelPicking then late resolve stays cancelled and disconnects the late device', async () => {
    const store = makeStore();
    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    store.dispatch(cancelPicking() as never);
    assert.equal(status(store), 'cancelled');
    const device = new FakeDevice();
    bt.picker().resolve(device);
    await done;
    await tick();
    assert.equal(status(store), 'cancelled');
    assert.isUndefined(store.getState().session.deviceName);
    assert.equal(device.disconnectCalls, 1);
  });

  it('a late result of an older attempt does not touch a newer one', async () => {
    const store = makeStore();
    const first = store.dispatch(connectMeter() as never) as Promise<void>;
    const firstPicker = bt.picker();
    store.dispatch(cancelPicking() as never);
    const second = store.dispatch(connectMeter() as never) as Promise<void>;
    const late = new FakeDevice();
    firstPicker.resolve(late);
    await first;
    assert.equal(status(store), 'picking');
    assert.equal(late.disconnectCalls, 1);
    bt.picker().reject(new DOMException('x', 'NotFoundError'));
    await second;
    assert.equal(status(store), 'cancelled');
  });

  it('unrequested disconnect -> lost', async () => {
    const store = makeStore();
    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    const device = new FakeDevice();
    bt.picker().resolve(device);
    await done;
    report(device);
    device.drop();
    assert.equal(status(store), 'lost');
    assert.lengthOf(store.getState().session.samples, 1);
  });

  it('a lost or user-ended connection releases its service and every listener', async () => {
    for (const end of ['lost', 'idle'] as const) {
      const store = makeStore();
      const done = store.dispatch(connectMeter() as never) as Promise<void>;
      const device = new FakeDevice();
      bt.picker().resolve(device);
      await done;
      report(device);
      assert.equal(device.listeners, 1);
      assert.equal(device.characteristic.listeners, 1);
      if (end === 'lost') device.drop();
      else await store.dispatch(disconnectMeter() as never);
      assert.equal(status(store), end);
      assert.equal(device.disconnectCalls, 1, end);
      assert.equal(device.listeners, 0, end);
      assert.equal(device.characteristic.listeners, 0, end);
      let error: unknown;
      try {
        await store.dispatch(sendMeterCommand(Buffer.from('FF551101010000000057', 'hex')) as never);
      } catch (e) {
        error = e;
      }
      assert.instanceOf(error, Error, end);
    }
  });

  it('disconnectMeter -> idle with samples kept, never lost', async () => {
    const store = makeStore();
    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    const device = new FakeDevice();
    bt.picker().resolve(device);
    await done;
    report(device);
    await store.dispatch(disconnectMeter() as never);
    device.drop();
    assert.equal(status(store), 'idle');
    assert.lengthOf(store.getState().session.samples, 1);
    assert.equal(device.disconnectCalls, 1);
  });

  it('sendMeterCommand writes when live and rejects otherwise', async () => {
    const store = makeStore();
    let error: unknown;
    try {
      await store.dispatch(sendMeterCommand(Buffer.from('FF551101010000000057', 'hex')) as never);
    } catch (e) {
      error = e;
    }
    assert.instanceOf(error, Error);

    const done = store.dispatch(connectMeter() as never) as Promise<void>;
    const device = new FakeDevice();
    bt.picker().resolve(device);
    await done;
    error = undefined;
    try {
      await store.dispatch(sendMeterCommand(Buffer.from('FF551101010000000057', 'hex')) as never);
    } catch (e) {
      error = e;
    }
    assert.instanceOf(error, Error, 'waiting is not live');
    report(device);
    await store.dispatch(sendMeterCommand(Buffer.from('FF551101010000000057', 'hex')) as never);
    assert.lengthOf(device.characteristic.written, 1);
    await store.dispatch(disconnectMeter() as never);
  });
});

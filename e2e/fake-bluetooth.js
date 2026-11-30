// Fake Web Bluetooth for the Atorch Console e2e tests (injected with page.addInitScript).
// The test drives it through window.__bt. It follows the real API where the app depends on it:
// requestDevice stays pending until the test settles it; gatt.disconnect() fires
// 'gattserverdisconnected' like Chrome does, also for a disconnect the app requested itself.
(() => {
  const BLE_MTU_PAYLOAD = 20;
  const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const fromHex = (hex) => Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16)));

  const state = {
    pending: null, // { resolve, reject } of the open picker
    pickerCalls: 0,
    device: null,
    failConnect: false,
    failNotify: false,
    failWrite: false,
    connected: false,
    notifying: false,
    written: [], // hex of every writeValue
    disconnectCalls: 0,
  };

  const characteristic = new EventTarget();
  characteristic.value = undefined;
  characteristic.startNotifications = async () => {
    if (state.failNotify) throw new DOMException('notify failed', 'NetworkError');
    state.notifying = true;
    return characteristic;
  };
  characteristic.writeValue = async (data) => {
    if (state.failWrite) throw new DOMException('write failed', 'NetworkError');
    state.written.push(toHex(new Uint8Array(data)));
  };

  function makeDevice(name) {
    const device = new EventTarget();
    device.name = name;
    device.gatt = {
      connected: false,
      connect: async () => {
        if (state.failConnect) throw new DOMException('gatt failed', 'NetworkError');
        device.gatt.connected = true;
        state.connected = true;
        return {
          getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }),
        };
      },
      disconnect: () => {
        state.disconnectCalls++;
        if (!device.gatt.connected) return;
        device.gatt.connected = false;
        state.connected = false;
        state.notifying = false;
        setTimeout(() => device.dispatchEvent(new Event('gattserverdisconnected')), 0);
      },
    };
    return device;
  }

  const bluetooth = {
    requestDevice: () =>
      new Promise((resolve, reject) => {
        state.pickerCalls++;
        state.pending = { resolve, reject };
      }),
  };
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: bluetooth });

  window.__bt = {
    state,
    /** The user picks a device in the chooser. */
    choose(name = 'UD24_BLE') {
      state.notifying = false;
      state.device = makeDevice(name);
      state.pending.resolve(state.device);
      state.pending = null;
    },
    /** The picker fails; name 'NotFoundError' is what Chrome throws when the user cancels. */
    reject(name = 'NotFoundError') {
      state.pending.reject(new DOMException('picker', name));
      state.pending = null;
    },
    /** Delivers one meter report as consecutive BLE notifications of at most 20 bytes. */
    notify(hex) {
      const bytes = fromHex(hex);
      for (let i = 0; i < bytes.length; i += BLE_MTU_PAYLOAD) {
        characteristic.value = new DataView(Uint8Array.from(bytes.subarray(i, i + BLE_MTU_PAYLOAD)).buffer);
        characteristic.dispatchEvent(new Event('characteristicvaluechanged'));
      }
    },
    /** The meter goes away (power off, out of range). */
    drop() {
      state.device.gatt.connected = false;
      state.connected = false;
      state.notifying = false;
      state.device.dispatchEvent(new Event('gattserverdisconnected'));
    },
  };
})();

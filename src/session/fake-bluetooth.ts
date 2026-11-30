/** Test double for navigator.bluetooth (specs only). */

/** EventTarget that counts its registered listeners, so specs can check that every one was removed. */
class CountingTarget extends EventTarget {
  public listeners = 0;
  public addEventListener(...args: Parameters<EventTarget['addEventListener']>) {
    this.listeners++;
    super.addEventListener(...args);
  }
  public removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) {
    this.listeners--;
    super.removeEventListener(...args);
  }
}

export class FakeCharacteristic extends CountingTarget {
  public value?: DataView;
  public written: Uint8Array[] = [];
  public failNotify = false;
  public startNotifications = async () => {
    if (this.failNotify) throw new DOMException('notify failed', 'NetworkError');
    return this;
  };
  public writeValue = async (data: ArrayBuffer) => {
    this.written.push(new Uint8Array(data));
  };
  public notify(bytes: Buffer) {
    this.value = new DataView(new Uint8Array(bytes).buffer);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

export class FakeDevice extends CountingTarget {
  public name = 'UD24_BLE';
  public characteristic = new FakeCharacteristic();
  public failConnect = false;
  public disconnectCalls = 0;
  public gatt = {
    connect: async () => {
      if (this.failConnect) throw new DOMException('gatt failed', 'NetworkError');
      return {
        getPrimaryService: async () => ({ getCharacteristic: async () => this.characteristic }),
      };
    },
    disconnect: () => {
      this.disconnectCalls++;
    },
  };
  /** Simulates the meter going away. */
  public drop() {
    this.dispatchEvent(new Event('gattserverdisconnected'));
  }
}

export interface PickerControl {
  resolve(device: FakeDevice): void;
  reject(error: unknown): void;
}

/** Installs navigator.bluetooth whose requestDevice stays pending until `resolve`/`reject`. */
export function installFakeBluetooth(): { picker: () => PickerControl; restore: () => void } {
  const pending: PickerControl[] = [];
  const original = Object.getOwnPropertyDescriptor(navigator, 'bluetooth');
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      requestDevice: () =>
        new Promise((resolve, reject) => {
          pending.push({ resolve, reject });
        }),
    },
  });
  return {
    picker: () => {
      const last = pending[pending.length - 1];
      if (!last) throw new Error('requestDevice was not called');
      return last;
    },
    restore: () => {
      if (original) Object.defineProperty(navigator, 'bluetooth', original);
      else delete (navigator as unknown as Record<string, unknown>).bluetooth;
    },
  };
}

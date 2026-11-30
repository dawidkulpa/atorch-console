import { EventEmitter } from 'events';
import { readPacket, PacketType, assertPacket, MessageType } from './atorch-packet';
import { BlockAssembler } from './block-assembler';

const UUID_SERVICE = '0000ffe0-0000-1000-8000-00805f9b34fb';
const UUID_CHARACTERISTIC = '0000ffe1-0000-1000-8000-00805f9b34fb';

const DISCONNECTED = 'gattserverdisconnected';
const VALUE_CHANGED = 'characteristicvaluechanged';

const EVENT_FAILED = 'failed';
const EVENT_PACKET = 'packet';

interface Events {
  disconnected(disconnected: boolean): void;
  failed(packet: Buffer): void;
  packet(packet: PacketType): void;
}

export class AtorchService {
  /** Only called when navigator.bluetooth exists (the session state is 'unsupported' otherwise). */
  public static async requestDevice() {
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [UUID_SERVICE] }],
    });
    return new AtorchService(device);
  }

  private assembler = new BlockAssembler();
  private events = new EventEmitter();
  private device: BluetoothDevice;
  private characteristic?: BluetoothRemoteGATTCharacteristic;

  private constructor(device: BluetoothDevice) {
    this.device = device;
    device.addEventListener(DISCONNECTED, this.handleDisconnected);
  }

  /** BLE name from the picker, if the browser reports one. */
  public get deviceName(): string | undefined {
    return this.device.name;
  }

  public async connect() {
    const characteristic = await this.getCharacteristic();
    this.characteristic = characteristic;
    characteristic?.addEventListener(VALUE_CHANGED, this.handleValueChanged);
    await characteristic?.startNotifications();
  }

  /** Disconnects GATT and removes every listener this service added; call it once the connection ends, also after a loss. */
  public async disconnect() {
    this.device.removeEventListener(DISCONNECTED, this.handleDisconnected);
    this.characteristic?.removeEventListener(VALUE_CHANGED, this.handleValueChanged);
    this.characteristic = undefined;
    try {
      this.device.gatt?.disconnect();
    } catch {
      // ignore
    }
    this.events.removeAllListeners();
  }

  public async sendCommand(block: Buffer) {
    assertPacket(block, MessageType.Command);
    const characteristic = await this.getCharacteristic();
    await characteristic?.writeValue(block.buffer as ArrayBuffer);
  }

  private getCharacteristic = async () => {
    const server = await this.device.gatt?.connect();
    const service = await server?.getPrimaryService(UUID_SERVICE);
    return service?.getCharacteristic(UUID_CHARACTERISTIC);
  };

  public on<K extends keyof Events>(event: K, listener: Events[K]): () => void;
  public on(event: string, listener: (...args: unknown[]) => void) {
    this.events.on(event, listener);
    return () => {
      this.events.off(event, listener);
    };
  }

  private handleDisconnected = () => {
    this.events.emit('disconnected', false);
  };

  private handleValueChanged = (event: Event) => {
    const target = event.target as BluetoothRemoteGATTCharacteristic;
    const buffer = target.value?.buffer;
    if (!buffer) return;
    for (const block of this.assembler.push(Buffer.from(buffer))) {
      this.emitBlock(block);
    }
  };

  private emitBlock(block: Buffer) {
    try {
      const packet = readPacket(block);
      this.events.emit(EVENT_PACKET, packet);
    } catch {
      this.events.emit(EVENT_FAILED, block);
    }
  }
}

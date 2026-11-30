/** Meter packet -> Sample. Display units: V, A, W, Ah, Wh, °C, seconds. */
import { ACMeterPacket, DCMeterPacket, MeterPacketType, USBMeterPacket } from '../service/atorch-packet';
import { parseDuration } from './format';
import { MeterKind, Sample } from './types';

const milli = (n: number) => n / 1000;

export function packetToSample(packet: MeterPacketType): { kind: MeterKind; sample: Omit<Sample, 't'> } {
  const common = {
    v: milli(packet.mVoltage),
    a: milli(packet.mAmpere),
    w: milli(packet.mWatt),
    wh: milli(packet.mWh),
    temp: packet.temperature,
    duration: parseDuration(packet.duration),
    backlight: packet.backlightTime,
  };
  if (packet instanceof ACMeterPacket) {
    return {
      kind: 'ac',
      sample: { ...common, price: packet.price, fee: packet.fee, frequency: packet.frequency, pf: packet.pf },
    };
  }
  if (packet instanceof DCMeterPacket) {
    return { kind: 'dc', sample: { ...common, ah: milli(packet.mAh), price: packet.price, fee: packet.fee } };
  }
  if (packet instanceof USBMeterPacket) {
    return {
      kind: 'usb',
      sample: { ...common, ah: milli(packet.mAh), dPlus: milli(packet.dataP), dMinus: milli(packet.dataN) },
    };
  }
  throw new Error('Not a meter packet');
}

import { assert } from 'chai';
import 'mocha';
import { ACMeterPacket, DCMeterPacket, USBMeterPacket } from '../service/atorch-packet';
import { packetToSample } from './recorder';

const hex = (s: string) => Buffer.from(s, 'hex');

describe('packetToSample', () => {
  it('USB: display units, D+/D−, no price', () => {
    const { kind, sample } = packetToSample(
      new USBMeterPacket(hex('FF5501030001CD00007F003CC80000554E0009000A00000047300D3C000000000000008F')),
    );
    assert.equal(kind, 'usb');
    assert.deepEqual(sample, {
      v: 4.61, a: 1.27, w: 5.855, ah: 15.56, wh: 218.38, temp: 0, duration: 71 * 3600 + 48 * 60 + 13 - 0 * 0, backlight: 60,
      dPlus: 0.1, dMinus: 0.09,
    });
  });
  it('DC: ah, price and fee', () => {
    const { kind, sample } = packetToSample(
      new DCMeterPacket(hex('FF55010200011A00003C0004D40000002000006400000000002600590D363C00000000F0')),
    );
    assert.equal(kind, 'dc');
    assert.deepEqual(sample, {
      v: 28.2, a: 0.06, w: 1.692, ah: 12.36, wh: 320, temp: 38, duration: 89 * 3600 + 13 * 60 + 54, backlight: 60, price: 1, fee: 0.32,
    });
  });
  it('AC: no ah, frequency and pf', () => {
    const { kind, sample } = packetToSample(
      new ACMeterPacket(hex('FF55010100090400000E0000040000000000006401F40085002F00000A093C0000000039')),
    );
    assert.equal(kind, 'ac');
    assert.notProperty(sample, 'ah');
    assert.deepEqual(sample, {
      v: 230.8, a: 0.014, w: 0.4, wh: 0, temp: 47, duration: 10 * 60 + 9, backlight: 60, price: 1, fee: 0, frequency: 50, pf: 0.133,
    });
  });
});

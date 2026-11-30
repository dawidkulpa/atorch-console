import { assert } from 'chai';
import 'mocha';
import { readPacket, USBMeterPacket } from '.';

// Reports captured from a real UD24_BLE (2026-11-30); their checksum is not SUM ^ 0x44.
describe('UD24 report', () => {
  it('parses a report whose checksum uses the unknown UD24 algorithm', () => {
    const packet = readPacket(Buffer.from('FF5501030001FA00000C0003E30000024801090109001D00061B193C0BB8000003DD009B', 'hex'));
    assert.instanceOf(packet, USBMeterPacket);
    const report = packet as USBMeterPacket;
    assert.strictEqual(report.mVoltage, 5060);
    // Matches the meter's Cap display (about 1000 mAh at capture time): the field is plain mAh.
    assert.strictEqual(report.mAh, 995);
    // Current is sent in 10 mA steps only (0x00000C = 120 mA); the display's 1 mA digit is not in the report.
    assert.strictEqual(report.mAmpere, 120);
    assert.strictEqual(report.temperature, 29);
    assert.strictEqual(report.duration, '006:27:25');
  });

  it('still rejects a corrupted checksum on other packet types', () => {
    assert.throws(() => readPacket(Buffer.from('FF55010200011A00003C0004D40000002000006400000000002600590D363C00000000F1', 'hex')));
  });
});

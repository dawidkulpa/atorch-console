import { expect } from 'chai';
import { BlockAssembler } from './block-assembler';

const UD24 = Buffer.from('FF5501030001FA00000C0003E30000024801090109001D00061B193C0BB8000003DD009B', 'hex');
/** A second UD24 report with other readings (5.07 V, 0.14 A). */
const UD24_NEXT = Buffer.from('FF5501030001FB00000E0003E40000024901090109001D00061B193D0BB8000003DD009B', 'hex');
const REPLY = Buffer.from('FF55020000000046', 'hex');
const chunks = (b: Buffer, n = 20) => Array.from({ length: Math.ceil(b.length / n) }, (_, i) => b.subarray(i * n, i * n + n));
const pushAll = (a: BlockAssembler, parts: Buffer[]) => parts.flatMap((c) => a.push(c));

describe('BlockAssembler', () => {
  it('joins a report split over two notifications and emits it with its last chunk', () => {
    const a = new BlockAssembler();
    const [first, second] = chunks(UD24);
    expect(a.push(first)).to.deep.equal([]);
    const out = a.push(second);
    expect(out).to.have.length(1);
    expect(out[0].equals(UD24)).to.equal(true);
    expect(a.pending).to.equal(0);
  });

  it('emits consecutive reports and replies without waiting for the next header', () => {
    const out = pushAll(new BlockAssembler(), [...chunks(UD24), REPLY, ...chunks(UD24)]);
    expect(out.map((b) => b.length)).to.deep.equal([36, 8, 36]);
  });

  it('emits two blocks that arrive in one chunk', () => {
    const out = new BlockAssembler().push(Buffer.concat([UD24, REPLY]));
    expect(out).to.have.length(2);
    expect(out[0].equals(UD24)).to.equal(true);
    expect(out[1].equals(REPLY)).to.equal(true);
  });

  it('keeps the start of the next block that shares a chunk with the tail of the previous one', () => {
    const stream = Buffer.concat([UD24, UD24, REPLY]);
    for (const size of [7, 20, 23, 50]) {
      const a = new BlockAssembler();
      const out = pushAll(a, chunks(stream, size));
      expect(out.map((b) => b.toString('hex')), `chunk size ${size}`).to.deep.equal([UD24, UD24, REPLY].map((b) => b.toString('hex')));
      expect(a.pending).to.equal(0);
    }
  });

  it('discards an incomplete report when the next notification starts a new one (lost notification)', () => {
    const a = new BlockAssembler();
    const [headA] = chunks(UD24);
    expect(a.push(headA)).to.deep.equal([]);
    const out = pushAll(a, chunks(UD24_NEXT));
    expect(out).to.have.length(1);
    expect(out[0].equals(UD24_NEXT)).to.equal(true);
    expect(a.pending).to.equal(0);
  });

  it('discards an incomplete report when a reply starts the next notification', () => {
    const a = new BlockAssembler();
    a.push(UD24.subarray(0, 20));
    const out = a.push(REPLY);
    expect(out).to.have.length(1);
    expect(out[0].equals(REPLY)).to.equal(true);
  });

  it('drops bytes before a header, including a lone continuation chunk', () => {
    const a = new BlockAssembler();
    expect(a.push(UD24.subarray(20))).to.deep.equal([]);
    const out = a.push(Buffer.concat([Buffer.from('0102035500', 'hex'), UD24]));
    expect(out).to.have.length(1);
    expect(out[0].equals(UD24)).to.equal(true);
  });

  it('finds a header split between two chunks', () => {
    const a = new BlockAssembler();
    expect(a.push(Buffer.from('0102FF', 'hex'))).to.deep.equal([]);
    const out = a.push(UD24.subarray(1));
    expect(out).to.have.length(1);
    expect(out[0].equals(UD24)).to.equal(true);
  });

  it('skips a header with an unknown type byte and keeps its buffer bounded', () => {
    const a = new BlockAssembler();
    const unknown = Buffer.concat([Buffer.from('FF5507', 'hex'), Buffer.alloc(17, 0x11)]);
    for (let i = 0; i < 1000; i++) {
      expect(a.push(unknown)).to.deep.equal([]);
      expect(a.pending).to.be.lessThan(36);
    }
    const out = pushAll(a, chunks(UD24));
    expect(out).to.have.length(1);
    expect(out[0].equals(UD24)).to.equal(true);
  });

  it('never buffers more than one incomplete block', () => {
    const a = new BlockAssembler();
    a.push(UD24.subarray(0, 35));
    expect(a.pending).to.equal(35);
    a.push(Buffer.alloc(200, 0x00));
    expect(a.pending).to.equal(0);
  });
});

import { HEADER, packetSizeOf } from './atorch-packet/asserts';

/**
 * Joins BLE notification chunks (20 bytes each on most links) into Atorch blocks.
 *
 * A block starts at an FF55 header and is exactly as long as its message type declares; it is emitted
 * as soon as its last byte arrives. Bytes after it stay buffered and are scanned for the next header,
 * so one notification may carry the tail of one block and the start of the next. Bytes before a
 * header are dropped, and so is a header with an unknown type byte (the scan resumes after it).
 * The buffer therefore never holds more than one incomplete block (below 36 bytes).
 *
 * Meters start every block at the start of a notification. A notification that starts with a header
 * of a known type therefore starts a new block, and an incomplete block still buffered lost its tail
 * (a dropped notification): it is discarded instead of being completed with the new block's bytes.
 * This also applies when such bytes happen to sit at the start of a notification inside a block's
 * payload; that block is then lost, which is safer than emitting a block assembled from two reports.
 */
export class BlockAssembler {
  private buffer = Buffer.alloc(0);

  /** Bytes kept for the next block. */
  public get pending(): number {
    return this.buffer.length;
  }

  public push(chunk: Buffer): Buffer[] {
    const out: Buffer[] = [];
    if (this.buffer.length && startsBlock(chunk)) this.buffer = Buffer.alloc(0);
    let rest = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    for (;;) {
      const start = rest.indexOf(HEADER);
      if (start < 0) {
        // Keep a trailing first header byte: the next chunk may start with the second one.
        rest = rest.subarray(rest.length && rest[rest.length - 1] === HEADER[0] ? rest.length - 1 : rest.length);
        break;
      }
      rest = rest.subarray(start);
      if (rest.length <= 2) break;
      const size = packetSizeOf(rest[2]);
      if (size === undefined) {
        rest = rest.subarray(HEADER.length);
        continue;
      }
      if (rest.length < size) break;
      out.push(Buffer.from(rest.subarray(0, size)));
      rest = rest.subarray(size);
    }
    this.buffer = Buffer.from(rest);
    return out;
  }
}

/** True when `chunk` begins with a header followed by a known message type. */
function startsBlock(chunk: Buffer): boolean {
  return chunk.length > HEADER.length && chunk[0] === HEADER[0] && chunk[1] === HEADER[1] && packetSizeOf(chunk[2]) !== undefined;
}

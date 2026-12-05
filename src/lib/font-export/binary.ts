/** Growable big-endian binary writer used to serialise OpenType tables. */
export class ByteWriter {
  private buf: Uint8Array;
  private view: DataView;
  pos = 0;

  constructor(initial = 1024) {
    this.buf = new Uint8Array(initial);
    this.view = new DataView(this.buf.buffer);
  }

  private ensure(n: number) {
    if (this.pos + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.pos + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf);
    this.buf = next;
    this.view = new DataView(this.buf.buffer);
  }

  u8(v: number) {
    this.ensure(1);
    this.view.setUint8(this.pos, v & 0xff);
    this.pos += 1;
    return this;
  }
  i8(v: number) {
    this.ensure(1);
    this.view.setInt8(this.pos, v);
    this.pos += 1;
    return this;
  }
  u16(v: number) {
    this.ensure(2);
    this.view.setUint16(this.pos, v & 0xffff);
    this.pos += 2;
    return this;
  }
  i16(v: number) {
    this.ensure(2);
    this.view.setInt16(this.pos, clampI16(Math.round(v)));
    this.pos += 2;
    return this;
  }
  u32(v: number) {
    this.ensure(4);
    this.view.setUint32(this.pos, v >>> 0);
    this.pos += 4;
    return this;
  }
  i32(v: number) {
    this.ensure(4);
    this.view.setInt32(this.pos, v | 0);
    this.pos += 4;
    return this;
  }
  /** 16.16 fixed point */
  fixed(v: number) {
    return this.i32(Math.round(v * 65536));
  }
  tag(t: string) {
    const s = (t + "    ").slice(0, 4);
    for (let i = 0; i < 4; i++) this.u8(s.charCodeAt(i));
    return this;
  }
  bytes(b: Uint8Array) {
    this.ensure(b.length);
    this.buf.set(b, this.pos);
    this.pos += b.length;
    return this;
  }
  /** seconds since 1904-01-01 as LONGDATETIME */
  longDateTime(date: Date) {
    const secs = Math.floor(date.getTime() / 1000) + 2082844800;
    this.u32(Math.floor(secs / 0x100000000));
    this.u32(secs % 0x100000000);
    return this;
  }
  padTo(alignment: number) {
    while (this.pos % alignment) this.u8(0);
    return this;
  }
  setU16At(offset: number, v: number) {
    this.view.setUint16(offset, v & 0xffff);
  }
  setU32At(offset: number, v: number) {
    this.view.setUint32(offset, v >>> 0);
  }
  toBytes(): Uint8Array {
    return this.buf.slice(0, this.pos);
  }
}

export function clampI16(v: number) {
  return Math.max(-32768, Math.min(32767, v));
}

export function calcChecksum(data: Uint8Array): number {
  let sum = 0;
  const n = data.length;
  for (let i = 0; i < n; i += 4) {
    const v =
      ((data[i] ?? 0) << 24) | ((data[i + 1] ?? 0) << 16) | ((data[i + 2] ?? 0) << 8) | (data[i + 3] ?? 0);
    sum = (sum + (v >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

export function utf16be(s: string): Uint8Array {
  const out = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out[i * 2] = c >> 8;
    out[i * 2 + 1] = c & 0xff;
  }
  return out;
}

export function binarySearchParams(count: number, unitSize: number) {
  let entrySelector = 0;
  while (1 << (entrySelector + 1) <= count) entrySelector++;
  const searchRange = (1 << entrySelector) * unitSize;
  return { searchRange, entrySelector, rangeShift: count * unitSize - searchRange };
}

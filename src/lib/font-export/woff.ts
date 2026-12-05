/**
 * WOFF 1.0 and WOFF 2.0 wrappers.
 *
 * WOFF 1.0 is implemented here directly: each table is zlib‑compressed with
 * the browser's native CompressionStream("deflate") (RFC 1950 zlib format,
 * exactly what the W3C WOFF spec requires).
 *
 * WOFF 2.0 uses `woff2-encoder`, a WebAssembly build of Google's reference
 * woff2 encoder (Brotli + glyf/loca transforms).
 */
import { ByteWriter } from "./binary";
import { readTableDirectory } from "./sfnt-reader";

async function zlibCompress(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function sfntToWoff(sfnt: Uint8Array): Promise<Uint8Array> {
  const dir = readTableDirectory(sfnt);
  const tables = [...dir.tables].sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
  const n = tables.length;
  const entries: { tag: string; data: Uint8Array; origLength: number; checksum: number }[] = [];
  let totalSfntSize = 12 + n * 16;
  for (const t of tables) {
    const orig = sfnt.slice(t.offset, t.offset + t.length);
    totalSfntSize += (t.length + 3) & ~3;
    const comp = await zlibCompress(orig);
    entries.push({ tag: t.tag, data: comp.length < orig.length ? comp : orig, origLength: t.length, checksum: t.checksum });
  }
  const w = new ByteWriter(sfnt.length);
  w.tag("wOFF");
  w.u32(dir.flavor);
  const lengthPos = w.pos;
  w.u32(0); // total length, patched below
  w.u16(n).u16(0);
  w.u32(totalSfntSize);
  w.u16(1).u16(0); // major/minor version
  w.u32(0).u32(0).u32(0).u32(0).u32(0); // metadata/private blocks
  let offset = 44 + n * 20;
  for (const e of entries) {
    w.tag(e.tag).u32(offset).u32(e.data.length).u32(e.origLength).u32(e.checksum);
    offset += (e.data.length + 3) & ~3;
  }
  for (const e of entries) {
    w.bytes(e.data);
    w.padTo(4);
  }
  w.setU32At(lengthPos, w.pos);
  return w.toBytes();
}

export async function sfntToWoff2(sfnt: Uint8Array): Promise<Uint8Array> {
  const { compress } = await import("woff2-encoder");
  return compress(sfnt);
}

export async function woff2ToSfnt(woff2: Uint8Array): Promise<Uint8Array> {
  const mod = await import("woff2-encoder/decompress");
  return mod.default(woff2);
}

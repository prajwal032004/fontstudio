/** Minimal SFNT table directory reader (used for WOFF wrapping and validation). */
export interface TableEntry {
  tag: string;
  checksum: number;
  offset: number;
  length: number;
}

export interface TableDirectory {
  flavor: number;
  tables: TableEntry[];
}

export function readTableDirectory(bytes: Uint8Array): TableDirectory {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12) throw new Error("File is too small to be a font");
  const flavor = v.getUint32(0);
  const numTables = v.getUint16(4);
  if (12 + numTables * 16 > bytes.length) throw new Error("Corrupt table directory");
  const tables: TableEntry[] = [];
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    const tag = String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    const entry = { tag, checksum: v.getUint32(o + 4), offset: v.getUint32(o + 8), length: v.getUint32(o + 12) };
    if (entry.offset + entry.length > bytes.length) throw new Error(`Table ${tag} extends past end of file`);
    tables.push(entry);
  }
  return { flavor, tables };
}

export function sniffFontFormat(bytes: Uint8Array): "ttf" | "otf" | "woff" | "woff2" | "unknown" {
  if (bytes.length < 4) return "unknown";
  const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (sig === "wOFF") return "woff";
  if (sig === "wOF2") return "woff2";
  if (sig === "OTTO") return "otf";
  if ((bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) || sig === "true") return "ttf";
  return "unknown";
}

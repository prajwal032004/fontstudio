/**
 * OpenType table serialisers. Each function returns the raw table bytes.
 * References: Microsoft OpenType specification 1.9.
 */
import { ByteWriter, binarySearchParams, calcChecksum, utf16be } from "./binary";
import type { TTPoint } from "./quadratic";

/* ---------------- head ---------------- */
export interface HeadParams {
  fontRevision: number;
  unitsPerEm: number;
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  macStyle: number;
  indexToLocFormat: 0 | 1;
  created: Date;
}

export function buildHead(p: HeadParams): Uint8Array {
  const w = new ByteWriter(54);
  w.u16(1).u16(0); // version 1.0
  w.fixed(p.fontRevision);
  w.u32(0); // checkSumAdjustment (patched later)
  w.u32(0x5f0f3cf5);
  w.u16(0b0000_0000_0000_1011); // baseline y=0, lsb x=0, integer ppem
  w.u16(p.unitsPerEm);
  w.longDateTime(p.created);
  w.longDateTime(new Date());
  w.i16(p.xMin).i16(p.yMin).i16(p.xMax).i16(p.yMax);
  w.u16(p.macStyle);
  w.u16(8); // lowestRecPPEM
  w.i16(2); // fontDirectionHint (deprecated, set to 2)
  w.i16(p.indexToLocFormat);
  w.i16(0); // glyphDataFormat
  return w.toBytes();
}

/* ---------------- hhea ---------------- */
export interface HheaParams {
  ascender: number;
  descender: number;
  lineGap: number;
  advanceWidthMax: number;
  minLeftSideBearing: number;
  minRightSideBearing: number;
  xMaxExtent: number;
  caretSlopeRise: number;
  caretSlopeRun: number;
  numberOfHMetrics: number;
}

export function buildHhea(p: HheaParams): Uint8Array {
  const w = new ByteWriter(36);
  w.u16(1).u16(0);
  w.i16(p.ascender).i16(p.descender).i16(p.lineGap);
  w.u16(p.advanceWidthMax);
  w.i16(p.minLeftSideBearing).i16(p.minRightSideBearing).i16(p.xMaxExtent);
  w.i16(p.caretSlopeRise).i16(p.caretSlopeRun).i16(0);
  w.i16(0).i16(0).i16(0).i16(0);
  w.i16(0); // metricDataFormat
  w.u16(p.numberOfHMetrics);
  return w.toBytes();
}

/* ---------------- maxp ---------------- */
export function buildMaxpTrueType(numGlyphs: number, maxPoints: number, maxContours: number): Uint8Array {
  const w = new ByteWriter(32);
  w.u32(0x00010000);
  w.u16(numGlyphs);
  w.u16(maxPoints).u16(maxContours);
  w.u16(0).u16(0); // composite points/contours
  w.u16(2); // maxZones
  w.u16(0).u16(0).u16(0).u16(0).u16(0).u16(0); // twilight, storage, fdefs, idefs, stack, sizeOfInstructions
  w.u16(0).u16(0); // component elements, depth
  return w.toBytes();
}

export function buildMaxpCFF(numGlyphs: number): Uint8Array {
  const w = new ByteWriter(6);
  w.u32(0x00005000).u16(numGlyphs);
  return w.toBytes();
}

/* ---------------- hmtx ---------------- */
export function buildHmtx(metrics: { advance: number; lsb: number }[]): Uint8Array {
  const w = new ByteWriter(metrics.length * 4);
  for (const m of metrics) w.u16(Math.max(0, Math.round(m.advance))).i16(m.lsb);
  return w.toBytes();
}

/* ---------------- glyf / loca ---------------- */
export interface TTGlyph {
  contours: TTPoint[][];
}

export function encodeSimpleGlyph(g: TTGlyph): { bytes: Uint8Array; bbox: [number, number, number, number] | null; points: number } {
  const contours = g.contours.filter((c) => c.length > 0);
  if (contours.length === 0) return { bytes: new Uint8Array(0), bbox: null, points: 0 };
  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
  const all = contours.flat();
  for (const p of all) {
    if (p.x < xMin) xMin = p.x;
    if (p.y < yMin) yMin = p.y;
    if (p.x > xMax) xMax = p.x;
    if (p.y > yMax) yMax = p.y;
  }
  const w = new ByteWriter(16 + all.length * 5);
  w.i16(contours.length);
  w.i16(xMin).i16(yMin).i16(xMax).i16(yMax);
  let end = -1;
  for (const c of contours) {
    end += c.length;
    w.u16(end);
  }
  w.u16(0); // instructionLength

  const flags: number[] = [];
  const xs = new ByteWriter(all.length * 2);
  const ys = new ByteWriter(all.length * 2);
  let px = 0, py = 0;
  all.forEach((p, i) => {
    let f = p.on ? 0x01 : 0;
    if (i === 0 && contours.length > 1) f |= 0x40; // OVERLAP_SIMPLE: contours may overlap
    const dx = p.x - px;
    const dy = p.y - py;
    if (dx === 0) f |= 0x10;
    else if (Math.abs(dx) < 256) {
      f |= 0x02 | (dx > 0 ? 0x10 : 0);
      xs.u8(Math.abs(dx));
    } else xs.i16(dx);
    if (dy === 0) f |= 0x20;
    else if (Math.abs(dy) < 256) {
      f |= 0x04 | (dy > 0 ? 0x20 : 0);
      ys.u8(Math.abs(dy));
    } else ys.i16(dy);
    flags.push(f);
    px = p.x;
    py = p.y;
  });
  // compress flags with the REPEAT bit
  for (let i = 0; i < flags.length; ) {
    const f = flags[i];
    let run = 1;
    while (i + run < flags.length && flags[i + run] === f && run < 256) run++;
    if (run > 2) {
      w.u8(f | 0x08).u8(run - 1);
      i += run;
    } else {
      w.u8(f);
      i++;
    }
  }
  w.bytes(xs.toBytes());
  w.bytes(ys.toBytes());
  w.padTo(4);
  return { bytes: w.toBytes(), bbox: [xMin, yMin, xMax, yMax], points: all.length };
}

export function buildGlyfLoca(encoded: Uint8Array[]): { glyf: Uint8Array; loca: Uint8Array } {
  const glyf = new ByteWriter(encoded.reduce((s, b) => s + b.length, 0) + 4);
  const loca = new ByteWriter((encoded.length + 1) * 4);
  for (const b of encoded) {
    loca.u32(glyf.pos);
    glyf.bytes(b);
  }
  loca.u32(glyf.pos);
  return { glyf: glyf.toBytes(), loca: loca.toBytes() };
}

/* ---------------- cmap ---------------- */
export function buildCmap(mapping: Map<number, number>): Uint8Array {
  const codes = [...mapping.keys()].sort((a, b) => a - b);
  const bmp = codes.filter((c) => c <= 0xffff);
  const hasSupp = codes.some((c) => c > 0xffff);

  // format 4 segments: runs of consecutive code points with consecutive glyph ids
  const segs: { start: number; end: number; delta: number }[] = [];
  for (const c of bmp) {
    const gid = mapping.get(c)!;
    const last = segs[segs.length - 1];
    if (last && c === last.end + 1 && gid === ((last.delta + c) & 0xffff)) last.end = c;
    else segs.push({ start: c, end: c, delta: (gid - c) & 0xffff });
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const segX2 = segs.length * 2;
  const { searchRange, entrySelector, rangeShift } = binarySearchParams(segs.length, 2);
  const f4 = new ByteWriter(16 + segs.length * 8);
  f4.u16(4);
  f4.u16(16 + segs.length * 8); // length
  f4.u16(0); // language
  f4.u16(segX2).u16(searchRange).u16(entrySelector).u16(rangeShift);
  segs.forEach((s) => f4.u16(s.end));
  f4.u16(0); // reservedPad
  segs.forEach((s) => f4.u16(s.start));
  segs.forEach((s) => f4.u16(s.delta));
  segs.forEach(() => f4.u16(0)); // idRangeOffset
  const f4b = f4.toBytes();

  let f12b: Uint8Array | null = null;
  if (hasSupp) {
    const groups: { start: number; end: number; gid: number }[] = [];
    for (const c of codes) {
      const gid = mapping.get(c)!;
      const last = groups[groups.length - 1];
      if (last && c === last.end + 1 && gid === last.gid + (c - last.start)) last.end = c;
      else groups.push({ start: c, end: c, gid });
    }
    const f12 = new ByteWriter(16 + groups.length * 12);
    f12.u16(12).u16(0).u32(16 + groups.length * 12).u32(0).u32(groups.length);
    for (const g of groups) f12.u32(g.start).u32(g.end).u32(g.gid);
    f12b = f12.toBytes();
  }

  const records: [number, number, Uint8Array][] = [[0, 3, f4b], [3, 1, f4b]];
  if (f12b) records.push([0, 4, f12b], [3, 10, f12b]);
  records.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const w = new ByteWriter();
  w.u16(0).u16(records.length);
  const headerSize = 4 + records.length * 8;
  const offsets = new Map<Uint8Array, number>();
  let off = headerSize;
  for (const r of records) {
    if (!offsets.has(r[2])) {
      offsets.set(r[2], off);
      off += r[2].length;
    }
  }
  for (const r of records) w.u16(r[0]).u16(r[1]).u32(offsets.get(r[2])!);
  // Map iteration follows insertion order, which matches the offsets above
  for (const sub of offsets.keys()) w.bytes(sub);
  return w.toBytes();
}

/* ---------------- name ---------------- */
export function buildName(names: Record<number, string>): Uint8Array {
  const ids = Object.keys(names)
    .map(Number)
    .filter((id) => names[id] && names[id].length > 0)
    .sort((a, b) => a - b);
  const strings = ids.map((id) => utf16be(names[id]));
  const w = new ByteWriter();
  w.u16(0).u16(ids.length).u16(6 + ids.length * 12);
  let off = 0;
  ids.forEach((id, i) => {
    w.u16(3).u16(1).u16(0x409).u16(id).u16(strings[i].length).u16(off);
    off += strings[i].length;
  });
  strings.forEach((s) => w.bytes(s));
  return w.toBytes();
}

/* ---------------- post ---------------- */
export interface PostParams {
  italicAngle: number;
  underlinePosition: number;
  underlineThickness: number;
  isFixedPitch: boolean;
}

export function buildPost(p: PostParams, glyphNames: string[] | null): Uint8Array {
  const w = new ByteWriter();
  w.u32(glyphNames ? 0x00020000 : 0x00030000);
  w.fixed(p.italicAngle);
  w.i16(p.underlinePosition).i16(p.underlineThickness);
  w.u32(p.isFixedPitch ? 1 : 0);
  w.u32(0).u32(0).u32(0).u32(0);
  if (glyphNames) {
    w.u16(glyphNames.length);
    const custom: string[] = [];
    for (const n of glyphNames) {
      if (n === ".notdef") w.u16(0);
      else {
        w.u16(258 + custom.length);
        custom.push(n);
      }
    }
    for (const n of custom) {
      const ascii = n.replace(/[^\x21-\x7e]/g, "").slice(0, 63);
      w.u8(ascii.length);
      for (let i = 0; i < ascii.length; i++) w.u8(ascii.charCodeAt(i));
    }
  }
  return w.toBytes();
}

/* ---------------- OS/2 ---------------- */
export interface OS2Params {
  xAvgCharWidth: number;
  weightClass: number;
  unitsPerEm: number;
  familyClass: number;
  panose: number[];
  unicodeRanges: [number, number, number, number];
  vendorID: string;
  fsSelection: number;
  firstChar: number;
  lastChar: number;
  typoAscender: number;
  typoDescender: number;
  typoLineGap: number;
  winAscent: number;
  winDescent: number;
  codePageRanges: [number, number];
  xHeight: number;
  capHeight: number;
  maxContext: number;
}

export function buildOS2(p: OS2Params): Uint8Array {
  const u = p.unitsPerEm;
  const r = (f: number) => Math.round(u * f);
  const w = new ByteWriter(96);
  w.u16(4);
  w.i16(p.xAvgCharWidth);
  w.u16(p.weightClass);
  w.u16(5); // usWidthClass: medium (normal)
  w.u16(0); // fsType: installable embedding
  w.i16(r(0.65)).i16(r(0.6)).i16(0).i16(r(0.075)); // subscript
  w.i16(r(0.65)).i16(r(0.6)).i16(0).i16(r(0.35)); // superscript
  w.i16(r(0.05)).i16(r(0.26)); // strikeout size/position
  w.i16(p.familyClass);
  for (let i = 0; i < 10; i++) w.u8(p.panose[i] ?? 0);
  p.unicodeRanges.forEach((v) => w.u32(v));
  w.tag(p.vendorID);
  w.u16(p.fsSelection);
  w.u16(p.firstChar).u16(p.lastChar);
  w.i16(p.typoAscender).i16(p.typoDescender).i16(p.typoLineGap);
  w.u16(p.winAscent).u16(p.winDescent);
  w.u32(p.codePageRanges[0]).u32(p.codePageRanges[1]);
  w.i16(p.xHeight).i16(p.capHeight);
  w.u16(0); // usDefaultChar
  w.u16(0x20); // usBreakChar
  w.u16(p.maxContext);
  return w.toBytes();
}

/* ---------------- gasp ---------------- */
export function buildGasp(): Uint8Array {
  const w = new ByteWriter(8);
  w.u16(1).u16(1).u16(0xffff).u16(0x000f);
  return w.toBytes();
}

/* ---------------- kern (legacy, format 0) ---------------- */
export function buildKern(pairs: { left: number; right: number; value: number }[]): Uint8Array {
  const sorted = [...pairs].sort((a, b) => a.left - b.left || a.right - b.right).slice(0, 10920);
  const { searchRange, entrySelector, rangeShift } = binarySearchParams(sorted.length, 6);
  const w = new ByteWriter(18 + sorted.length * 6);
  w.u16(0).u16(1); // version, nTables
  w.u16(0).u16(14 + sorted.length * 6).u16(0x0001); // subtable header: version, length, coverage
  w.u16(sorted.length).u16(searchRange).u16(entrySelector).u16(rangeShift);
  for (const p of sorted) w.u16(p.left).u16(p.right).i16(p.value);
  return w.toBytes();
}

/* ---------------- GPOS (pair adjustment, 'kern' feature) ---------------- */
function coverageFormat1(glyphs: number[]): Uint8Array {
  const w = new ByteWriter(4 + glyphs.length * 2);
  w.u16(1).u16(glyphs.length);
  glyphs.forEach((g) => w.u16(g));
  return w.toBytes();
}

function pairPosFormat1(groups: [number, { right: number; value: number }[]][]): Uint8Array {
  const firsts = groups.map((g) => g[0]);
  const headerSize = 10 + groups.length * 2;
  const pairSets = groups.map(([, list]) => {
    const w = new ByteWriter(2 + list.length * 4);
    w.u16(list.length);
    for (const p of list) w.u16(p.right).i16(p.value);
    return w.toBytes();
  });
  const coverage = coverageFormat1(firsts);
  const w = new ByteWriter();
  let off = headerSize;
  const coverageOffset = off + pairSets.reduce((s, b) => s + b.length, 0);
  w.u16(1); // posFormat
  w.u16(coverageOffset);
  w.u16(0x0004); // valueFormat1: XAdvance
  w.u16(0); // valueFormat2
  w.u16(groups.length);
  for (const ps of pairSets) {
    w.u16(off);
    off += ps.length;
  }
  pairSets.forEach((ps) => w.bytes(ps));
  w.bytes(coverage);
  return w.toBytes();
}

export function buildGPOS(pairs: { left: number; right: number; value: number }[]): Uint8Array {
  const byFirst = new Map<number, { right: number; value: number }[]>();
  for (const p of pairs) {
    if (!byFirst.has(p.left)) byFirst.set(p.left, []);
    byFirst.get(p.left)!.push({ right: p.right, value: p.value });
  }
  const groups = [...byFirst.entries()].sort((a, b) => a[0] - b[0]);
  groups.forEach(([, l]) => l.sort((a, b) => a.right - b.right));
  // split into subtables that keep 16-bit offsets valid
  const subtables: Uint8Array[] = [];
  let current: typeof groups = [];
  let size = 10;
  for (const g of groups) {
    const gs = 2 + 2 + g[1].length * 4 + 2;
    if (current.length && size + gs > 60000) {
      subtables.push(pairPosFormat1(current));
      current = [];
      size = 10;
    }
    current.push(g);
    size += gs;
  }
  if (current.length) subtables.push(pairPosFormat1(current));

  // Lookup
  const lookup = new ByteWriter();
  lookup.u16(2).u16(0).u16(subtables.length);
  let off = 6 + subtables.length * 2;
  const subOffsets: number[] = [];
  for (const s of subtables) {
    subOffsets.push(off);
    off += s.length;
  }
  if (off > 0xffff) throw new Error("Too many kerning pairs for a single GPOS lookup");
  subOffsets.forEach((o) => lookup.u16(o));
  subtables.forEach((s) => lookup.bytes(s));
  const lookupBytes = lookup.toBytes();

  const lookupList = new ByteWriter();
  lookupList.u16(1).u16(4).bytes(lookupBytes);

  const featureList = new ByteWriter();
  featureList.u16(1).tag("kern").u16(8); // record then Feature table at offset 8
  featureList.u16(0).u16(1).u16(0); // featureParams, lookupIndexCount, index 0

  // ScriptList with DFLT and latn, each with a default LangSys
  const scriptTable = new ByteWriter();
  scriptTable.u16(4).u16(0); // defaultLangSys offset, langSysCount
  scriptTable.u16(0).u16(0xffff).u16(1).u16(0); // LangSys
  const scriptBytes = scriptTable.toBytes();
  const scriptList = new ByteWriter();
  const scripts = ["DFLT", "latn"];
  scriptList.u16(scripts.length);
  let so = 2 + scripts.length * 6;
  for (const s of scripts) {
    scriptList.tag(s).u16(so);
    so += scriptBytes.length;
  }
  scripts.forEach(() => scriptList.bytes(scriptBytes));

  const sl = scriptList.toBytes();
  const fl = featureList.toBytes();
  const ll = lookupList.toBytes();
  const w = new ByteWriter();
  w.u16(1).u16(0);
  w.u16(10).u16(10 + sl.length).u16(10 + sl.length + fl.length);
  w.bytes(sl).bytes(fl).bytes(ll);
  return w.toBytes();
}

/* ---------------- SFNT container ---------------- */

export function assembleSfnt(tables: Map<string, Uint8Array>, flavor: "truetype" | "cff"): Uint8Array {
  const tags = [...tables.keys()].sort();
  const n = tags.length;
  const { searchRange, entrySelector, rangeShift } = binarySearchParams(n, 16);
  const w = new ByteWriter();
  if (flavor === "cff") w.tag("OTTO");
  else w.u32(0x00010000);
  w.u16(n).u16(searchRange).u16(entrySelector).u16(rangeShift);
  let offset = 12 + n * 16;
  const records: { tag: string; checksum: number; offset: number; length: number }[] = [];
  for (const tag of tags) {
    const data = tables.get(tag)!;
    const t = tag === "head" ? zeroAdjustment(data) : data;
    records.push({ tag, checksum: calcChecksum(t), offset, length: data.length });
    offset += (data.length + 3) & ~3;
  }
  for (const r of records) w.tag(r.tag).u32(r.checksum).u32(r.offset).u32(r.length);
  let headOffset = -1;
  for (const r of records) {
    if (r.tag === "head") headOffset = w.pos;
    w.bytes(tables.get(r.tag)!);
    w.padTo(4);
  }
  const bytes = w.toBytes();
  if (headOffset >= 0) {
    // checkSumAdjustment = 0xB1B0AFBA − checksum(entire font)
    new DataView(bytes.buffer).setUint32(headOffset + 8, 0);
    const total = calcChecksum(bytes);
    new DataView(bytes.buffer).setUint32(headOffset + 8, (0xb1b0afba - total) >>> 0);
  }
  return bytes;
}

function zeroAdjustment(head: Uint8Array): Uint8Array {
  const c = head.slice();
  c[8] = c[9] = c[10] = c[11] = 0;
  return c;
}

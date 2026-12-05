/**
 * Character repertoire: Unicode code points, PostScript (AGL) glyph names,
 * Unicode character names, categories and accent decompositions.
 */

export type CharCategory =
  | "uppercase"
  | "lowercase"
  | "digits"
  | "punctuation"
  | "math"
  | "currency"
  | "accents"
  | "latin-ext"
  | "custom";

export const CATEGORY_LABELS: Record<CharCategory, string> = {
  uppercase: "Uppercase A–Z",
  lowercase: "Lowercase a–z",
  digits: "Numbers 0–9",
  punctuation: "Punctuation & symbols",
  math: "Mathematical",
  currency: "Currency",
  accents: "Accents & marks",
  "latin-ext": "Latin Extended",
  custom: "Additional Unicode",
};

export const CATEGORY_ORDER: CharCategory[] = [
  "uppercase",
  "lowercase",
  "digits",
  "punctuation",
  "math",
  "currency",
  "accents",
  "latin-ext",
  "custom",
];

export interface CharDef {
  cp: number;
  name: string;
  desc: string;
  category: CharCategory;
  /** for accented letters: base code point and mark code point */
  decomp?: [number, number];
}

const DIGIT_NAMES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];

const MARK = {
  grave: 0x60,
  acute: 0xb4,
  circumflex: 0x2c6,
  tilde: 0x2dc,
  dieresis: 0xa8,
  ring: 0x2da,
  cedilla: 0xb8,
  macron: 0xaf,
  breve: 0x2d8,
  dotaccent: 0x2d9,
  caron: 0x2c7,
  ogonek: 0x2db,
  hungarumlaut: 0x2dd,
} as const;
type MarkName = keyof typeof MARK;

/** Marks that attach below the base glyph. */
export const BELOW_MARKS = new Set<number>([MARK.cedilla, MARK.ogonek]);

/** Fallback marks when the dedicated spacing modifier glyph is empty. */
export const MARK_FALLBACKS: Record<number, number> = {
  [MARK.circumflex]: 0x5e,
  [MARK.tilde]: 0x7e,
};

const MARK_DESC: Record<MarkName, string> = {
  grave: "GRAVE",
  acute: "ACUTE",
  circumflex: "CIRCUMFLEX",
  tilde: "TILDE",
  dieresis: "DIAERESIS",
  ring: "RING ABOVE",
  cedilla: "CEDILLA",
  macron: "MACRON",
  breve: "BREVE",
  dotaccent: "DOT ABOVE",
  caron: "CARON",
  ogonek: "OGONEK",
  hungarumlaut: "DOUBLE ACUTE",
};

const defs: CharDef[] = [];
const add = (
  cp: number,
  name: string,
  desc: string,
  category: CharCategory,
  decomp?: [number, number],
) => defs.push({ cp, name, desc, category, decomp });

// --- Basic Latin -----------------------------------------------------------
const basicPunct: [number, string, string, CharCategory][] = [
  [0x20, "space", "SPACE", "punctuation"],
  [0x21, "exclam", "EXCLAMATION MARK", "punctuation"],
  [0x22, "quotedbl", "QUOTATION MARK", "punctuation"],
  [0x23, "numbersign", "NUMBER SIGN", "punctuation"],
  [0x24, "dollar", "DOLLAR SIGN", "currency"],
  [0x25, "percent", "PERCENT SIGN", "punctuation"],
  [0x26, "ampersand", "AMPERSAND", "punctuation"],
  [0x27, "quotesingle", "APOSTROPHE", "punctuation"],
  [0x28, "parenleft", "LEFT PARENTHESIS", "punctuation"],
  [0x29, "parenright", "RIGHT PARENTHESIS", "punctuation"],
  [0x2a, "asterisk", "ASTERISK", "punctuation"],
  [0x2b, "plus", "PLUS SIGN", "math"],
  [0x2c, "comma", "COMMA", "punctuation"],
  [0x2d, "hyphen", "HYPHEN-MINUS", "punctuation"],
  [0x2e, "period", "FULL STOP", "punctuation"],
  [0x2f, "slash", "SOLIDUS", "punctuation"],
  [0x3a, "colon", "COLON", "punctuation"],
  [0x3b, "semicolon", "SEMICOLON", "punctuation"],
  [0x3c, "less", "LESS-THAN SIGN", "math"],
  [0x3d, "equal", "EQUALS SIGN", "math"],
  [0x3e, "greater", "GREATER-THAN SIGN", "math"],
  [0x3f, "question", "QUESTION MARK", "punctuation"],
  [0x40, "at", "COMMERCIAL AT", "punctuation"],
  [0x5b, "bracketleft", "LEFT SQUARE BRACKET", "punctuation"],
  [0x5c, "backslash", "REVERSE SOLIDUS", "punctuation"],
  [0x5d, "bracketright", "RIGHT SQUARE BRACKET", "punctuation"],
  [0x5e, "asciicircum", "CIRCUMFLEX ACCENT", "punctuation"],
  [0x5f, "underscore", "LOW LINE", "punctuation"],
  [0x60, "grave", "GRAVE ACCENT", "accents"],
  [0x7b, "braceleft", "LEFT CURLY BRACKET", "punctuation"],
  [0x7c, "bar", "VERTICAL LINE", "punctuation"],
  [0x7d, "braceright", "RIGHT CURLY BRACKET", "punctuation"],
  [0x7e, "asciitilde", "TILDE", "math"],
];

for (let c = 0x41; c <= 0x5a; c++) {
  const ch = String.fromCharCode(c);
  add(c, ch, `LATIN CAPITAL LETTER ${ch}`, "uppercase");
}
for (let c = 0x61; c <= 0x7a; c++) {
  const ch = String.fromCharCode(c);
  add(c, ch, `LATIN SMALL LETTER ${ch.toUpperCase()}`, "lowercase");
}
for (let i = 0; i < 10; i++) {
  add(0x30 + i, DIGIT_NAMES[i], `DIGIT ${DIGIT_NAMES[i].toUpperCase()}`, "digits");
}
for (const [cp, n, d, cat] of basicPunct) add(cp, n, d, cat);

// --- Latin-1 Supplement symbols --------------------------------------------
const latin1Symbols: [number, string, string, CharCategory][] = [
  [0xa0, "uni00A0", "NO-BREAK SPACE", "punctuation"],
  [0xa1, "exclamdown", "INVERTED EXCLAMATION MARK", "punctuation"],
  [0xa2, "cent", "CENT SIGN", "currency"],
  [0xa3, "sterling", "POUND SIGN", "currency"],
  [0xa4, "currency", "CURRENCY SIGN", "currency"],
  [0xa5, "yen", "YEN SIGN", "currency"],
  [0xa6, "brokenbar", "BROKEN BAR", "punctuation"],
  [0xa7, "section", "SECTION SIGN", "punctuation"],
  [0xa8, "dieresis", "DIAERESIS", "accents"],
  [0xa9, "copyright", "COPYRIGHT SIGN", "punctuation"],
  [0xaa, "ordfeminine", "FEMININE ORDINAL INDICATOR", "punctuation"],
  [0xab, "guillemotleft", "LEFT-POINTING DOUBLE ANGLE QUOTATION MARK", "punctuation"],
  [0xac, "logicalnot", "NOT SIGN", "math"],
  [0xae, "registered", "REGISTERED SIGN", "punctuation"],
  [0xaf, "macron", "MACRON", "accents"],
  [0xb0, "degree", "DEGREE SIGN", "math"],
  [0xb1, "plusminus", "PLUS-MINUS SIGN", "math"],
  [0xb2, "twosuperior", "SUPERSCRIPT TWO", "math"],
  [0xb3, "threesuperior", "SUPERSCRIPT THREE", "math"],
  [0xb4, "acute", "ACUTE ACCENT", "accents"],
  [0xb5, "mu", "MICRO SIGN", "math"],
  [0xb6, "paragraph", "PILCROW SIGN", "punctuation"],
  [0xb7, "periodcentered", "MIDDLE DOT", "punctuation"],
  [0xb8, "cedilla", "CEDILLA", "accents"],
  [0xb9, "onesuperior", "SUPERSCRIPT ONE", "math"],
  [0xba, "ordmasculine", "MASCULINE ORDINAL INDICATOR", "punctuation"],
  [0xbb, "guillemotright", "RIGHT-POINTING DOUBLE ANGLE QUOTATION MARK", "punctuation"],
  [0xbc, "onequarter", "VULGAR FRACTION ONE QUARTER", "math"],
  [0xbd, "onehalf", "VULGAR FRACTION ONE HALF", "math"],
  [0xbe, "threequarters", "VULGAR FRACTION THREE QUARTERS", "math"],
  [0xbf, "questiondown", "INVERTED QUESTION MARK", "punctuation"],
  [0xd7, "multiply", "MULTIPLICATION SIGN", "math"],
  [0xf7, "divide", "DIVISION SIGN", "math"],
];
for (const [cp, n, d, cat] of latin1Symbols) add(cp, n, d, cat);

// --- Accented letters --------------------------------------------------------
// [code point, base letter, mark]
const accented: [number, string, MarkName][] = [
  [0xc0, "A", "grave"], [0xc1, "A", "acute"], [0xc2, "A", "circumflex"],
  [0xc3, "A", "tilde"], [0xc4, "A", "dieresis"], [0xc5, "A", "ring"],
  [0xc7, "C", "cedilla"], [0xc8, "E", "grave"], [0xc9, "E", "acute"],
  [0xca, "E", "circumflex"], [0xcb, "E", "dieresis"], [0xcc, "I", "grave"],
  [0xcd, "I", "acute"], [0xce, "I", "circumflex"], [0xcf, "I", "dieresis"],
  [0xd1, "N", "tilde"], [0xd2, "O", "grave"], [0xd3, "O", "acute"],
  [0xd4, "O", "circumflex"], [0xd5, "O", "tilde"], [0xd6, "O", "dieresis"],
  [0xd9, "U", "grave"], [0xda, "U", "acute"], [0xdb, "U", "circumflex"],
  [0xdc, "U", "dieresis"], [0xdd, "Y", "acute"],
  [0xe0, "a", "grave"], [0xe1, "a", "acute"], [0xe2, "a", "circumflex"],
  [0xe3, "a", "tilde"], [0xe4, "a", "dieresis"], [0xe5, "a", "ring"],
  [0xe7, "c", "cedilla"], [0xe8, "e", "grave"], [0xe9, "e", "acute"],
  [0xea, "e", "circumflex"], [0xeb, "e", "dieresis"], [0xec, "ı", "grave"],
  [0xed, "ı", "acute"], [0xee, "ı", "circumflex"], [0xef, "ı", "dieresis"],
  [0xf1, "n", "tilde"], [0xf2, "o", "grave"], [0xf3, "o", "acute"],
  [0xf4, "o", "circumflex"], [0xf5, "o", "tilde"], [0xf6, "o", "dieresis"],
  [0xf9, "u", "grave"], [0xfa, "u", "acute"], [0xfb, "u", "circumflex"],
  [0xfc, "u", "dieresis"], [0xfd, "y", "acute"], [0xff, "y", "dieresis"],
  [0x100, "A", "macron"], [0x101, "a", "macron"], [0x102, "A", "breve"],
  [0x103, "a", "breve"], [0x104, "A", "ogonek"], [0x105, "a", "ogonek"],
  [0x106, "C", "acute"], [0x107, "c", "acute"], [0x10c, "C", "caron"],
  [0x10d, "c", "caron"], [0x10e, "D", "caron"], [0x10f, "d", "caron"],
  [0x112, "E", "macron"], [0x113, "e", "macron"], [0x116, "E", "dotaccent"],
  [0x117, "e", "dotaccent"], [0x118, "E", "ogonek"], [0x119, "e", "ogonek"],
  [0x11a, "E", "caron"], [0x11b, "e", "caron"], [0x11e, "G", "breve"],
  [0x11f, "g", "breve"], [0x12a, "I", "macron"], [0x12b, "ı", "macron"],
  [0x130, "I", "dotaccent"], [0x143, "N", "acute"], [0x144, "n", "acute"],
  [0x147, "N", "caron"], [0x148, "n", "caron"], [0x14c, "O", "macron"],
  [0x14d, "o", "macron"], [0x150, "O", "hungarumlaut"], [0x151, "o", "hungarumlaut"],
  [0x158, "R", "caron"], [0x159, "r", "caron"], [0x15a, "S", "acute"],
  [0x15b, "s", "acute"], [0x15e, "S", "cedilla"], [0x15f, "s", "cedilla"],
  [0x160, "S", "caron"], [0x161, "s", "caron"], [0x164, "T", "caron"],
  [0x165, "t", "caron"], [0x16a, "U", "macron"], [0x16b, "u", "macron"],
  [0x16e, "U", "ring"], [0x16f, "u", "ring"], [0x170, "U", "hungarumlaut"],
  [0x171, "u", "hungarumlaut"], [0x178, "Y", "dieresis"], [0x179, "Z", "acute"],
  [0x17a, "z", "acute"], [0x17b, "Z", "dotaccent"], [0x17c, "z", "dotaccent"],
  [0x17d, "Z", "caron"], [0x17e, "z", "caron"],
];

const AGL_PREFIX_OVERRIDES: Record<number, string> = {
  0x116: "Edotaccent",
  0x117: "edotaccent",
  0x130: "Idotaccent",
  0x17b: "Zdotaccent",
  0x17c: "zdotaccent",
};

for (const [cp, base, mark] of accented) {
  const baseCp = base.codePointAt(0)!;
  const isUpper = base === base.toUpperCase() && base !== "ı";
  const baseLetter = base === "ı" ? "i" : base;
  const name =
    AGL_PREFIX_OVERRIDES[cp] ?? `${baseLetter}${mark === "ring" ? "ring" : mark}`;
  const desc = `LATIN ${isUpper ? "CAPITAL" : "SMALL"} LETTER ${baseLetter.toUpperCase()} WITH ${MARK_DESC[mark]}`;
  add(cp, name, desc, "latin-ext", [baseCp, MARK[mark]]);
}

const extraLetters: [number, string, string][] = [
  [0xc6, "AE", "LATIN CAPITAL LETTER AE"],
  [0xd0, "Eth", "LATIN CAPITAL LETTER ETH"],
  [0xd8, "Oslash", "LATIN CAPITAL LETTER O WITH STROKE"],
  [0xde, "Thorn", "LATIN CAPITAL LETTER THORN"],
  [0xdf, "germandbls", "LATIN SMALL LETTER SHARP S"],
  [0xe6, "ae", "LATIN SMALL LETTER AE"],
  [0xf0, "eth", "LATIN SMALL LETTER ETH"],
  [0xf8, "oslash", "LATIN SMALL LETTER O WITH STROKE"],
  [0xfe, "thorn", "LATIN SMALL LETTER THORN"],
  [0x110, "Dcroat", "LATIN CAPITAL LETTER D WITH STROKE"],
  [0x111, "dcroat", "LATIN SMALL LETTER D WITH STROKE"],
  [0x131, "dotlessi", "LATIN SMALL LETTER DOTLESS I"],
  [0x141, "Lslash", "LATIN CAPITAL LETTER L WITH STROKE"],
  [0x142, "lslash", "LATIN SMALL LETTER L WITH STROKE"],
  [0x152, "OE", "LATIN CAPITAL LIGATURE OE"],
  [0x153, "oe", "LATIN SMALL LIGATURE OE"],
];
for (const [cp, n, d] of extraLetters) add(cp, n, d, "latin-ext");

// --- Spacing modifier marks --------------------------------------------------
const modifiers: [number, string, string][] = [
  [0x2c6, "circumflex", "MODIFIER LETTER CIRCUMFLEX ACCENT"],
  [0x2c7, "caron", "CARON"],
  [0x2d8, "breve", "BREVE"],
  [0x2d9, "dotaccent", "DOT ABOVE"],
  [0x2da, "ring", "RING ABOVE"],
  [0x2db, "ogonek", "OGONEK"],
  [0x2dc, "tilde", "SMALL TILDE"],
  [0x2dd, "hungarumlaut", "DOUBLE ACUTE ACCENT"],
];
for (const [cp, n, d] of modifiers) add(cp, n, d, "accents");

// --- General punctuation / currency / math ----------------------------------
const more: [number, string, string, CharCategory][] = [
  [0x2013, "endash", "EN DASH", "punctuation"],
  [0x2014, "emdash", "EM DASH", "punctuation"],
  [0x2018, "quoteleft", "LEFT SINGLE QUOTATION MARK", "punctuation"],
  [0x2019, "quoteright", "RIGHT SINGLE QUOTATION MARK", "punctuation"],
  [0x201a, "quotesinglbase", "SINGLE LOW-9 QUOTATION MARK", "punctuation"],
  [0x201c, "quotedblleft", "LEFT DOUBLE QUOTATION MARK", "punctuation"],
  [0x201d, "quotedblright", "RIGHT DOUBLE QUOTATION MARK", "punctuation"],
  [0x201e, "quotedblbase", "DOUBLE LOW-9 QUOTATION MARK", "punctuation"],
  [0x2020, "dagger", "DAGGER", "punctuation"],
  [0x2021, "daggerdbl", "DOUBLE DAGGER", "punctuation"],
  [0x2022, "bullet", "BULLET", "punctuation"],
  [0x2026, "ellipsis", "HORIZONTAL ELLIPSIS", "punctuation"],
  [0x2030, "perthousand", "PER MILLE SIGN", "punctuation"],
  [0x2039, "guilsinglleft", "SINGLE LEFT-POINTING ANGLE QUOTATION MARK", "punctuation"],
  [0x203a, "guilsinglright", "SINGLE RIGHT-POINTING ANGLE QUOTATION MARK", "punctuation"],
  [0x2122, "trademark", "TRADE MARK SIGN", "punctuation"],
  [0x20ac, "Euro", "EURO SIGN", "currency"],
  [0x20b9, "uni20B9", "INDIAN RUPEE SIGN", "currency"],
  [0x20a9, "uni20A9", "WON SIGN", "currency"],
  [0x20bd, "uni20BD", "RUBLE SIGN", "currency"],
  [0x20ba, "uni20BA", "TURKISH LIRA SIGN", "currency"],
  [0x20bf, "uni20BF", "BITCOIN SIGN", "currency"],
  [0x20aa, "uni20AA", "NEW SHEQEL SIGN", "currency"],
  [0x192, "florin", "LATIN SMALL LETTER F WITH HOOK", "currency"],
  [0x2212, "minus", "MINUS SIGN", "math"],
  [0x2260, "notequal", "NOT EQUAL TO", "math"],
  [0x2264, "lessequal", "LESS-THAN OR EQUAL TO", "math"],
  [0x2265, "greaterequal", "GREATER-THAN OR EQUAL TO", "math"],
  [0x2248, "approxequal", "ALMOST EQUAL TO", "math"],
  [0x221e, "infinity", "INFINITY", "math"],
  [0x221a, "radical", "SQUARE ROOT", "math"],
  [0x2211, "summation", "N-ARY SUMMATION", "math"],
  [0x220f, "product", "N-ARY PRODUCT", "math"],
  [0x2202, "partialdiff", "PARTIAL DIFFERENTIAL", "math"],
  [0x2206, "uni2206", "INCREMENT", "math"],
  [0x222b, "integral", "INTEGRAL", "math"],
  [0x2215, "uni2215", "DIVISION SLASH", "math"],
  [0x2044, "fraction", "FRACTION SLASH", "math"],
  [0x3c0, "pi", "GREEK SMALL LETTER PI", "math"],
];
for (const [cp, n, d, cat] of more) add(cp, n, d, cat);

export const CHAR_DEFS: CharDef[] = defs.sort((a, b) => a.cp - b.cp);
const byCp = new Map<number, CharDef>(CHAR_DEFS.map((d) => [d.cp, d]));
const byName = new Map<string, CharDef>(CHAR_DEFS.map((d) => [d.name, d]));

export function hex(cp: number): string {
  return cp.toString(16).toUpperCase().padStart(4, "0");
}

export function formatCodePoint(cp: number | null): string {
  return cp == null ? "—" : `U+${hex(cp)}`;
}

export function glyphNameFor(cp: number): string {
  const d = byCp.get(cp);
  if (d) return d.name;
  return cp <= 0xffff ? `uni${hex(cp)}` : `u${hex(cp)}`;
}

export function charDescription(cp: number | null): string {
  if (cp == null) return "Unencoded glyph";
  return byCp.get(cp)?.desc ?? `UNICODE CHARACTER U+${hex(cp)}`;
}

export function charCategory(cp: number | null): CharCategory {
  if (cp == null) return "custom";
  return byCp.get(cp)?.category ?? "custom";
}

export function charDef(cp: number): CharDef | undefined {
  return byCp.get(cp);
}

export function charDefByName(name: string): CharDef | undefined {
  return byName.get(name);
}

/** Parse "A", "U+0041", "uni0041", "0x41" or an AGL name to a code point. */
export function parseCharInput(input: string): number | null {
  const s = input.trim();
  if (!s) return null;
  const m = s.match(/^(?:u\+|uni|0x|u)([0-9a-f]{4,6})$/i);
  if (m) {
    const v = parseInt(m[1], 16);
    return v > 0 && v <= 0x10ffff ? v : null;
  }
  const named = byName.get(s);
  if (named) return named.cp;
  const chars = Array.from(s);
  if (chars.length === 1) return chars[0].codePointAt(0)!;
  return null;
}

export function displayChar(cp: number | null): string {
  if (cp == null) return "◌";
  if (cp === 0x20) return "␣";
  if (cp === 0xa0) return "⍽";
  return String.fromCodePoint(cp);
}

export type CharsetPreset =
  | "basic"
  | "uppercase"
  | "latin1"
  | "extended"
  | "digits"
  | "custom";

export const CHARSET_PRESETS: { id: CharsetPreset; label: string; hint: string }[] = [
  { id: "basic", label: "Basic Latin", hint: "A–Z, a–z, 0–9 and ASCII punctuation (95 glyphs)" },
  { id: "uppercase", label: "Uppercase & numerals", hint: "A–Z, 0–9 and essential punctuation" },
  { id: "latin1", label: "Western European", hint: "Basic Latin plus Latin‑1 letters, accents and symbols" },
  { id: "extended", label: "Extended Latin", hint: "Everything above plus Latin Extended‑A, currency and math" },
  { id: "digits", label: "Numerals only", hint: "0–9 with arithmetic and separators" },
  { id: "custom", label: "Custom", hint: "Type the exact characters you need" },
];

export function charsetCodePoints(preset: CharsetPreset, custom = ""): number[] {
  const set = new Set<number>([0x20]);
  const ascii = CHAR_DEFS.filter((d) => d.cp >= 0x20 && d.cp <= 0x7e);
  switch (preset) {
    case "basic":
      ascii.forEach((d) => set.add(d.cp));
      break;
    case "uppercase":
      ascii
        .filter((d) => d.category !== "lowercase")
        .filter((d) => d.category !== "accents")
        .forEach((d) => set.add(d.cp));
      break;
    case "latin1":
      CHAR_DEFS.filter((d) => d.cp <= 0xff || d.cp === 0x131 || (d.category === "accents" && d.cp < 0x2e0)).forEach((d) => {
        if (d.cp !== 0xa0) set.add(d.cp);
      });
      [0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x20ac].forEach((c) => set.add(c));
      break;
    case "extended":
      CHAR_DEFS.forEach((d) => {
        if (d.cp !== 0xa0) set.add(d.cp);
      });
      break;
    case "digits":
      [..."0123456789.,:;+-=×÷%()$€#/"].forEach((c) => set.add(c.codePointAt(0)!));
      break;
    case "custom":
      for (const ch of Array.from(custom)) {
        const cp = ch.codePointAt(0)!;
        if (cp >= 0x20 && !(cp >= 0x7f && cp < 0xa0)) set.add(cp);
      }
      break;
  }
  return [...set].sort((a, b) => a - b);
}

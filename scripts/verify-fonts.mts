/**
 * End-to-end verification of the font compiler.
 *
 *   npm run verify:fonts [outDir]
 *
 * Builds the sample projects, compiles TTF / OTF / WOFF / WOFF2, re-parses
 * every binary with opentype.js and writes the files to `outDir` so they can
 * be inspected with external tools (e.g. `fonttools ttx`, OTS).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import opentype from "opentype.js";
import { buildSampleProject, SAMPLE_SPECS } from "../src/lib/font-engine/sample-font";
import { compileFont } from "../src/lib/font-export/compile";
import { sfntToWoff, sfntToWoff2, woff2ToSfnt } from "../src/lib/font-export/woff";
import { projectStats } from "../src/lib/font-engine/project";
import { validateProject } from "../src/lib/validation/validate";

const outDir = process.argv[2] ?? "verify-output";
mkdirSync(outDir, { recursive: true });

let failures = 0;
const check = (cond: boolean, msg: string) => {
  if (!cond) {
    failures++;
    console.error("  ✗ " + msg);
  } else console.log("  ✓ " + msg);
};

for (const spec of SAMPLE_SPECS) {
  const t0 = performance.now();
  const project = buildSampleProject(spec);
  const t1 = performance.now();
  const stats = projectStats(project);
  console.log(`\n${spec.familyName} ${spec.style}: generated in ${(t1 - t0).toFixed(0)} ms — ${stats.complete} complete, ${stats.missing} missing`);
  const report = validateProject(project);
  check(report.errors.length === 0, `project validation has no errors (${report.errors.map((e) => e.message).join("; ")})`);

  for (const format of ["ttf", "otf"] as const) {
    const c0 = performance.now();
    const res = await compileFont(project, { format, kerning: true });
    const c1 = performance.now();
    const base = `${spec.familyName.replace(/\s/g, "")}-${spec.style}`;
    writeFileSync(join(outDir, `${base}.${format}`), res.bytes);
    console.log(`  ${format.toUpperCase()}: ${res.bytes.length} bytes, ${res.glyphCount} glyphs, ${res.kerningPairs} kerning pairs, ${(c1 - c0).toFixed(0)} ms`);
    const ab = res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength) as ArrayBuffer;
    const font = opentype.parse(ab);
    check(font.numGlyphs === res.glyphCount, `opentype.js re-parses ${format} with ${font.numGlyphs} glyphs`);
    const A = font.charToGlyph("A");
    check(!!A && A.name === "A" && A.path.commands.length > 0, `${format}: 'A' maps to an outlined glyph`);
    const kv = font.getKerningValue(font.charToGlyph("A"), font.charToGlyph("V"));
    check(kv < 0, `${format}: A/V kerning value is ${kv}`);
    check(font.unitsPerEm === 1000, `${format}: unitsPerEm = ${font.unitsPerEm}`);

    if (format === "ttf") {
      const woff = await sfntToWoff(res.bytes);
      writeFileSync(join(outDir, `${base}.woff`), woff);
      const wf = opentype.parse(woff.buffer.slice(woff.byteOffset, woff.byteOffset + woff.byteLength) as ArrayBuffer);
      check(wf.numGlyphs === res.glyphCount, `WOFF (${woff.length} bytes) re-parses with ${wf.numGlyphs} glyphs`);
      const woff2 = await sfntToWoff2(res.bytes);
      writeFileSync(join(outDir, `${base}.woff2`), woff2);
      const back = await woff2ToSfnt(woff2);
      const bf = opentype.parse(back.buffer.slice(back.byteOffset, back.byteOffset + back.byteLength) as ArrayBuffer);
      check(bf.numGlyphs === res.glyphCount, `WOFF2 (${woff2.length} bytes) round-trips with ${bf.numGlyphs} glyphs`);
    }
  }
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);

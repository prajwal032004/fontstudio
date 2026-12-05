<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
    <img src=".github/assets/banner-light.png" alt="Font Studio — turn your handwriting into a real font. Free, open source, no login." width="100%">
  </picture>
</p>

<h1 align="center">Font Studio</h1>

<p align="center">
  <b>Turn your handwriting into a real, installable font — free, open source, no login.</b><br>
  Upload a photo of your letters, fine-tune every curve, add bold &amp; italic, and download TTF, OTF, WOFF or WOFF2.<br>
  Everything runs in your browser. Nothing is uploaded.
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-1a1a1d?style=flat-square"></a>
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-16-1a1a1d?style=flat-square&logo=nextdotjs">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-945424?style=flat-square&logo=typescript&logoColor=white">
  <img alt="No backend" src="https://img.shields.io/badge/backend-none-fde68a?style=flat-square">
  <img alt="Exports" src="https://img.shields.io/badge/exports-TTF%20%C2%B7%20OTF%20%C2%B7%20WOFF%20%C2%B7%20WOFF2-eff6ff?style=flat-square">
</p>

<p align="center">
  <a href="https://fontstudio-website.vercel.app"><b>🔗 Open Font Studio — fontstudio-website.vercel.app</b></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#deploy-to-vercel">Deploy</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

## How it works

1. **Write** your letters on white paper with a dark pen and take a photo (or download the printable grid).
2. **Detect** — the studio cleans the image and finds every character automatically.
3. **Check letters** — type each line so every shape maps to the right character.
4. **Fine-tune** — click any letter to move, resize, rotate, erase specks, add ink, smooth edges, make it bold or italic.
5. **Test & download** — type your own words in any colour, then tick exactly what you want: Regular / Bold / Italic / Bold Italic in TTF, OTF, WOFF, WOFF2, plus a project backup, specimen image and website CSS — all in one ZIP.

Your progress in the handwriting studio is saved for the whole browser session, so Back, page changes and refreshes never lose work.

## Features

- **Handwriting → font** (`/import/handwriting`): image clean-up (Otsu threshold, shading removal, denoise, deskew) in a Web Worker with optional OpenCV.js, connected-component letter detection with editable boxes, line-by-line assignment, and smooth contour tracing that preserves counters (o, a, e).
- **Edit-letter popup**: drag to move, corner handles to resize, rotate handle, pen &amp; eraser brushes with automatic re-tracing, smoothing, flip, real bold (stroke growth) and italic (slant), undo/redo.
- **Vector glyph editor** (`/editor`): pen, brush, shapes, node/handle editing, snapping, metric guides, reference images, boolean union, contour direction tools.
- **Letters manager** (`/glyphs`), **metrics &amp; naming** (`/metrics`), **kerning** with real `GPOS` + `kern` tables (`/kerning`), **live preview** (`/preview`).
- **Export** (`/export`): live type tester with colour presets, validator, generated Bold / Italic / Bold Italic styles, TTF (glyf), OTF (CFF), WOFF and WOFF2, project backup, PNG specimen and `@font-face` CSS — bundled as a ZIP.
- **Font tester** on the home page: drop any `.ttf` / `.otf` / `.woff` / `.woff2` and type with it.
- **Light &amp; dark themes**, keyboard shortcuts, responsive layout, installable web-app manifest, full SEO (Open Graph, Twitter cards, JSON-LD, sitemap, robots).
- **Private by design**: no accounts, no servers, no tracking. Projects live in your browser's IndexedDB; export a backup to move them.

## Getting Started

### Prerequisites

- Node.js 20+ and npm 10+

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Production build

The site is a fully static export (`out/`):

```bash
npm run build
npx serve out
```

## Deploy to Vercel

1. Push this repository to GitHub and import it at [vercel.com/new](https://vercel.com/new) — no configuration needed.
2. Optional environment variables (Project → Settings → Environment Variables):

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_GITHUB_URL` | Repository URL for the GitHub / Star / Fork links (defaults to `github.com/prajwal032004/fontstudio`) |
| `NEXT_PUBLIC_SITE_URL` | Override the public domain used for canonical URLs, sitemap and social cards (defaults to `https://fontstudio-website.vercel.app`) |
| `NEXT_PUBLIC_AUTHOR_URL` | Link for the "Made by" credit |

### Brand images

The Open Graph image, README banners and app icons are rendered from `scripts/brand/card.html`:

```bash
pip install playwright && playwright install chromium
python scripts/brand/render.py
```

### Font Compiler Verification

Run the standalone compiler test suite (generates TTF, OTF, WOFF, and WOFF2 binaries and re-parses them with `opentype.js`):

```bash
npm run verify:fonts
```

## Architecture

```text
src/
  app/                 Next.js App Router pages (/, /editor, /glyphs, /import/*, /metrics, /kerning, /preview, /export, /settings)
  components/          Feature workspaces, layout shell, dialogs, and UI primitives
  hooks/               Client data hooks (IndexedDB project listing)
  stores/              Zustand state (project history/autosave, editor tools, live preview FontFace, settings)
  lib/
    font-engine/       Font-unit geometry, Bézier curve fitting, boolean union, charsets, sample generator
    font-export/       SFNT table builders, CFF/TrueType compilers, quadratic elevation, WOFF/WOFF2 wrappers
    image-processing/  OpenCV.js loader, Otsu/adaptive preprocessing, connected components, marching-squares tracer
    project-io/        Portable .fontstudio.json schema normalization and binary font import
    storage/           Dexie.js IndexedDB persistence with rolling recovery snapshots
    svg-engine/        SVG path data parser/serializer and full SVG document importer
    validation/        Pre-export glyph, metric, and metadata validator
  workers/             Web Worker for off-thread image preprocessing and segmentation
```

## License

MIT — see [LICENSE](LICENSE).

# Purlmere

**Purlmere** (*See it in wool*) is a browser-based colorwork knitting studio built with Astro, React, and TypeScript. It helps knitters and knitwear designers draw stitch charts at real stitch-and-row gauge, select from measured yarn shade cards, preview realistic knitted wool swatches, and project motifs directly onto a sweater before casting on.

## Features

- **Gauge-Aware Stitch Chart Editor** (`ChartEditor`): Interactive HTML5 Canvas grid up to `400 × 400` stitches with drawing, erasing, rectangle fill, mirror painting (left-right, top-bottom, or both), block copy/paste, flip/rotate, shift and wrap, find and replace, row/column insertion, yarn spotlight isolation, undo/redo history, and full keyboard/pinch navigation.
- **Realistic Wool Swatch Previews** (`FabricPreview`, `StitchView`): Web Worker-backed wool renderer using relief maps, stitch loop joins, and tension drift to preview flat, arc, and circular swatches, compare two yarn palettes side by side, check contrast in grayscale, and inspect stitches at `1:1` scale.
- **Sweater Fitting & Placement** (`GarmentCamera`, `garment-layout.ts`): Live front and back sweater projection supporting *All-over knit*, *Circular yoke* (with optional hem and cuff echo), *Hem & cuffs*, *Body band*, and *Body & sleeve bands*, including zoom inspection around the neckline and sleeves.
- **Real Yarn Catalog** (`yarn-catalog.ts`, `yarn-shades.ts`): Searchable catalog with measured shades from *Jamieson’s Spindrift* and *Cascade 220* (with heather fiber endpoints), the Purlmere digital palette, and custom color support.
- **Photo to Chart** (`PhotoChartDialog`, `photo-chart.ts`): Client-side image conversion that adjusts row height for your gauge, clusters colors in OKLab color space, and matches them to *Spindrift* or *Cascade 220* yarn shades.
- **Row Tracker & Repeat Width Planner** (`RowReader`, `RepeatWidthPlanner`): Follow charts row by row for *in-the-round* or *flat* knitting with per-color stitch runs, Screen Wake Lock support, and a calculator for fitting whole pattern repeats into a target centimeter or inch width.
- **Pattern Book & Local-First Storage** (`PatternBook`, `files.ts`): Curated studies (*Selbu rose*, *Juniper Yoke*, *Snowberry chain*, *Bracken steps*, *Reedbank*, *Tideline*, *Moorland*), bookmarks, optional finished-sweater photo journaling with change-detection signatures, and cross-tab safe `localStorage` persistence.
- **8 Export Formats** (`files.ts`, `print-chart.ts`): Print/PDF multi-page sheets, Stitch Chart PNG, Knitted Swatch PNG, Yarn Legend PNG, Editable Project JSON (`.purlmere.json`), CSV, TXT, and 8-bit palette-indexed BMP.

## Tech Stack

- **Framework:** [Astro](https://astro.build/) 7 (`@astrojs/react`)
- **UI:** [React](https://react.dev/) 19 + TypeScript 5.9
- **Rendering:** HTML5 Canvas, Web Workers, CSS Custom Properties
- **Typography:** Spectral, Outfit, Source Sans 3 (`@fontsource`)
- **Testing:** Node.js built-in test runner (`node --test`)

## Getting Started

Install dependencies:

```bash
npm install
```

Start the local development server (configured for `http://127.0.0.1:4321`):

```bash
npm run dev
```

Build for production and preview:

```bash
npm run build
npm run preview
```

Run type checking and unit tests:

```bash
npm run check
npm test
```

## Project Structure

```text
├── public/
│   └── assets/          # Wool relief map, sweater plates, masks, lighting & shadow maps
├── scripts/             # Asset generation scripts for garment lighting & contact shadows
├── src/
│   ├── components/      # React UI & Astro page sections (Studio, ChartEditor, FabricPreview, etc.)
│   ├── layouts/         # Base Workroom layout
│   ├── lib/             # Chart model, wool/garment renderers, OKLab photo converter, exports
│   ├── pages/           # Routes: `/` (Editorial home), `/swatch/` (Studio), `/404`
│   └── styles/          # Brand tokens and global studio stylesheets
└── tests/               # Node test suite covering model, rendering, layout, and exports
```

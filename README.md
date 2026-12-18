# Wall Letter Stencil & Cutout Generator

A 100% client-side static web studio for designing multi-line wall lettering (Hebrew RTL & English LTR) to physical scale and exporting two exact **1:1 millimeter** printable outputs:

1. **Mirrored Cutout Sheets (A4):** Horizontally mirrored, outline-only vector letters packed tightly onto A4 pages using a **true-shape 2D nesting algorithm** (concave interlocking, 24 rotation angles in 15° increments, and a strict 5 mm cutting buffer) running asynchronously in a Web Worker.
2. **Mirrored Alignment Stencil Grid (A3 & A4):** Horizontally mirrored, outline-only letters at the exact same 1:1 physical scale tiled across a contiguous multi-page grid with corner `+` registration crosshairs, configurable 10–15 mm overlap strips, tile coordinates, neighbor arrows, and a continuous horizontal wall-leveling baseline.

## Key Features
- **Exact 1:1 Vector Geometry:** Powered by bundled bold Hebrew & Latin fonts parsed with `opentype.js`, guaranteeing identical millimeter coordinates across Wall Preview, A4 Cutout PDFs/Print, and A3/A4 Alignment Stencil PDFs/Print.
- **True-Shape 2D Nesting:** Deterministic scanline rasterization with Euclidean 5 mm morphological dilation and bitset-accelerated concave placement (e.g., two Hebrew `כ` glyphs automatically rotate 180° relative to each other and interlock).
- **Dynamic A4 Size Cap:** Automatically caps the maximum text size so the widest/tallest character always fits on a single A4 page with print margins and the 5 mm cutting margin.
- **Dual Export Modes:** Infinite-DPI vector **1:1 PDF download** (`jsPDF`) and **Direct Print** (`@media print` with exact `@page` millimeter rules), complete with a 50 mm scale calibration bar on page 1.

## Local Development
```bash
npm install
npm run dev
```

## Production Build & GitHub Pages Deployment
Configured with `base: './'` in `vite.config.ts` and an automated GitHub Actions workflow in `.github/workflows/deploy.yml`:
```bash
npm run build
```
Push to `main` and enable **Settings → Pages → Source: GitHub Actions** to publish live.

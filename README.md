# Layout

A3 landscape sheet layouts for photo galleries: pick an algorithm, tweak margins and gaps, pan and resize cells, swap slots, then print or export PDF.

## Adding photos

1. Create a **folder** under `public/galleries/` with the name you want for the album (that name appears in the app).
2. Put your image files **in that folder** (not nested in another subfolder). Supported types: JPEG, PNG, WebP, GIF, BMP.
3. Run the manifest script so the app gets `manifest.json` and resized **proxies** (tiny / normal / HQ) next to your originals:

   ```bash
   pnpm gallery-manifest
   ```

   or:

   ```bash
   npm run gallery-manifest
   ```

   This runs `scripts/generate-gallery-manifest.mjs`, scans every directory in `public/galleries/` (except dotfiles and a top-level folder literally named `proxies`), and writes `public/galleries/manifest.json`.

4. Start the dev server (`pnpm dev`) and choose the new album in the gallery dropdown.

## Generate until you like it

For layouts that use randomness (e.g. **Fav first**, **Lightbox (columns)**), use the **Generate** button in the top bar. Each click rolls a new seed and recomputes placement. Repeat until you are happy, then use the generation history sidebar if you want to step back to an earlier version.

Algorithms that are fully deterministic ignore **Generate**; change margin, gap, min row, or algorithm to refresh those layouts.

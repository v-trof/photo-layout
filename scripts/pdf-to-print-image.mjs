/**
 * Rasterize a PDF to high-resolution images for printing (e.g. when the printer
 * driver/RIP chokes on the original PDF). Uses pdf.js via pdf-to-img — no
 * Ghostscript/ImageMagick required.
 *
 * Usage:
 *   pnpm export:print-image
 *   pnpm export:print-image -- path/to/file.pdf
 *   node scripts/pdf-to-print-image.mjs public/export/mar3.pdf --dpi 300 --format jpg
 *
 * Options:
 *   --dpi <n>       Target print resolution (default 300). Mapped to PDF render scale (dpi/72).
 *   --format jpg|png|tiff   Output format (default jpg). JPEG uses mozjpeg at high quality.
 *   --quality <1-100> JPEG quality (default 100). Ignored for png/tiff.
 *   --out-dir <dir>     Output folder (default: same directory as the PDF).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pdf } from 'pdf-to-img';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(__dirname, '..');
const defaultInput = path.join(repoRoot, 'public', 'export', 'mar3.pdf');

function parseArgs(argv) {
  let input = null;
  let dpi = 300;
  let format = 'jpg';
  let quality = 100;
  let outDir = null;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dpi' && argv[i + 1]) {
      dpi = Number(argv[++i]);
      continue;
    }
    if (a === '--quality' && argv[i + 1]) {
      quality = Number(argv[++i]);
      continue;
    }
    if (a === '--format' && argv[i + 1]) {
      format = String(argv[++i]).toLowerCase();
      continue;
    }
    if (a === '--out-dir' && argv[i + 1]) {
      outDir = path.resolve(repoRoot, argv[++i]);
      continue;
    }
    if (a === '--help' || a === '-h') {
      return { help: true };
    }
    if (!a.startsWith('-')) {
      input = path.resolve(repoRoot, a);
    }
  }

  return { input: input ?? defaultInput, dpi, format, quality, outDir, help: false };
}

function usage() {
  console.log(`pdf-to-print-image — rasterize PDF for printing

Default input: public/export/mar3.pdf

  pnpm export:print-image
  pnpm export:print-image -- public/export/mar3.pdf --dpi 300 --format jpg --quality 100

Options: --dpi <n>  --format jpg|png|tiff  --quality <1-100>  --out-dir <dir>
`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    process.exit(0);
  }

  const { input, dpi, format, quality, outDir } = args;

  if (!Number.isFinite(dpi) || dpi < 72 || dpi > 1200) {
    console.error('Invalid --dpi (use 72–1200, default 300).');
    process.exit(1);
  }
  if (!Number.isFinite(quality) || quality < 1 || quality > 100) {
    console.error('Invalid --quality (use 1–100, default 100).');
    process.exit(1);
  }
  const normFormat =
    format === 'jpeg' ? 'jpg' : format === 'tif' ? 'tiff' : format;
  if (normFormat !== 'jpg' && normFormat !== 'png' && normFormat !== 'tiff') {
    console.error('Invalid --format (use jpg, png, or tiff).');
    process.exit(1);
  }

  if (!fs.existsSync(input)) {
    console.error(`Input PDF not found:\n  ${input}`);
    process.exit(1);
  }

  const scale = dpi / 72;
  const base = path.basename(input, path.extname(input));
  const destDir = outDir ?? path.dirname(input);
  fs.mkdirSync(destDir, { recursive: true });

  const doc = await pdf(input, { scale });
  let page = 0;
  const written = [];

  for await (const pngBuffer of doc) {
    page += 1;
    const suffix = doc.length > 1 ? `-p${page}` : '';
    const ext =
      normFormat === 'tiff' ? '.tif' : normFormat === 'jpg' ? '.jpg' : '.png';
    const outPath = path.join(destDir, `${base}-print-${dpi}dpi${suffix}${ext}`);

    if (normFormat === 'tiff') {
      await sharp(pngBuffer).tiff({ compression: 'lzw' }).toFile(outPath);
    } else if (normFormat === 'jpg') {
      await sharp(pngBuffer)
        .jpeg({
          quality,
          mozjpeg: true,
          chromaSubsampling: quality >= 90 ? '4:4:4' : '4:2:0',
        })
        .toFile(outPath);
    } else {
      await fs.promises.writeFile(outPath, pngBuffer);
    }
    written.push(outPath);
  }

  if (written.length === 0) {
    console.error('No pages were rendered (empty PDF?).');
    process.exit(1);
  }

  const fmtLabel =
    normFormat === 'jpg' ? `jpg q=${quality}` : normFormat;
  console.log(`Wrote ${written.length} file(s) at ~${dpi} DPI (${fmtLabel}):`);
  for (const p of written) console.log(`  ${p}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

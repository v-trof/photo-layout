import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const galleriesRoot = path.join(__dirname, '..', 'public', 'galleries');
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);

const TINY_MAX = 96;
const NORMAL_MAX = 800;

/** HQ: one resize + fixed JPEG quality (fast; no size binary search). */
const HQ_MAX_EDGE = 2800;
const HQ_JPEG_QUALITY = 93;

const SKIP_DIRS = new Set(['proxies', '.git', 'node_modules']);

/** Writes `proxies/hq/<stem>.jpg`; returns relative path or null on failure. */
async function writeHqProxy(albumDir, fileName, srcPath) {
  const hqDir = path.join(albumDir, 'proxies', 'hq');
  fs.mkdirSync(hqDir, { recursive: true });
  const hqFileName = `${path.parse(fileName).name}.jpg`;
  const outPath = path.join(hqDir, hqFileName);
  const relHq = path.join('proxies', 'hq', hqFileName).replace(/\\/g, '/');

  try {
    await sharp(srcPath)
      .rotate()
      .resize({
        width: HQ_MAX_EDGE,
        height: HQ_MAX_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: HQ_JPEG_QUALITY, mozjpeg: true })
      .toFile(outPath);
    return relHq;
  } catch (e) {
    console.warn(`HQ proxy failed for ${srcPath}:`, e?.message ?? e);
    return null;
  }
}

async function ensureProxiesForFile(albumDir, fileName) {
  const src = path.join(albumDir, fileName);
  const tinyDir = path.join(albumDir, 'proxies', 'tiny');
  const normalDir = path.join(albumDir, 'proxies', 'normal');
  fs.mkdirSync(tinyDir, { recursive: true });
  fs.mkdirSync(normalDir, { recursive: true });

  const tinyPath = path.join(tinyDir, fileName);
  const normalPath = path.join(normalDir, fileName);

  try {
    await sharp(src)
      .rotate()
      .resize({ width: TINY_MAX, height: TINY_MAX, fit: 'inside' })
      .toFile(tinyPath);
    await sharp(src)
      .rotate()
      .resize({ width: NORMAL_MAX, height: NORMAL_MAX, fit: 'inside' })
      .toFile(normalPath);
  } catch (e) {
    console.warn(`Proxy failed for ${src}:`, e?.message ?? e);
    return {
      tiny: fileName,
      normal: fileName,
      original: fileName,
      hq: fileName,
    };
  }

  const relTiny = path.join('proxies', 'tiny', fileName).replace(/\\/g, '/');
  const relNormal = path.join('proxies', 'normal', fileName).replace(/\\/g, '/');
  const relHq = (await writeHqProxy(albumDir, fileName, src)) ?? relNormal;

  return {
    tiny: relTiny,
    normal: relNormal,
    original: fileName,
    hq: relHq,
  };
}

async function main() {
  if (!fs.existsSync(galleriesRoot)) {
    fs.mkdirSync(galleriesRoot, { recursive: true });
  }

  const albumJobs = [];
  for (const name of fs.readdirSync(galleriesRoot)) {
    if (name === 'manifest.json' || name.startsWith('.')) continue;
    const dir = path.join(galleriesRoot, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    if (SKIP_DIRS.has(name)) continue;

    const files = fs
      .readdirSync(dir)
      .filter((f) => {
        const full = path.join(dir, f);
        if (!fs.statSync(full).isFile()) return false;
        return IMAGE_EXT.has(path.extname(f).toLowerCase());
      })
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    if (!files.length) continue;
    albumJobs.push({ name, dir, files });
  }

  const totalImages = albumJobs.reduce((n, j) => n + j.files.length, 0);
  console.log(
    `gallery-manifest: ${albumJobs.length} album(s), ${totalImages} image(s) → ${galleriesRoot}`,
  );

  if (!albumJobs.length) {
    console.log('No albums with images found; writing empty manifest.');
  }

  const albums = [];
  let doneImages = 0;

  for (let ai = 0; ai < albumJobs.length; ai++) {
    const { name, dir, files } = albumJobs[ai];
    console.log(`[album ${ai + 1}/${albumJobs.length}] ${name} (${files.length} file(s))`);

    const photos = [];
    for (let fi = 0; fi < files.length; fi++) {
      const f = files[fi];
      doneImages++;
      console.log(`  [${doneImages}/${totalImages}] ${f}`);
      const rel = await ensureProxiesForFile(dir, f);
      photos.push({
        file: f,
        original: rel.original,
        tiny: rel.tiny,
        normal: rel.normal,
        hq: rel.hq,
      });
    }

    albums.push({ id: name, label: name, photos });
  }

  const out = path.join(galleriesRoot, 'manifest.json');
  fs.writeFileSync(out, JSON.stringify({ albums }, null, 2), 'utf8');
  console.log(`Done. Wrote ${out} (${albums.length} album(s), ${totalImages} photo entries).`);
}

await main();

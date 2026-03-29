import type { A3LayoutOptions, PhotoInput, RectMm } from '../../a3Layout';
import { getInnerSize } from '../../a3Layout';
import { mulberry32 } from './layoutRng';

function layoutPhotosOnPagesInner(
  photos: PhotoInput[],
  opts: A3LayoutOptions,
  seed: number,
  /** Larger → fewer columns; lightbox uses 2.2, √2 variant uses {@link Math.SQRT2}. */
  colWidthDivisor: number,
): RectMm[][] {
  if (photos.length === 0) return [];
  const { innerW, innerH } = getInnerSize(opts);
  const gapMm = opts.gapMm;
  const rng = mulberry32(seed >>> 0);

  const nCol = Math.max(3, Math.min(8, Math.round(innerW / (opts.minRowHeightMm * colWidthDivisor))));
  const colW = (innerW - (nCol - 1) * gapMm) / nCol;
  const gridStep = Math.max(1, opts.minRowHeightMm / 4);

  const pages: RectMm[][] = [];
  let rects: RectMm[] = [];
  let heights = new Array<number>(nCol).fill(0);

  const flushPage = () => {
    if (rects.length) pages.push(rects);
    rects = [];
    heights.fill(0);
  };

  const snap = (h: number) => Math.max(gridStep, Math.round(h / gridStep) * gridStep);

  const argminCol = (): number => {
    let j = 0;
    for (let c = 1; c < nCol; c++) {
      if (heights[c]! < heights[j]!) j = c;
    }
    return j;
  };

  const placeSingle = (p: PhotoInput, c: number, w: number, rawH: number): void => {
    if (heights[c]! + snap(rawH) > innerH + 1e-6 && rects.length > 0) flushPage();
    let y = heights[c]!;
    let h = snap(rawH);
    if (y + h > innerH + 1e-6) {
      if (rects.length > 0) flushPage();
      c = argminCol();
      y = heights[c]!;
      h = snap(rawH);
    }
    if (y + h > innerH + 1e-6) {
      h = Math.max(gridStep * 0.5, innerH - y);
    }
    const x = c * (colW + gapMm);
    rects.push({
      key: p.key,
      displayUrl: p.displayUrl,
      printUrl: p.printUrl,
      x,
      y,
      w,
      h,
    });
    heights[c] = y + h + gapMm;
  };

  const placeSpan = (p: PhotoInput, c: number, w: number, rawH: number): boolean => {
    let h = snap(rawH);
    let y = Math.max(heights[c]!, heights[c + 1]!);
    if (y + h > innerH + 1e-6) {
      h = Math.max(gridStep * 0.5, innerH - y);
    }
    if (y + h > innerH + 1e-6) return false;
    const x = c * (colW + gapMm);
    rects.push({
      key: p.key,
      displayUrl: p.displayUrl,
      printUrl: p.printUrl,
      x,
      y,
      w,
      h,
    });
    const ny = y + h + gapMm;
    heights[c] = ny;
    heights[c + 1] = ny;
    return true;
  };

  for (const p of photos) {
    const landscape = p.aspect >= 1;
    let c = argminCol();

    let placed = false;
    const aligned =
      c < nCol - 1 && Math.abs(heights[c]! - heights[c + 1]!) <= gridStep * 0.75;
    const trySpan =
      aligned && rng() < (landscape ? 0.6 : 0.1);
    const wSpan = 2 * colW + gapMm;
    const hSpanRaw = wSpan / p.aspect;

    if (trySpan) {
      if (placeSpan(p, c, wSpan, hSpanRaw)) {
        placed = true;
      }
    }

    if (!placed) {
      c = argminCol();
      const w = colW;
      const rawH = w / p.aspect;
      placeSingle(p, c, w, rawH);
    }
  }

  if (rects.length) pages.push(rects);
  return pages;
}

/**
 * Lightbox-style columns: each item goes to the shortest column; optional 2-column span when
 * neighbors align on a grid; landscape 60% / portrait 10% chance to try spanning (vjeux).
 */
export function layoutPhotosOnPages(photos: PhotoInput[], opts: A3LayoutOptions, seed: number): RectMm[][] {
  return layoutPhotosOnPagesInner(photos, opts, seed, 2.2);
}

/** Deterministic lightbox with column count from a √2-based width divisor (denser columns). */
export function layoutPhotosOnPagesLightboxSqrt2(photos: PhotoInput[], opts: A3LayoutOptions): RectMm[][] {
  return layoutPhotosOnPagesInner(photos, opts, 0, Math.SQRT2);
}

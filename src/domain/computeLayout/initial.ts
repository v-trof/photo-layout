import type { A3LayoutOptions, PhotoInput, RectMm } from '../../a3Layout';
import { getInnerSize } from '../../a3Layout';

function weight(p: PhotoInput): number {
  return p.favourite ? 2 : 1;
}

function sumWeightedAspects(row: PhotoInput[]): number {
  return row.reduce((s, p) => s + weight(p) * p.aspect, 0);
}

type RowPlan = {
  height: number;
  cells: { key: string; displayUrl: string; printUrl: string; x: number; y: number; w: number; h: number }[];
};

/**
 * Justified row: favourites are 2× as tall as the base strip and twice the width factor
 * (aspect preserved). Normal cells sit on the bottom of the strip when mixed with favourites.
 */
function planRow(
  row: PhotoInput[],
  innerW: number,
  maxRowH: number,
  gapMm: number,
  minRowH: number,
): RowPlan | null {
  const n = row.length;
  if (n === 0) return null;
  const gaps = gapMm * Math.max(0, n - 1);
  const sumWA = sumWeightedAspects(row);
  const anyFav = row.some((p) => p.favourite);

  let hBase = (innerW - gaps) / sumWA;
  let rowH = anyFav ? 2 * hBase : hBase;

  if (rowH > maxRowH) {
    hBase = maxRowH / (anyFav ? 2 : 1);
    let tw = hBase * sumWA + gaps;
    if (tw > innerW + 1e-6) {
      hBase = (innerW - gaps) / sumWA;
      rowH = anyFav ? 2 * hBase : hBase;
      if (rowH > maxRowH + 1e-6) return null;
    } else {
      rowH = anyFav ? 2 * hBase : hBase;
    }
    tw = hBase * sumWA + gaps;
    if (tw > innerW + 1e-6) {
      hBase = (innerW - gaps) / sumWA;
      rowH = anyFav ? 2 * hBase : hBase;
      if (rowH > maxRowH + 1e-6) return null;
    }
  }

  const tw = hBase * sumWA + gaps;
  if (tw > innerW + 1e-6) {
    hBase = (innerW - gaps) / sumWA;
    rowH = anyFav ? 2 * hBase : hBase;
    if (rowH > maxRowH + 1e-6) return null;
  }

  if (n > 1) {
    const hasNormal = row.some((p) => !p.favourite);
    if (hasNormal) {
      if (hBase + 1e-9 < minRowH) return null;
    } else if (hBase + 1e-9 < minRowH / 2) return null;
  }

  let x = (innerW - tw) / 2;
  const cells = row.map((p) => {
    const w = hBase * weight(p) * p.aspect;
    const h = p.favourite ? 2 * hBase : hBase;
    const y = anyFav && !p.favourite ? rowH - h : 0;
    const cell = { key: p.key, displayUrl: p.displayUrl, printUrl: p.printUrl, x, y, w, h };
    x += w + gapMm;
    return cell;
  });

  return { height: rowH, cells };
}

type DpCell = {
  best: number;
  prev: number;
};

function dpPack(
  photos: PhotoInput[],
  count: number,
  innerW: number,
  innerH: number,
  gapMm: number,
  minRowH: number,
): DpCell[] | null {
  const dp: DpCell[] = Array.from({ length: count + 1 }, () => ({
    best: Number.NEGATIVE_INFINITY,
    prev: -1,
  }));
  dp[0] = { best: 0, prev: -1 };

  for (let i = 1; i <= count; i++) {
    for (let j = 0; j < i; j++) {
      const base = dp[j]!.best;
      if (base === Number.NEGATIVE_INFINITY) continue;

      const room = innerH - base - (j > 0 ? gapMm : 0);
      if (room <= 0) continue;

      const segment = photos.slice(j, i);
      const plan = planRow(segment, innerW, room, gapMm, minRowH);
      if (!plan) continue;

      const total = base + plan.height + (j > 0 ? gapMm : 0);
      if (total > innerH + 1e-6) continue;

      if (total > dp[i]!.best) {
        dp[i] = { best: total, prev: j };
      }
    }
  }

  if (dp[count]!.best === Number.NEGATIVE_INFINITY) return null;
  return dp;
}

function rectsFromDp(
  photos: PhotoInput[],
  count: number,
  dp: DpCell[],
  innerW: number,
  innerH: number,
  gapMm: number,
  minRowH: number,
): RectMm[] | null {
  const segments: [number, number][] = [];
  let i = count;
  while (i > 0) {
    const j = dp[i]!.prev;
    if (j < 0 || j >= i) return null;
    segments.unshift([j, i]);
    i = j;
  }
  if (i !== 0) return null;

  const out: RectMm[] = [];
  let yPage = 0;
  for (const [j, iEnd] of segments) {
    const base = dp[j]!.best;
    const maxRowH = innerH - base - (j > 0 ? gapMm : 0);
    const plan = planRow(photos.slice(j, iEnd), innerW, maxRowH, gapMm, minRowH);
    if (!plan) return null;
    for (const c of plan.cells) {
      out.push({
        key: c.key,
        displayUrl: c.displayUrl,
        printUrl: c.printUrl,
        x: c.x,
        y: yPage + c.y,
        w: c.w,
        h: c.h,
      });
    }
    yPage += plan.height + gapMm;
  }
  return out;
}

function layoutPagePrefix(
  photos: PhotoInput[],
  count: number,
  innerW: number,
  innerH: number,
  gapMm: number,
  minRowH: number,
): RectMm[] | null {
  const dp = dpPack(photos, count, innerW, innerH, gapMm, minRowH);
  if (!dp || dp[count]!.best === Number.NEGATIVE_INFINITY) return null;
  return rectsFromDp(photos, count, dp, innerW, innerH, gapMm, minRowH);
}

function maxPhotosOnPage(
  photos: PhotoInput[],
  innerW: number,
  innerH: number,
  gapMm: number,
  minRowH: number,
): number {
  let lo = 0;
  let hi = photos.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi + 1) / 2);
    const ok = dpPack(photos, mid, innerW, innerH, gapMm, minRowH) !== null;
    if (ok) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function layoutSingleFallback(p: PhotoInput, innerW: number, innerH: number): RectMm {
  const h = Math.min(innerH, innerW / p.aspect);
  const w = h * p.aspect;
  const x = (innerW - w) / 2;
  return {
    key: p.key,
    displayUrl: p.displayUrl,
    printUrl: p.printUrl,
    x,
    y: 0,
    w,
    h,
  };
}

function scalePageToFillHeight(rects: RectMm[], innerW: number, innerH: number): RectMm[] {
  if (rects.length === 0) return rects;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }

  const bw = maxX - minX;
  const bh = maxY - minY;
  if (bw <= 0 || bh <= 0) return rects;

  const s = innerH / bh;
  if (s <= 1 + 1e-6) return rects;
  if (bw * s > innerW + 1e-6) return rects;

  const ox = (innerW - bw * s) / 2 - minX * s;
  const oy = -minY * s;

  return rects.map((r) => ({
    key: r.key,
    displayUrl: r.displayUrl,
    printUrl: r.printUrl,
    x: r.x * s + ox,
    y: r.y * s + oy,
    w: r.w * s,
    h: r.h * s,
  }));
}

/** Initial justified-row DP layout (favourites get double strip height). */
export function layoutPhotosOnPages(photos: PhotoInput[], opts: A3LayoutOptions): RectMm[][] {
  const { innerW, innerH } = getInnerSize(opts);
  const { gapMm, minRowHeightMm } = opts;
  const pages: RectMm[][] = [];
  let queue = photos.slice();

  while (queue.length > 0) {
    const k = maxPhotosOnPage(queue, innerW, innerH, gapMm, minRowHeightMm);
    if (k <= 0) {
      pages.push([layoutSingleFallback(queue[0]!, innerW, innerH)]);
      queue = queue.slice(1);
      continue;
    }

    let rects = layoutPagePrefix(queue, k, innerW, innerH, gapMm, minRowHeightMm);
    if (!rects || rects.length === 0) {
      pages.push([layoutSingleFallback(queue[0]!, innerW, innerH)]);
      queue = queue.slice(1);
      continue;
    }

    rects = scalePageToFillHeight(rects, innerW, innerH);
    pages.push(rects);
    queue = queue.slice(k);
  }

  return pages;
}

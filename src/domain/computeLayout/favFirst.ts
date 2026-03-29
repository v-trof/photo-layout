import type { A3LayoutOptions, PhotoInput, RectMm } from '../../a3Layout';
import { getInnerSize } from '../../a3Layout';
import { mulberry32 } from './layoutRng';

function randInt(rng: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function favCellHeight(rowH: number, gapMm: number): number {
  return 2 * rowH + gapMm;
}

function rectForPhoto(p: PhotoInput, maxH: number, maxW: number): { w: number; h: number } {
  let h = maxH;
  let w = h * p.aspect;
  if (w > maxW) {
    w = maxW;
    h = w / p.aspect;
  }
  return { w, h };
}

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  eps: number,
): boolean {
  return !(
    a.x + a.w <= b.x + eps ||
    b.x + b.w <= a.x + eps ||
    a.y + a.h <= b.y + eps ||
    b.y + b.h <= a.y + eps
  );
}

function fitsPage(
  r: { x: number; y: number; w: number; h: number },
  innerW: number,
  innerH: number,
): boolean {
  return r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= innerW + 1e-6 && r.y + r.h <= innerH + 1e-6;
}

function placeFavourites(
  favourites: PhotoInput[],
  innerW: number,
  innerH: number,
  rowH: number,
  gapMm: number,
  rng: () => number,
): RectMm[] {
  if (favourites.length === 0) return [];

  const favH = favCellHeight(rowH, gapMm);
  const placed: RectMm[] = [];
  const eps = 1e-3;

  const tryPlace = (p: PhotoInput, x: number, y: number): RectMm | null => {
    const { w, h } = rectForPhoto(p, favH, innerW);
    const r = {
      key: p.key,
      displayUrl: p.displayUrl,
      printUrl: p.printUrl,
      x,
      y,
      w,
      h,
    };
    if (!fitsPage(r, innerW, innerH)) return null;
    for (const o of placed) {
      if (overlaps(r, o, eps)) return null;
    }
    return r;
  };

  const unit = Math.max(rowH * 1.2, 8);

  const firstCandidates: (() => { x: number; y: number } | null)[] = [
    () => ({ x: 0, y: 0 }),
    () => {
      const { w } = rectForPhoto(favourites[0]!, favH, innerW);
      return { x: innerW - w, y: 0 };
    },
    () => {
      const { w } = rectForPhoto(favourites[0]!, favH, innerW);
      const off = randInt(rng, 1, 3) * unit;
      return { x: Math.min(off, Math.max(0, innerW - w)), y: 0 };
    },
    () => {
      const { h } = rectForPhoto(favourites[0]!, favH, innerW);
      const y = rowH + gapMm;
      return y + h <= innerH + 1e-6 ? { x: 0, y } : null;
    },
  ];

  const shuffle = <T,>(arr: T[]): T[] => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };

  const pickFirst = (p: PhotoInput, cands: { x: number; y: number }[]): RectMm | null => {
    for (const c of shuffle(cands)) {
      const r = tryPlace(p, c.x, c.y);
      if (r) return r;
    }
    return null;
  };

  // First favourite
  {
    const p = favourites[0]!;
    let r: RectMm | null = null;
    for (const gen of shuffle(firstCandidates)) {
      const c = gen();
      if (!c) continue;
      r = tryPlace(p, c.x, c.y);
      if (r) break;
    }
    if (!r) {
      r = tryPlace(p, 0, 0) ?? {
        key: p.key,
        displayUrl: p.displayUrl,
        printUrl: p.printUrl,
        x: 0,
        y: 0,
        ...rectForPhoto(p, Math.min(favH, innerH), innerW),
      };
    }
    placed.push(r);
  }

  for (let i = 1; i < favourites.length; i++) {
    const p = favourites[i]!;
    const prev = placed[placed.length - 1]!;
    const { w: pw, h: ph } = prev;

    const offsetX = randInt(rng, 1, 3) * unit;
    const nextCands: { x: number; y: number }[] = [
      { x: prev.x + pw + gapMm, y: prev.y },
      { x: prev.x + offsetX, y: prev.y + rowH + gapMm },
      { x: prev.x + pw + gapMm, y: prev.y + rowH + gapMm },
      { x: prev.x, y: prev.y + 2 * rowH + 2 * gapMm },
    ];

    let r = pickFirst(p, nextCands);
    if (!r) {
      r =
        tryPlace(p, prev.x + pw + gapMm, prev.y) ??
        tryPlace(p, 0, prev.y + ph + gapMm) ??
        tryPlace(p, 0, 0);
    }
    if (!r) {
      const dim = rectForPhoto(p, Math.min(favH, innerH), innerW);
      r = { key: p.key, displayUrl: p.displayUrl, printUrl: p.printUrl, x: 0, y: 0, ...dim };
    }
    placed.push(r);
  }

  return placed;
}

function subtractIntervals(
  intervals: [number, number][],
  cut: [number, number],
): [number, number][] {
  const [cx0, cx1] = cut;
  const out: [number, number][] = [];
  for (const [a0, a1] of intervals) {
    if (cx1 <= a0 || cx0 >= a1) {
      out.push([a0, a1]);
      continue;
    }
    if (cx0 > a0) out.push([a0, cx0]);
    if (cx1 < a1) out.push([cx1, a1]);
  }
  return out.filter(([u, v]) => v - u > 1e-6);
}

function freeXIntervals(y0: number, y1: number, occupied: RectMm[], innerW: number): [number, number][] {
  let intervals: [number, number][] = [[0, innerW]];
  for (const r of occupied) {
    if (r.y < y1 && r.y + r.h > y0) {
      intervals = subtractIntervals(intervals, [r.x, r.x + r.w]);
    }
  }
  return intervals;
}

function packNormalsInStrip(
  queue: PhotoInput[],
  stripW: number,
  stripH: number,
  gapMm: number,
  originX: number,
  originY: number,
): { rects: RectMm[]; used: number } {
  if (stripW <= 1e-6 || stripH <= 1e-6 || queue.length === 0) return { rects: [], used: 0 };

  let k = 0;
  let sumA = 0;
  for (let i = 0; i < queue.length; i++) {
    const nextSum = sumA + queue[i]!.aspect;
    const gaps = i * gapMm;
    const tw = stripH * nextSum + gaps;
    if (tw <= stripW + 1e-6) {
      k = i + 1;
      sumA = nextSum;
    } else break;
  }

  if (k === 0) {
    const p = queue[0]!;
    let h = stripH;
    let w = h * p.aspect;
    if (w > stripW + 1e-6) {
      w = stripW;
      h = w / p.aspect;
    }
    return {
      rects: [
        {
          key: p.key,
          displayUrl: p.displayUrl,
          printUrl: p.printUrl,
          x: originX + (stripW - w) / 2,
          y: originY + (stripH - h) / 2,
          w,
          h,
        },
      ],
      used: 1,
    };
  }

  const gaps = (k - 1) * gapMm;
  let h = (stripW - gaps) / sumA;
  if (h > stripH + 1e-6) h = stripH;
  const rowW = h * sumA + gaps;
  let x = originX + (stripW - rowW) / 2;
  const rects: RectMm[] = [];
  for (let i = 0; i < k; i++) {
    const p = queue[i]!;
    const w = h * p.aspect;
    rects.push({
      key: p.key,
      displayUrl: p.displayUrl,
      printUrl: p.printUrl,
      x,
      y: originY + (stripH - h) / 2,
      w,
      h,
    });
    x += w + gapMm;
  }
  return { rects, used: k };
}

function fillNormalsInPage(
  normals: PhotoInput[],
  innerW: number,
  innerH: number,
  occupied: RectMm[],
  rowH: number,
  gapMm: number,
): RectMm[] {
  const queue = normals.slice();
  const out: RectMm[] = [];
  let y = 0;

  while (y < innerH - 1e-6 && queue.length > 0) {
    const bandH = Math.min(rowH, innerH - y);
    const intervals = freeXIntervals(y, y + bandH, occupied.concat(out), innerW);

    for (const [xa, xb] of intervals) {
      const w = xb - xa;
      while (queue.length > 0) {
        const { rects, used } = packNormalsInStrip(queue, w, bandH, gapMm, xa, y);
        if (used === 0) break;
        out.push(...rects);
        queue.splice(0, used);
      }
    }

    y += bandH + gapMm;
  }

  return out;
}

function fingerprintSlice(slice: PhotoInput[]): number {
  let h = 2166136261;
  for (const p of slice) {
    for (let i = 0; i < p.key.length; i++) {
      h ^= p.key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= p.favourite ? 1 : 0;
  }
  return h >>> 0;
}

function pageRngSeed(layoutSeed: number, pageIndex: number, slice: PhotoInput[]): number {
  const fp = fingerprintSlice(slice);
  return (layoutSeed ^ Math.imul(pageIndex, 0x9e3779b9) ^ fp) >>> 0;
}

function layoutOnePage(
  photos: PhotoInput[],
  innerW: number,
  innerH: number,
  rowH: number,
  gapMm: number,
  rng: () => number,
): RectMm[] {
  const favourites = photos.filter((p) => p.favourite);
  const favKeys = new Set(favourites.map((p) => p.key));
  const normals = photos.filter((p) => !favKeys.has(p.key));

  const favRects = placeFavourites(favourites, innerW, innerH, rowH, gapMm, rng);
  const normalRects = fillNormalsInPage(normals, innerW, innerH, favRects, rowH, gapMm);
  return [...favRects, ...normalRects];
}

function paginate(
  photos: PhotoInput[],
  innerW: number,
  innerH: number,
  rowH: number,
  gapMm: number,
  layoutSeed: number,
): RectMm[][] {
  if (photos.length === 0) return [];

  const pages: RectMm[][] = [];
  let rest = photos.slice();

  while (rest.length > 0) {
    let lo = 1;
    let hi = rest.length;
    let best = 1;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const slice = rest.slice(0, mid);
      const rng = mulberry32(pageRngSeed(layoutSeed, pages.length, slice));
      const rects = layoutOnePage(slice, innerW, innerH, rowH, gapMm, rng);
      const maxB = Math.max(...rects.map((r) => r.y + r.h), 0);
      const allPlaced = rects.length === slice.length;
      if (maxB <= innerH + 1e-3 && allPlaced) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (best < 1) {
      const p = rest[0]!;
      const h = Math.min(innerH, innerW / p.aspect);
      const w = h * p.aspect;
      const x = (innerW - w) / 2;
      pages.push([
        {
          key: p.key,
          displayUrl: p.displayUrl,
          printUrl: p.printUrl,
          x,
          y: 0,
          w,
          h,
        },
      ]);
      rest = rest.slice(1);
      continue;
    }

    const slice = rest.slice(0, best);
    const rng = mulberry32(pageRngSeed(layoutSeed, pages.length, slice));
    pages.push(layoutOnePage(slice, innerW, innerH, rowH, gapMm, rng));
    rest = rest.slice(best);
  }

  return pages;
}

/** Random favourite-anchored layout; use {@link seed} for reproducibility / “Generate”. */
export function layoutPhotosOnPages(photos: PhotoInput[], opts: A3LayoutOptions, seed: number): RectMm[][] {
  if (photos.length === 0) return [];
  const { innerW, innerH } = getInnerSize(opts);
  const rowH = opts.minRowHeightMm;
  return paginate(photos, innerW, innerH, rowH, opts.gapMm, seed >>> 0);
}

import type { A3LayoutOptions, PhotoInput, RectMm } from '../../a3Layout';
import { getInnerSize } from '../../a3Layout';
import { mulberry32 } from './layoutRng';

function shuffleArray(arr: PhotoInput[], rng: () => number): PhotoInput[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function effectiveMaxSpan(nCol: number, maxSpan: number): number {
  if (nCol < 6) return Math.min(maxSpan, 2);
  if (nCol < 10) return Math.min(maxSpan, 3);
  return Math.min(maxSpan, 4);
}

function tryLayoutSinglePage(
  photos: PhotoInput[],
  nCol: number,
  maxSpan: number,
  innerW: number,
  innerH: number,
  gapMm: number,
  rng: () => number,
): RectMm[] | null {
  const colW = (innerW - (nCol - 1) * gapMm) / nCol;
  const heights = new Array<number>(nCol).fill(0);
  const rects: RectMm[] = [];
  const effMax = effectiveMaxSpan(nCol, maxSpan);

  const argminCol = (): number => {
    let j = 0;
    for (let c = 1; c < nCol; c++) {
      if (heights[c]! < heights[j]!) j = c;
    }
    return j;
  };

  const bestColForSpan = (span: number): number => {
    let bestCol = -1;
    let bestH = Infinity;
    for (let c = 0; c <= nCol - span; c++) {
      let maxH = 0;
      for (let i = c; i < c + span; i++) {
        if (heights[i]! > maxH) maxH = heights[i]!;
      }
      if (maxH < bestH) {
        bestH = maxH;
        bestCol = c;
      }
    }
    return bestCol;
  };

  for (const p of photos) {
    if (p.favourite) {
      const span = effMax <= 2 ? 2 : 2 + Math.floor(rng() * (effMax - 1));
      const c = bestColForSpan(span);
      if (c === -1) return null;

      const w = span * colW + (span - 1) * gapMm;
      const rawH = w / p.aspect;
      let y = 0;
      for (let i = c; i < c + span; i++) {
        if (heights[i]! > y) y = heights[i]!;
      }
      if (y + rawH > innerH + 1e-6) return null;

      rects.push({ key: p.key, displayUrl: p.displayUrl, printUrl: p.printUrl, x: c * (colW + gapMm), y, w, h: rawH, objectFit: 'cover' });
      const ny = y + rawH + gapMm;
      for (let i = c; i < c + span; i++) heights[i] = ny;
    } else {
      const c = argminCol();
      const w = colW;
      const rawH = w / p.aspect;
      const y = heights[c]!;
      if (y + rawH > innerH + 1e-6) return null;

      rects.push({ key: p.key, displayUrl: p.displayUrl, printUrl: p.printUrl, x: c * (colW + gapMm), y, w, h: rawH, objectFit: 'cover' });
      heights[c] = y + rawH + gapMm;
    }
  }

  return rects;
}

/**
 * For each image that is not the bottom-most in its column(s),
 * stretch its height to reach the next image below it minus the gap.
 */
function stretchNonLastImages(rects: RectMm[], gapMm: number): void {
  for (const r of rects) {
    const rx1 = r.x;
    const rx2 = r.x + r.w;

    let minNextY = Infinity;
    for (const other of rects) {
      if (other === r) continue;
      if (other.y <= r.y + r.h - 1e-6) continue;
      const ox1 = other.x;
      const ox2 = other.x + other.w;
      if (ox2 <= rx1 + 1e-6 || rx2 <= ox1 + 1e-6) continue;
      if (other.y < minNextY) minNextY = other.y;
    }

    if (minNextY < Infinity) {
      r.h = minNextY - gapMm - r.y;
    }
  }
}

function emptyAreaScore(
  rects: RectMm[],
  nCol: number,
  colW: number,
  gapMm: number,
  innerH: number,
): number {
  const colImageH = new Array<number>(nCol).fill(0);
  const colCount = new Array<number>(nCol).fill(0);

  for (const r of rects) {
    const startCol = Math.round(r.x / (colW + gapMm));
    const spanCols = Math.max(1, Math.round((r.w + gapMm) / (colW + gapMm)));
    for (let c = startCol; c < startCol + spanCols && c < nCol; c++) {
      colImageH[c]! += r.h;
      colCount[c]!++;
    }
  }

  let score = 0;
  for (let c = 0; c < nCol; c++) {
    const gaps = Math.max(0, colCount[c]! - 1) * gapMm;
    score += colW * (innerH - colImageH[c]! - gaps);
  }
  return score;
}

type Candidate = {
  rects: RectMm[];
  score: number;
  nCol: number;
  maxSpan: number;
  attempt: number;
};

export function layoutPhotosOnPages(
  photos: PhotoInput[],
  opts: A3LayoutOptions,
  seed: number,
): RectMm[][] {
  if (photos.length === 0) return [];
  const { innerW, innerH } = getInnerSize(opts);
  const gapMm = opts.gapMm;

  const candidates: Candidate[] = [];

  for (let nCol = 5; nCol <= 20; nCol++) {
    const colW = (innerW - (nCol - 1) * gapMm) / nCol;

    for (let maxSpan = 2; maxSpan <= 4; maxSpan++) {
      for (let attempt = 0; attempt < 1000; attempt++) {
        const attemptSeed = (seed ^ (nCol * 997 + maxSpan * 31 + attempt)) >>> 0;
        const rng = mulberry32(attemptSeed);
        const shuffled = shuffleArray(photos, rng);

        const rects = tryLayoutSinglePage(shuffled, nCol, maxSpan, innerW, innerH, gapMm, rng);
        if (rects === null) continue;

        stretchNonLastImages(rects, gapMm);

        const score = emptyAreaScore(rects, nCol, colW, gapMm, innerH);
        candidates.push({ rects, score, nCol, maxSpan, attempt });
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score);

  console.log(
    'Bottom uniformity scores (sorted, lower=better):',
    candidates.map((c) => ({ score: +c.score.toFixed(2), nCol: c.nCol, maxSpan: c.maxSpan, attempt: c.attempt })),
  );

  if (candidates.length === 0) {
    return [[]];
  }

  return [candidates[0]!.rects];
}

import type { A3LayoutOptions, PhotoInput, RectMm } from '../../a3Layout';
import { getInnerSize } from '../../a3Layout';

function rowHeight(row: PhotoInput[], innerW: number, gapMm: number): number {
  if (row.length === 0) return 0;
  const sumA = row.reduce((s, p) => s + p.aspect, 0);
  const gaps = gapMm * Math.max(0, row.length - 1);
  return (innerW - gaps) / sumA;
}

function layoutRow(
  row: PhotoInput[],
  innerW: number,
  gapMm: number,
  y0: number,
  scale = 1,
): RectMm[] {
  const rawH = rowHeight(row, innerW, gapMm);
  const h = rawH * scale;
  const sumA = row.reduce((s, p) => s + p.aspect, 0);
  const gaps = gapMm * Math.max(0, row.length - 1);
  const rowW = h * sumA + gaps;
  let x = (innerW - rowW) / 2;
  const out: RectMm[] = [];
  for (const p of row) {
    const w = h * p.aspect;
    out.push({
      key: p.key,
      displayUrl: p.displayUrl,
      printUrl: p.printUrl,
      x,
      y: y0,
      w,
      h,
    });
    x += w + gapMm;
  }
  return out;
}

/** Google+ style: add to row until height ≤ target; same order; no crop (object-fit in UI). */
export function layoutPhotosOnPages(photos: PhotoInput[], opts: A3LayoutOptions): RectMm[][] {
  if (photos.length === 0) return [];
  const { innerW, innerH } = getInnerSize(opts);
  const gapMm = opts.gapMm;
  const threshold = opts.minRowHeightMm * 2.25;

  const rows: PhotoInput[][] = [];
  let i = 0;
  while (i < photos.length) {
    const row: PhotoInput[] = [photos[i]!];
    i++;
    if (rowHeight(row, innerW, gapMm) <= threshold) {
      rows.push(row);
      continue;
    }
    while (i < photos.length) {
      row.push(photos[i]!);
      i++;
      if (rowHeight(row, innerW, gapMm) <= threshold) break;
    }
    rows.push(row);
  }

  const pages: RectMm[][] = [];
  let page: RectMm[] = [];
  let y = 0;

  for (const row of rows) {
    const rawH = rowHeight(row, innerW, gapMm);
    const scale = rawH > innerH + 1e-6 ? innerH / rawH : 1;
    const h = rawH * scale;
    if (y > 0 && y + h + gapMm > innerH + 1e-6) {
      pages.push(page);
      page = [];
      y = 0;
    }
    page.push(...layoutRow(row, innerW, gapMm, y, scale));
    y += h + gapMm;
  }

  if (page.length) pages.push(page);
  return pages;
}

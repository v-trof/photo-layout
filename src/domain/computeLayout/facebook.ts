import type { A3LayoutOptions, PhotoInput, RectMm } from '../../a3Layout';
import { getInnerSize } from '../../a3Layout';

/**
 * Facebook-style 2-column strip: favourites = one “big” cell per column; others pair into
 * two-across “small” blocks (vjeux). Order is preserved in stream.
 */
export function layoutPhotosOnPages(photos: PhotoInput[], opts: A3LayoutOptions): RectMm[][] {
  if (photos.length === 0) return [];
  const { innerW, innerH } = getInnerSize(opts);
  const gapMm = opts.gapMm;
  const colW = (innerW - gapMm) / 2;
  const colX: [number, number] = [0, colW + gapMm];

  const pages: RectMm[][] = [];
  let rects: RectMm[] = [];
  let hCol: [number, number] = [0, 0];
  let stash: PhotoInput[] = [];

  const flushPage = () => {
    if (rects.length) pages.push(rects);
    rects = [];
    hCol = [0, 0];
  };

  const pickCol = (): 0 | 1 => (hCol[0]! <= hCol[1]! ? 0 : 1);

  const flushStash = () => {
    if (stash.length === 0) return;
    const col = pickCol();
    const lx = colX[col];

    if (stash.length === 1) {
      const p = stash[0]!;
      const w = colW;
      let rawH = w / p.aspect;
      let y = hCol[col]!;
      if (y + rawH > innerH + 1e-6 && rects.length > 0) flushPage();
      y = hCol[col]!;
      let h = rawH;
      if (y + h > innerH + 1e-6) h = Math.max(1, innerH - y);
      rects.push({ key: p.key, displayUrl: p.displayUrl, printUrl: p.printUrl, x: lx, y, w, h });
      hCol[col] = y + h + gapMm;
      stash = [];
      return;
    }

    const p0 = stash[0]!;
    const p1 = stash[1]!;
    const wEach = (colW - gapMm) / 2;
    const h0 = wEach / p0.aspect;
    const h1 = wEach / p1.aspect;
    const hRow = Math.max(h0, h1);
    let y = hCol[col]!;
    if (y + hRow > innerH + 1e-6 && rects.length > 0) flushPage();
    y = hCol[col]!;
    let hh = hRow;
    if (y + hh > innerH + 1e-6) hh = Math.max(1, innerH - y);
    const s = hh / hRow;
    const h0s = h0 * s;
    const h1s = h1 * s;
    rects.push({
      key: p0.key,
      displayUrl: p0.displayUrl,
      printUrl: p0.printUrl,
      x: lx,
      y: y + hh - h0s,
      w: wEach,
      h: h0s,
    });
    rects.push({
      key: p1.key,
      displayUrl: p1.displayUrl,
      printUrl: p1.printUrl,
      x: lx + wEach + gapMm,
      y: y + hh - h1s,
      w: wEach,
      h: h1s,
    });
    hCol[col] = y + hh + gapMm;
    stash = [];
  };

  for (const p of photos) {
    if (p.favourite) {
      flushStash();
      const col = pickCol();
      const w = colW;
      const rawH = w / p.aspect;
      let y = hCol[col]!;
      if (y + rawH > innerH + 1e-6 && rects.length > 0) flushPage();
      y = hCol[col]!;
      let h = rawH;
      if (y + h > innerH + 1e-6) h = Math.max(1, innerH - y);
      rects.push({
        key: p.key,
        displayUrl: p.displayUrl,
        printUrl: p.printUrl,
        x: colX[col],
        y,
        w,
        h,
      });
      hCol[col] = y + h + gapMm;
    } else {
      stash.push(p);
      if (stash.length >= 2) flushStash();
    }
  }
  flushStash();

  if (rects.length) pages.push(rects);
  return pages;
}

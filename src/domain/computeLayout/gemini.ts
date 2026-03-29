/** A3 sheet in mm (ISO 216): short × long. Landscape = long × short. */
export const A3_MM = { w: 297, h: 420 };

export type PhotoInput = {
    key: string;
    displayUrl: string;
    printUrl: string;
    aspect: number;
    favourite?: boolean;
};

export type RectMm = {
    key: string;
    displayUrl: string;
    printUrl: string;
    x: number;
    y: number;
    w: number;
    h: number;
};

export type A3LayoutOptions = {
    marginMm: number;
    gapMm: number;
    minRowHeightMm: number;
};

export function getInnerSize(opts: A3LayoutOptions): { innerW: number; innerH: number } {
    const pageW = A3_MM.h;
    const pageH = A3_MM.w;
    const m = opts.marginMm;
    return { innerW: pageW - 2 * m, innerH: pageH - 2 * m };
}

export function getA3SheetSizeMm(): { wMm: number; hMm: number } {
    return { wMm: A3_MM.h, hMm: A3_MM.w };
}

function weight(p: PhotoInput): number {
    return p.favourite ? 2 : 1;
}

type RowPlan = {
    height: number;
    cells: { key: string; displayUrl: string; printUrl: string; x: number; y: number; w: number; h: number }[];
};

function planStandardRow(
    row: PhotoInput[],
    innerW: number,
    maxRowH: number,
    gapMm: number,
    minRowH: number,
): RowPlan | null {
    const n = row.length;
    if (n === 0) return null;
    const gaps = gapMm * Math.max(0, n - 1);
    const sumWA = row.reduce((s, p) => s + weight(p) * p.aspect, 0);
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

function planCompositeRow(
    row: PhotoInput[],
    innerW: number,
    maxRowH: number,
    gapMm: number,
    minRowH: number
): RowPlan | null {
    const favs = row.filter(p => p.favourite);
    const norms = row.filter(p => !p.favourite);

    const norms1: PhotoInput[] = [];
    const norms2: PhotoInput[] = [];
    let s1 = 0, s2 = 0;

    for (const p of norms) {
        if (s1 <= s2) { norms1.push(p); s1 += p.aspect; }
        else { norms2.push(p); s2 += p.aspect; }
    }

    if (norms1.length === 0 || norms2.length === 0) return null;

    const sFav = favs.reduce((s, p) => s + p.aspect, 0);
    const k = 1 / s1 + 1 / s2;
    const gaps1 = gapMm * Math.max(0, norms1.length - 1);
    const gaps2 = gapMm * Math.max(0, norms2.length - 1);
    const c = gapMm - gaps1 / s1 - gaps2 / s2;

    let H = ((innerW - gapMm * favs.length) * k + c) / (1 + sFav * k);

    if (H > maxRowH) {
        H = maxRowH;
    }

    const wNorm = (H - c) / k;
    if (wNorm <= 0) return null;

    const h1 = (wNorm - gaps1) / s1;
    const h2 = (wNorm - gaps2) / s2;

    if (h1 + 1e-9 < minRowH || h2 + 1e-9 < minRowH) return null;

    const wFavs = H * sFav + gapMm * Math.max(0, favs.length - 1);
    const totalW = wFavs + wNorm + gapMm;

    if (totalW > innerW + 1e-4) return null;

    let startX = (innerW - totalW) / 2;
    const cells: RowPlan["cells"] = [];

    const firstFavIdx = row.findIndex(p => p.favourite);
    const firstNormIdx = row.findIndex(p => !p.favourite);
    const favOnLeft = firstFavIdx < firstNormIdx;

    let favX = favOnLeft ? startX : startX + wNorm + gapMm;
    for (const p of favs) {
        const w = H * p.aspect;
        cells.push({ key: p.key, displayUrl: p.displayUrl, printUrl: p.printUrl, x: favX, y: 0, w, h: H });
        favX += w + gapMm;
    }

    let normX = favOnLeft ? startX + wFavs + gapMm : startX;

    let currX = normX;
    for (const p of norms1) {
        const w = h1 * p.aspect;
        cells.push({ key: p.key, displayUrl: p.displayUrl, printUrl: p.printUrl, x: currX, y: 0, w, h: h1 });
        currX += w + gapMm;
    }

    currX = normX;
    for (const p of norms2) {
        const w = h2 * p.aspect;
        cells.push({ key: p.key, displayUrl: p.displayUrl, printUrl: p.printUrl, x: currX, y: h1 + gapMm, w, h: h2 });
        currX += w + gapMm;
    }

    return { height: H, cells };
}

function planRow(
    row: PhotoInput[],
    innerW: number,
    maxRowH: number,
    gapMm: number,
    minRowH: number,
): RowPlan | null {
    const favs = row.filter(p => p.favourite);
    const norms = row.filter(p => !p.favourite);

    if (favs.length > 0 && norms.length >= 2) {
        const composite = planCompositeRow(row, innerW, maxRowH, gapMm, minRowH);
        if (composite) return composite;
    }

    return planStandardRow(row, innerW, maxRowH, gapMm, minRowH);
}

type DpCell = { cost: number; prev: number; height: number };

function runDp(
    photos: PhotoInput[],
    innerW: number,
    gapMm: number,
    minRowH: number,
    targetRowH: number
): DpCell[] | null {
    const count = photos.length;
    const dp: DpCell[] = Array.from({ length: count + 1 }, () => ({ cost: Infinity, prev: -1, height: 0 }));
    dp[0] = { cost: 0, prev: -1, height: 0 };

    for (let i = 1; i <= count; i++) {
        for (let j = 0; j < i; j++) {
            if (dp[j]!.cost === Infinity) continue;

            const segment = photos.slice(j, i);
            // Pass Infinity to maxRowH to prevent artificial truncation before global scaling
            const plan = planRow(segment, innerW, Infinity, gapMm, minRowH);
            if (!plan) continue;

            const rowCost = Math.pow(plan.height - targetRowH, 2);
            const totalCost = dp[j]!.cost + rowCost;

            if (totalCost < dp[i]!.cost) {
                dp[i] = { cost: totalCost, prev: j, height: dp[j]!.height + plan.height + gapMm };
            }
        }
    }

    if (dp[count]!.cost === Infinity) return null;
    return dp;
}

function dpPackSinglePage(
    photos: PhotoInput[],
    innerW: number,
    innerH: number,
    gapMm: number,
    minRowH: number
): DpCell[] | null {
    const count = photos.length;
    if (count === 0) return null;

    // Derive the theoretically perfect row height to match the page's aspect ratio
    const sumWA = photos.reduce((s, p) => s + weight(p) * p.aspect, 0);
    const optimalR = Math.sqrt((innerH / innerW) * sumWA);
    const targetR = Math.max(1, Math.round(optimalR));
    const targetRowH = innerH / targetR;

    let dp = runDp(photos, innerW, gapMm, minRowH, targetRowH);

    // If minRowH structurally blocks a single-page layout, relax it to 0. 
    // Global scale will determine the final physical metrics.
    if (!dp) {
        dp = runDp(photos, innerW, gapMm, 0, targetRowH);
    }

    return dp;
}

function scalePageToFit(rects: RectMm[], innerW: number, innerH: number): RectMm[] {
    if (rects.length === 0) return rects;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const r of rects) {
        minX = Math.min(minX, r.x);
        minY = Math.min(minY, r.y);
        maxX = Math.max(maxX, r.x + r.w);
        maxY = Math.max(maxY, r.y + r.h);
    }

    const bw = maxX - minX;
    const bh = maxY - minY;
    if (bw <= 0 || bh <= 0) return rects;

    const s = Math.min(innerW / bw, innerH / bh);
    const ox = (innerW - bw * s) / 2 - minX * s;
    const oy = (innerH - bh * s) / 2 - minY * s;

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

export function layoutPhotosOnPagesGemini(photos: PhotoInput[], opts: A3LayoutOptions): RectMm[][] {
    if (photos.length === 0) return [];
    const { innerW, innerH } = getInnerSize(opts);
    const { gapMm, minRowHeightMm } = opts;

    const dp = dpPackSinglePage(photos, innerW, innerH, gapMm, minRowHeightMm);

    if (!dp) return [];

    const segments: [number, number][] = [];
    let i = photos.length;
    while (i > 0) {
        const j = dp[i]!.prev;
        segments.unshift([j, i]);
        i = j;
    }

    const out: RectMm[] = [];
    let yPage = 0;
    for (const [j, iEnd] of segments) {
        const plan = planRow(photos.slice(j, iEnd), innerW, Infinity, gapMm, 0);
        if (!plan) continue;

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

    return [scalePageToFit(out, innerW, innerH)];
}
import { PDFDocument, clip, endPath, popGraphicsState, pushGraphicsState, rectangle } from 'pdf-lib';
import type { PDFImage, PDFPage } from 'pdf-lib';
import type { A3LayoutOptions, RectMm } from './a3Layout';
import { A3_MM } from './a3Layout';

const MM_TO_PT = 72 / 25.4;

function mmToPt(mm: number): number {
  return mm * MM_TO_PT;
}

async function bytesToPngForPdf(data: Uint8Array): Promise<Uint8Array> {
  const blob = new Blob([new Uint8Array(data)]);
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2d context');
  ctx.drawImage(bmp, 0, 0);
  const out = await new Promise<ArrayBuffer>((resolve, reject) => {
    c.toBlob((b) => {
      if (!b) {
        reject(new Error('toBlob failed'));
        return;
      }
      void b.arrayBuffer().then(resolve);
    }, 'image/png');
  });
  return new Uint8Array(out);
}

async function embedRemoteImage(pdf: PDFDocument, url: string) {
  const res = await fetch(url);
  const bytes = new Uint8Array(await res.arrayBuffer());
  try {
    return await pdf.embedJpg(bytes);
  } catch {
    try {
      return await pdf.embedPng(bytes);
    } catch {
      const png = await bytesToPngForPdf(bytes);
      return pdf.embedPng(png);
    }
  }
}

function drawImageObjectFit(
  page: PDFPage,
  img: PDFImage,
  xPt: number,
  yBottomPt: number,
  wPt: number,
  hPt: number,
  fit: 'cover' | 'contain',
  posX: number,
  posY: number,
) {
  const iw = img.width;
  const ih = img.height;
  const px = (posX ?? 50) / 100;
  const py = (posY ?? 50) / 100;

  const scale =
    fit === 'cover'
      ? Math.max(wPt / Math.max(1, iw), hPt / Math.max(1, ih))
      : Math.min(wPt / Math.max(1, iw), hPt / Math.max(1, ih));
  const sw = iw * scale;
  const sh = ih * scale;
  const offX = px * (wPt - sw);
  const imageBottomY = yBottomPt + py * (hPt - sh);

  page.pushOperators(
    pushGraphicsState(),
    rectangle(xPt, yBottomPt, wPt, hPt),
    clip(),
    endPath(),
  );
  page.drawImage(img, {
    x: xPt + offX,
    y: imageBottomY,
    width: sw,
    height: sh,
  });
  page.pushOperators(popGraphicsState());
}

export async function buildA3Pdf(
  pages: RectMm[][],
  opts: A3LayoutOptions,
  fileName: string,
): Promise<void> {
  const pageWmm = A3_MM.h;
  const pageHmm = A3_MM.w;
  const pageWpt = mmToPt(pageWmm);
  const pageHpt = mmToPt(pageHmm);
  const marginPt = mmToPt(opts.marginMm);

  const pdf = await PDFDocument.create();
  const cache = new Map<string, Awaited<ReturnType<typeof embedRemoteImage>>>();

  for (const rects of pages) {
    const page = pdf.addPage([pageWpt, pageHpt]);
    for (const r of rects) {
      let img = cache.get(r.printUrl);
      if (!img) {
        img = await embedRemoteImage(pdf, r.printUrl);
        cache.set(r.printUrl, img);
      }
      const xPt = marginPt + mmToPt(r.x);
      const yTopPt = pageHpt - marginPt - mmToPt(r.y);
      const hPt = mmToPt(r.h);
      const wPt = mmToPt(r.w);
      const yBottomPt = yTopPt - hPt;
      const fit = r.objectFit === 'contain' ? 'contain' : 'cover';
      drawImageObjectFit(
        page,
        img,
        xPt,
        yBottomPt,
        wPt,
        hPt,
        fit,
        r.objectPositionX ?? 50,
        r.objectPositionY ?? 50,
      );
    }
  }

  const out = await pdf.save();
  const blob = new Blob([new Uint8Array(out)], { type: 'application/pdf' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  a.click();
  URL.revokeObjectURL(a.href);
}

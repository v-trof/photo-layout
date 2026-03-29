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
  objectFit?: 'cover' | 'contain';
  /** 0–100, CSS object-position X; default 50 (center). */
  objectPositionX?: number;
  /** 0–100, CSS object-position Y; default 50 (center). */
  objectPositionY?: number;
};

export type A3LayoutOptions = {
  marginMm: number;
  gapMm: number;
  minRowHeightMm: number;
};

/** Long edge horizontal: 420 × 297 mm. */
export function getInnerSize(opts: A3LayoutOptions): { innerW: number; innerH: number } {
  const pageW = A3_MM.h;
  const pageH = A3_MM.w;
  const m = opts.marginMm;
  return { innerW: pageW - 2 * m, innerH: pageH - 2 * m };
}

export function getA3SheetSizeMm(): { wMm: number; hMm: number } {
  return { wMm: A3_MM.h, hMm: A3_MM.w };
}

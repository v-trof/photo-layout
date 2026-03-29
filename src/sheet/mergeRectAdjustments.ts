import type { RectMm } from '../a3Layout';
import type { RectAdjustment } from '../domain/types';

export function mergeRectAdjustments(
  pages: RectMm[][],
  adj: Record<string, RectAdjustment> | undefined,
): RectMm[][] {
  if (!adj || !Object.keys(adj).length) return pages;
  return pages.map((page) =>
    page.map((r) => {
      const p = adj[r.key];
      if (!p) return r;
      return { ...r, ...p };
    }),
  );
}

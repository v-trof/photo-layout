export type LayoutAlgorithmId =
  | 'initial'
  | 'favFirst'
  | 'gemini'
  | 'lightbox'
  | 'lightboxSqrt2'
  | 'googlePlus'
  | 'facebook'
  | 'bruteSearch';

export const LAYOUT_ALGORITHMS: { id: LayoutAlgorithmId; label: string }[] = [
  { id: 'initial', label: 'Initial (justified)' },
  { id: 'favFirst', label: 'Fav first' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'lightbox', label: 'Lightbox (columns)' },
  { id: 'lightboxSqrt2', label: 'Lightbox √2 collage' },
  { id: 'googlePlus', label: 'Google+ (justified rows)' },
  { id: 'facebook', label: 'Facebook (2-col blocks)' },
  { id: 'bruteSearch', label: 'Brute search (best fit)' },
];

export type ComputeLayoutOptions = {
  algorithm: LayoutAlgorithmId;
  /** Drives random placement where applicable (e.g. fav first, Lightbox span). */
  seed: number;
  /**
   * When true, sheet pages use HQ proxy URLs (~1 MB JPEG) for on-screen preview.
   * When false, uses normal proxy. Sidebar / hover preview are unchanged. Print/PDF always use originals.
   */
  pagesUseFullImages?: boolean;
};

/** Algorithms where “Generate” should roll a new {@link ComputeLayoutOptions.seed}. */
export function layoutUsesRandomSeed(id: LayoutAlgorithmId): boolean {
  return id === 'favFirst' || id === 'lightbox' || id === 'bruteSearch';
}

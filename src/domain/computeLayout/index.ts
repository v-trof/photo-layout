import type { AlbumPhoto } from '../types';
import { type A3LayoutOptions, type PhotoInput, type RectMm } from '../../a3Layout';
import { layoutPhotosOnPages as layoutPhotosOnPagesInitial } from './initial';
import { layoutPhotosOnPages as layoutPhotosOnPagesFavFirst } from './favFirst';
import {
  layoutPhotosOnPages as layoutPhotosOnPagesLightbox,
  layoutPhotosOnPagesLightboxSqrt2,
} from './lightbox';
import { layoutPhotosOnPages as layoutPhotosOnPagesGooglePlus } from './googlePlus';
import { layoutPhotosOnPages as layoutPhotosOnPagesFacebook } from './facebook';
import { layoutPhotosOnPages as layoutPhotosOnPagesBruteSearch } from './bruteSearch';
import { layoutPhotosOnPagesGemini } from './gemini';
import {
  type ComputeLayoutOptions,
  type LayoutAlgorithmId,
  LAYOUT_ALGORITHMS,
  layoutUsesRandomSeed,
} from './types';

export type { ComputeLayoutOptions, LayoutAlgorithmId };
export { LAYOUT_ALGORITHMS, layoutUsesRandomSeed };
export { layoutPhotosOnPagesInitial };

const defaultComputeOpts: ComputeLayoutOptions = {
  algorithm: 'bruteSearch',
  seed: 0,
};

/** Pure: album photos + layout options → pages of rects (display vs print URLs). */
export function computeAlbumLayoutPages(
  photos: AlbumPhoto[],
  opts: A3LayoutOptions,
  computeOpts?: Partial<ComputeLayoutOptions>,
): RectMm[][] {
  if (photos.length === 0) return [];
  const pagesFull = Boolean(computeOpts?.pagesUseFullImages);
  const inputs: PhotoInput[] = photos.map((p) => ({
    key: p.key,
    displayUrl: pagesFull ? p.hqUrl : p.normalUrl,
    printUrl: p.originalUrl,
    aspect: p.aspect,
    favourite: p.isFavorite,
  }));
  const algorithm = computeOpts?.algorithm ?? defaultComputeOpts.algorithm;
  const seed = computeOpts?.seed ?? defaultComputeOpts.seed;

  switch (algorithm) {
    case 'gemini':
      return layoutPhotosOnPagesGemini(inputs, opts);
    case 'favFirst':
      return layoutPhotosOnPagesFavFirst(inputs, opts, seed);
    case 'lightbox':
      return layoutPhotosOnPagesLightbox(inputs, opts, seed);
    case 'lightboxSqrt2':
      return layoutPhotosOnPagesLightboxSqrt2(inputs, opts);
    case 'googlePlus':
      return layoutPhotosOnPagesGooglePlus(inputs, opts);
    case 'facebook':
      return layoutPhotosOnPagesFacebook(inputs, opts);
    case 'bruteSearch':
      return layoutPhotosOnPagesBruteSearch(inputs, opts, seed);
    default:
      return layoutPhotosOnPagesInitial(inputs, opts);
  }
}

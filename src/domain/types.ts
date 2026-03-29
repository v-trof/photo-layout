/** One image in manifest (with proxy paths relative to album folder). */
export type ManifestPhotoEntry = {
  file: string;
  original: string;
  tiny: string;
  normal: string;
  /** JPEG ~1 MB sheet preview; omit in older manifests (falls back to {@link normal}). */
  hq?: string;
};

export type ManifestAlbum = {
  id: string;
  label: string;
  photos?: ManifestPhotoEntry[];
  /** Legacy manifest: flat filenames only */
  files?: string[];
};

export type GalleryManifest = {
  albums: ManifestAlbum[];
};

/** Loaded album row: dimensions from normal proxy; stable identity by key (= originalUrl). */
export type AlbumPhoto = {
  key: string;
  file: string;
  tinyUrl: string;
  normalUrl: string;
  /** ~1 MB JPEG proxy for high-quality sheet preview; same as {@link normalUrl} if missing. */
  hqUrl: string;
  originalUrl: string;
  aspect: number;
  isFavorite: boolean;
};

/** Per-photo overrides merged onto computed rects (sheet edit / snap). */
export type RectAdjustment = {
  objectPositionX?: number;
  objectPositionY?: number;
  h?: number;
  x?: number;
  y?: number;
  w?: number;
};

export type LayoutHistoryEntry = {
  at: number;
  photos: AlbumPhoto[];
  /** Merged onto {@link computeAlbumLayoutPages} for this generation. */
  rectAdjustments?: Record<string, RectAdjustment>;
};

export type SavedGenerationPick = {
  key: string;
  isFavorite: boolean;
};

export type SavedGenerationRecord = {
  id: string;
  albumId: string;
  savedAt: string;
  picks: SavedGenerationPick[];
  previewTinyUrl?: string;
};

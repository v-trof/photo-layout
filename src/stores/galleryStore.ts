import { makeAutoObservable, runInAction } from 'mobx';
import { buildA3Pdf } from '../buildPrintPdf';
import type { ManifestAlbum, ManifestPhotoEntry, GalleryManifest } from '../domain/types';
import type {
  AlbumPhoto,
  LayoutHistoryEntry,
  RectAdjustment,
  SavedGenerationRecord,
} from '../domain/types';
import { galleryPublicUrl } from '../domain/galleryUrls';
import { computeAlbumLayoutPages, type LayoutAlgorithmId } from '../domain/computeLayout';
import {
  readGalleryFromUrl,
  replaceGalleryInUrl,
  loadFavouriteKeysForAlbum,
  saveFavouriteKeysForAlbum,
  albumHasFavouritesInStorage,
  loadLikedGenerations,
  saveLikedGenerations,
} from '../domain/persistence';
import type { A3LayoutOptions, RectMm } from '../a3Layout';
import { getInnerSize, getA3SheetSizeMm } from '../a3Layout';
import { mergeRectAdjustments } from '../sheet/mergeRectAdjustments';

const MAX_GENERATIONS = 10;

let galleryAppInitialLoadStarted = false;

function findRectLocation(
  pages: RectMm[][],
  key: string,
): { pageIndex: number; rect: RectMm } | null {
  for (let p = 0; p < pages.length; p++) {
    const rect = pages[p]!.find((r) => r.key === key);
    if (rect) return { pageIndex: p, rect };
  }
  return null;
}

function cloneAlbumPhotos(photos: AlbumPhoto[]): AlbumPhoto[] {
  return photos.map((p) => ({ ...p }));
}

function manifestPhotoEntries(album: ManifestAlbum): ManifestPhotoEntry[] {
  if (album.photos?.length) return album.photos;
  if (album.files?.length) {
    return album.files.map((f) => ({
      file: f,
      original: f,
      tiny: f,
      normal: f,
      hq: f,
    }));
  }
  return [];
}

function loadAspectFromUrl(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve(img.naturalWidth / Math.max(1, img.naturalHeight));
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

function applyPicksToCatalog(catalog: AlbumPhoto[], picks: SavedGenerationRecord['picks']): AlbumPhoto[] {
  const m = new Map(picks.map((p) => [p.key, p.isFavorite]));
  return catalog.map((p) => ({
    ...p,
    isFavorite: m.has(p.key) ? Boolean(m.get(p.key)) : p.isFavorite,
  }));
}

export type GalleryLoadState = 'idle' | 'loading' | 'ready' | 'error';

export class GalleryStore {
  loadState: GalleryLoadState = 'idle';
  manifestLoadError: string | null = null;
  albumLoadError: string | null = null;

  manifest: GalleryManifest | null = null;
  selectedAlbumId = '';

  /** Measured catalog for the current album (paths + aspects). */
  albumCatalog: AlbumPhoto[] = [];

  layoutHistory: LayoutHistoryEntry[] = [];
  viewedLayoutIndex = 0;

  likedGenerations: SavedGenerationRecord[] = [];
  pendingSavedApply: SavedGenerationRecord | null = null;

  marginMm = 8;
  gapMm = 2;
  minRowMm = 22;
  pdfBusy = false;

  layoutAlgorithm: LayoutAlgorithmId = 'bruteSearch';
  /** New seed on “Generate”; affects stochastic layouts (e.g. fav first, lightbox, brute search). */
  layoutSeed = (Math.random() * 0xffffffff) >>> 0;

  /** Sheet canvas only: false = normal proxy, true = HQ ~1 MB JPEG proxies. */
  pagesUseFullImages = false;

  /** Sheet: first click selects; second click on another image swaps geometry (same page only). */
  selectedSheetImageKey: string | null = null;

  setMarginMm(v: number) {
    this.marginMm = v;
    this.selectedSheetImageKey = null;
  }

  setGapMm(v: number) {
    this.gapMm = v;
    this.selectedSheetImageKey = null;
  }

  setMinRowMm(v: number) {
    this.minRowMm = v;
    this.selectedSheetImageKey = null;
  }

  setLayoutAlgorithm(id: LayoutAlgorithmId) {
    this.layoutAlgorithm = id;
    this.selectedSheetImageKey = null;
  }

  /** New random layout for stochastic algorithms (e.g. fav first). */
  regenerateLayout() {
    this.layoutSeed = (Math.random() * 0xffffffff) >>> 0;
    this.selectedSheetImageKey = null;
  }

  setPagesUseFullImages(v: boolean) {
    this.pagesUseFullImages = v;
    this.selectedSheetImageKey = null;
  }

  constructor() {
    makeAutoObservable(this);
  }

  get activeAlbumPhotos(): AlbumPhoto[] {
    return this.layoutHistory[this.viewedLayoutIndex]?.photos ?? [];
  }

  get layoutOpts(): A3LayoutOptions {
    return {
      marginMm: this.marginMm,
      gapMm: this.gapMm,
      minRowHeightMm: this.minRowMm,
    };
  }

  /** Algorithm output only (no per-generation rect edits). */
  get computedLayoutPages(): RectMm[][] {
    return computeAlbumLayoutPages(this.activeAlbumPhotos, this.layoutOpts, {
      algorithm: this.layoutAlgorithm,
      seed: this.layoutSeed,
      pagesUseFullImages: this.pagesUseFullImages,
    });
  }

  get layoutPages(): RectMm[][] {
    const adj = this.layoutHistory[this.viewedLayoutIndex]?.rectAdjustments;
    return mergeRectAdjustments(this.computedLayoutPages, adj);
  }

  commitRectAdjustment(key: string, patch: RectAdjustment): void {
    const i = this.viewedLayoutIndex;
    const entry = this.layoutHistory[i];
    if (!entry) return;
    runInAction(() => {
      const prev = entry.rectAdjustments?.[key] ?? {};
      const nextAdj = {
        ...entry.rectAdjustments,
        [key]: { ...prev, ...patch },
      };
      const nextEntry: LayoutHistoryEntry = { ...entry, rectAdjustments: nextAdj };
      this.layoutHistory = this.layoutHistory.map((e, j) => (j === i ? nextEntry : e));
    });
  }

  clearSheetSelection(): void {
    this.selectedSheetImageKey = null;
  }

  /**
   * Tap without drag: select this image, or swap with the already-selected one (same sheet page).
   * Object-position / pan settings stay on each photo; only x,y,w,h swap.
   */
  tapSheetImage(key: string): void {
    if (this.selectedSheetImageKey === null) {
      this.selectedSheetImageKey = key;
      return;
    }
    if (this.selectedSheetImageKey === key) {
      this.selectedSheetImageKey = null;
      return;
    }
    this.swapLayoutImageGeometry(this.selectedSheetImageKey, key);
    this.selectedSheetImageKey = null;
  }

  swapLayoutImageGeometry(keyA: string, keyB: string): void {
    if (keyA === keyB) return;
    const i = this.viewedLayoutIndex;
    const entry = this.layoutHistory[i];
    if (!entry) return;

    const pages = this.layoutPages;
    const locA = findRectLocation(pages, keyA);
    const locB = findRectLocation(pages, keyB);
    if (!locA || !locB || locA.pageIndex !== locB.pageIndex) {
      this.selectedSheetImageKey = null;
      return;
    }

    const ra = locA.rect;
    const rb = locB.rect;

    runInAction(() => {
      const prevA = entry.rectAdjustments?.[keyA] ?? {};
      const prevB = entry.rectAdjustments?.[keyB] ?? {};
      const nextAdj = {
        ...entry.rectAdjustments,
        [keyA]: { ...prevA, x: rb.x, y: rb.y, w: rb.w, h: rb.h },
        [keyB]: { ...prevB, x: ra.x, y: ra.y, w: ra.w, h: ra.h },
      };
      const nextEntry: LayoutHistoryEntry = { ...entry, rectAdjustments: nextAdj };
      this.layoutHistory = this.layoutHistory.map((e, j) => (j === i ? nextEntry : e));
    });
  }

  get innerSize() {
    return getInnerSize(this.layoutOpts);
  }

  get sheetSizeMm() {
    return getA3SheetSizeMm();
  }

  get albumManifest(): ManifestAlbum | undefined {
    return this.manifest?.albums.find((a) => a.id === this.selectedAlbumId);
  }

  albumLabel(id: string): string {
    return this.manifest?.albums.find((a) => a.id === id)?.label ?? id;
  }

  likedSortedForSidebar(): SavedGenerationRecord[] {
    const id = this.selectedAlbumId;
    return [...this.likedGenerations].sort((a, b) => {
      const ac = a.albumId === id ? 0 : 1;
      const bc = b.albumId === id ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime();
    });
  }

  /** Single entry point: manifest + URL + localStorage liked list + first album load. */
  async initialLoad(): Promise<void> {
    if (galleryAppInitialLoadStarted) return;
    galleryAppInitialLoadStarted = true;
    this.loadState = 'loading';
    this.manifestLoadError = null;
    this.albumLoadError = null;
    try {
      const res = await fetch('/galleries/manifest.json');
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const data = (await res.json()) as GalleryManifest;
      runInAction(() => {
        this.manifest = data;
        this.likedGenerations = loadLikedGenerations();
      });
      if (!data.albums.length) {
        runInAction(() => {
          this.loadState = 'ready';
        });
        return;
      }
      const param = readGalleryFromUrl();
      const match = data.albums.find((a) => a.id === param);
      const nextId = match?.id ?? data.albums[0]!.id;
      if (readGalleryFromUrl() !== nextId) {
        replaceGalleryInUrl(nextId);
      }
      runInAction(() => {
        this.selectedAlbumId = nextId;
      });
      await this.loadAlbum(this.selectedAlbumId);
      runInAction(() => {
        this.loadState = 'ready';
      });
    } catch (e: unknown) {
      galleryAppInitialLoadStarted = false;
      runInAction(() => {
        this.loadState = 'error';
        this.manifestLoadError = e instanceof Error ? e.message : 'Load failed';
      });
    }
  }

  syncAlbumFromUrl(): void {
    const m = this.manifest;
    if (!m?.albums.length) return;
    const param = readGalleryFromUrl();
    const match = m.albums.find((a) => a.id === param);
    if (match) {
      if (match.id !== this.selectedAlbumId) {
        void this.selectAlbum(match.id);
      }
      return;
    }
    const fallback = m.albums[0]!.id;
    replaceGalleryInUrl(fallback);
    void this.selectAlbum(fallback);
  }

  async selectAlbum(albumId: string): Promise<void> {
    if (albumId === this.selectedAlbumId) return;
    this.selectedAlbumId = albumId;
    replaceGalleryInUrl(albumId);
    this.loadState = 'loading';
    this.albumLoadError = null;
    try {
      await this.loadAlbum(albumId);
      runInAction(() => {
        this.loadState = 'ready';
      });
    } catch (e: unknown) {
      runInAction(() => {
        this.loadState = 'error';
        this.albumLoadError = e instanceof Error ? e.message : 'Album load failed';
      });
    }
  }

  private pushHistoryAfterEdit(photos: AlbumPhoto[]): void {
    const base = this.layoutHistory.slice(0, this.viewedLayoutIndex + 1);
    const prev = this.layoutHistory[this.viewedLayoutIndex];
    const rectAdjustments = prev?.rectAdjustments
      ? Object.fromEntries(
          Object.entries(prev.rectAdjustments).map(([k, v]) => [k, { ...v }]),
        )
      : undefined;
    const entry: LayoutHistoryEntry = {
      photos: cloneAlbumPhotos(photos),
      at: Date.now(),
      rectAdjustments,
    };
    let next = [...base, entry];
    if (next.length > MAX_GENERATIONS) {
      next = next.slice(-MAX_GENERATIONS);
    }
    this.layoutHistory = next;
    this.viewedLayoutIndex = next.length - 1;
    this.selectedSheetImageKey = null;
  }

  private seedHistorySingle(photos: AlbumPhoto[]): void {
    this.layoutHistory = [{ photos: cloneAlbumPhotos(photos), at: Date.now() }];
    this.viewedLayoutIndex = 0;
    this.selectedSheetImageKey = null;
  }

  /**
   * If localStorage has no favourites entry for this album yet, persist [] and record a second
   * history generation (same picks) so the stack reflects an explicit “generation” step.
   */
  private maybeTriggerGenerationWhenLsEmpty(albumId: string): void {
    const hadKey = albumHasFavouritesInStorage(albumId);
    if (!hadKey) {
      saveFavouriteKeysForAlbum(albumId, []);
    }
    if (!hadKey && this.activeAlbumPhotos.length) {
      this.pushHistoryAfterEdit(cloneAlbumPhotos(this.activeAlbumPhotos));
    }
  }

  async loadAlbum(albumId: string): Promise<void> {
    const album = this.manifest?.albums.find((a) => a.id === albumId);
    if (!album) {
      runInAction(() => {
        this.albumCatalog = [];
        this.layoutHistory = [];
        this.viewedLayoutIndex = 0;
        this.selectedSheetImageKey = null;
      });
      return;
    }

    const pending = this.pendingSavedApply;
    if (pending && pending.albumId === albumId) {
      runInAction(() => {
        this.pendingSavedApply = null;
      });
      const entries = manifestPhotoEntries(album);
      const catalog: AlbumPhoto[] = [];
      for (const e of entries) {
        const originalUrl = galleryPublicUrl(albumId, e.original);
        const tinyUrl = galleryPublicUrl(albumId, e.tiny);
        const normalUrl = galleryPublicUrl(albumId, e.normal);
        const hqUrl = galleryPublicUrl(albumId, e.hq ?? e.normal);
        const aspect = await loadAspectFromUrl(normalUrl);
        catalog.push({
          key: originalUrl,
          file: e.file,
          tinyUrl,
          normalUrl,
          hqUrl,
          originalUrl,
          aspect,
          isFavorite: false,
        });
      }
      const merged = applyPicksToCatalog(catalog, pending.picks);
      runInAction(() => {
        this.albumCatalog = catalog;
        this.seedHistorySingle(merged);
        saveFavouriteKeysForAlbum(
          albumId,
          merged.filter((p) => p.isFavorite).map((p) => p.key),
        );
        this.albumLoadError = null;
      });
      return;
    }

    const entries = manifestPhotoEntries(album);
    const favKeys = loadFavouriteKeysForAlbum(albumId);
    const catalog: AlbumPhoto[] = [];

    for (const e of entries) {
      const originalUrl = galleryPublicUrl(albumId, e.original);
      const tinyUrl = galleryPublicUrl(albumId, e.tiny);
      const normalUrl = galleryPublicUrl(albumId, e.normal);
      const hqUrl = galleryPublicUrl(albumId, e.hq ?? e.normal);
      const aspect = await loadAspectFromUrl(normalUrl);
      catalog.push({
        key: originalUrl,
        file: e.file,
        tinyUrl,
        normalUrl,
        hqUrl,
        originalUrl,
        aspect,
        isFavorite: favKeys.has(originalUrl),
      });
    }

    runInAction(() => {
      this.albumCatalog = catalog;
      this.seedHistorySingle(catalog);
      this.albumLoadError = null;
    });

    runInAction(() => {
      this.maybeTriggerGenerationWhenLsEmpty(albumId);
    });
  }

  setViewedLayoutIndex(i: number): void {
    if (i < 0 || i >= this.layoutHistory.length) return;
    this.viewedLayoutIndex = i;
    this.selectedSheetImageKey = null;
  }

  historyBack(): void {
    this.viewedLayoutIndex = Math.max(0, this.viewedLayoutIndex - 1);
    this.selectedSheetImageKey = null;
  }

  historyForward(): void {
    this.viewedLayoutIndex = Math.min(
      this.layoutHistory.length - 1,
      this.viewedLayoutIndex + 1,
    );
    this.selectedSheetImageKey = null;
  }

  toggleFavorite(key: string): void {
    const cur = this.activeAlbumPhotos;
    if (!cur.length) return;
    const next = cur.map((p) =>
      p.key === key ? { ...p, isFavorite: !p.isFavorite } : p,
    );
    saveFavouriteKeysForAlbum(
      this.selectedAlbumId,
      next.filter((p) => p.isFavorite).map((p) => p.key),
    );
    this.pushHistoryAfterEdit(next);
  }

  saveHistoryEntryToLiked(historyIndex: number): void {
    const entry = this.layoutHistory[historyIndex];
    if (!entry || !this.selectedAlbumId) return;
    const photos = entry.photos;
    const rec: SavedGenerationRecord = {
      id: crypto.randomUUID(),
      albumId: this.selectedAlbumId,
      savedAt: new Date().toISOString(),
      picks: photos.map((p) => ({ key: p.key, isFavorite: p.isFavorite })),
      previewTinyUrl: photos[0]?.tinyUrl,
    };
    const next = [rec, ...this.likedGenerations];
    this.likedGenerations = next;
    saveLikedGenerations(next);
  }

  removeLikedGeneration(id: string): void {
    const next = this.likedGenerations.filter((x) => x.id !== id);
    this.likedGenerations = next;
    saveLikedGenerations(next);
  }

  applySavedGeneration(rec: SavedGenerationRecord): void {
    if (rec.albumId !== this.selectedAlbumId) {
      this.pendingSavedApply = rec;
      void this.selectAlbum(rec.albumId);
      return;
    }
    const merged = applyPicksToCatalog(this.albumCatalog, rec.picks);
    this.seedHistorySingle(merged);
    saveFavouriteKeysForAlbum(
      rec.albumId,
      merged.filter((p) => p.isFavorite).map((p) => p.key),
    );
  }

  async downloadPdf(): Promise<void> {
    const pages = this.layoutPages;
    if (!pages.length) return;
    this.pdfBusy = true;
    try {
      const safeName = (this.selectedAlbumId || 'a3-layout').replace(/[^\w\-]+/g, '_');
      await buildA3Pdf(pages, this.layoutOpts, safeName);
    } finally {
      runInAction(() => {
        this.pdfBusy = false;
      });
    }
  }

  preparePrintImages(): void {
    const root = document.getElementById('print-root');
    if (!root) return;
    root.querySelectorAll('img[data-print-src]').forEach((el) => {
      const img = el as HTMLImageElement;
      const hi = img.dataset.printSrc;
      if (hi) {
        img.dataset.displaySrc = img.src;
        img.src = hi;
      }
    });
  }

  restorePrintImages(): void {
    const root = document.getElementById('print-root');
    if (!root) return;
    root.querySelectorAll('img[data-display-src]').forEach((el) => {
      const img = el as HTMLImageElement;
      const lo = img.dataset.displaySrc;
      if (lo) {
        img.src = lo;
        delete img.dataset.displaySrc;
      }
    });
  }

  print(): void {
    let el = document.getElementById('a3-print-page-style') as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = 'a3-print-page-style';
      document.head.appendChild(el);
    }
    el.textContent = '@page { size: A3 landscape; margin: 0; }';
    this.preparePrintImages();
    const done = () => {
      this.restorePrintImages();
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
  }
}

export const galleryStore = new GalleryStore();

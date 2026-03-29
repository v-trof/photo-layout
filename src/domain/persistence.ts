import type { SavedGenerationRecord, SavedGenerationPick } from './types';

const GALLERY_PARAM = 'gallery';
export const FAVOURITES_STORAGE_KEY = 'layout-a3-favourites-v1';
export const LIKED_GENERATIONS_KEY = 'layout-a3-liked-generations-v1';

export type FavouritesByAlbum = Record<string, string[]>;

export function readGalleryFromUrl(): string {
  return new URLSearchParams(window.location.search).get(GALLERY_PARAM) ?? '';
}

export function replaceGalleryInUrl(albumId: string) {
  const u = new URL(window.location.href);
  u.searchParams.set(GALLERY_PARAM, albumId);
  window.history.replaceState(null, '', `${u.pathname}${u.search}${u.hash}`);
}

export function loadFavouriteKeysForAlbum(albumId: string): Set<string> {
  try {
    const raw = localStorage.getItem(FAVOURITES_STORAGE_KEY);
    if (!raw) return new Set();
    const data = JSON.parse(raw) as FavouritesByAlbum;
    const list = data[albumId];
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

export function albumHasFavouritesInStorage(albumId: string): boolean {
  try {
    const raw = localStorage.getItem(FAVOURITES_STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw) as FavouritesByAlbum;
    return Object.prototype.hasOwnProperty.call(data, albumId);
  } catch {
    return false;
  }
}

export function saveFavouriteKeysForAlbum(albumId: string, keys: Iterable<string>) {
  try {
    const raw = localStorage.getItem(FAVOURITES_STORAGE_KEY);
    const data = (raw ? (JSON.parse(raw) as FavouritesByAlbum) : {}) as FavouritesByAlbum;
    data[albumId] = [...keys];
    localStorage.setItem(FAVOURITES_STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

function migrateSavedRecord(raw: Record<string, unknown>): SavedGenerationRecord | null {
  const id = raw.id;
  const albumId = raw.albumId;
  const savedAt = raw.savedAt;
  if (typeof id !== 'string' || typeof albumId !== 'string' || typeof savedAt !== 'string') {
    return null;
  }
  let picks: SavedGenerationPick[] | undefined = raw.picks as SavedGenerationPick[] | undefined;
  if (!Array.isArray(picks) && Array.isArray(raw.photos)) {
    picks = (raw.photos as { url?: string; key?: string; favourite?: boolean; isFavorite?: boolean }[]).map(
      (p) => ({
        key: typeof p.key === 'string' ? p.key : (p.url ?? ''),
        isFavorite: Boolean(p.favourite ?? p.isFavorite),
      }),
    );
  }
  if (!Array.isArray(picks)) return null;
  const previewTinyUrl =
    typeof raw.previewTinyUrl === 'string' ? raw.previewTinyUrl : undefined;
  return { id, albumId, savedAt, picks, previewTinyUrl };
}

export function loadLikedGenerations(): SavedGenerationRecord[] {
  try {
    const raw = localStorage.getItem(LIKED_GENERATIONS_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    const out: SavedGenerationRecord[] = [];
    for (const item of data) {
      if (item && typeof item === 'object') {
        const rec = migrateSavedRecord(item as Record<string, unknown>);
        if (rec) out.push(rec);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveLikedGenerations(list: SavedGenerationRecord[]) {
  try {
    localStorage.setItem(LIKED_GENERATIONS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

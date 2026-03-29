import { observer } from 'mobx-react-lite';
import { useEffect, useState } from 'react';
import { InteractiveRectImage } from './components/InteractiveRectImage';
import { PhotoSidebarRow } from './components/PhotoSidebarRow';
import { SheetSnapOverlay, type SnapLine } from './components/SheetSnapOverlay';
import {
  LAYOUT_ALGORITHMS,
  layoutUsesRandomSeed,
  type LayoutAlgorithmId,
} from './domain/computeLayout/types';
import { galleryStore } from './stores/galleryStore';
import './index.css';

function photoCount(album: { photos?: unknown[]; files?: unknown[] }): number {
  return album.photos?.length ?? album.files?.length ?? 0;
}

export const App = observer(function App() {
  useEffect(() => {
    void galleryStore.initialLoad();
  }, []);

  useEffect(() => {
    const onPop = () => galleryStore.syncAlbumFromUrl();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const s = galleryStore;
  const photos = s.activeAlbumPhotos;
  const pages = s.layoutPages;
  const basePages = s.computedLayoutPages;
  const inner = s.innerSize;
  const [snapLines, setSnapLines] = useState<SnapLine[]>([]);
  const sheet = s.sheetSizeMm;
  const gen = s.layoutHistory;
  const gi = s.viewedLayoutIndex;
  const genCount = gen.length;
  const genPos = genCount ? gi + 1 : 0;

  return (
    <div className="flex h-screen min-h-0 flex-col bg-zinc-950 text-zinc-100">
      <div className="flex shrink-0 flex-wrap items-end gap-3 border-b border-zinc-800 px-3 py-2 print:hidden">
        <label className="flex flex-col gap-0.5 text-[10px] text-zinc-500">
          <span className="font-medium text-zinc-400">Gallery</span>
          <select
            className="min-w-[10rem] rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white"
            value={s.selectedAlbumId}
            onChange={(e) => void s.selectAlbum(e.target.value)}
            disabled={!s.manifest?.albums.length}
          >
            {!s.manifest?.albums.length ? (
              <option value="">No albums</option>
            ) : (
              s.manifest.albums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({photoCount(a)})
                </option>
              ))
            )}
          </select>
        </label>

        <label className="flex flex-col gap-0.5 text-[10px] text-zinc-500">
          <span>Margin</span>
          <input
            type="number"
            min={4}
            max={40}
            className="w-14 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-xs text-white"
            value={s.marginMm}
            onChange={(e) => s.setMarginMm(Number(e.target.value))}
          />
        </label>

        <label className="flex flex-col gap-0.5 text-[10px] text-zinc-500">
          <span>Gap</span>
          <input
            type="number"
            min={0}
            max={12}
            step={0.5}
            className="w-14 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-xs text-white"
            value={s.gapMm}
            onChange={(e) => s.setGapMm(Number(e.target.value))}
          />
        </label>

        <label className="flex flex-col gap-0.5 text-[10px] text-zinc-500">
          <span>Min row</span>
          <input
            type="number"
            min={10}
            max={80}
            className="w-14 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-xs text-white"
            value={s.minRowMm}
            onChange={(e) => s.setMinRowMm(Number(e.target.value))}
          />
        </label>

        <label className="flex flex-col gap-0.5 text-[10px] text-zinc-500">
          <span className="font-medium text-zinc-400">Algorithm</span>
          <select
            className="min-w-[9.5rem] rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white"
            value={s.layoutAlgorithm}
            onChange={(e) => s.setLayoutAlgorithm(e.target.value as LayoutAlgorithmId)}
          >
            {LAYOUT_ALGORITHMS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="self-end rounded border border-violet-700/60 bg-violet-950/50 px-2.5 py-1 text-xs font-medium text-violet-100 hover:bg-violet-900/50 disabled:opacity-40"
          onClick={() => s.regenerateLayout()}
          disabled={!photos.length || !layoutUsesRandomSeed(s.layoutAlgorithm)}
          title={
            !layoutUsesRandomSeed(s.layoutAlgorithm)
              ? 'Use Fav first or Lightbox (columns) to randomise'
              : 'New random layout'
          }
        >
          Generate
        </button>

        <label className="flex cursor-pointer items-center gap-1.5 self-end text-[10px] text-zinc-400">
          <input
            type="checkbox"
            className="rounded border-zinc-600 bg-zinc-900 text-emerald-600"
            checked={s.pagesUseFullImages}
            onChange={(e) => s.setPagesUseFullImages(e.target.checked)}
          />
          <span title="Sheet uses HQ proxies (~1 MB JPEG each). List & hover stay on tiny/normal. Print/PDF use full originals.">
            Full images on pages
          </span>
        </label>

        <div className="ml-auto flex gap-1.5">
          <button
            type="button"
            className="rounded border border-zinc-600 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-40"
            onClick={() => s.print()}
            disabled={!pages.length}
          >
            Print
          </button>
          <button
            type="button"
            className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
            onClick={() => void s.downloadPdf()}
            disabled={!pages.length || s.pdfBusy}
          >
            {s.pdfBusy ? 'PDF…' : 'PDF'}
          </button>
        </div>
      </div>

      {(s.manifestLoadError ||
        s.albumLoadError ||
        s.loadState === 'loading' ||
        s.loadState === 'error') && (
        <div className="shrink-0 border-b border-zinc-800 px-3 py-1 text-xs print:hidden">
          {s.manifestLoadError && <span className="text-amber-400">{s.manifestLoadError}</span>}
          {s.loadState === 'loading' && <span className="text-zinc-500"> Loading…</span>}
          {s.albumLoadError && <span className="text-red-400">{s.albumLoadError}</span>}
        </div>
      )}

      <div className="flex min-h-0 flex-1 print:block print:h-auto print:overflow-visible">
        <aside className="flex min-h-0 w-[min(100%,18rem)] shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/50 print:hidden">
          <div className="shrink-0 border-b border-zinc-800 px-2 py-1.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
            Photos
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
            {photos.map((p) => (
              <PhotoSidebarRow key={p.key} photo={p} onToggleFavorite={(key) => s.toggleFavorite(key)} />
            ))}
            {!photos.length && s.loadState !== 'loading' && (
              <li className="px-2 py-6 text-center text-[11px] text-zinc-500">No photos</li>
            )}
          </ul>
        </aside>

        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-zinc-950 print:overflow-visible print:bg-white">
          <div
            id="print-root"
            className="flex flex-col items-center gap-8 px-4 py-6 print:gap-0 print:bg-white print:p-0"
          >
            {pages.map((rects, pageIndex) => (
              <section
                key={pageIndex}
                className="sheet relative bg-white shadow-xl print:shadow-none print:break-after-page"
                style={{
                  width: `${sheet.wMm}mm`,
                  height: `${sheet.hMm}mm`,
                  boxSizing: 'border-box',
                }}
              >
                <div
                  className="absolute cursor-default overflow-hidden bg-white"
                  style={{
                    left: `${s.marginMm}mm`,
                    top: `${s.marginMm}mm`,
                    width: `${inner.innerW}mm`,
                    height: `${inner.innerH}mm`,
                  }}
                  onClick={(e) => {
                    if (e.target !== e.currentTarget) return;
                    s.clearSheetSelection();
                  }}
                >
                  <SheetSnapOverlay
                    className="print:hidden"
                    innerWmm={inner.innerW}
                    innerHmm={inner.innerH}
                    lines={snapLines}
                  />
                  {rects.map((r, i) => {
                    const base =
                      basePages[pageIndex]?.find((b) => b.key === r.key) ??
                      basePages[pageIndex]?.[i] ??
                      r;
                    return (
                      <InteractiveRectImage
                        key={`${r.key}-${pageIndex}-${i}`}
                        rect={r}
                        baseRect={base}
                        pageRects={rects}
                        innerHmm={inner.innerH}
                        isSelected={s.selectedSheetImageKey === r.key}
                        onTap={() => s.tapSheetImage(r.key)}
                        onCommit={(patch) => s.commitRectAdjustment(r.key, patch)}
                        onSnapLinesChange={setSnapLines}
                      />
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </main>

        <aside className="flex min-h-0 w-[min(100%,19rem)] shrink-0 flex-col border-l border-zinc-800 bg-zinc-900/50 print:hidden">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col border-b border-zinc-800">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800 px-2 py-1.5">
              <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">
                Generations ({genCount}/10)
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.5 text-[11px] leading-none text-white disabled:opacity-40"
                  onClick={() => s.historyBack()}
                  disabled={gi <= 0}
                  title="Older generation"
                >
                  ←
                </button>
                <span className="min-w-[2.75rem] text-center text-[10px] tabular-nums text-zinc-500">
                  {genCount ? `${genPos}/${genCount}` : '—'}
                </span>
                <button
                  type="button"
                  className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.5 text-[11px] leading-none text-white disabled:opacity-40"
                  onClick={() => s.historyForward()}
                  disabled={genCount === 0 || gi >= genCount - 1}
                  title="Newer generation"
                >
                  →
                </button>
              </div>
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
              {gen.map((e, i) => (
                <li key={`${e.at}-${i}`} className="mb-1">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className={`min-w-0 flex-1 rounded border px-2 py-1.5 text-left text-[11px] ${
                        i === gi
                          ? 'border-zinc-500 bg-zinc-800 text-white'
                          : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:border-zinc-600'
                      }`}
                      onClick={() => s.setViewedLayoutIndex(i)}
                    >
                      <span className="font-medium text-zinc-300">#{i + 1}</span>
                      <span className="ml-2 text-zinc-500">
                        {new Date(e.at).toLocaleTimeString(undefined, {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                      <div className="mt-1 truncate text-[10px] text-zinc-600">
                        {e.photos.filter((p) => p.isFavorite).length}★ · {e.photos.length} photos
                      </div>
                    </button>
                    <button
                      type="button"
                      className="shrink-0 rounded border border-amber-800/50 bg-amber-950/30 px-2 py-1 text-xs text-amber-200 hover:bg-amber-900/40"
                      title="Save this generation"
                      onClick={() => s.saveHistoryEntryToLiked(i)}
                    >
                      ♥
                    </button>
                  </div>
                </li>
              ))}
              {!gen.length && (
                <li className="py-4 text-center text-[11px] text-zinc-500">Load a gallery</li>
              )}
            </ul>
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="shrink-0 border-b border-zinc-800 px-2 py-1.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
              Saved generations
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
              {s.likedSortedForSidebar().map((rec) => (
                <li
                  key={rec.id}
                  className="mb-2 rounded-lg border border-zinc-800 bg-zinc-900/80 p-2"
                >
                  <div className="flex gap-2">
                    <div className="flex h-12 w-12 shrink-0 overflow-hidden rounded bg-zinc-800">
                      {rec.previewTinyUrl && (
                        <img
                          src={rec.previewTinyUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          draggable={false}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] text-zinc-300">
                        {s.albumLabel(rec.albumId)}
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {new Date(rec.savedAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                      <div className="text-[10px] text-zinc-600">
                        {rec.picks.filter((p) => p.isFavorite).length}★ · {rec.picks.length} picks
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex gap-1">
                    <button
                      type="button"
                      className="flex-1 rounded bg-zinc-700 py-1 text-[10px] text-white hover:bg-zinc-600"
                      onClick={() => s.applySavedGeneration(rec)}
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      className="rounded border border-zinc-600 px-2 py-1 text-[10px] text-zinc-400 hover:bg-zinc-800"
                      onClick={() => s.removeLikedGeneration(rec.id)}
                      title="Remove"
                    >
                      ×
                    </button>
                  </div>
                </li>
              ))}
              {!s.likedSortedForSidebar().length && (
                <li className="py-4 text-center text-[11px] text-zinc-500">
                  No saved — use ♥ on a generation
                </li>
              )}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
});

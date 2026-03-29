import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePopper } from 'react-popper';
import type { AlbumPhoto } from '../domain/types';

type Props = {
  photo: AlbumPhoto;
  onToggleFavorite: (key: string) => void;
};

export function PhotoSidebarRow({ photo: p, onToggleFavorite }: Props) {
  const [open, setOpen] = useState(false);
  const [refEl, setRefEl] = useState<HTMLLIElement | null>(null);
  const [popEl, setPopEl] = useState<HTMLDivElement | null>(null);

  const { styles, attributes, update } = usePopper(refEl, popEl, {
    placement: 'right-start',
    strategy: 'fixed',
    modifiers: [
      { name: 'offset', options: { offset: [10, 0] } },
      { name: 'preventOverflow', options: { padding: 8 } },
      { name: 'flip', options: { padding: 8 } },
    ],
  });

  useEffect(() => {
    if (!open) {
      setPopEl(null);
    }
  }, [open]);

  useEffect(() => {
    if (open && refEl && popEl) {
      void update?.();
    }
  }, [open, refEl, popEl, update]);

  return (
    <>
      <li
        ref={setRefEl}
        className={`mb-1.5 flex items-center gap-2 rounded-lg border px-2 py-1.5 ${
          p.isFavorite
            ? 'border-amber-700/60 bg-amber-950/30'
            : 'border-zinc-800 bg-zinc-900/80'
        }`}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
      >
        <img
          src={p.tinyUrl}
          alt=""
          className="h-10 w-10 shrink-0 rounded object-cover"
          draggable={false}
        />
        <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-300" title={p.file}>
          {p.file}
        </span>
        <button
          type="button"
          title={p.isFavorite ? 'Unfavourite' : 'Favourite (2× row)'}
          className={`shrink-0 rounded px-1.5 py-0.5 text-sm leading-none ${
            p.isFavorite
              ? 'bg-amber-600 text-white'
              : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
          }`}
          onClick={() => onToggleFavorite(p.key)}
        >
          {p.isFavorite ? '★' : '☆'}
        </button>
      </li>
      {open &&
        createPortal(
          <div
            ref={setPopEl}
            style={styles.popper}
            className="z-[1000] pointer-events-none rounded-lg border border-zinc-600 bg-zinc-900 p-1 shadow-2xl"
            {...attributes.popper}
          >
            <img
              src={p.normalUrl}
              alt=""
              className="block max-h-[min(70vh,480px)] max-w-[min(90vw,400px)] rounded object-contain"
              draggable={false}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

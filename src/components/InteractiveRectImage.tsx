import { useCallback, useRef, useState } from 'react';
import type { RectMm } from '../a3Layout';
import type { RectAdjustment } from '../domain/types';
import type { SnapLine } from './SheetSnapOverlay';

const PAN_THRESHOLD_PX = 50;
const BOTTOM_ZONE_PX = 12;
const MIN_H_MM = 5;
/** Movement below this counts as a click (select / swap), not a drag. */
const TAP_MOVE_PX = 6;
const TAP_RESIZE_DH_MM = 0.35;

const SNAP_BLUE = '#3b82f6';
const SNAP_GREEN = '#22c55e';
const SNAP_PURPLE = '#a855f7';

function overflowCoverPx(elW: number, elH: number, iw: number, ih: number) {
  const scale = Math.max(elW / Math.max(1, iw), elH / Math.max(1, ih));
  return { ox: iw * scale - elW, oy: ih * scale - elH };
}

function overflowContainPx(elW: number, elH: number, iw: number, ih: number) {
  const scale = Math.min(elW / Math.max(1, iw), elH / Math.max(1, ih));
  return { ox: iw * scale - elW, oy: ih * scale - elH };
}

function resizeSnap(
  yMm: number,
  previewHMm: number,
  dragStartH: number,
  baseRect: RectMm,
  pageRects: RectMm[],
  selfKey: string,
  snapMm: number,
  innerHmm: number,
): { h: number; guide: SnapLine | null } {
  const bottom = yMm + previewHMm;
  let best = snapMm + 1;
  let outH = previewHMm;
  let guide: SnapLine | null = null;

  const tryBottom = (b: number, color: string) => {
    const nh = b - yMm;
    if (nh < MIN_H_MM) return;
    const d = Math.abs(bottom - b);
    if (d < best) {
      best = d;
      outH = nh;
      guide = { kind: 'h', yMm: b, color };
    }
  };

  const tryH = (hh: number, color: string) => {
    const d = Math.abs(previewHMm - hh);
    if (d < best) {
      best = d;
      outH = hh;
      guide = { kind: 'h', yMm: yMm + hh, color };
    }
  };

  for (const r of pageRects) {
    if (r.key === selfKey) continue;
    tryBottom(r.y, SNAP_BLUE);
    tryBottom(r.y + r.h, SNAP_BLUE);
    tryH(r.h, SNAP_BLUE);
  }
  tryBottom(baseRect.y, SNAP_PURPLE);
  tryBottom(baseRect.y + baseRect.h, SNAP_PURPLE);
  tryH(baseRect.h, SNAP_GREEN);

  const maxH = innerHmm - yMm;
  outH = Math.min(Math.max(MIN_H_MM, outH), maxH);

  /** Snapping must not fight the pointer: shrinking cannot be pulled taller than finger (+ snap). */
  if (previewHMm < dragStartH - 1e-6) {
    outH = Math.min(outH, previewHMm + snapMm);
  } else if (previewHMm > dragStartH + 1e-6) {
    outH = Math.max(outH, previewHMm - snapMm);
  }

  if (best <= snapMm && guide) return { h: outH, guide };
  return {
    h: Math.min(Math.max(MIN_H_MM, previewHMm), maxH),
    guide: null,
  };
}

function snapPanAxis(
  pos: number,
  axis: 'x' | 'y',
  selfKey: string,
  pageRects: RectMm[],
  tolPercent: number,
): { v: number; snapped: boolean; color: string } {
  let best = tolPercent + 1;
  let out = pos;
  let color = SNAP_PURPLE;

  const tryV = (cand: number, col: string) => {
    const d = Math.abs(pos - cand);
    if (d < best) {
      best = d;
      out = cand;
      color = col;
    }
  };

  tryV(50, SNAP_PURPLE);
  for (const r of pageRects) {
    if (r.key === selfKey) continue;
    if (axis === 'x') tryV(r.objectPositionX ?? 50, SNAP_BLUE);
    else tryV(r.objectPositionY ?? 50, SNAP_BLUE);
  }

  return { v: Math.max(0, Math.min(100, out)), snapped: best <= tolPercent, color };
}

type Props = {
  rect: RectMm;
  baseRect: RectMm;
  pageRects: RectMm[];
  innerHmm: number;
  onCommit: (patch: RectAdjustment) => void;
  onSnapLinesChange: (lines: SnapLine[]) => void;
  isSelected?: boolean;
  onTap?: () => void;
};

export function InteractiveRectImage({
  rect,
  baseRect,
  pageRects,
  innerHmm,
  onCommit,
  onSnapLinesChange,
  isSelected = false,
  onTap,
}: Props) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [hoverResize, setHoverResize] = useState(false);
  const [zDrag, setZDrag] = useState(false);
  const [dragKind, setDragKind] = useState<'resize' | 'pan' | null>(null);
  const [panning, setPanning] = useState(false);

  const modeRef = useRef<'resize' | 'pan' | null>(null);
  const startClientRef = useRef({ x: 0, y: 0 });
  const lastRef = useRef({ x: 0, y: 0 });
  const panHRef = useRef(false);
  const panVRef = useRef(false);
  const startHRef = useRef(0);
  const startBrHRef = useRef(1);
  const liveRef = useRef({ ox: 50, oy: 50, h: 0 });
  const draggingRef = useRef(false);

  const [live, setLive] = useState<{ ox: number; oy: number; h: number } | null>(null);

  const display = live
    ? { ...rect, objectPositionX: live.ox, objectPositionY: live.oy, h: live.h }
    : rect;

  const ox = display.objectPositionX ?? 50;
  const oy = display.objectPositionY ?? 50;

  const endDrag = useCallback(() => {
    modeRef.current = null;
    panHRef.current = false;
    panVRef.current = false;
    draggingRef.current = false;
    setLive(null);
    setZDrag(false);
    setDragKind(null);
    setPanning(false);
    onSnapLinesChange([]);
  }, [onSnapLinesChange]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (draggingRef.current) return;
    draggingRef.current = true;
    const el = e.currentTarget as HTMLElement;
    const br = el.getBoundingClientRect();
    const localY = e.clientY - br.top;
    const zone = Math.min(BOTTOM_ZONE_PX, br.height * 0.35);
    const onBottom = localY >= br.height - zone;

    const ox0 = rect.objectPositionX ?? 50;
    const oy0 = rect.objectPositionY ?? 50;
    const h0 = rect.h;
    liveRef.current = { ox: ox0, oy: oy0, h: h0 };
    setLive({ ox: ox0, oy: oy0, h: h0 });

    startClientRef.current = { x: e.clientX, y: e.clientY };
    lastRef.current = { x: e.clientX, y: e.clientY };
    startHRef.current = h0;
    panHRef.current = false;
    panVRef.current = false;
    setPanning(false);

    if (onBottom) {
      modeRef.current = 'resize';
      setDragKind('resize');
    } else {
      modeRef.current = 'pan';
      setDragKind('pan');
    }
    startBrHRef.current = Math.max(1, br.height);

    setZDrag(true);
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement;
    const br = el.getBoundingClientRect();

    if (!live) {
      const localY = e.clientY - br.top;
      const zone = Math.min(BOTTOM_ZONE_PX, br.height * 0.35);
      setHoverResize(localY >= br.height - zone);
      return;
    }

    const mode = modeRef.current;
    const img = imgRef.current;
    const iw = img?.naturalWidth ?? 0;
    const ih = img?.naturalHeight ?? 0;

    if (mode === 'resize') {
      const dhMm =
        ((e.clientY - startClientRef.current.y) / Math.max(1, startBrHRef.current)) * startHRef.current;
      let newH = startHRef.current + dhMm;
      const mmPerPx = startHRef.current / Math.max(1, startBrHRef.current);
      const snapMm = 5 * mmPerPx;
      const { h: snappedH, guide } = resizeSnap(
        rect.y,
        newH,
        startHRef.current,
        baseRect,
        pageRects,
        rect.key,
        snapMm,
        innerHmm,
      );
      liveRef.current = { ...liveRef.current, h: snappedH };
      setLive({ ...liveRef.current });
      onSnapLinesChange(guide ? [guide] : []);
      return;
    }

    if (mode === 'pan') {
      const dx0 = e.clientX - startClientRef.current.x;
      const dy0 = e.clientY - startClientRef.current.y;
      if (!panHRef.current && Math.abs(dx0) > PAN_THRESHOLD_PX) {
        panHRef.current = true;
        lastRef.current.x = e.clientX;
        setPanning(true);
      }
      if (!panVRef.current && Math.abs(dy0) > PAN_THRESHOLD_PX) {
        panVRef.current = true;
        lastRef.current.y = e.clientY;
        setPanning(true);
      }

      const fit = rect.objectFit === 'cover' ? 'cover' : 'contain';
      const { ox: oxp, oy: oyp } =
        fit === 'cover'
          ? overflowCoverPx(br.width, br.height, iw, ih)
          : overflowContainPx(br.width, br.height, iw, ih);

      let nx = liveRef.current.ox;
      let ny = liveRef.current.oy;

      if (panHRef.current) {
        const d = e.clientX - lastRef.current.x;
        lastRef.current.x = e.clientX;
        if (oxp > 0.5 && iw > 0) {
          nx += (-d / oxp) * 100;
          nx = Math.max(0, Math.min(100, nx));
        }
      }
      if (panVRef.current) {
        const d = e.clientY - lastRef.current.y;
        lastRef.current.y = e.clientY;
        if (oyp > 0.5 && ih > 0) {
          ny += (-d / oyp) * 100;
          ny = Math.max(0, Math.min(100, ny));
        }
      }

      const sx = snapPanAxis(nx, 'x', rect.key, pageRects, 1.1);
      const sy = snapPanAxis(ny, 'y', rect.key, pageRects, 1.1);
      nx = sx.v;
      ny = sy.v;

      liveRef.current = { ox: nx, oy: ny, h: liveRef.current.h };
      setLive({ ...liveRef.current });

      const guides: SnapLine[] = [];
      if (sx.snapped) {
        guides.push({
          kind: 'v',
          xMm: rect.x + (rect.w * nx) / 100,
          color: sx.color,
        });
      }
      if (sy.snapped) {
        guides.push({
          kind: 'h',
          yMm: rect.y + (rect.h * ny) / 100,
          color: sy.color,
        });
      }
      onSnapLinesChange(guides);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement;
    try {
      el.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }

    if (!draggingRef.current) return;

    if (!live) {
      endDrag();
      return;
    }

    const dxPx = e.clientX - startClientRef.current.x;
    const dyPx = e.clientY - startClientRef.current.y;
    const movedLittle = Math.hypot(dxPx, dyPx) <= TAP_MOVE_PX;

    const mode = modeRef.current;
    if (mode === 'resize') {
      const dhMm =
        ((e.clientY - startClientRef.current.y) / Math.max(1, startBrHRef.current)) * startHRef.current;
      let newH = startHRef.current + dhMm;
      const mmPerPx = startHRef.current / Math.max(1, startBrHRef.current);
      const snapMm = 5 * mmPerPx;
      const { h: snappedH } = resizeSnap(
        rect.y,
        newH,
        startHRef.current,
        baseRect,
        pageRects,
        rect.key,
        snapMm,
        innerHmm,
      );
      const resizedMuch = Math.abs(snappedH - startHRef.current) > TAP_RESIZE_DH_MM;
      if (movedLittle && !resizedMuch && onTap) {
        onTap();
        endDrag();
        return;
      }
      const patch: RectAdjustment = {};
      if (Math.abs(snappedH - baseRect.h) > 1e-3) patch.h = snappedH;
      if (Object.keys(patch).length) onCommit(patch);
    } else if (mode === 'pan' && movedLittle && !panHRef.current && !panVRef.current && onTap) {
      onTap();
      endDrag();
      return;
    } else if (mode === 'pan' && (panHRef.current || panVRef.current)) {
      const nx = liveRef.current.ox;
      const ny = liveRef.current.oy;
      const sx = snapPanAxis(nx, 'x', rect.key, pageRects, 1.1);
      const sy = snapPanAxis(ny, 'y', rect.key, pageRects, 1.1);
      onCommit({
        objectPositionX: sx.v,
        objectPositionY: sy.v,
      });
    }

    endDrag();
  };

  const onPointerLeave = () => {
    if (!live) setHoverResize(false);
  };

  const fitCover = display.objectFit === 'cover';

  const ACCENT = 'rgb(0, 100, 255)';
  const shadowParts: string[] = [];
  if (isSelected) {
    shadowParts.push(`0 0 0 4px ${ACCENT}`);
  }
  if (hoverResize && !live) {
    shadowParts.push(`0 4px 0 0 ${ACCENT}`);
  }

  return (
    <div
      className={`absolute touch-none select-none overflow-hidden bg-white print:pointer-events-none print:cursor-default print:shadow-none ${zDrag ? 'z-30' : isSelected ? 'z-20' : 'z-10'}`}
      style={{
        left: `${display.x}mm`,
        top: `${display.y}mm`,
        width: `${display.w}mm`,
        height: `${display.h}mm`,
        cursor:
          live && dragKind === 'resize'
            ? 'ns-resize'
            : hoverResize && !live
              ? 'ns-resize'
              : live && dragKind === 'pan' && panning
                ? 'grabbing'
                : 'grab',
        boxShadow: shadowParts.length ? shadowParts.join(', ') : undefined,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
    >
      <img
        ref={imgRef}
        src={display.displayUrl}
        alt=""
        data-print-src={display.printUrl}
        className={`h-full w-full ${fitCover ? 'object-cover' : 'object-contain'}`}
        style={{
          objectPosition: `${ox}% ${oy}%`,
        }}
        draggable={false}
      />
    </div>
  );
}

export type SnapLine =
  | { kind: 'h'; yMm: number; color: string }
  | { kind: 'v'; xMm: number; color: string };

export function SheetSnapOverlay({
  innerWmm,
  innerHmm,
  lines,
  className = '',
}: {
  innerWmm: number;
  innerHmm: number;
  lines: SnapLine[];
  className?: string;
}) {
  if (!lines.length) return null;
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 ${className}`.trim()}
      style={{ width: '100%', height: '100%' }}
    >
      {lines.map((ln, i) =>
        ln.kind === 'h' ? (
          <div
            key={`h-${i}`}
            className="absolute left-0 right-0"
            style={{
              top: `${(ln.yMm / innerHmm) * 100}%`,
              height: 2,
              marginTop: -1,
              background: ln.color,
              boxShadow: `0 0 6px ${ln.color}`,
            }}
          />
        ) : (
          <div
            key={`v-${i}`}
            className="absolute top-0 bottom-0"
            style={{
              left: `${(ln.xMm / innerWmm) * 100}%`,
              width: 2,
              marginLeft: -1,
              background: ln.color,
              boxShadow: `0 0 6px ${ln.color}`,
            }}
          />
        ),
      )}
    </div>
  );
}

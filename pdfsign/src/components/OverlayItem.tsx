import { useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import type { PlacedOverlay } from '../types';

interface OverlayItemProps {
  overlay: PlacedOverlay;
  pageWidthPx: number;
  pageHeightPx: number;
  pageWidthPt: number;
  pageHeightPt: number;
  isSelected: boolean;
  onSelect: () => void;
  onInteractionStart: () => void;
  onUpdate: (patch: Partial<PlacedOverlay>) => void;
}

type HandleCorner = 'nw' | 'ne' | 'sw' | 'se';

export function OverlayItem({
  overlay,
  pageWidthPx,
  pageHeightPx,
  pageWidthPt,
  pageHeightPt,
  isSelected,
  onSelect,
  onInteractionStart,
  onUpdate,
}: OverlayItemProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [gestureLabel, setGestureLabel] = useState<string | null>(null);

  const leftPx = overlay.x * pageWidthPx;
  const topPx = overlay.y * pageHeightPx;
  const widthPx = overlay.width * pageWidthPx;
  const heightPx = overlay.height * pageHeightPx;

  const startMove = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect();
    onInteractionStart();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = overlay.x;
    const startY = overlay.y;

    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    const handleMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / pageWidthPx;
      const dy = (ev.clientY - startClientY) / pageHeightPx;
      const nextX = Math.max(-overlay.width * 0.25, Math.min(1 - overlay.width * 0.75, startX + dx));
      const nextY = Math.max(-overlay.height * 0.25, Math.min(1 - overlay.height * 0.75, startY + dy));
      onUpdate({ x: nextX, y: nextY });
    };

    const handleUp = () => {
      target.releasePointerCapture(e.pointerId);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setGestureLabel(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const startResize = (corner: HandleCorner) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect();
    onInteractionStart();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startCenterX = (overlay.x + overlay.width / 2) * pageWidthPx;
    const startCenterY = (overlay.y + overlay.height / 2) * pageHeightPx;
    const startW = overlay.width * pageWidthPx;
    const startH = overlay.height * pageHeightPx;

    // Direction signs in local unrotated coordinates
    const sx = corner === 'ne' || corner === 'se' ? 1 : -1;
    const sy = corner === 'sw' || corner === 'se' ? 1 : -1;

    const rad = (overlay.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // Opposite fixed corner position in page pixels
    const anchorLocalX = (-sx * startW) / 2;
    const anchorLocalY = (-sy * startH) / 2;
    const anchorPageX = startCenterX + anchorLocalX * cos - anchorLocalY * sin;
    const anchorPageY = startCenterY + anchorLocalX * sin + anchorLocalY * cos;

    const diagStart = Math.hypot(startW, startH) || 1;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    const handleMove = (ev: PointerEvent) => {
      const dxScreen = ev.clientX - startClientX;
      const dyScreen = ev.clientY - startClientY;

      // Project screen delta onto overlay's rotated local axes
      const localDx = dxScreen * cos + dyScreen * sin;
      const localDy = -dxScreen * sin + dyScreen * cos;

      // Compute uniform scale along the diagonal so aspect ratio is locked crisply
      const unitDiagX = (sx * startW) / diagStart;
      const unitDiagY = (sy * startH) / diagStart;
      const proj = localDx * unitDiagX + localDy * unitDiagY;

      const minWPx = Math.max(28, pageWidthPx * 0.045);
      const maxWPx = pageWidthPx * 0.92;
      const nextDiag = Math.max(10, diagStart + proj);
      const scale = nextDiag / diagStart;
      const nextW = Math.max(minWPx, Math.min(maxWPx, startW * scale));
      const nextH = nextW / overlay.aspectRatio;

      // Reposition center so the opposite corner remains anchored
      const newCenterLocalX = (sx * nextW) / 2;
      const newCenterLocalY = (sy * nextH) / 2;
      const nextCenterX = anchorPageX + newCenterLocalX * cos - newCenterLocalY * sin;
      const nextCenterY = anchorPageY + newCenterLocalX * sin + newCenterLocalY * cos;

      const nextX = (nextCenterX - nextW / 2) / pageWidthPx;
      const nextY = (nextCenterY - nextH / 2) / pageHeightPx;

      onUpdate({
        x: nextX,
        y: nextY,
        width: nextW / pageWidthPx,
        height: nextH / pageHeightPx,
      });

      const wPt = Math.round((nextW / pageWidthPx) * pageWidthPt);
      const hPt = Math.round((nextH / pageHeightPx) * pageHeightPt);
      setGestureLabel(`${wPt} × ${hPt} pt`);
    };

    const handleUp = () => {
      target.releasePointerCapture(e.pointerId);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setGestureLabel(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const startRotate = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect();
    onInteractionStart();

    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx);
    const startRotation = overlay.rotation;

    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    const handleMove = (ev: PointerEvent) => {
      const currentAngle = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      let deg = startRotation + ((currentAngle - startAngle) * 180) / Math.PI;
      // Normalize to [-180, 180]
      deg = ((deg + 180) % 360 + 360) % 360 - 180;

      // Gentle magnetic snap to cardinal angles (unless Shift is held)
      if (!ev.shiftKey) {
        const snapTargets = [-180, -90, 0, 90, 180];
        for (const t of snapTargets) {
          if (Math.abs(deg - t) < 3.5) {
            deg = t === -180 ? 180 : t;
            break;
          }
        }
      }

      const rounded = Math.round(deg * 10) / 10;
      onUpdate({ rotation: rounded });
      setGestureLabel(`${Math.round(rounded)}°`);
    };

    const handleUp = () => {
      target.releasePointerCapture(e.pointerId);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setGestureLabel(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return (
    <div
      ref={rootRef}
      className={`overlay-item ${isSelected ? 'selected' : ''}`}
      style={{
        left: `${leftPx}px`,
        top: `${topPx}px`,
        width: `${widthPx}px`,
        height: `${heightPx}px`,
        transform: `rotate(${overlay.rotation}deg)`,
      }}
      onPointerDown={startMove}
      onClick={(e) => e.stopPropagation()}
      role="button"
      tabIndex={0}
      aria-label={`${overlay.assetName} overlay on page ${overlay.pageIndex + 1}`}
    >
      <img
        src={overlay.src}
        alt={overlay.assetName}
        draggable={false}
        style={{ opacity: overlay.opacity }}
      />

      {isSelected && (
        <>
          <div className="rotate-stalk" aria-hidden="true" />
          <button
            type="button"
            className="handle handle-rotate"
            onPointerDown={startRotate}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onInteractionStart();
              onUpdate({ rotation: 0 });
            }}
            title="Drag to rotate (double-click to reset)"
            aria-label="Rotate"
          >
            <RotateCw size={12} />
          </button>

          {(['nw', 'ne', 'sw', 'se'] as HandleCorner[]).map((corner) => (
            <button
              key={corner}
              type="button"
              className={`handle handle-${corner}`}
              onPointerDown={startResize(corner)}
              aria-label={`Resize ${corner}`}
            />
          ))}

          {gestureLabel && <div className="gesture-badge">{gestureLabel}</div>}
        </>
      )}
    </div>
  );
}

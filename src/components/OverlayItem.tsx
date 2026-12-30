import { useEffect, useRef, useState } from 'react';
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
  onGestureActiveChange?: (active: boolean) => void;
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
  onGestureActiveChange,
}: OverlayItemProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [gestureLabel, setGestureLabel] = useState<string | null>(null);

  // Keep fresh refs for non-passive native touch listeners
  const overlayRef = useRef(overlay);
  const dimsRef = useRef({ pageWidthPx, pageHeightPx, pageWidthPt, pageHeightPt });
  const callbacksRef = useRef({ onSelect, onInteractionStart, onUpdate, onGestureActiveChange });

  useEffect(() => {
    overlayRef.current = overlay;
  }, [overlay]);

  useEffect(() => {
    dimsRef.current = { pageWidthPx, pageHeightPx, pageWidthPt, pageHeightPt };
  }, [pageWidthPx, pageHeightPx, pageWidthPt, pageHeightPt]);

  useEffect(() => {
    callbacksRef.current = { onSelect, onInteractionStart, onUpdate, onGestureActiveChange };
  }, [onSelect, onInteractionStart, onUpdate, onGestureActiveChange]);

  const leftPx = overlay.x * pageWidthPx;
  const topPx = overlay.y * pageHeightPx;
  const widthPx = overlay.width * pageWidthPx;
  const heightPx = overlay.height * pageHeightPx;

  // Native non-passive touch handler:
  // - 1 thumb on overlay => drag smoothly
  // - 2 thumbs (both on overlay OR 1st on overlay + 2nd anywhere on screen) => pinch resize + move + deliberate twist rotate
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    type GestureMode = 'idle' | 'drag' | 'pinch';
    let mode: GestureMode = 'idle';
    let hasPushedUndo = false;
    let listenersAttached = false;

    // Drag state
    let dragTouchId: number | null = null;
    let dragStartClientX = 0;
    let dragStartClientY = 0;
    let dragStartX = 0;
    let dragStartY = 0;

    // Pinch state
    let pinchId0: number | null = null;
    let pinchId1: number | null = null;
    let pinchStartDist = 1;
    let pinchStartAngle = 0;
    let pinchStartMidX = 0;
    let pinchStartMidY = 0;
    let pinchStartW = 0;
    let pinchStartCenterX = 0;
    let pinchStartCenterY = 0;
    let pinchStartRotation = 0;
    let rotationUnlocked = false;

    const findTouchById = (list: TouchList, id: number | null): Touch | null => {
      if (id === null) return null;
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    };

    const ensureUndoPushed = () => {
      if (!hasPushedUndo) {
        hasPushedUndo = true;
        callbacksRef.current.onInteractionStart();
      }
    };

    const enterDrag = (t: Touch) => {
      const ov = overlayRef.current;
      mode = 'drag';
      dragTouchId = t.identifier;
      dragStartClientX = t.clientX;
      dragStartClientY = t.clientY;
      dragStartX = ov.x;
      dragStartY = ov.y;
    };

    const enterPinch = (t0: Touch, t1: Touch) => {
      const ov = overlayRef.current;
      const { pageWidthPx: pW, pageHeightPx: pH } = dimsRef.current;
      ensureUndoPushed();

      mode = 'pinch';
      pinchId0 = t0.identifier;
      pinchId1 = t1.identifier;
      pinchStartDist = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      pinchStartAngle = Math.atan2(t1.clientY - t0.clientY, t1.clientX - t0.clientX);
      pinchStartMidX = (t0.clientX + t1.clientX) / 2;
      pinchStartMidY = (t0.clientY + t1.clientY) / 2;
      pinchStartW = ov.width * pW;
      pinchStartCenterX = (ov.x + ov.width / 2) * pW;
      pinchStartCenterY = (ov.y + ov.height / 2) * pH;
      pinchStartRotation = ov.rotation;
      // Keep straight stamps straight while pinching unless the user deliberately twists > 10°
      rotationUnlocked = Math.abs(ov.rotation) > 0.5;

      const wPt = Math.round(ov.width * dimsRef.current.pageWidthPt);
      const hPt = Math.round(ov.height * dimsRef.current.pageHeightPt);
      setGestureLabel(`${wPt} × ${hPt} pt`);
    };

    const detachWindowListeners = () => {
      if (!listenersAttached) return;
      listenersAttached = false;
      window.removeEventListener('touchstart', onWindowTouchStart);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchEnd);
    };

    const finishGesture = () => {
      mode = 'idle';
      hasPushedUndo = false;
      dragTouchId = null;
      pinchId0 = null;
      pinchId1 = null;
      detachWindowListeners();
      setGestureLabel(null);
      callbacksRef.current.onGestureActiveChange?.(false);
    };

    const onWindowTouchStart = (e: TouchEvent) => {
      if (mode === 'idle') return;
      if (e.touches.length >= 2 && mode === 'drag') {
        e.preventDefault();
        enterPinch(e.touches[0], e.touches[1]);
      }
    };

    const onWindowTouchMove = (e: TouchEvent) => {
      if (mode === 'idle') return;
      const ov = overlayRef.current;
      const { pageWidthPx: pW, pageHeightPx: pH, pageWidthPt: pWPt, pageHeightPt: pHPt } =
        dimsRef.current;

      if (mode === 'drag') {
        const t = findTouchById(e.touches, dragTouchId);
        if (!t) return;
        const dxPx = t.clientX - dragStartClientX;
        const dyPx = t.clientY - dragStartClientY;
        if (!hasPushedUndo && Math.hypot(dxPx, dyPx) < 2) return;

        e.preventDefault();
        ensureUndoPushed();

        const dx = dxPx / pW;
        const dy = dyPx / pH;
        const nextX = Math.max(-ov.width * 0.3, Math.min(1 - ov.width * 0.7, dragStartX + dx));
        const nextY = Math.max(-ov.height * 0.3, Math.min(1 - ov.height * 0.7, dragStartY + dy));
        callbacksRef.current.onUpdate({ x: nextX, y: nextY });
        return;
      }

      if (mode === 'pinch') {
        const t0 = findTouchById(e.touches, pinchId0) ?? e.touches[0];
        const t1 = findTouchById(e.touches, pinchId1) ?? e.touches[1];
        if (!t0 || !t1) return;

        e.preventDefault();
        const currDist = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
        const currAngle = Math.atan2(t1.clientY - t0.clientY, t1.clientX - t0.clientX);
        const currMidX = (t0.clientX + t1.clientX) / 2;
        const currMidY = (t0.clientY + t1.clientY) / 2;

        const scale = currDist / pinchStartDist;
        const minWPx = Math.max(22, pW * 0.04);
        const maxWPx = pW * 0.98;
        const nextW = Math.max(minWPx, Math.min(maxWPx, pinchStartW * scale));
        const nextH = nextW / ov.aspectRatio;

        const dMidX = currMidX - pinchStartMidX;
        const dMidY = currMidY - pinchStartMidY;
        const nextCenterX = pinchStartCenterX + dMidX;
        const nextCenterY = pinchStartCenterY + dMidY;

        const rawX = (nextCenterX - nextW / 2) / pW;
        const rawY = (nextCenterY - nextH / 2) / pH;
        const normW = nextW / pW;
        const normH = nextH / pH;

        const nextX = Math.max(-normW * 0.35, Math.min(1 - normW * 0.65, rawX));
        const nextY = Math.max(-normH * 0.35, Math.min(1 - normH * 0.65, rawY));

        let deltaDeg = ((currAngle - pinchStartAngle) * 180) / Math.PI;
        // Wrap delta cleanly to [-180, 180]
        deltaDeg = ((deltaDeg + 180) % 360 + 360) % 360 - 180;

        let nextRotation = pinchStartRotation;
        if (!rotationUnlocked && Math.abs(deltaDeg) > 10) {
          rotationUnlocked = true;
        }
        if (rotationUnlocked) {
          let deg = pinchStartRotation + deltaDeg;
          deg = ((deg + 180) % 360 + 360) % 360 - 180;
          const snapTargets = [-180, -90, 0, 90, 180];
          for (const target of snapTargets) {
            if (Math.abs(deg - target) < 4) {
              deg = target === -180 ? 180 : target;
              break;
            }
          }
          nextRotation = Math.round(deg * 10) / 10;
        }

        callbacksRef.current.onUpdate({
          x: nextX,
          y: nextY,
          width: normW,
          height: normH,
          rotation: nextRotation,
        });

        const wPt = Math.round(normW * pWPt);
        const hPt = Math.round(normH * pHPt);
        setGestureLabel(
          Math.abs(nextRotation) >= 1
            ? `${wPt} × ${hPt} pt · ${Math.round(nextRotation)}°`
            : `${wPt} × ${hPt} pt`
        );
      }
    };

    const onWindowTouchEnd = (e: TouchEvent) => {
      if (mode === 'idle') return;
      if (e.touches.length === 0) {
        finishGesture();
        return;
      }
      if (mode === 'pinch' && e.touches.length === 1) {
        // Transition seamlessly back to single-finger drag with zero jump
        setGestureLabel(null);
        enterDrag(e.touches[0]);
      } else if (mode === 'drag') {
        const stillDown = findTouchById(e.touches, dragTouchId);
        if (!stillDown) {
          enterDrag(e.touches[0]);
        }
      }
    };

    const attachWindowListeners = () => {
      if (listenersAttached) return;
      listenersAttached = true;
      window.addEventListener('touchstart', onWindowTouchStart, { passive: false });
      window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
      window.addEventListener('touchend', onWindowTouchEnd, { passive: true });
      window.addEventListener('touchcancel', onWindowTouchEnd, { passive: true });
    };

    const onTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.handle')) return;

      e.preventDefault();
      e.stopPropagation();

      callbacksRef.current.onSelect();
      callbacksRef.current.onGestureActiveChange?.(true);
      attachWindowListeners();

      if (e.touches.length >= 2) {
        enterPinch(e.touches[0], e.touches[1]);
      } else if (e.touches.length === 1 && mode === 'idle') {
        enterDrag(e.touches[0]);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      if (mode !== 'idle') {
        finishGesture();
      } else {
        detachWindowListeners();
      }
    };
  }, []);

  // Mouse / stylus drag (touch is handled cleanly by native multi-touch listeners above)
  const startMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect();
    onInteractionStart();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = overlay.x;
    const startY = overlay.y;

    const target = e.currentTarget as HTMLElement;
    const pointerId = e.pointerId;
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // ignore
    }

    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = (ev.clientX - startClientX) / pageWidthPx;
      const dy = (ev.clientY - startClientY) / pageHeightPx;
      const nextX = Math.max(-overlay.width * 0.25, Math.min(1 - overlay.width * 0.75, startX + dx));
      const nextY = Math.max(-overlay.height * 0.25, Math.min(1 - overlay.height * 0.75, startY + dy));
      onUpdate({ x: nextX, y: nextY });
    };

    const handleUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setGestureLabel(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const startResize = (corner: HandleCorner) => (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    onSelect();
    onInteractionStart();
    onGestureActiveChange?.(true);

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
    const pointerId = e.pointerId;
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // ignore
    }

    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dxScreen = ev.clientX - startClientX;
      const dyScreen = ev.clientY - startClientY;

      // Project screen delta onto overlay's rotated local axes
      const localDx = dxScreen * cos + dyScreen * sin;
      const localDy = -dxScreen * sin + dyScreen * cos;

      // Compute uniform scale along the diagonal so aspect ratio is locked crisply
      const unitDiagX = (sx * startW) / diagStart;
      const unitDiagY = (sy * startH) / diagStart;
      const proj = localDx * unitDiagX + localDy * unitDiagY;

      const minWPx = Math.max(22, pageWidthPx * 0.04);
      const maxWPx = pageWidthPx * 0.98;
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

    const handleUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setGestureLabel(null);
      onGestureActiveChange?.(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const startRotate = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    onSelect();
    onInteractionStart();
    onGestureActiveChange?.(true);

    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx);
    const startRotation = overlay.rotation;

    const target = e.currentTarget as HTMLElement;
    const pointerId = e.pointerId;
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // ignore
    }

    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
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

    const handleUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setGestureLabel(null);
      onGestureActiveChange?.(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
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

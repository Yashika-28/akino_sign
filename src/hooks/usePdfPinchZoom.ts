import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 3.0;

interface PendingScrollAnchor {
  sheetEl: HTMLElement;
  normX: number;
  normY: number;
  targetClientX: number;
  targetClientY: number;
}

interface UsePdfPinchZoomOptions {
  workspaceRef: React.RefObject<HTMLDivElement | null>;
  stackRef: React.RefObject<HTMLDivElement | null>;
  zoom: number;
  isOverlayGestureActiveRef: React.RefObject<boolean>;
  enabled: boolean;
  onLiveZoomDisplay?: (liveZoom: number) => void;
  onCommitZoom: (nextZoom: number) => void;
}

function getTouchDistance(t0: Touch, t1: Touch): number {
  return Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
}

function findClosestSheet(stack: HTMLElement, clientY: number): HTMLElement | null {
  const sheets = stack.querySelectorAll<HTMLElement>('.pdf-sheet');
  if (sheets.length === 0) return null;

  let best: HTMLElement = sheets[0];
  let bestDist = Infinity;

  sheets.forEach((sheet) => {
    const rect = sheet.getBoundingClientRect();
    if (clientY >= rect.top && clientY <= rect.bottom) {
      best = sheet;
      bestDist = 0;
      return;
    }
    const dist = Math.min(Math.abs(clientY - rect.top), Math.abs(clientY - rect.bottom));
    if (dist < bestDist) {
      bestDist = dist;
      best = sheet;
    }
  });

  return best;
}

export function usePdfPinchZoom({
  workspaceRef,
  stackRef,
  zoom,
  isOverlayGestureActiveRef,
  enabled,
  onLiveZoomDisplay,
  onCommitZoom,
}: UsePdfPinchZoomOptions) {
  const zoomRef = useRef(zoom);
  const onLiveZoomDisplayRef = useRef(onLiveZoomDisplay);
  const onCommitZoomRef = useRef(onCommitZoom);
  const pendingAnchorRef = useRef<PendingScrollAnchor | null>(null);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    onLiveZoomDisplayRef.current = onLiveZoomDisplay;
  }, [onLiveZoomDisplay]);

  useEffect(() => {
    onCommitZoomRef.current = onCommitZoom;
  }, [onCommitZoom]);

  // After React commits the new page dimensions for the pinched zoom level,
  // shift scrollLeft/scrollTop so the exact PDF point under the fingers stays anchored.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    const scroller = workspaceRef.current;
    if (!anchor || !scroller) return;
    pendingAnchorRef.current = null;

    if (!anchor.sheetEl.isConnected) return;
    const rect = anchor.sheetEl.getBoundingClientRect();
    const currX = rect.left + anchor.normX * rect.width;
    const currY = rect.top + anchor.normY * rect.height;

    scroller.scrollLeft = Math.max(0, scroller.scrollLeft + (currX - anchor.targetClientX));
    scroller.scrollTop = Math.max(0, scroller.scrollTop + (currY - anchor.targetClientY));
  }, [zoom, workspaceRef]);

  const cancelVisualTransform = useCallback(() => {
    const stack = stackRef.current;
    if (!stack) return;
    stack.style.transform = '';
    stack.style.transformOrigin = '';
    stack.style.willChange = '';
  }, [stackRef]);

  useEffect(() => {
    if (!enabled) return;
    const scroller = workspaceRef.current;
    const stack = stackRef.current;
    if (!scroller || !stack) return;

    let isPinching = false;
    let startDist = 1;
    let startZoom = zoomRef.current;
    let startMidX = 0;
    let startMidY = 0;
    let lastMidX = 0;
    let lastMidY = 0;
    let lastNextZoom = zoomRef.current;
    let anchorSheet: HTMLElement | null = null;
    let anchorNormX = 0.5;
    let anchorNormY = 0.5;

    const resetPinch = () => {
      isPinching = false;
      anchorSheet = null;
      cancelVisualTransform();
    };

    const startPinch = (t0: Touch, t1: Touch) => {
      startDist = Math.max(12, getTouchDistance(t0, t1));
      startZoom = zoomRef.current;
      lastNextZoom = startZoom;
      startMidX = (t0.clientX + t1.clientX) / 2;
      startMidY = (t0.clientY + t1.clientY) / 2;
      lastMidX = startMidX;
      lastMidY = startMidY;

      const stackRect = stack.getBoundingClientRect();
      const originX = startMidX - stackRect.left;
      const originY = startMidY - stackRect.top;

      anchorSheet = findClosestSheet(stack, startMidY);
      if (anchorSheet) {
        const sRect = anchorSheet.getBoundingClientRect();
        anchorNormX = sRect.width > 0 ? (startMidX - sRect.left) / sRect.width : 0.5;
        anchorNormY = sRect.height > 0 ? (startMidY - sRect.top) / sRect.height : 0.5;
      }

      stack.style.transformOrigin = `${originX}px ${originY}px`;
      stack.style.willChange = 'transform';
      isPinching = true;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      if (isOverlayGestureActiveRef.current) {
        if (isPinching) resetPinch();
        return;
      }

      // Extra guard: if either touch landed directly on an overlay item, let OverlayItem handle it.
      const t0Target = e.touches[0].target as HTMLElement | null;
      const t1Target = e.touches[1].target as HTMLElement | null;
      if (t0Target?.closest('.overlay-item') || t1Target?.closest('.overlay-item')) {
        return;
      }

      e.preventDefault();
      startPinch(e.touches[0], e.touches[1]);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isPinching) return;
      if (isOverlayGestureActiveRef.current) {
        resetPinch();
        return;
      }
      if (e.touches.length < 2) return;

      e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const currDist = Math.max(12, getTouchDistance(t0, t1));
      const currMidX = (t0.clientX + t1.clientX) / 2;
      const currMidY = (t0.clientY + t1.clientY) / 2;

      const rawZoom = startZoom * (currDist / startDist);
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, rawZoom));
      const visualScale = nextZoom / startZoom;

      const panX = currMidX - startMidX;
      const panY = currMidY - startMidY;

      stack.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${visualScale})`;
      lastMidX = currMidX;
      lastMidY = currMidY;
      lastNextZoom = nextZoom;

      onLiveZoomDisplayRef.current?.(nextZoom);
    };

    const finishPinch = (e: TouchEvent) => {
      if (!isPinching) return;
      if (e.touches.length >= 2) return;

      const committed = Number(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, lastNextZoom)).toFixed(2));
      const savedSheet = anchorSheet;
      const savedNormX = anchorNormX;
      const savedNormY = anchorNormY;
      const savedMidX = lastMidX;
      const savedMidY = lastMidY;

      resetPinch();

      if (savedSheet && Math.abs(committed - startZoom) >= 0.005) {
        pendingAnchorRef.current = {
          sheetEl: savedSheet,
          normX: savedNormX,
          normY: savedNormY,
          targetClientX: savedMidX,
          targetClientY: savedMidY,
        };
        onCommitZoomRef.current(committed);
      } else {
        onLiveZoomDisplayRef.current?.(startZoom);
      }
    };

    // Prevent iOS Safari from intercepting 2-finger pinch gestures on the PDF viewer
    const onGesturePrevent = (e: Event) => {
      e.preventDefault();
    };

    scroller.addEventListener('touchstart', onTouchStart, { passive: false });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', finishPinch, { passive: true });
    scroller.addEventListener('touchcancel', finishPinch, { passive: true });
    scroller.addEventListener('gesturestart', onGesturePrevent, { passive: false });
    scroller.addEventListener('gesturechange', onGesturePrevent, { passive: false });

    return () => {
      resetPinch();
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', finishPinch);
      scroller.removeEventListener('touchcancel', finishPinch);
      scroller.removeEventListener('gesturestart', onGesturePrevent);
      scroller.removeEventListener('gesturechange', onGesturePrevent);
    };
  }, [cancelVisualTransform, enabled, isOverlayGestureActiveRef, stackRef, workspaceRef]);
}

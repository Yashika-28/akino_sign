import { useEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import type { PdfPageMeta, PlacedOverlay } from '../types';
import { renderPdfPageToCanvas } from '../utils/pdfEngine';
import { OverlayItem } from './OverlayItem';

interface PdfPageCanvasProps {
  pdfJsDoc: pdfjsLib.PDFDocumentProxy;
  meta: PdfPageMeta;
  totalPages: number;
  baseDisplayWidth: number;
  zoom: number;
  overlays: PlacedOverlay[];
  selectedOverlayId: string | null;
  onRegisterRef: (pageIndex: number, el: HTMLElement | null) => void;
  onSelectOverlay: (id: string | null) => void;
  onInteractionStart: () => void;
  onUpdateOverlay: (id: string, patch: Partial<PlacedOverlay>) => void;
  onDropAssetOnPage: (
    assetId: string,
    pageIndex: number,
    normX: number,
    normY: number
  ) => void;
}

export function PdfPageCanvas({
  pdfJsDoc,
  meta,
  totalPages,
  baseDisplayWidth,
  zoom,
  overlays,
  selectedOverlayId,
  onRegisterRef,
  onSelectOverlay,
  onInteractionStart,
  onUpdateOverlay,
  onDropAssetOnPage,
}: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const pageWidthPx = Math.round(baseDisplayWidth * zoom);
  const pageHeightPx = Math.round((meta.height / meta.width) * pageWidthPx);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let activeTask: pdfjsLib.RenderTask | null = null;
    let isCancelled = false;

    const run = async () => {
      try {
        activeTask = await renderPdfPageToCanvas(
          pdfJsDoc,
          meta.pageIndex,
          canvas,
          pageWidthPx
        );
      } catch (err) {
        // Ignore expected render cancellation when zoom changes quickly
        if (!isCancelled && !(err instanceof Error && err.name === 'RenderingCancelledException')) {
          console.error('Page render error:', err);
        }
      }
    };

    run();

    return () => {
      isCancelled = true;
      if (activeTask) {
        try {
          activeTask.cancel();
        } catch {
          // noop
        }
      }
    };
  }, [pdfJsDoc, meta.pageIndex, pageWidthPx]);

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-akino-ink-asset-id')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDragOver) setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!sheetRef.current?.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const assetId = e.dataTransfer.getData('application/x-akino-ink-asset-id');
    if (!assetId || !sheetRef.current) return;

    const rect = sheetRef.current.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onDropAssetOnPage(assetId, meta.pageIndex, normX, normY);
  };

  return (
    <section
      className="pdf-page-block"
      ref={(el) => onRegisterRef(meta.pageIndex, el)}
      data-page-index={meta.pageIndex}
      aria-label={`Page ${meta.pageIndex + 1} of ${totalPages}`}
    >
      <div className="page-caption">
        <span>
          Page {meta.pageIndex + 1} <span className="page-caption-muted">of {totalPages}</span>
        </span>
        <span className="page-dims">
          {Math.round(meta.width)} × {Math.round(meta.height)} pt
        </span>
      </div>

      <div
        ref={sheetRef}
        className={`pdf-sheet ${isDragOver ? 'drag-over' : ''}`}
        style={{ width: `${pageWidthPx}px`, height: `${pageHeightPx}px` }}
        onClick={() => onSelectOverlay(null)}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <canvas ref={canvasRef} className="pdf-canvas" />

        <div className="overlay-layer">
          {overlays.map((overlay) => (
            <OverlayItem
              key={overlay.id}
              overlay={overlay}
              pageWidthPx={pageWidthPx}
              pageHeightPx={pageHeightPx}
              pageWidthPt={meta.width}
              pageHeightPt={meta.height}
              isSelected={overlay.id === selectedOverlayId}
              onSelect={() => onSelectOverlay(overlay.id)}
              onInteractionStart={onInteractionStart}
              onUpdate={(patch) => onUpdateOverlay(overlay.id, patch)}
            />
          ))}
        </div>

        {isDragOver && (
          <div className="drop-hint-overlay" aria-hidden="true">
            <span>Drop to place on Page {meta.pageIndex + 1}</span>
          </div>
        )}
      </div>
    </section>
  );
}

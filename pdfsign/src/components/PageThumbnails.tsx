import { useEffect, useRef } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import type { PdfPageMeta } from '../types';
import { renderPdfPageToCanvas } from '../utils/pdfEngine';

interface PageThumbnailsProps {
  pdfJsDoc: pdfjsLib.PDFDocumentProxy;
  pages: PdfPageMeta[];
  activePageIndex: number;
  overlayCountsByPage: Record<number, number>;
  onJumpToPage: (pageIndex: number) => void;
}

function ThumbnailItem({
  pdfJsDoc,
  pageIndex,
  isActive,
  overlayCount,
  onClick,
}: {
  pdfJsDoc: pdfjsLib.PDFDocumentProxy;
  pageIndex: number;
  isActive: boolean;
  overlayCount: number;
  onClick: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let activeTask: pdfjsLib.RenderTask | null = null;

    renderPdfPageToCanvas(pdfJsDoc, pageIndex, canvas, 92)
      .then((task) => {
        activeTask = task;
      })
      .catch(() => {
        // Ignore canceled renders during fast PDF switch
      });

    return () => {
      cancelled = true;
      if (cancelled && activeTask) {
        try {
          activeTask.cancel();
        } catch {
          // noop
        }
      }
    };
  }, [pdfJsDoc, pageIndex]);

  return (
    <button
      type="button"
      className={`thumb-item ${isActive ? 'active' : ''}`}
      onClick={onClick}
      aria-label={`Jump to page ${pageIndex + 1}`}
      aria-current={isActive ? 'page' : undefined}
    >
      <div className="thumb-frame">
        <canvas ref={canvasRef} />
        {overlayCount > 0 && (
          <span className="thumb-badge" title={`${overlayCount} placed item(s)`}>
            {overlayCount}
          </span>
        )}
      </div>
      <span className="thumb-label">{pageIndex + 1}</span>
    </button>
  );
}

export function PageThumbnails({
  pdfJsDoc,
  pages,
  activePageIndex,
  overlayCountsByPage,
  onJumpToPage,
}: PageThumbnailsProps) {
  if (pages.length <= 1) return null;

  return (
    <nav className="thumb-rail" aria-label="PDF pages">
      <div className="thumb-rail-title">Pages</div>
      <div className="thumb-list">
        {pages.map((p) => (
          <ThumbnailItem
            key={p.pageIndex}
            pdfJsDoc={pdfJsDoc}
            pageIndex={p.pageIndex}
            isActive={p.pageIndex === activePageIndex}
            overlayCount={overlayCountsByPage[p.pageIndex] || 0}
            onClick={() => onJumpToPage(p.pageIndex)}
          />
        ))}
      </div>
    </nav>
  );
}

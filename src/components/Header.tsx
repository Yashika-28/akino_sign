import {
  ArrowLeft,
  Download,
  FileUp,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import { MAX_ZOOM, MIN_ZOOM } from '../hooks/usePdfPinchZoom';

interface HeaderProps {
  hasPdf: boolean;
  fileName: string;
  pageCount: number;
  overlayCount: number;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  isExporting: boolean;
  onUploadClick: () => void;
  onClosePdf: () => void;
  onZoomChange: (nextZoom: number) => void;
  onFitWidth: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onExport: () => void;
}

export function Header({
  hasPdf,
  fileName,
  pageCount,
  overlayCount,
  zoom,
  canUndo,
  canRedo,
  isExporting,
  onUploadClick,
  onClosePdf,
  onZoomChange,
  onFitWidth,
  onUndo,
  onRedo,
  onExport,
}: HeaderProps) {
  return (
    <header className="studio-header">
      <div className="header-left">
        <button
          type="button"
          className={`brand ${hasPdf ? 'brand-clickable' : ''}`}
          onClick={hasPdf ? onClosePdf : undefined}
          title={hasPdf ? 'Return to PDF upload screen' : 'Akino Ink'}
          disabled={!hasPdf}
        >
          <div className="brand-mark brand-mark-logo" aria-hidden="true">
            <img src="/brand/akino-icon.png" alt="" />
          </div>
          <div className="brand-text">
            <span className="brand-name">Akino Ink</span>
            <span className="brand-sub">PDF Sign &amp; Stamp</span>
          </div>
        </button>

        {hasPdf && (
          <div className="doc-pill" title={fileName}>
            <span className="doc-name">{fileName}</span>
            <span className="doc-pages">
              {pageCount} {pageCount === 1 ? 'page' : 'pages'}
            </span>
            <button
              type="button"
              className="doc-close-btn"
              onClick={onClosePdf}
              title="Close PDF and go back to upload screen"
              aria-label="Close PDF"
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>

      {hasPdf && (
        <div className="header-center" aria-label="Document controls">
          <div className="control-group">
            <button
              type="button"
              className="icon-btn"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
            >
              <Undo2 size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
            >
              <Redo2 size={16} />
            </button>
          </div>

          <span className="toolbar-divider" aria-hidden="true" />

          <div className="control-group zoom-group">
            <button
              type="button"
              className="icon-btn"
              onClick={() => onZoomChange(Math.max(MIN_ZOOM, Number((zoom - 0.15).toFixed(2))))}
              disabled={zoom <= MIN_ZOOM}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus size={15} />
            </button>
            <button
              type="button"
              className="zoom-readout"
              onClick={onFitWidth}
              title="Fit page width"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onZoomChange(Math.min(MAX_ZOOM, Number((zoom + 0.15).toFixed(2))))}
              disabled={zoom >= MAX_ZOOM}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onFitWidth}
              title="Fit page width"
              aria-label="Fit page width"
            >
              <Maximize2 size={14} />
            </button>
          </div>
        </div>
      )}

      <div className="header-right">
        {hasPdf && (
          <button
            type="button"
            className="btn btn-ghost header-btn-back"
            onClick={onClosePdf}
            title="Go back to choose another PDF"
            aria-label="Back to upload"
          >
            <ArrowLeft size={15} />
            <span className="btn-label-desktop">Back</span>
          </button>
        )}

        <button
          type="button"
          className="btn btn-ghost header-btn-change"
          onClick={onUploadClick}
          title={hasPdf ? 'Change PDF' : 'Upload PDF'}
          aria-label={hasPdf ? 'Change PDF' : 'Upload PDF'}
        >
          <FileUp size={16} />
          <span className={hasPdf ? 'btn-label-desktop' : ''}>
            {hasPdf ? 'Change PDF' : 'Upload PDF'}
          </span>
        </button>

        {hasPdf && (
          <button
            type="button"
            className="btn btn-primary header-btn-download"
            onClick={onExport}
            disabled={isExporting}
          >
            {isExporting ? (
              <Loader2 size={16} className="spin" />
            ) : (
              <Download size={16} />
            )}
            <span className="btn-label-desktop">{isExporting ? 'Exporting…' : 'Download PDF'}</span>
            <span className="btn-label-mobile">{isExporting ? '…' : 'Save'}</span>
            {!isExporting && overlayCount > 0 && (
              <span className="btn-count">{overlayCount}</span>
            )}
          </button>
        )}
      </div>
    </header>
  );
}

import { useState } from 'react';
import { FileText, FileUp, ShieldCheck } from 'lucide-react';
import type { AssetItem } from '../types';

interface EmptyDropzoneProps {
  stockAssets: AssetItem[];
  onPdfFileSelected: (file: File) => void;
  onUploadClick: () => void;
}

export function EmptyDropzone({
  stockAssets,
  onPdfFileSelected,
  onUploadClick,
}: EmptyDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onPdfFileSelected(file);
    }
  };

  const previewItems = stockAssets.slice(0, 6);

  return (
    <div
      className="empty-stage"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className={`dropzone-card ${isDragging ? 'dragging' : ''}`}>
        <div className="dropzone-emblem" aria-hidden="true">
          <FileText size={28} strokeWidth={1.6} />
        </div>

        <h1 className="dropzone-title">Sign &amp; stamp any PDF cleanly</h1>
        <p className="dropzone-desc">
          Upload a PDF, place your Akino signatures and official company stamp anywhere across
          pages, then export a crisp, print-ready document.
        </p>

        <div className="dropzone-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onUploadClick}>
            <FileUp size={18} />
            <span>Upload PDF document</span>
          </button>
        </div>

        <p className="dropzone-subhint">or drag and drop a .pdf file anywhere in this area</p>

        <div className="privacy-pill">
          <ShieldCheck size={14} />
          <span>100% private — processed locally in your browser, never uploaded</span>
        </div>

        {previewItems.length > 0 && (
          <div className="stock-strip" aria-label="Ready-to-use stock assets">
            <div className="stock-strip-label">Akino stock library</div>
            <div className="stock-strip-items">
              {previewItems.map((item) => (
                <div key={item.id} className="stock-chip" title={item.name}>
                  <img src={item.src} alt={item.name} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

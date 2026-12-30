export type AssetCategory = 'signature' | 'stamp';

export interface AssetItem {
  id: string;
  name: string;
  category: AssetCategory;
  /** URL or data URL used for preview and export */
  src: string;
  /** Natural image aspect ratio (width / height) */
  aspectRatio: number;
  /** Default rendered width in ratio of a standard page width (~612pt), or px at 100% */
  defaultWidthRatio: number;
  /** Whether this item came from /public/stock or was uploaded by the user */
  source: 'stock' | 'custom';
  /** MIME type hint when known */
  mimeType?: string;
}

export interface PlacedOverlay {
  id: string;
  assetId: string;
  assetName: string;
  category: AssetCategory;
  src: string;
  /** 0-based page index */
  pageIndex: number;
  /** Left edge normalized [0..1] of displayed page width */
  x: number;
  /** Top edge normalized [0..1] of displayed page height */
  y: number;
  /** Width normalized [0..1] of displayed page width */
  width: number;
  /** Height normalized [0..1] of displayed page height */
  height: number;
  /** Clockwise rotation in degrees around center */
  rotation: number;
  /** Opacity [0.15..1] */
  opacity: number;
  /** Aspect ratio (visual pixel width / height) */
  aspectRatio: number;
}

export interface PdfPageMeta {
  pageIndex: number;
  /** Displayed width in PDF points (after page rotation) */
  width: number;
  /** Displayed height in PDF points (after page rotation) */
  height: number;
  rotation: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export interface StockManifestEntry {
  id: string;
  name: string;
  file: string;
  defaultWidth?: number;
}

export interface StockManifest {
  signatures: StockManifestEntry[];
  stamps: StockManifestEntry[];
}

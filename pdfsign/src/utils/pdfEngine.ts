import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, degrees, type PDFImage } from 'pdf-lib';
import type { PdfPageMeta, PlacedOverlay } from '../types';
import { imageSourceToEmbeddableBytes } from './imageUtils';

// Bundle the pdf.js worker locally with Vite so rendering works 100% offline
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface LoadedPdfHandle {
  pdfJsDoc: pdfjsLib.PDFDocumentProxy;
  pages: PdfPageMeta[];
  rawBytes: Uint8Array;
}

/**
 * Loads a PDF from raw bytes using pdf.js and reads displayed dimensions for every page.
 */
export async function loadPdfDocument(bytes: Uint8Array): Promise<LoadedPdfHandle> {
  // Clone bytes because pdf.js may transfer/detach the underlying ArrayBuffer in its worker
  const copyForPdfJs = bytes.slice();
  const copyForExport = bytes.slice();

  const loadingTask = pdfjsLib.getDocument({ data: copyForPdfJs });
  const pdfJsDoc = await loadingTask.promise;

  const pages: PdfPageMeta[] = [];
  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    pages.push({
      pageIndex: i - 1,
      width: viewport.width,
      height: viewport.height,
      rotation: ((page.rotate % 360) + 360) % 360,
    });
  }

  return { pdfJsDoc, pages, rawBytes: copyForExport };
}

/**
 * Renders a single PDF page onto a canvas element crisply with HiDPI scaling.
 */
export async function renderPdfPageToCanvas(
  pdfJsDoc: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  cssWidth: number
): Promise<pdfjsLib.RenderTask> {
  const page = await pdfJsDoc.getPage(pageIndex + 1);
  const baseViewport = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const scale = (cssWidth / baseViewport.width) * dpr;
  const viewport = page.getViewport({ scale });

  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${Math.round((baseViewport.height / baseViewport.width) * cssWidth)}px`;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not initialize canvas context');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const task = page.render({
    canvasContext: ctx,
    viewport,
  });

  await task.promise;
  return task;
}

/**
 * Maps a placed overlay's normalized visual coordinates (top-left origin in displayed space)
 * into pdf-lib's unrotated user-space bottom-left anchor & counter-clockwise rotation angle.
 * Correctly handles CropBox offsets and all PDF page rotations (0, 90, 180, 270).
 */
function mapOverlayToPdfSpace(
  overlay: PlacedOverlay,
  cropBox: { x: number; y: number; width: number; height: number },
  pageRotationDeg: number
): { x: number; y: number; width: number; height: number; rotateDeg: number } {
  const rot = ((Math.round(pageRotationDeg) % 360) + 360) % 360;
  const W = cropBox.width;
  const H = cropBox.height;
  const ox = cropBox.x;
  const oy = cropBox.y;

  const dispW = rot === 90 || rot === 270 ? H : W;
  const dispH = rot === 90 || rot === 270 ? W : H;

  const dw = overlay.width * dispW;
  const dh = overlay.height * dispH;

  // Overlay center in displayed space (origin bottom-left, +u right, +v up)
  const u = (overlay.x + overlay.width / 2) * dispW;
  const v = dispH - (overlay.y + overlay.height / 2) * dispH;

  // CSS rotation is clockwise; standard math angle is counter-clockwise
  const theta = (-overlay.rotation * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);

  // Bottom-left corner of the rotated overlay in displayed space
  const blU = u - (dw / 2) * cos + (dh / 2) * sin;
  const blV = v - (dw / 2) * sin - (dh / 2) * cos;

  let px: number;
  let py: number;
  let phi: number;

  if (rot === 90) {
    px = ox + W - blV;
    py = oy + blU;
    phi = 90;
  } else if (rot === 180) {
    px = ox + W - blU;
    py = oy + H - blV;
    phi = 180;
  } else if (rot === 270) {
    px = ox + blV;
    py = oy + H - blU;
    phi = -90;
  } else {
    px = ox + blU;
    py = oy + blV;
    phi = 0;
  }

  return {
    x: px,
    y: py,
    width: dw,
    height: dh,
    rotateDeg: phi - overlay.rotation,
  };
}

/**
 * Exports a new PDF preserving all original vector content, text, and resolution,
 * with every placed signature and stamp embedded crisply at exact coordinates.
 */
export async function exportSignedPdf(
  originalPdfBytes: Uint8Array,
  overlays: PlacedOverlay[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(originalPdfBytes.slice(), {
    ignoreEncryption: false,
  });

  // Cache embedded PDFImage objects by src URL so repeated stamps only embed once
  const imageCache = new Map<string, PDFImage>();

  const pages = pdfDoc.getPages();

  for (const overlay of overlays) {
    const page = pages[overlay.pageIndex];
    if (!page) continue;

    let pdfImage = imageCache.get(overlay.src);
    if (!pdfImage) {
      const { bytes, format } = await imageSourceToEmbeddableBytes(overlay.src);
      pdfImage = format === 'jpg' ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);
      imageCache.set(overlay.src, pdfImage);
    }

    const cropBox = page.getCropBox();
    const pageRotation = page.getRotation().angle;
    const mapped = mapOverlayToPdfSpace(overlay, cropBox, pageRotation);

    page.drawImage(pdfImage, {
      x: mapped.x,
      y: mapped.y,
      width: mapped.width,
      height: mapped.height,
      rotate: degrees(mapped.rotateDeg),
      opacity: Math.max(0.05, Math.min(1, overlay.opacity)),
    });
  }

  return await pdfDoc.save();
}

/**
 * Triggers a browser download for a Uint8Array PDF file.
 */
export function downloadPdfBytes(bytes: Uint8Array, originalFilename: string): void {
  const cleanName = originalFilename.replace(/\.pdf$/i, '') || 'document';
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cleanName}-signed.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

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

// Track active render tasks per visible canvas so overlapping renders are ALWAYS cancelled
const activeTasksByCanvas = new WeakMap<HTMLCanvasElement, pdfjsLib.RenderTask>();
// Track monotonic render token per canvas so only the latest requested render blits to screen
const renderTokenByCanvas = new WeakMap<HTMLCanvasElement, number>();

// Safe max canvas area (~12MP) to avoid iOS Safari silent blank/corrupt canvases
const MAX_CANVAS_PIXELS = 12_000_000;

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
    const rotation = ((page.rotate % 360) + 360) % 360;
    const viewport = page.getViewport({ scale: 1, rotation });
    pages.push({
      pageIndex: i - 1,
      width: viewport.width,
      height: viewport.height,
      rotation,
    });
  }

  return { pdfJsDoc, pages, rawBytes: copyForExport };
}

/**
 * Cancels any in-flight pdf.js render task associated with the given canvas element.
 */
export function cancelCanvasRender(canvas: HTMLCanvasElement): void {
  const prev = activeTasksByCanvas.get(canvas);
  if (prev) {
    activeTasksByCanvas.delete(canvas);
    try {
      prev.cancel();
    } catch {
      // ignore
    }
  }
  // Invalidate any pending async draw so stale offscreen buffers never overwrite the canvas
  renderTokenByCanvas.set(canvas, (renderTokenByCanvas.get(canvas) ?? 0) + 1);
}

/**
 * Renders a single PDF page onto a fresh offscreen canvas first, then blits it atomically
 * onto the visible target canvas. This prevents concurrent pdf.js render calls from ever
 * sharing/corrupting the 2D context transform matrix (which causes flipped/inverted pages)
 * and eliminates flickering during zoom changes.
 */
export async function renderPdfPageToCanvas(
  pdfJsDoc: pdfjsLib.PDFDocumentProxy,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  cssWidth: number
): Promise<void> {
  // Cancel any earlier render on this canvas & bump its generation token
  cancelCanvasRender(canvas);
  const myToken = (renderTokenByCanvas.get(canvas) ?? 0) + 1;
  renderTokenByCanvas.set(canvas, myToken);

  const page = await pdfJsDoc.getPage(pageIndex + 1);
  if (renderTokenByCanvas.get(canvas) !== myToken) return;

  const rotation = ((page.rotate % 360) + 360) % 360;
  const baseViewport = page.getViewport({ scale: 1, rotation });
  const cssHeight = Math.max(1, Math.round((baseViewport.height / baseViewport.width) * cssWidth));

  // Clamp HiDPI factor and total pixel count for mobile stability (especially iOS Safari)
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let pixelW = Math.max(1, Math.floor(cssWidth * dpr));
  let pixelH = Math.max(1, Math.floor(cssHeight * dpr));
  if (pixelW * pixelH > MAX_CANVAS_PIXELS) {
    const down = Math.sqrt(MAX_CANVAS_PIXELS / (pixelW * pixelH));
    dpr *= down;
    pixelW = Math.max(1, Math.floor(cssWidth * dpr));
    pixelH = Math.max(1, Math.floor(cssHeight * dpr));
  }

  const scale = (pixelW / baseViewport.width);
  const viewport = page.getViewport({ scale, rotation });

  // Render onto an isolated offscreen canvas so no two pdf.js tasks ever share a ctx
  const offscreen = document.createElement('canvas');
  offscreen.width = Math.max(1, Math.floor(viewport.width));
  offscreen.height = Math.max(1, Math.floor(viewport.height));

  const offCtx = offscreen.getContext('2d', { alpha: false });
  if (!offCtx) throw new Error('Could not initialize offscreen canvas context');

  offCtx.setTransform(1, 0, 0, 1, 0, 0);
  offCtx.fillStyle = '#ffffff';
  offCtx.fillRect(0, 0, offscreen.width, offscreen.height);

  const task = page.render({
    canvasContext: offCtx,
    viewport,
  });

  // Register immediately so cancellation works synchronously while rendering
  activeTasksByCanvas.set(canvas, task);

  try {
    await task.promise;
  } finally {
    if (activeTasksByCanvas.get(canvas) === task) {
      activeTasksByCanvas.delete(canvas);
    }
  }

  // Only blit if this is still the latest requested render for this canvas
  if (renderTokenByCanvas.get(canvas) !== myToken) return;

  canvas.width = offscreen.width;
  canvas.height = offscreen.height;
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(offscreen, 0, 0);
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

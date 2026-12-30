export interface LoadedImageInfo {
  width: number;
  height: number;
  aspectRatio: number;
}

/**
 * Loads an image URL/data URL into an HTMLImageElement and returns dimensions.
 */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src.slice(0, 64)}`));
    img.src = src;
  });
}

export async function getImageInfo(src: string): Promise<LoadedImageInfo> {
  const img = await loadImageElement(src);
  const width = img.naturalWidth || img.width || 300;
  const height = img.naturalHeight || img.height || 120;
  return {
    width,
    height,
    aspectRatio: height > 0 ? width / height : 1,
  };
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Converts light/white paper background pixels to transparent alpha so scanned
 * signatures and stamps sit cleanly over PDF text without a white rectangle.
 * Preserves dark and colored ink with smooth anti-aliased edge feathering.
 */
export async function removeWhiteBackground(
  src: string,
  threshold = 232,
  softness = 34
): Promise<{ dataUrl: string; aspectRatio: number }> {
  const img = await loadImageElement(src);
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || 600) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || 240) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.drawImage(img, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const d = imageData.data;

  const low = threshold - softness;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) continue;

    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];

    // Perceived luminance + neutral-whiteness check so bright colored stamps aren't wiped out
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxCh = Math.max(r, g, b);
    const minCh = Math.min(r, g, b);
    const saturation = maxCh === 0 ? 0 : (maxCh - minCh) / maxCh;

    // Neutral light pixels fade out smoothly
    if (saturation < 0.22 && lum >= low) {
      if (lum >= threshold) {
        d[i + 3] = 0;
      } else {
        const factor = (threshold - lum) / softness;
        d[i + 3] = Math.round(a * factor * factor);
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  // Auto-trim excess transparent margin so placement handles wrap tightly around ink
  const trimmed = trimTransparentCanvas(canvas);
  return {
    dataUrl: trimmed.toDataURL('image/png'),
    aspectRatio: trimmed.height > 0 ? trimmed.width / trimmed.height : 1,
  };
}

/**
 * Crops excess transparent padding around an image canvas while leaving a tiny border.
 */
function trimTransparentCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext('2d');
  if (!ctx) return source;
  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return source;

  const pad = Math.round(Math.max(4, Math.min(width, height) * 0.02));
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const outCtx = out.getContext('2d');
  if (!outCtx) return source;
  outCtx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

/**
 * Converts any image URL/data URL (including SVG and WebP) to high-resolution PNG bytes
 * suitable for crisp pdf-lib embedding. If the source is already a PNG or JPEG data URL
 * or file, returns the raw bytes directly to avoid unnecessary re-encoding.
 */
export async function imageSourceToEmbeddableBytes(src: string): Promise<{
  bytes: Uint8Array;
  format: 'png' | 'jpg';
}> {
  if (src.startsWith('data:image/jpeg;base64,') || src.startsWith('data:image/jpg;base64,')) {
    return { bytes: dataUrlToBytes(src), format: 'jpg' };
  }
  if (src.startsWith('data:image/png;base64,')) {
    return { bytes: dataUrlToBytes(src), format: 'png' };
  }

  // Rasterize SVG, WebP, or relative URLs at crisp high resolution
  const isSvg =
    src.startsWith('data:image/svg+xml') || src.toLowerCase().split('?')[0].endsWith('.svg');

  if (!isSvg && !src.startsWith('data:')) {
    try {
      const resp = await fetch(src);
      if (resp.ok) {
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        const buf = new Uint8Array(await resp.arrayBuffer());
        if (contentType.includes('jpeg') || contentType.includes('jpg')) {
          return { bytes: buf, format: 'jpg' };
        }
        if (contentType.includes('png')) {
          return { bytes: buf, format: 'png' };
        }
      }
    } catch {
      // Fall through to canvas rasterization
    }
  }

  const img = await loadImageElement(src);
  const natW = img.naturalWidth || 400;
  const natH = img.naturalHeight || 160;
  // Render vector assets at ~3x / at least 900px wide for razor-sharp print PDF output
  const targetWidth = isSvg ? Math.max(960, Math.min(2000, natW * 3)) : Math.min(1800, natW);
  const scale = targetWidth / natW;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(natW * scale));
  canvas.height = Math.max(1, Math.round(natH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const pngDataUrl = canvas.toDataURL('image/png');
  return { bytes: dataUrlToBytes(pngDataUrl), format: 'png' };
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Downscales an image if very large so storing custom stock assets in localStorage stays fast.
 */
export async function optimizeCustomAssetDataUrl(dataUrl: string): Promise<{
  dataUrl: string;
  aspectRatio: number;
}> {
  const img = await loadImageElement(dataUrl);
  const natW = img.naturalWidth || 400;
  const natH = img.naturalHeight || 160;
  const maxDim = 1200;

  if (
    Math.max(natW, natH) <= maxDim &&
    (dataUrl.startsWith('data:image/png') || dataUrl.startsWith('data:image/jpeg'))
  ) {
    return {
      dataUrl,
      aspectRatio: natH > 0 ? natW / natH : 1,
    };
  }

  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(natW * scale));
  canvas.height = Math.max(1, Math.round(natH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    aspectRatio: natH > 0 ? natW / natH : 1,
  };
}

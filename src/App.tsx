import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import { MAX_ZOOM, MIN_ZOOM, usePdfPinchZoom } from './hooks/usePdfPinchZoom';
import type {
  AssetCategory,
  AssetItem,
  PdfPageMeta,
  PlacedOverlay,
  StockManifest,
  ToastMessage,
} from './types';
import {
  getImageInfo,
  optimizeCustomAssetDataUrl,
  readFileAsDataUrl,
  removeWhiteBackground,
} from './utils/imageUtils';
import { downloadPdfBytes, exportSignedPdf, loadPdfDocument } from './utils/pdfEngine';
import { Header } from './components/Header';
import { AssetSidebar } from './components/AssetSidebar';
import { PageThumbnails } from './components/PageThumbnails';
import { PdfPageCanvas } from './components/PdfPageCanvas';
import { SelectionToolbar } from './components/SelectionToolbar';
import { EmptyDropzone } from './components/EmptyDropzone';
import { SplashScreen } from './components/SplashScreen';

const CUSTOM_ASSETS_STORAGE_KEY = 'akino-ink:custom-assets:v1';
const BASE_PAGE_DISPLAY_WIDTH = 740;
const MAX_HISTORY_STEPS = 50;

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadSavedCustomAssets(): AssetItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_ASSETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [stockAssets, setStockAssets] = useState<AssetItem[]>([]);
  const [customAssets, setCustomAssets] = useState<AssetItem[]>(() => loadSavedCustomAssets());
  const [activeTab, setActiveTab] = useState<AssetCategory>('signature');
  const [mobileLibraryOpen, setMobileLibraryOpen] = useState(false);
  const [isUploadingAsset, setIsUploadingAsset] = useState(false);

  const [pdfFileName, setPdfFileName] = useState<string>('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfJsDoc, setPdfJsDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PdfPageMeta[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [zoom, setZoom] = useState(1);

  const [overlays, setOverlays] = useState<PlacedOverlay[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<PlacedOverlay[][]>([]);
  const [redoStack, setRedoStack] = useState<PlacedOverlay[][]>([]);

  const [isExporting, setIsExporting] = useState(false);
  const [isDraggingPdfOverWindow, setIsDraggingPdfOverWindow] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const stackRef = useRef<HTMLDivElement | null>(null);
  const mobileZoomReadoutRef = useRef<HTMLButtonElement | null>(null);
  const isOverlayGestureActiveRef = useRef(false);
  const pageRefs = useRef<Record<number, HTMLElement | null>>({});
  const overlaysRef = useRef<PlacedOverlay[]>(overlays);
  const toastCounter = useRef(1);

  const handleOverlayGestureActiveChange = useCallback((active: boolean) => {
    isOverlayGestureActiveRef.current = active;
  }, []);

  const handleLiveZoomDisplay = useCallback((liveZoom: number) => {
    if (mobileZoomReadoutRef.current) {
      mobileZoomReadoutRef.current.textContent = `${Math.round(liveZoom * 100)}%`;
    }
  }, []);

  usePdfPinchZoom({
    workspaceRef,
    stackRef,
    zoom,
    isOverlayGestureActiveRef,
    enabled: Boolean(pdfJsDoc),
    onLiveZoomDisplay: handleLiveZoomDisplay,
    onCommitZoom: setZoom,
  });

  useEffect(() => {
    overlaysRef.current = overlays;
  }, [overlays]);

  const allAssets = useMemo(
    () => [...stockAssets, ...customAssets],
    [stockAssets, customAssets]
  );

  const selectedOverlay = useMemo(
    () => overlays.find((o) => o.id === selectedOverlayId) ?? null,
    [overlays, selectedOverlayId]
  );

  const overlayCountsByPage = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const o of overlays) {
      counts[o.pageIndex] = (counts[o.pageIndex] || 0) + 1;
    }
    return counts;
  }, [overlays]);

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      const id = toastCounter.current++;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Load built-in stock signatures & stamps from /public/stock/manifest.json
  useEffect(() => {
    let cancelled = false;
    const loadManifest = async () => {
      try {
        const res = await fetch('/stock/manifest.json');
        if (!res.ok) throw new Error('Stock manifest not found');
        const manifest: StockManifest = await res.json();

        const buildItems = async (
          entries: StockManifest['signatures'],
          category: AssetCategory
        ): Promise<AssetItem[]> => {
          return Promise.all(
            entries.map(async (entry) => {
              let aspectRatio = category === 'signature' ? 2.8 : 2.1;
              try {
                const info = await getImageInfo(entry.file);
                aspectRatio = info.aspectRatio;
              } catch {
                // Keep sensible fallback ratio
              }
              const defaultWidthRatio = entry.defaultWidth
                ? Math.max(0.1, Math.min(0.48, entry.defaultWidth / 612))
                : category === 'signature'
                  ? 0.28
                  : 0.24;
              return {
                id: entry.id,
                name: entry.name,
                category,
                src: entry.file,
                aspectRatio,
                defaultWidthRatio,
                source: 'stock' as const,
              };
            })
          );
        };

        const [sigs, stamps] = await Promise.all([
          buildItems(manifest.signatures || [], 'signature'),
          buildItems(manifest.stamps || [], 'stamp'),
        ]);

        if (!cancelled) {
          setStockAssets([...sigs, ...stamps]);
        }
      } catch (err) {
        console.warn('Could not load stock manifest:', err);
      }
    };

    loadManifest();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist user-uploaded custom stock images in localStorage
  const persistCustomAssets = useCallback(
    (next: AssetItem[]) => {
      setCustomAssets(next);
      try {
        localStorage.setItem(CUSTOM_ASSETS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        showToast('Saved for this session (browser storage is full)', 'info');
      }
    },
    [showToast]
  );

  // History helpers
  const pushUndoSnapshot = useCallback((snapshot?: PlacedOverlay[]) => {
    const snap = (snapshot ?? overlaysRef.current).map((item) => ({ ...item }));
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY_STEPS - 1)), snap]);
    setRedoStack([]);
  }, []);

  const commitOverlays = useCallback(
    (updater: (prev: PlacedOverlay[]) => PlacedOverlay[]) => {
      setOverlays((prev) => {
        pushUndoSnapshot(prev);
        return updater(prev);
      });
    },
    [pushUndoSnapshot]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const previous = prevUndo[prevUndo.length - 1];
      setRedoStack((prevRedo) => [
        ...prevRedo.slice(-(MAX_HISTORY_STEPS - 1)),
        overlaysRef.current.map((o) => ({ ...o })),
      ]);
      setOverlays(previous);
      setSelectedOverlayId((curr) =>
        previous.some((o) => o.id === curr) ? curr : null
      );
      return prevUndo.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[prevRedo.length - 1];
      setUndoStack((prevUndo) => [
        ...prevUndo.slice(-(MAX_HISTORY_STEPS - 1)),
        overlaysRef.current.map((o) => ({ ...o })),
      ]);
      setOverlays(next);
      setSelectedOverlayId((curr) =>
        next.some((o) => o.id === curr) ? curr : null
      );
      return prevRedo.slice(0, -1);
    });
  }, []);

  // Cleanup previous pdf.js doc on unmount or replacement
  useEffect(() => {
    return () => {
      if (pdfJsDoc) {
        pdfJsDoc.destroy().catch(() => {});
      }
    };
  }, [pdfJsDoc]);

  const computeFitWidthZoom = useCallback(() => {
    const scroller = workspaceRef.current;
    const isPhone = window.innerWidth <= 768;
    const horizontalPadding = isPhone ? 20 : 88;
    const rawAvail = scroller && scroller.clientWidth > 0
      ? scroller.clientWidth - horizontalPadding
      : isPhone
        ? window.innerWidth - horizontalPadding
        : window.innerWidth - 384;
    const avail = Math.max(180, rawAvail);
    return Math.max(MIN_ZOOM, Math.min(1.25, Number((avail / BASE_PAGE_DISPLAY_WIDTH).toFixed(2))));
  }, []);

  const computeFitPageZoom = useCallback(() => {
    const scroller = workspaceRef.current;
    const meta = pages[activePageIndex] ?? pages[0];
    if (!meta) return computeFitWidthZoom();

    const widthZoom = computeFitWidthZoom();
    const isPhone = window.innerWidth <= 768;
    const verticalPadding = isPhone ? 56 : 96;
    const availH = scroller && scroller.clientHeight > 0
      ? scroller.clientHeight - verticalPadding
      : Math.max(240, window.innerHeight - 200);
    const pageDisplayHeightAtUnitZoom = BASE_PAGE_DISPLAY_WIDTH * (meta.height / meta.width);
    const heightZoom = availH / pageDisplayHeightAtUnitZoom;

    return Math.max(
      MIN_ZOOM,
      Math.min(widthZoom, Number(heightZoom.toFixed(2)))
    );
  }, [activePageIndex, computeFitWidthZoom, pages]);

  const handleToggleMobileFit = useCallback(() => {
    const fitWidth = computeFitWidthZoom();
    const fitPage = computeFitPageZoom();
    // Toggle between fitting full page vertically and fitting full page width
    if (Math.abs(zoom - fitPage) < 0.04 || fitPage >= fitWidth - 0.02) {
      setZoom(fitWidth);
    } else {
      setZoom(fitPage);
    }
  }, [computeFitPageZoom, computeFitWidthZoom, zoom]);

  const isNearFitWidth = useMemo(() => {
    if (!pdfJsDoc) return false;
    const isPhone = typeof window !== 'undefined' && window.innerWidth <= 768;
    const availW = (workspaceRef.current?.clientWidth || window.innerWidth) - (isPhone ? 20 : 88);
    const fitW = Math.max(MIN_ZOOM, Math.min(1.25, availW / BASE_PAGE_DISPLAY_WIDTH));
    return zoom >= fitW - 0.05;
  }, [pdfJsDoc, zoom]);

  const openPdfFromBytes = useCallback(
    async (bytes: Uint8Array, name: string) => {
      try {
        const loaded = await loadPdfDocument(bytes);
        // Set zoom synchronously BEFORE mounting canvases so Page 1 renders once at exact size
        const initialZoom = computeFitWidthZoom();
        setZoom(initialZoom);
        setPdfJsDoc(loaded.pdfJsDoc);
        setPdfBytes(loaded.rawBytes);
        setPages(loaded.pages);
        setPdfFileName(name);
        setActivePageIndex(0);
        setOverlays([]);
        setSelectedOverlayId(null);
        setMobileLibraryOpen(false);
        setUndoStack([]);
        setRedoStack([]);
        pageRefs.current = {};

        window.requestAnimationFrame(() => {
          workspaceRef.current?.scrollTo({ top: 0, left: 0 });
        });

        showToast(
          `Loaded "${name}" (${loaded.pages.length} ${loaded.pages.length === 1 ? 'page' : 'pages'})`,
          'success'
        );
      } catch (err) {
        console.error(err);
        showToast('Could not open this PDF. It may be corrupted or password-protected.', 'error');
      }
    },
    [computeFitWidthZoom, showToast]
  );

  // Re-fit page width cleanly on phone orientation change or significant viewport resize
  useEffect(() => {
    if (!pdfJsDoc) return;
    let lastWidth = window.innerWidth;
    const onResize = () => {
      if (Math.abs(window.innerWidth - lastWidth) > 40) {
        lastWidth = window.innerWidth;
        setZoom(computeFitWidthZoom());
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [computeFitWidthZoom, pdfJsDoc]);

  const handleClosePdf = useCallback(() => {
    setPdfJsDoc(null);
    setPdfBytes(null);
    setPages([]);
    setPdfFileName('');
    setActivePageIndex(0);
    setOverlays([]);
    setSelectedOverlayId(null);
    setMobileLibraryOpen(false);
    setUndoStack([]);
    setRedoStack([]);
    setZoom(1);
    pageRefs.current = {};
    if (pdfInputRef.current) {
      pdfInputRef.current.value = '';
    }
  }, []);

  const handlePdfFile = useCallback(
    async (file: File) => {
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        showToast('Please choose a valid .pdf file.', 'error');
        return;
      }
      const buffer = await file.arrayBuffer();
      await openPdfFromBytes(new Uint8Array(buffer), file.name);
    },
    [openPdfFromBytes, showToast]
  );

  // Track which page is currently most visible in the scroll viewport
  useEffect(() => {
    const root = workspaceRef.current;
    if (!root || pages.length === 0) return;

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idx = Number((entry.target as HTMLElement).dataset.pageIndex);
          if (!Number.isNaN(idx)) {
            ratios.set(idx, entry.intersectionRatio);
          }
        }
        let bestIdx = 0;
        let bestRatio = -1;
        ratios.forEach((ratio, idx) => {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestIdx = idx;
          }
        });
        if (bestRatio > 0) {
          setActivePageIndex(bestIdx);
        }
      },
      { root, threshold: [0.1, 0.25, 0.5, 0.75] }
    );

    pages.forEach((p) => {
      const el = pageRefs.current[p.pageIndex];
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [pages]);

  const handleJumpToPage = useCallback((pageIndex: number) => {
    const el = pageRefs.current[pageIndex];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActivePageIndex(pageIndex);
    }
  }, []);

  // Place an asset either centered on active page or dropped at exact coordinates
  const placeAsset = useCallback(
    (asset: AssetItem, pageIndex: number, centerNormX = 0.5, centerNormY = 0.55) => {
      const meta = pages[pageIndex];
      if (!meta) return;

      const pageRatio = meta.width / meta.height; // visual width / height
      const w = asset.defaultWidthRatio;
      const h = (w * pageRatio) / asset.aspectRatio;

      // Slight stagger when clicking repeatedly at the default spot
      const existingOnPage = overlaysRef.current.filter((o) => o.pageIndex === pageIndex).length;
      const jitter = centerNormX === 0.5 && centerNormY === 0.55 ? (existingOnPage % 4) * 0.025 : 0;

      const x = Math.max(0.02, Math.min(0.98 - w, centerNormX - w / 2 + jitter));
      const y = Math.max(0.02, Math.min(0.98 - h, centerNormY - h / 2 + jitter));

      const overlay: PlacedOverlay = {
        id: createId('ov'),
        assetId: asset.id,
        assetName: asset.name,
        category: asset.category,
        src: asset.src,
        pageIndex,
        x,
        y,
        width: w,
        height: h,
        rotation: 0,
        opacity: asset.category === 'stamp' ? 0.92 : 1,
        aspectRatio: asset.aspectRatio,
      };

      commitOverlays((prev) => [...prev, overlay]);
      setSelectedOverlayId(overlay.id);
    },
    [commitOverlays, pages]
  );

  const handleDropAssetOnPage = useCallback(
    (assetId: string, pageIndex: number, normX: number, normY: number) => {
      const asset = allAssets.find((a) => a.id === assetId);
      if (asset) {
        placeAsset(asset, pageIndex, normX, normY);
      }
    },
    [allAssets, placeAsset]
  );

  const handleUploadCustomAsset = useCallback(
    async (file: File, category: AssetCategory, stripWhiteBg: boolean) => {
      setIsUploadingAsset(true);
      try {
        const rawDataUrl = await readFileAsDataUrl(file);
        const isSvg =
          file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

        let finalDataUrl = rawDataUrl;
        let aspectRatio = category === 'signature' ? 2.6 : 1.6;

        if (stripWhiteBg && !isSvg) {
          const cleaned = await removeWhiteBackground(rawDataUrl);
          finalDataUrl = cleaned.dataUrl;
          aspectRatio = cleaned.aspectRatio;
        } else if (!isSvg) {
          const optimized = await optimizeCustomAssetDataUrl(rawDataUrl);
          finalDataUrl = optimized.dataUrl;
          aspectRatio = optimized.aspectRatio;
        } else {
          const info = await getImageInfo(rawDataUrl);
          aspectRatio = info.aspectRatio;
        }

        const cleanName =
          file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .trim()
            .slice(0, 28) || (category === 'signature' ? 'My Signature' : 'My Stamp');

        const newAsset: AssetItem = {
          id: createId('custom'),
          name: cleanName,
          category,
          src: finalDataUrl,
          aspectRatio,
          defaultWidthRatio: category === 'signature' ? 0.28 : 0.24,
          source: 'custom',
          mimeType: file.type,
        };

        persistCustomAssets([newAsset, ...customAssets]);
        showToast(
          stripWhiteBg && !isSvg
            ? `Added "${cleanName}" with white background removed`
            : `Added "${cleanName}" to ${category === 'signature' ? 'Signatures' : 'Stamps'}`,
          'success'
        );
      } catch (err) {
        console.error(err);
        showToast('Could not process this image file.', 'error');
      } finally {
        setIsUploadingAsset(false);
      }
    },
    [customAssets, persistCustomAssets, showToast]
  );

  const handleDeleteCustomAsset = useCallback(
    (assetId: string) => {
      persistCustomAssets(customAssets.filter((a) => a.id !== assetId));
      showToast('Removed image from library', 'info');
    },
    [customAssets, persistCustomAssets, showToast]
  );

  const updateOverlayLive = useCallback((id: string, patch: Partial<PlacedOverlay>) => {
    setOverlays((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }, []);

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedOverlay) return;
    const copy: PlacedOverlay = {
      ...selectedOverlay,
      id: createId('ov'),
      x: Math.min(0.92 - selectedOverlay.width, selectedOverlay.x + 0.03),
      y: Math.min(0.92 - selectedOverlay.height, selectedOverlay.y + 0.03),
    };
    commitOverlays((prev) => [...prev, copy]);
    setSelectedOverlayId(copy.id);
  }, [commitOverlays, selectedOverlay]);

  const handleApplyToAllPages = useCallback(() => {
    if (!selectedOverlay || pages.length <= 1) return;
    const additions: PlacedOverlay[] = [];
    for (const p of pages) {
      if (p.pageIndex === selectedOverlay.pageIndex) continue;
      // Scale height proportionally if other pages have different aspect ratios
      const pageRatio = p.width / p.height;
      const h = (selectedOverlay.width * pageRatio) / selectedOverlay.aspectRatio;
      additions.push({
        ...selectedOverlay,
        id: createId('ov'),
        pageIndex: p.pageIndex,
        height: h,
      });
    }
    if (additions.length === 0) return;
    commitOverlays((prev) => [...prev, ...additions]);
    showToast(`Applied "${selectedOverlay.assetName}" to all ${pages.length} pages`, 'success');
  }, [commitOverlays, pages, selectedOverlay, showToast]);

  const handleReorderSelected = useCallback(
    (direction: 'front' | 'back') => {
      if (!selectedOverlay) return;
      commitOverlays((prev) => {
        const idx = prev.findIndex((o) => o.id === selectedOverlay.id);
        if (idx === -1) return prev;
        const copy = [...prev];
        const [item] = copy.splice(idx, 1);
        if (direction === 'front') {
          copy.push(item);
        } else {
          copy.unshift(item);
        }
        return copy;
      });
    },
    [commitOverlays, selectedOverlay]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedOverlayId) return;
    commitOverlays((prev) => prev.filter((o) => o.id !== selectedOverlayId));
    setSelectedOverlayId(null);
  }, [commitOverlays, selectedOverlayId]);

  const handleExportPdf = useCallback(async () => {
    if (!pdfBytes) return;
    setIsExporting(true);
    try {
      const signedBytes = await exportSignedPdf(pdfBytes, overlays);
      downloadPdfBytes(signedBytes, pdfFileName);
      showToast(
        overlays.length > 0
          ? `Exported PDF with ${overlays.length} placed ${overlays.length === 1 ? 'item' : 'items'}`
          : 'Exported PDF copy',
        'success'
      );
    } catch (err) {
      console.error(err);
      showToast('Failed to export PDF. Please check your images and try again.', 'error');
    } finally {
      setIsExporting(false);
    }
  }, [overlays, pdfBytes, pdfFileName, showToast]);

  // Global keyboard shortcuts (Undo/Redo, Delete, Esc, Arrow nudge)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (isTyping || !selectedOverlayId) return;

      if (e.key === 'Escape') {
        setSelectedOverlayId(null);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      const nudgeStep = e.shiftKey ? 0.015 : 0.003;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const curr = overlaysRef.current.find((o) => o.id === selectedOverlayId);
        if (!curr) return;
        pushUndoSnapshot();
        const dx = e.key === 'ArrowLeft' ? -nudgeStep : e.key === 'ArrowRight' ? nudgeStep : 0;
        const dy = e.key === 'ArrowUp' ? -nudgeStep : e.key === 'ArrowDown' ? nudgeStep : 0;
        updateOverlayLive(curr.id, {
          x: Math.max(-curr.width * 0.25, Math.min(1 - curr.width * 0.75, curr.x + dx)),
          y: Math.max(-curr.height * 0.25, Math.min(1 - curr.height * 0.75, curr.y + dy)),
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleDeleteSelected,
    handleRedo,
    handleUndo,
    pushUndoSnapshot,
    selectedOverlayId,
    updateOverlayLive,
  ]);

  // Allow dropping a PDF file anywhere over the workspace to open/replace
  const handleWindowDragOver = (e: React.DragEvent) => {
    if (
      e.dataTransfer.types.includes('Files') &&
      !e.dataTransfer.types.includes('application/x-akino-ink-asset-id')
    ) {
      e.preventDefault();
      if (!isDraggingPdfOverWindow && pdfJsDoc) {
        setIsDraggingPdfOverWindow(true);
      }
    }
  };

  const handleWindowDrop = (e: React.DragEvent) => {
    setIsDraggingPdfOverWindow(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      e.preventDefault();
      handlePdfFile(file);
    }
  };

  const handleSplashFinished = useCallback(() => {
    setShowSplash(false);
  }, []);

  return (
    <div
      className="app-shell"
      onDragOver={handleWindowDragOver}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingPdfOverWindow(false);
      }}
      onDrop={handleWindowDrop}
    >
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handlePdfFile(file);
          e.target.value = '';
        }}
      />

      <Header
        hasPdf={Boolean(pdfJsDoc)}
        fileName={pdfFileName}
        pageCount={pages.length}
        overlayCount={overlays.length}
        zoom={zoom}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        isExporting={isExporting}
        onUploadClick={() => pdfInputRef.current?.click()}
        onClosePdf={handleClosePdf}
        onZoomChange={setZoom}
        onFitWidth={() => setZoom(computeFitWidthZoom())}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onExport={handleExportPdf}
      />

      <main className={`studio-body ${selectedOverlay ? 'has-selected-overlay' : ''}`}>
        <AssetSidebar
          assets={allAssets}
          hasPdf={Boolean(pdfJsDoc)}
          isUploadingAsset={isUploadingAsset}
          activeTab={activeTab}
          mobileOpen={mobileLibraryOpen}
          onMobileOpenChange={setMobileLibraryOpen}
          onTabChange={setActiveTab}
          onPlaceAsset={(asset) => {
            placeAsset(asset, activePageIndex);
            setMobileLibraryOpen(false);
          }}
          onUploadAsset={handleUploadCustomAsset}
          onDeleteCustomAsset={handleDeleteCustomAsset}
        />

        {!pdfJsDoc ? (
          <section className="desk-stage">
            <EmptyDropzone
              stockAssets={allAssets}
              onPdfFileSelected={handlePdfFile}
              onUploadClick={() => pdfInputRef.current?.click()}
            />
          </section>
        ) : (
          <section className="editor-area">
            <div className="mobile-controls-bar" aria-label="Mobile document controls">
              <div className="mobile-ctrl-group">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  aria-label="Undo"
                >
                  <Undo2 size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  aria-label="Redo"
                >
                  <Redo2 size={16} />
                </button>
              </div>

              <span className="mobile-page-pill">
                Page {activePageIndex + 1} / {pages.length}
              </span>

              <div className="mobile-ctrl-group">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() =>
                    setZoom((z) => {
                      const step = z <= 0.6 ? 0.08 : z <= 1.2 ? 0.12 : 0.2;
                      return Math.max(MIN_ZOOM, Number((z - step).toFixed(2)));
                    })
                  }
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="Zoom out"
                >
                  <Minus size={15} />
                </button>
                <button
                  ref={mobileZoomReadoutRef}
                  type="button"
                  className="zoom-readout"
                  onClick={handleToggleMobileFit}
                  aria-label="Toggle fit page or width"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() =>
                    setZoom((z) => {
                      const step = z < 0.6 ? 0.08 : z < 1.2 ? 0.12 : 0.2;
                      return Math.min(MAX_ZOOM, Number((z + step).toFixed(2)));
                    })
                  }
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="Zoom in"
                >
                  <Plus size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={handleToggleMobileFit}
                  title={isNearFitWidth ? 'Fit full page' : 'Fit page width'}
                  aria-label={isNearFitWidth ? 'Fit full page' : 'Fit page width'}
                >
                  {isNearFitWidth ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              </div>
            </div>

            <PageThumbnails
              pdfJsDoc={pdfJsDoc}
              pages={pages}
              activePageIndex={activePageIndex}
              overlayCountsByPage={overlayCountsByPage}
              onJumpToPage={handleJumpToPage}
            />

            <div
              className="pdf-workspace"
              ref={workspaceRef}
              onClick={() => setSelectedOverlayId(null)}
            >
              <div className="pdf-stack" ref={stackRef}>
                {pages.map((meta) => (
                  <PdfPageCanvas
                    key={meta.pageIndex}
                    pdfJsDoc={pdfJsDoc}
                    meta={meta}
                    totalPages={pages.length}
                    baseDisplayWidth={BASE_PAGE_DISPLAY_WIDTH}
                    zoom={zoom}
                    overlays={overlays.filter((o) => o.pageIndex === meta.pageIndex)}
                    selectedOverlayId={selectedOverlayId}
                    onRegisterRef={(idx, el) => {
                      pageRefs.current[idx] = el;
                    }}
                    onSelectOverlay={(id) => {
                      setSelectedOverlayId(id);
                      if (id) setMobileLibraryOpen(false);
                    }}
                    onInteractionStart={() => pushUndoSnapshot()}
                    onUpdateOverlay={updateOverlayLive}
                    onOverlayGestureActiveChange={handleOverlayGestureActiveChange}
                    onDropAssetOnPage={handleDropAssetOnPage}
                  />
                ))}
              </div>
            </div>

            {selectedOverlay && (
              <SelectionToolbar
                overlay={selectedOverlay}
                pageCount={pages.length}
                onInteractionStart={() => pushUndoSnapshot()}
                onUpdate={(patch) => updateOverlayLive(selectedOverlay.id, patch)}
                onDuplicate={handleDuplicateSelected}
                onApplyToAllPages={handleApplyToAllPages}
                onBringForward={() => handleReorderSelected('front')}
                onSendBackward={() => handleReorderSelected('back')}
                onDelete={handleDeleteSelected}
                onDone={() => setSelectedOverlayId(null)}
              />
            )}
          </section>
        )}
      </main>

      {isDraggingPdfOverWindow && (
        <div className="global-pdf-drop" aria-hidden="true">
          <div className="global-pdf-drop-card">Drop PDF to open document</div>
        </div>
      )}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`}>
            {toast.tone === 'success' && <CheckCircle2 size={16} />}
            {toast.tone === 'error' && <AlertCircle size={16} />}
            {toast.tone === 'info' && <Info size={16} />}
            <span>{toast.text}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>

      {showSplash && <SplashScreen durationMs={2400} onFinished={handleSplashFinished} />}
    </div>
  );
}

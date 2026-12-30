import { useRef, useState } from 'react';
import {
  ChevronDown,
  ImagePlus,
  PenTool,
  Sparkles,
  Stamp,
  Trash2,
  FolderOpen,
  X,
} from 'lucide-react';
import type { AssetCategory, AssetItem } from '../types';

interface AssetSidebarProps {
  assets: AssetItem[];
  hasPdf: boolean;
  isUploadingAsset: boolean;
  activeTab: AssetCategory;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  onTabChange: (tab: AssetCategory) => void;
  onPlaceAsset: (asset: AssetItem) => void;
  onUploadAsset: (file: File, category: AssetCategory, stripWhiteBg: boolean) => void;
  onDeleteCustomAsset: (assetId: string) => void;
}

export function AssetSidebar({
  assets,
  hasPdf,
  isUploadingAsset,
  activeTab,
  mobileOpen,
  onMobileOpenChange,
  onTabChange,
  onPlaceAsset,
  onUploadAsset,
  onDeleteCustomAsset,
}: AssetSidebarProps) {
  const [stripWhiteBg, setStripWhiteBg] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const signatures = assets.filter((a) => a.category === 'signature');
  const stamps = assets.filter((a) => a.category === 'stamp');
  const visibleAssets = activeTab === 'signature' ? signatures : stamps;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadAsset(file, activeTab, stripWhiteBg);
    }
    e.target.value = '';
  };

  const handleDragStart = (e: React.DragEvent, asset: AssetItem) => {
    e.dataTransfer.setData('application/x-akino-ink-asset-id', asset.id);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleTabClick = (tab: AssetCategory) => {
    if (activeTab === tab && mobileOpen) {
      onMobileOpenChange(false);
    } else {
      onTabChange(tab);
      onMobileOpenChange(true);
    }
  };

  const handleAssetClick = (asset: AssetItem) => {
    if (!hasPdf) return;
    onPlaceAsset(asset);
    onMobileOpenChange(false);
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="mobile-drawer-backdrop"
          onClick={() => onMobileOpenChange(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`asset-sidebar ${mobileOpen ? 'mobile-drawer-open' : ''}`}
        aria-label="Stock signatures and stamps"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={handleFileChange}
          className="sr-only-input"
        />

        <div className="sidebar-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'signature'}
            aria-expanded={mobileOpen && activeTab === 'signature'}
            className={`sidebar-tab ${activeTab === 'signature' ? 'active' : ''}`}
            onClick={() => handleTabClick('signature')}
          >
            <PenTool size={15} />
            <span>Signatures</span>
            <span className="tab-count">{signatures.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'stamp'}
            aria-expanded={mobileOpen && activeTab === 'stamp'}
            className={`sidebar-tab ${activeTab === 'stamp' ? 'active' : ''}`}
            onClick={() => handleTabClick('stamp')}
          >
            <Stamp size={15} />
            <span>Stamps</span>
            <span className="tab-count">{stamps.length}</span>
          </button>

          {/* Compact upload button visible on mobile dock header */}
          <button
            type="button"
            className="mobile-add-asset-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingAsset}
            title={`Add ${activeTab === 'signature' ? 'signature' : 'stamp'} image`}
            aria-label={`Add ${activeTab === 'signature' ? 'signature' : 'stamp'} image`}
          >
            <ImagePlus size={15} />
            <span>Add</span>
          </button>

          {mobileOpen && (
            <button
              type="button"
              className="mobile-drawer-close-btn"
              onClick={() => onMobileOpenChange(false)}
              aria-label="Close library drawer"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="sidebar-body">
          <div className="sidebar-section-head">
            <span>
              {hasPdf
                ? 'Tap or drag onto page'
                : 'Available stock library'}
            </span>
            <button
              type="button"
              className="mobile-drawer-hide-link"
              onClick={() => onMobileOpenChange(false)}
            >
              <ChevronDown size={14} />
              Hide
            </button>
          </div>

          <div className="asset-grid">
            {visibleAssets.map((asset) => (
              <div
                key={asset.id}
                className={`asset-card ${hasPdf ? 'draggable' : ''}`}
                draggable={hasPdf}
                onDragStart={(e) => handleDragStart(e, asset)}
                onClick={() => handleAssetClick(asset)}
                role={hasPdf ? 'button' : undefined}
                tabIndex={hasPdf ? 0 : undefined}
                onKeyDown={(e) => {
                  if (hasPdf && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    handleAssetClick(asset);
                  }
                }}
                title={
                  hasPdf
                    ? `Tap or drag "${asset.name}" onto the PDF`
                    : `${asset.name} — upload a PDF to place`
                }
              >
                <div className="asset-preview">
                  <img src={asset.src} alt={asset.name} draggable={false} />
                </div>
                <div className="asset-meta">
                  <span className="asset-name">{asset.name}</span>
                  {asset.source === 'custom' && (
                    <button
                      type="button"
                      className="asset-delete"
                      title="Remove custom image"
                      aria-label={`Remove ${asset.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomAsset(asset.id);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="upload-box">
            <button
              type="button"
              className="upload-asset-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingAsset}
            >
              <ImagePlus size={16} />
              <span>
                {isUploadingAsset
                  ? 'Processing image…'
                  : `Add ${activeTab === 'signature' ? 'signature' : 'stamp'} image`}
              </span>
            </button>

            <label className="clean-bg-toggle">
              <input
                type="checkbox"
                checked={stripWhiteBg}
                onChange={(e) => setStripWhiteBg(e.target.checked)}
              />
              <span className="toggle-ui" aria-hidden="true" />
              <span className="toggle-label">
                <Sparkles size={13} />
                Remove white background
              </span>
            </label>
            <p className="upload-hint">
              Supports PNG, JPG, WebP &amp; SVG. Photos of signatures on paper are auto-cleaned.
            </p>
          </div>
        </div>

        <div className="sidebar-footer">
          <FolderOpen size={14} className="footer-icon" />
          <span>
            Drop permanent stock files into <code>public/stock/</code> &amp; update{' '}
            <code>manifest.json</code>.
          </span>
        </div>
      </aside>
    </>
  );
}

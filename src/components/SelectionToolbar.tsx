import {
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  Copy,
  Layers,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { PlacedOverlay } from '../types';

interface SelectionToolbarProps {
  overlay: PlacedOverlay;
  pageCount: number;
  onInteractionStart: () => void;
  onUpdate: (patch: Partial<PlacedOverlay>) => void;
  onDuplicate: () => void;
  onApplyToAllPages: () => void;
  onBringForward: () => void;
  onSendBackward: () => void;
  onDelete: () => void;
  onDone: () => void;
}

export function SelectionToolbar({
  overlay,
  pageCount,
  onInteractionStart,
  onUpdate,
  onDuplicate,
  onApplyToAllPages,
  onBringForward,
  onSendBackward,
  onDelete,
  onDone,
}: SelectionToolbarProps) {
  return (
    <div
      className="selection-toolbar"
      role="toolbar"
      aria-label="Selected item controls"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="sel-chip">
        <span className="sel-dot" />
        <span className="sel-name">{overlay.assetName}</span>
      </div>

      <span className="toolbar-divider" aria-hidden="true" />

      <label className="sel-control" title="Opacity">
        <span className="sel-label">Opacity</span>
        <input
          type="range"
          min={0.15}
          max={1}
          step={0.05}
          value={overlay.opacity}
          onPointerDown={onInteractionStart}
          onChange={(e) => onUpdate({ opacity: Number(e.target.value) })}
        />
        <span className="sel-value">{Math.round(overlay.opacity * 100)}%</span>
      </label>

      <span className="toolbar-divider" aria-hidden="true" />

      <div className="sel-control" title="Rotation angle">
        <span className="sel-label">Angle</span>
        <span className="sel-value">{Math.round(overlay.rotation)}°</span>
        {Math.abs(overlay.rotation) > 0.1 && (
          <button
            type="button"
            className="sel-icon-btn"
            onClick={() => {
              onInteractionStart();
              onUpdate({ rotation: 0 });
            }}
            title="Reset rotation to 0°"
            aria-label="Reset rotation"
          >
            <RotateCcw size={14} />
          </button>
        )}
      </div>

      <span className="toolbar-divider" aria-hidden="true" />

      <div className="sel-actions">
        <button
          type="button"
          className="sel-icon-btn"
          onClick={onSendBackward}
          title="Send backward"
          aria-label="Send backward"
        >
          <ArrowDownToLine size={15} />
        </button>
        <button
          type="button"
          className="sel-icon-btn"
          onClick={onBringForward}
          title="Bring forward"
          aria-label="Bring forward"
        >
          <ArrowUpToLine size={15} />
        </button>
        <button
          type="button"
          className="sel-icon-btn"
          onClick={onDuplicate}
          title="Duplicate"
          aria-label="Duplicate"
        >
          <Copy size={15} />
        </button>
        {pageCount > 1 && (
          <button
            type="button"
            className="sel-text-btn"
            onClick={onApplyToAllPages}
            title="Place identical copy on every page"
          >
            <Layers size={14} />
            <span>All pages</span>
          </button>
        )}
        <button
          type="button"
          className="sel-icon-btn danger"
          onClick={onDelete}
          title="Delete (Backspace / Delete)"
          aria-label="Delete"
        >
          <Trash2 size={15} />
        </button>
        <button
          type="button"
          className="sel-done-btn"
          onClick={onDone}
          title="Done editing item"
          aria-label="Done"
        >
          <Check size={14} />
          <span>Done</span>
        </button>
      </div>
    </div>
  );
}

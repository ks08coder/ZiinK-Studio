import React, { useRef, useState } from 'react';
import { PenTool, Save, Trash2, Type, X } from 'lucide-react';
import { strokeToCubicSvgPath } from '../services/canvasUtils';
import type { StrokePoint } from '../types/domain';

interface ScratchpadDrawerProps {
  onSaveToVault: (text: string) => void;
  onClose: () => void;
}

const STORAGE_KEY = 'zink_scratchpad_text_v1';

export const ScratchpadDrawer: React.FC<ScratchpadDrawerProps> = ({ onSaveToVault, onClose }) => {
  const [tab, setTab] = useState<'text' | 'ink'>('text');
  const [text, setText] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [strokes, setStrokes] = useState<StrokePoint[][]>([]);
  const [active, setActive] = useState<StrokePoint[] | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const handleTextChange = (next: string) => {
    setText(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage quota failure
    }
  };

  const getLocalPt = (e: React.PointerEvent): StrokePoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    return {
      x: rect ? e.clientX - rect.left : 0,
      y: rect ? e.clientY - rect.top : 0,
      p: e.pressure || 0.5,
      t: Date.now(),
    };
  };

  return (
    <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[360px] h-[56vh] sm:h-full z-[85] flex flex-col border-t sm:border-t-0 sm:border-l zk-border zk-card shadow-2xl rounded-t-2xl sm:rounded-none zk-safe-bottom">
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b zk-border bg-[var(--zk-chrome)]">
        <div className="flex items-center gap-1.5">
          <span className="font-display text-sm font-semibold">Quick Scratchpad</span>
          <kbd className="hidden sm:inline px-1.5 py-0.5 rounded border zk-border zk-card font-mono text-[10px] zk-muted">
            Alt+S
          </kbd>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('text')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium ${
              tab === 'text' ? 'zk-accent-btn' : 'zk-muted zk-hover'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            Text
          </button>
          <button
            type="button"
            onClick={() => setTab('ink')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium ${
              tab === 'ink' ? 'zk-accent-btn' : 'zk-muted zk-hover'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            Ink
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scratchpad"
            className="p-1.5 rounded-lg zk-muted zk-hover zk-touch-target flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col p-3 gap-2">
        {tab === 'text' ? (
          <textarea
            autoFocus
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Jot down quick formulas, ideas, or reminders locally…"
            className="flex-1 w-full rounded-xl border zk-border bg-[var(--zk-paper)] p-3 text-sm leading-relaxed resize-none focus:outline-none focus:border-[var(--zk-accent)]"
          />
        ) : (
          <svg
            ref={svgRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setActive([getLocalPt(e)]);
            }}
            onPointerMove={(e) => {
              if (!active) return;
              const pt = getLocalPt(e);
              setActive((prev) => (prev ? [...prev, pt] : [pt]));
            }}
            onPointerUp={() => {
              if (active && active.length > 0) {
                setStrokes((prev) => [...prev, active]);
              }
              setActive(null);
            }}
            onPointerCancel={() => setActive(null)}
            className="flex-1 w-full rounded-xl border zk-border bg-[var(--zk-paper)] touch-none cursor-crosshair"
          >
            {strokes.map((pts, i) => (
              <path
                key={i}
                d={strokeToCubicSvgPath(pts)}
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {active && (
              <path
                d={strokeToCubicSvgPath(active)}
                fill="none"
                stroke="var(--zk-accent)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              if (tab === 'text') handleTextChange('');
              else setStrokes([]);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border zk-border text-xs zk-muted hover:text-rose-600 zk-hover zk-touch-target"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
          <button
            type="button"
            disabled={tab === 'text' ? !text.trim() : strokes.length === 0}
            onClick={() => {
              const payload =
                tab === 'text'
                  ? text.trim()
                  : `[Scratchpad sketch: ${strokes.length} stroke(s) captured locally]`;
              onSaveToVault(payload);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg zk-accent-btn text-xs font-medium disabled:opacity-45 zk-touch-target"
          >
            <Save className="w-3.5 h-3.5" />
            Save to Personal Vault
          </button>
        </div>
      </div>
    </div>
  );
};

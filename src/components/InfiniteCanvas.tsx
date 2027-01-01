import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Circle,
  Cloud,
  Copy,
  Diamond,
  Download,
  Eraser,
  FileUp,
  Hand,
  Highlighter,
  ImagePlus,
  Layers,
  Loader2,
  Maximize2,
  Minus,
  MousePointer2,
  Pen,
  Plus,
  Redo2,
  RotateCw,
  ScanText,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  Grid,
  AlignJustify,
  Globe,
  ExternalLink,
  EyeOff,
  Eye,
  FilePlus2,
  Crosshair,
  Magnet,
  Map as MapIcon,
  Ruler,
  Sigma,
  Wand2,
  Zap,
  ZapOff,
  Calculator,
} from 'lucide-react';
import { FloatingCalculator } from './FloatingCalculator';
import type {
  CanvasData,
  CanvasItem,
  CanvasPattern,
  CanvasStrokeItem,
  CanvasTapeItem,
  CanvasTextItem,
  CanvasTool,
  CitationRef,
  HandwritingProfile,
  HighlightCloud,
  Page,
  Source,
  StrokePoint,
  WebCitationRef,
} from '../types/domain';
import {
  analyzeInkCurvesAndEdges,
  analyzeSmartInkStroke,
  boundsIntersect,
  combineBounds,
  detectAiStarGesture,
  detectCompositeDiagram,
  detectQuickShape,
  detectScribbleErase,
  exportPageToSvg,
  extractCanvasTextContext,
  getItemBounds,
  renderCanvasSnapshotDataUrl,
  smoothStrokeAdaptive,
  strokeToCubicSvgPath,
  type Bounds,
} from '../services/canvasUtils';
import { applySmartSuggestion, getSmartAutocomplete } from '../services/autocomplete';
import { callCanvasAssist, callHandwritingOCR } from '../services/aiClient';
import { appendContinuationSafely } from '../engine/zinkCoreV2/generators';
import { defaultZinkCoreAi } from '@zink/core-ai';
import { fileToDataUrl } from '../services/documentParser';
import { triggerFileDownload, uid } from '../services/storage';
import { CitationPopover } from './CitationPopover';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';

interface InfiniteCanvasProps {
  page: Page;
  sources: Source[];
  handwritingProfile: HandwritingProfile;
  noteTextContext: string;
  darkMode: boolean;
  onUpdateCanvas: (next: CanvasData, extraRecognizedText?: string) => void;
  onSendOcrToNotes?: (text: string) => void;
  onOpenSources?: (citation?: CitationRef) => void;
  onOpenDomainToolkit?: () => void;
  onOpenPdfImport: () => void;
  onOpenMediaEditor?: (opts: { mode: 'pdf' | 'image'; dataUrl?: string; title?: string; itemId?: string }) => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

const CANVAS_AC_KEY = 'zink_canvas_autocomplete_v1';
const SMART_INK_KEY = 'zink_smart_ink_v1';

const INK_SWATCHES = ['#111827', '#2563EB', '#DC2626', '#059669', '#D97706', '#7C3AED'];
const HIGHLIGHT_SWATCHES = ['#FDE047', '#86EFAC', '#93C5FD', '#FCA5A5', '#DDD6FE'];
const STICKY_SWATCHES = ['#FEF9C3', '#DCFCE7', '#DBEAFE', '#FCE7F3', '#F3E8FF', '#FFEDD5'];

const HANDWRITING_CLASS: Record<string, string> = {
  caveat: 'font-hand-caveat',
  kalam: 'font-hand-kalam',
  architects: 'font-hand-architects',
  patrick: 'font-hand-patrick',
  indie: 'font-hand-indie',
  shadows: 'font-hand-shadows',
};

export const InfiniteCanvas: React.FC<InfiniteCanvasProps> = ({
  page,
  sources,
  handwritingProfile,
  noteTextContext,
  darkMode,
  onUpdateCanvas,
  onSendOcrToNotes,
  onOpenSources,
  onOpenDomainToolkit,
  onOpenPdfImport,
  onOpenMediaEditor,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [tool, setTool] = useState<CanvasTool>('select');
  const [inkColor, setInkColor] = useState('#111827');
  const [strokeSize, setStrokeSize] = useState(3);
  const [lineStyle, setLineStyle] = useState<'solid' | 'dashed' | 'dotted'>('solid');
  const [strokeOpacity, setStrokeOpacity] = useState(1);
  const [shapeFillTint, setShapeFillTint] = useState(true);
  const [eraserMode, setEraserMode] = useState<'stroke' | 'partial' | 'highlighter'>('partial');
  const [eraserSize, setEraserSize] = useState(22);
  const [eraserCursor, setEraserCursor] = useState<{ x: number; y: number } | null>(null);
  const [penSmoothing, setPenSmoothing] = useState<0 | 1 | 2>(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [showPatternMenu, setShowPatternMenu] = useState(false);
  const [showShapesMenu, setShowShapesMenu] = useState(false);
  const [lastShapeTool, setLastShapeTool] = useState<'rect' | 'ellipse' | 'diamond' | 'arrow'>('rect');
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [showMinimap, setShowMinimap] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [activeCite, setActiveCite] = useState<{ citation: CitationRef; indexNumber: number } | null>(null);
  const [smartInkEnabled, setSmartInkEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SMART_INK_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [stylusOnlyInk, setStylusOnlyInk] = useState<boolean>(false);
  const [lastSmartSnap, setLastSmartSnap] = useState<{
    label: string;
    confidence: number;
    shapeId?: string;
    rawStroke?: CanvasStrokeItem;
    prevItems?: CanvasItem[];
  } | null>(null);
  const [canvasAutocomplete, setCanvasAutocomplete] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CANVAS_AC_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [showRuler, setShowRuler] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [canvasCtx, setCanvasCtx] = useState<{
    x: number;
    y: number;
    worldX: number;
    worldY: number;
    itemId?: string;
  } | null>(null);
  const [rulerState, setRulerState] = useState({ x: 180, y: 240, angle: 0 });
  const rulerDragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  // Memoized word corpus for instant client-side canvas/handwriting autocomplete
  const autocompleteCorpus = useMemo(() => {
    const combined = `${noteTextContext}\n${page.canvas.items
      .filter((it): it is CanvasTextItem => it.kind === 'text' || it.kind === 'sticky')
      .map((it) => it.text)
      .join('\n')}`;
    const words = combined.match(/[a-zA-Z]{4,}/g) || [];
    return Array.from(new Set(words)).slice(0, 120);
  }, [noteTextContext, page.canvas.items]);

  // Undo / redo stacks
  const [undoStack, setUndoStack] = useState<CanvasData[]>([]);
  const [redoStack, setRedoStack] = useState<CanvasData[]>([]);

  // Active interaction state
  const [activeStroke, setActiveStroke] = useState<CanvasStrokeItem | null>(null);
  const [laserTrail, setLaserTrail] = useState<Array<{ x: number; y: number; t: number }>>([]);
  const [lassoRect, setLassoRect] = useState<Bounds | null>(null);
  const [shapeDraft, setShapeDraft] = useState<{
    kind: 'rect' | 'ellipse' | 'diamond' | 'arrow' | 'tape';
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const dragRef = useRef<{
    mode: 'pan' | 'move' | 'resize' | 'lasso' | 'draw' | 'shape' | 'erase' | 'laser';
    startClientX: number;
    startClientY: number;
    startWorldX: number;
    startWorldY: number;
    startViewport?: { x: number; y: number };
    itemStarts?: Record<string, { x: number; y: number; w?: number; h?: number; points?: StrokePoint[] }>;
    resizeId?: string;
    spaceHeld?: boolean;
    erasedStarted?: boolean;
  } | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  // ZiinK AI Summon state
  const [aiPopover, setAiPopover] = useState<{
    region: Bounds;
    triggerLabel: string;
  } | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiOutputMode, setAiOutputMode] = useState<'cloud' | 'direct_clean' | 'direct_handwritten'>('cloud');
  const [aiAllowWeb, setAiAllowWeb] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);

  // Fade laser trail smoothly
  useEffect(() => {
    if (laserTrail.length === 0) return;
    const id = window.setInterval(() => {
      const cutoff = Date.now() - 850;
      setLaserTrail((prev) => prev.filter((p) => p.t > cutoff));
    }, 50);
    return () => window.clearInterval(id);
  }, [laserTrail.length]);

  const canvas = page.canvas;
  const { viewport, items, clouds, pattern } = canvas;
  const isBlueprint = pattern === 'blueprint';

  // High-contrast frosted glass + crisp white icons whenever on Blueprint sheet
  const uiBarClass = isBlueprint
    ? 'bg-[#0C2740]/90 border-white/25 text-white'
    : 'bg-[var(--zk-card)]/95 zk-border text-[var(--zk-ink)]';
  const uiIconMutedClass = isBlueprint
    ? 'text-white/90 hover:text-white hover:bg-white/15'
    : 'zk-muted zk-hover';
  const uiControlMutedClass = isBlueprint
    ? 'text-white/90 hover:text-white hover:bg-white/15'
    : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300';
  const uiAccentSoftClass = isBlueprint
    ? 'bg-sky-400/25 text-white'
    : 'zk-accent-soft zk-accent-text';
  const uiAccentBtnClass = isBlueprint
    ? 'bg-sky-500 text-white'
    : 'zk-accent-btn';
  const uiDividerClass = isBlueprint
    ? 'bg-white/20'
    : 'bg-[var(--zk-border)]';
  const uiSubtleTextClass = isBlueprint
    ? 'text-white/85'
    : 'zk-muted';

  const commitCanvas = useCallback(
    (next: CanvasData, pushHistory = true, extraRecognizedText?: string) => {
      if (pushHistory) {
        setUndoStack((s) => [...s.slice(-29), page.canvas]);
        setRedoStack([]);
      }
      onUpdateCanvas(next, extraRecognizedText);
    },
    [page.canvas, onUpdateCanvas]
  );

  // Switch default ink on dark mode or blueprint sheet
  useEffect(() => {
    setInkColor((prev) => {
      if (isBlueprint && (prev === '#111827' || prev === '#1F2937')) return '#F8FAFC';
      if (!isBlueprint && prev === '#F8FAFC') return darkMode ? '#F3F4F6' : '#111827';
      if (!isBlueprint && darkMode && prev === '#111827') return '#F3F4F6';
      if (!isBlueprint && !darkMode && prev === '#F3F4F6') return '#111827';
      return prev;
    });
  }, [darkMode, isBlueprint]);

  // Reset undo/selection when switching pages
  useEffect(() => {
    setSelectedIds([]);
    setEditingTextId(null);
    setAiPopover(null);
    setUndoStack([]);
    setRedoStack([]);
  }, [page.id]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.code === 'Space' && !inInput) {
        setSpacePressed(true);
      }
      if (inInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (redoStack.length > 0) {
            const next = redoStack[redoStack.length - 1];
            setRedoStack((s) => s.slice(0, -1));
            setUndoStack((s) => [...s, canvas]);
            onUpdateCanvas(next);
          }
        } else if (undoStack.length > 0) {
          const prev = undoStack[undoStack.length - 1];
          setUndoStack((s) => s.slice(0, -1));
          setRedoStack((s) => [...s, canvas]);
          onUpdateCanvas(prev);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        e.preventDefault();
        commitCanvas({
          ...canvas,
          items: items.filter((it) => !selectedIds.includes(it.id)),
        });
        setSelectedIds([]);
      } else if (e.key === 'Escape') {
        setSelectedIds([]);
        setAiPopover(null);
        setEditingTextId(null);
        setConfirmClear(false);
        setTool('select');
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const keyMap: Record<string, CanvasTool> = {
          v: 'select',
          h: 'pan',
          p: 'pen',
          m: 'highlighter',
          e: 'eraser',
          t: 'text',
          s: 'sticky',
          r: 'rect',
          o: 'ellipse',
          a: 'arrow',
          l: 'laser',
        };
        const lk = e.key.toLowerCase();
        if (lk === 'g') {
          setSnapToGrid((v) => !v);
          onNotify('Toggled Snap-to-Grid');
        } else if (keyMap[lk]) {
          setTool(keyMap[lk]);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [undoStack, redoStack, selectedIds, canvas, items, commitCanvas, onUpdateCanvas]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - viewport.x) / viewport.zoom,
        y: (clientY - rect.top - viewport.y) / viewport.zoom,
      };
    },
    [viewport]
  );

  const maxZ = useMemo(() => items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0), [items]);

  const selectedBounds = useMemo(() => {
    const sel = items.filter((it) => selectedIds.includes(it.id));
    return combineBounds(sel.map(getItemBounds));
  }, [items, selectedIds]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (e.ctrlKey || e.metaKey) {
      const zoomFactor = e.deltaY < 0 ? 1.09 : 0.92;
      const nextZoom = Math.min(3, Math.max(0.25, viewport.zoom * zoomFactor));
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const wx = (mx - viewport.x) / viewport.zoom;
      const wy = (my - viewport.y) / viewport.zoom;
      onUpdateCanvas({
        ...canvas,
        viewport: {
          zoom: nextZoom,
          x: mx - wx * nextZoom,
          y: my - wy * nextZoom,
        },
      });
    } else {
      onUpdateCanvas({
        ...canvas,
        viewport: {
          ...viewport,
          x: viewport.x - e.deltaX,
          y: viewport.y - e.deltaY,
        },
      });
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-canvas-ui]')) return;
    if (editingTextId) return;

    const world = clientToWorld(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === 'pan' || spacePressed || e.button === 1) {
      dragRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startWorldX: world.x,
        startWorldY: world.y,
        startViewport: { x: viewport.x, y: viewport.y },
      };
      return;
    }

    if (tool === 'pen' || tool === 'highlighter' || tool === 'ai') {
      // Palm rejection: ignore coarse touch events when Stylus-Only ink mode is enabled
      if (stylusOnlyInk && e.pointerType === 'touch') {
        return;
      }
      const stroke: CanvasStrokeItem = {
        id: uid('str'),
        kind: 'stroke',
        tool: tool === 'highlighter' ? 'highlighter' : 'pen',
        color: tool === 'ai' ? '#2563EB' : tool === 'highlighter' ? HIGHLIGHT_SWATCHES.includes(inkColor) ? inkColor : '#FDE047' : inkColor,
        size: tool === 'highlighter' ? Math.max(18, strokeSize * 5) : tool === 'ai' ? 2.5 : strokeSize,
        opacity: tool === 'highlighter' ? Math.min(0.65, strokeOpacity * 0.36) : tool === 'ai' ? 0.85 : strokeOpacity,
        lineStyle: tool === 'pen' ? lineStyle : 'solid',
        points: [{ x: world.x, y: world.y, p: e.pressure || 0.5, t: Date.now() }],
        zIndex: maxZ + 1,
      };
      setActiveStroke(stroke);
      dragRef.current = {
        mode: 'draw',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startWorldX: world.x,
        startWorldY: world.y,
      };
      return;
    }

    if (tool === 'laser') {
      setLaserTrail([{ x: world.x, y: world.y, t: Date.now() }]);
      dragRef.current = {
        mode: 'laser',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startWorldX: world.x,
        startWorldY: world.y,
      };
      return;
    }

    if (tool === 'eraser') {
      dragRef.current = {
        mode: 'erase',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startWorldX: world.x,
        startWorldY: world.y,
        erasedStarted: false,
      };
      eraseAt(world.x, world.y);
      return;
    }

    if (tool === 'rect' || tool === 'ellipse' || tool === 'diamond' || tool === 'arrow' || tool === 'tape') {
      setShapeDraft({ kind: tool, startX: world.x, startY: world.y, curX: world.x, curY: world.y });
      dragRef.current = {
        mode: 'shape',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startWorldX: world.x,
        startWorldY: world.y,
      };
      return;
    }

    if (tool === 'text' || tool === 'sticky') {
      const id = uid(tool);
      const newItem: CanvasTextItem = {
        id,
        kind: tool,
        x: world.x - 10,
        y: world.y - 10,
        w: tool === 'sticky' ? 220 : 240,
        h: tool === 'sticky' ? 130 : 48,
        text: '',
        color: tool === 'sticky' ? '#1E293B' : isBlueprint ? '#F8FAFC' : darkMode ? '#F3F4F6' : '#111827',
        bgColor: tool === 'sticky' ? '#FEF9C3' : 'transparent',
        fontSize: tool === 'sticky' ? 14 : 16,
        zIndex: maxZ + 1,
      };
      commitCanvas({ ...canvas, items: [...items, newItem] });
      setSelectedIds([id]);
      setEditingTextId(id);
      setTool('select');
      return;
    }

    // Select / Lasso mode
    setSelectedIds([]);
    setLassoRect({ x: world.x, y: world.y, w: 0, h: 0 });
    dragRef.current = {
      mode: 'lasso',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWorldX: world.x,
      startWorldY: world.y,
    };
  };

  const eraseAt = (wx: number, wy: number) => {
    const r = eraserSize;
    const hitBox = { x: wx - r, y: wy - r, w: r * 2, h: r * 2 };
    let changed = false;
    const nextItems: CanvasItem[] = [];

    for (const it of items) {
      if (it.kind === 'stroke') {
        if (eraserMode === 'highlighter' && it.tool !== 'highlighter') {
          nextItems.push(it);
          continue;
        }
        const hitRadius = eraserMode === 'partial' ? r : Math.max(r, it.size + 4);
        const touched = it.points.some((p) => Math.hypot(p.x - wx, p.y - wy) < hitRadius);
        if (!touched) {
          nextItems.push(it);
          continue;
        }
        changed = true;
        if (eraserMode === 'partial') {
          // Split stroke into surviving segments outside the eraser radius
          let segment: StrokePoint[] = [];
          let segIndex = 0;
          const flush = () => {
            if (segment.length >= 2) {
              nextItems.push({
                ...it,
                id: segIndex === 0 ? it.id : uid('str'),
                points: segment,
              });
              segIndex += 1;
            }
            segment = [];
          };
          for (const p of it.points) {
            if (Math.hypot(p.x - wx, p.y - wy) < hitRadius) {
              flush();
            } else {
              segment.push(p);
            }
          }
          flush();
        }
        continue;
      }
      if (eraserMode === 'highlighter') {
        nextItems.push(it);
        continue;
      }
      if (boundsIntersect(getItemBounds(it), hitBox)) {
        changed = true;
        continue;
      }
      nextItems.push(it);
    }

    if (changed) {
      if (dragRef.current && !dragRef.current.erasedStarted) {
        setUndoStack((s) => [...s.slice(-29), canvas]);
        setRedoStack([]);
        dragRef.current.erasedStarted = true;
      }
      onUpdateCanvas({ ...canvas, items: nextItems });
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (tool === 'eraser' && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setEraserCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    const drag = dragRef.current;
    if (!drag) return;
    const world = clientToWorld(e.clientX, e.clientY);

    if (drag.mode === 'pan' && drag.startViewport) {
      onUpdateCanvas({
        ...canvas,
        viewport: {
          ...viewport,
          x: drag.startViewport.x + (e.clientX - drag.startClientX),
          y: drag.startViewport.y + (e.clientY - drag.startClientY),
        },
      });
      return;
    }

    if (drag.mode === 'draw' && activeStroke) {
      if (stylusOnlyInk && e.pointerType === 'touch') return;
      const nativeEv = e.nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] };
      const coalesced =
        typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : [nativeEv];
      const samples = coalesced.length > 0 ? coalesced : [nativeEv];
      setActiveStroke((prev) => {
        if (!prev) return null;
        const pts = [...prev.points];
        const factor = tool === 'pen' ? (penSmoothing === 2 ? 0.35 : penSmoothing === 1 ? 0.6 : 1) : 0.7;
        for (const ev of samples) {
          const w = clientToWorld(ev.clientX, ev.clientY);
          const last = pts[pts.length - 1];
          const sx = last ? last.x + (w.x - last.x) * factor : w.x;
          const sy = last ? last.y + (w.y - last.y) * factor : w.y;
          pts.push({ x: sx, y: sy, p: ev.pressure || e.pressure || 0.5, t: Date.now() });
        }
        return { ...prev, points: pts };
      });
      return;
    }

    if (drag.mode === 'laser') {
      setLaserTrail((prev) => [...prev.slice(-45), { x: world.x, y: world.y, t: Date.now() }]);
      return;
    }

    if (drag.mode === 'erase') {
      eraseAt(world.x, world.y);
      return;
    }

    if (drag.mode === 'shape' && shapeDraft) {
      setShapeDraft({ ...shapeDraft, curX: world.x, curY: world.y });
      return;
    }

    if (drag.mode === 'lasso') {
      const x = Math.min(drag.startWorldX, world.x);
      const y = Math.min(drag.startWorldY, world.y);
      setLassoRect({ x, y, w: Math.abs(world.x - drag.startWorldX), h: Math.abs(world.y - drag.startWorldY) });
      return;
    }

    if (drag.mode === 'move' && drag.itemStarts) {
      const dx = world.x - drag.startWorldX;
      const dy = world.y - drag.startWorldY;
      const snap = (v: number) => (snapToGrid ? Math.round(v / 24) * 24 : v);
      const nextItems = items.map((it) => {
        const start = drag.itemStarts?.[it.id];
        if (!start) return it;
        if (it.kind === 'stroke' && start.points) {
          return { ...it, points: start.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
        }
        if (it.kind !== 'stroke') {
          return { ...it, x: snap(start.x + dx), y: snap(start.y + dy) };
        }
        return it;
      });
      onUpdateCanvas({ ...canvas, items: nextItems });
      return;
    }

    if (drag.mode === 'resize' && drag.resizeId && drag.itemStarts?.[drag.resizeId]) {
      const start = drag.itemStarts[drag.resizeId];
      const dx = world.x - drag.startWorldX;
      const dy = world.y - drag.startWorldY;
      const nextItems = items.map((it) => {
        if (it.id !== drag.resizeId || it.kind === 'stroke') return it;
        return {
          ...it,
          w: Math.max(48, (start.w || 100) + dx),
          h: Math.max(36, (start.h || 60) + dy),
        };
      });
      onUpdateCanvas({ ...canvas, items: nextItems });
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;

    if (drag.mode === 'draw' && activeStroke) {
      const strokeBounds = getItemBounds(activeStroke);
      const isAiTrigger =
        tool === 'ai' || (tool === 'pen' && detectAiStarGesture(activeStroke.points));

      if (isAiTrigger) {
        setActiveStroke(null);
        setAiPopover({
          region: {
            x: strokeBounds.x - 40,
            y: strokeBounds.y - 40,
            w: Math.max(220, strokeBounds.w + 80),
            h: Math.max(140, strokeBounds.h + 80),
          },
          triggerLabel: tool === 'ai' ? '⌘ ZiinK AI Region' : '⌘ Symbol Detected',
        });
        setAiPrompt('');
        return;
      }

      // Smart Ink Scribble-to-Erase (when Smart Ink is enabled)
      if (smartInkEnabled && tool === 'pen') {
        const scribbleBox = detectScribbleErase(activeStroke.points);
        if (scribbleBox) {
          const remaining = items.filter((it) => !boundsIntersect(getItemBounds(it), scribbleBox));
          if (remaining.length < items.length) {
            setLastSmartSnap({
              label: `Scribble erased ${items.length - remaining.length} item(s)`,
              confidence: 0.94,
              prevItems: items,
            });
            commitCanvas({ ...canvas, items: remaining });
            setActiveStroke(null);
            onNotify(`Scribble erased ${items.length - remaining.length} item(s).`);
            return;
          }
        }

        // Smart Ink v2 QuickShape with confidence + Keep Raw Stroke undo
        const analysis = analyzeSmartInkStroke(activeStroke.points);
        const snapped = detectQuickShape(activeStroke.points);
        if (snapped) {
          const newId = uid(snapped.kind === 'arrow' || snapped.kind === 'line' ? 'arr' : 'qshp');
          const newShape: CanvasItem =
            snapped.kind === 'arrow' || snapped.kind === 'line'
              ? {
                  id: newId,
                  kind: 'arrow',
                  x: snapped.x,
                  y: snapped.y,
                  w: snapped.w,
                  h: snapped.h,
                  strokeColor: activeStroke.color,
                  fillColor: 'transparent',
                  strokeWidth: Math.max(2, activeStroke.size),
                  zIndex: maxZ + 1,
                }
              : {
                  id: newId,
                  kind: snapped.kind === 'triangle' ? 'diamond' : snapped.kind,
                  x: snapped.x,
                  y: snapped.y,
                  w: snapped.w,
                  h: snapped.h,
                  strokeColor: activeStroke.color,
                  fillColor: 'rgba(37, 99, 235, 0.05)',
                  strokeWidth: Math.max(2, activeStroke.size),
                  zIndex: maxZ + 1,
                };
          const nextItems = [...items, newShape];
          commitCanvas({ ...canvas, items: nextItems });
          setActiveStroke(null);
          const friendly = analysis?.label || snapped.kind;
          const conf = analysis?.confidence ?? snapped.confidence ?? 0.85;
          setLastSmartSnap({
            label: friendly,
            confidence: conf,
            shapeId: newId,
            rawStroke: activeStroke,
          });
          const composites = detectCompositeDiagram(nextItems);
          if (composites.length > 0) {
            onNotify(`Smart Ink snapped ${friendly} (${Math.round(conf * 100)}%) · Detected ${composites[composites.length - 1].summary}.`);
          } else {
            onNotify(`Smart Ink snapped to ${friendly} (${Math.round(conf * 100)}%).`);
          }
          return;
        }
      }

      const curveAnalysis = tool === 'pen' && activeStroke.points.length >= 6 ? analyzeInkCurvesAndEdges(activeStroke.points) : null;
      const smoothedPts =
        tool === 'pen' && penSmoothing > 0
          ? smoothStrokeAdaptive(activeStroke.points, penSmoothing)
          : activeStroke.points;
      commitCanvas({ ...canvas, items: [...items, { ...activeStroke, points: smoothedPts }] });
      if (
        curveAnalysis &&
        (curveAnalysis.curveKind === 'wave' ||
          curveAnalysis.curveKind === 'arc_or_circle' ||
          curveAnalysis.curveKind === 'ellipse' ||
          curveAnalysis.curveKind === 'parabola')
      ) {
        onNotify(`Smart Ink tuned ${curveAnalysis.curveKind.replace(/_/g, ' ')} (${curveAnalysis.bezierSegments.length} cubic segments).`);
      }
      setActiveStroke(null);
      return;
    }

    if (drag.mode === 'shape' && shapeDraft) {
      const dx = shapeDraft.curX - shapeDraft.startX;
      const dy = shapeDraft.curY - shapeDraft.startY;
      if (Math.hypot(dx, dy) > 8) {
        const newShape: CanvasItem =
          shapeDraft.kind === 'tape'
            ? ({
                id: uid('tape'),
                kind: 'tape',
                x: Math.min(shapeDraft.startX, shapeDraft.curX),
                y: Math.min(shapeDraft.startY, shapeDraft.curY),
                w: Math.max(60, Math.abs(dx)),
                h: Math.max(28, Math.abs(dy)),
                color: '#F59E0B',
                revealed: false,
                zIndex: maxZ + 1,
              } as CanvasTapeItem)
            : shapeDraft.kind === 'arrow'
            ? {
                id: uid('arr'),
                kind: 'arrow',
                x: shapeDraft.startX,
                y: shapeDraft.startY,
                w: dx,
                h: dy,
                strokeColor: inkColor,
                fillColor: 'transparent',
                strokeWidth: Math.max(2, strokeSize - 0.5),
                lineStyle,
                zIndex: maxZ + 1,
              }
            : {
                id: uid('shp'),
                kind: shapeDraft.kind,
                x: Math.min(shapeDraft.startX, shapeDraft.curX),
                y: Math.min(shapeDraft.startY, shapeDraft.curY),
                w: Math.abs(dx),
                h: Math.abs(dy),
                strokeColor: inkColor,
                fillColor: shapeFillTint ? 'rgba(31, 86, 115, 0.08)' : 'transparent',
                strokeWidth: Math.max(1.5, Math.min(6, strokeSize)),
                lineStyle,
                zIndex: maxZ + 1,
              };
        commitCanvas({ ...canvas, items: [...items, newShape] });
        if (shapeDraft.kind !== 'tape') setSelectedIds([newShape.id]);
      }
      setShapeDraft(null);
      setTool('select');
      return;
    }

    if (drag.mode === 'lasso' && lassoRect) {
      if (lassoRect.w > 6 || lassoRect.h > 6) {
        const hits = items.filter((it) => boundsIntersect(getItemBounds(it), lassoRect)).map((it) => it.id);
        setSelectedIds(hits);
      }
      setLassoRect(null);
    }
  };

  const startItemDrag = (e: React.PointerEvent, item: CanvasItem) => {
    if (tool !== 'select' || editingTextId === item.id) return;
    e.stopPropagation();
    const isAlready = selectedIds.includes(item.id);
    const nextSel = e.shiftKey
      ? isAlready
        ? selectedIds.filter((x) => x !== item.id)
        : [...selectedIds, item.id]
      : isAlready
      ? selectedIds
      : [item.id];
    setSelectedIds(nextSel);

    const world = clientToWorld(e.clientX, e.clientY);
    const itemStarts: Record<string, { x: number; y: number; w?: number; h?: number; points?: StrokePoint[] }> = {};
    for (const it of items) {
      if (nextSel.includes(it.id)) {
        if (it.kind === 'stroke') {
          itemStarts[it.id] = { x: 0, y: 0, points: it.points.map((p) => ({ ...p })) };
        } else {
          itemStarts[it.id] = { x: it.x, y: it.y, w: it.w, h: it.h };
        }
      }
    }
    setUndoStack((s) => [...s.slice(-29), canvas]);
    dragRef.current = {
      mode: 'move',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWorldX: world.x,
      startWorldY: world.y,
      itemStarts,
    };
  };

  const startResize = (e: React.PointerEvent, item: Exclude<CanvasItem, CanvasStrokeItem>) => {
    e.stopPropagation();
    const world = clientToWorld(e.clientX, e.clientY);
    setUndoStack((s) => [...s.slice(-29), canvas]);
    dragRef.current = {
      mode: 'resize',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWorldX: world.x,
      startWorldY: world.y,
      resizeId: item.id,
      itemStarts: { [item.id]: { x: item.x, y: item.y, w: item.w, h: item.h } },
    };
  };

  const duplicateSelected = () => {
    if (selectedIds.length === 0) return;
    const dupes: CanvasItem[] = [];
    const newSel: string[] = [];
    items.forEach((it) => {
      if (!selectedIds.includes(it.id)) return;
      const nid = uid(it.kind);
      newSel.push(nid);
      if (it.kind === 'stroke') {
        dupes.push({
          ...it,
          id: nid,
          zIndex: maxZ + dupes.length + 1,
          points: it.points.map((p) => ({ ...p, x: p.x + 28, y: p.y + 28 })),
        });
      } else {
        dupes.push({
          ...it,
          id: nid,
          x: it.x + 28,
          y: it.y + 28,
          zIndex: maxZ + dupes.length + 1,
        });
      }
    });
    commitCanvas({ ...canvas, items: [...items, ...dupes] });
    setSelectedIds(newSel);
  };

  const moveLayer = (dir: 'front' | 'back') => {
    if (selectedIds.length === 0) return;
    const minZ = items.reduce((m, it) => Math.min(m, it.zIndex || 0), 0);
    const nextItems = items.map((it) => {
      if (!selectedIds.includes(it.id)) return it;
      return { ...it, zIndex: dir === 'front' ? maxZ + 1 : minZ - 1 };
    });
    commitCanvas({ ...canvas, items: nextItems });
  };

  const rotateSelected = () => {
    const nextItems = items.map((it) => {
      if (!selectedIds.includes(it.id) || it.kind === 'stroke' || it.kind === 'arrow') return it;
      if (it.kind === 'image' || it.kind === 'text' || it.kind === 'sticky') {
        return { ...it, rotation: ((it.rotation || 0) + 15) % 360 };
      }
      return it;
    });
    commitCanvas({ ...canvas, items: nextItems });
  };

  const fitToContent = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    const b = combineBounds(items.map(getItemBounds));
    if (!rect || !b) {
      onUpdateCanvas({ ...canvas, viewport: { x: 40, y: 40, zoom: 1 } });
      return;
    }
    const pad = 72;
    const zoom = Math.min(
      1.6,
      Math.max(0.3, Math.min((rect.width - pad * 2) / Math.max(100, b.w), (rect.height - pad * 2) / Math.max(100, b.h)))
    );
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    onUpdateCanvas({
      ...canvas,
      viewport: { zoom, x: rect.width / 2 - cx * zoom, y: rect.height / 2 - cy * zoom },
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const dataUrl = await fileToDataUrl(file);
      const img = new Image();
      img.onload = () => {
        const maxW = 460;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const center = clientToWorld(
          (containerRef.current?.getBoundingClientRect().left || 0) + (containerRef.current?.clientWidth || 600) / 2,
          (containerRef.current?.getBoundingClientRect().top || 0) + (containerRef.current?.clientHeight || 400) / 2
        );
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const newImg: CanvasItem = {
          id: uid('img'),
          kind: 'image',
          x: center.x - w / 2,
          y: center.y - h / 2,
          w,
          h,
          dataUrl,
          title: file.name,
          zIndex: maxZ + 1,
        };
        commitCanvas({ ...canvas, items: [...items, newImg] });
        setSelectedIds([newImg.id]);
      };
      img.src = dataUrl;
    } catch {
      onNotify('Failed to load image file.', 'error');
    }
  };

  const handleRunCanvasAi = async () => {
    if (!aiPopover) return;
    setAiBusy(true);
    try {
      const regionItems = items.filter((it) => boundsIntersect(getItemBounds(it), aiPopover.region));
      const snapshotUrl = await renderCanvasSnapshotDataUrl(items, aiPopover.region, darkMode, 28);
      const canvasTextContext = extractCanvasTextContext(regionItems.length > 0 ? regionItems : items);

      const res = await callCanvasAssist({
        prompt: aiPrompt.trim() || 'Explain, solve, or summarize this region using the selected sources.',
        canvasTextContext,
        noteTextContext,
        imageDataUrl: snapshotUrl,
        sources,
        handwritingProfile,
        outputStyle: aiOutputMode === 'direct_handwritten' ? 'handwritten' : 'clean',
        allowWebSearch: aiAllowWeb,
      });

      const mergedIndex = res.recognizedHandwriting
        ? `${page.recognizedTextIndex || ''} ${res.recognizedHandwriting}`.trim()
        : undefined;

      if (aiOutputMode === 'cloud') {
        const cloud: HighlightCloud = {
          id: uid('cloud'),
          x: aiPopover.region.x,
          y: aiPopover.region.y,
          w: aiPopover.region.w,
          h: aiPopover.region.h,
          query: aiPrompt.trim() || 'Canvas region explanation',
          answer: res.answer,
          citations: res.citations || [],
          webCitations: res.webCitations || [],
          notFoundInSources: res.notFoundInSources,
          collapsed: false,
          createdAt: new Date().toISOString(),
        };
        commitCanvas({ ...canvas, clouds: [...clouds, cloud] }, true, mergedIndex);
      } else {
        const isHw = aiOutputMode === 'direct_handwritten';
        const aiTextItem: CanvasTextItem = {
          id: uid('aitxt'),
          kind: 'text',
          x: aiPopover.region.x + aiPopover.region.w + 24,
          y: aiPopover.region.y,
          w: 310,
          h: 150,
          text: res.answer,
          color: isHw ? handwritingProfile.preferredInkColor : darkMode ? '#E2E8F0' : '#0F172A',
          bgColor: isHw ? 'transparent' : darkMode ? 'rgba(30, 58, 138, 0.22)' : 'rgba(239, 246, 255, 0.92)',
          fontSize: isHw ? 22 : 13,
          isHandwritten: isHw,
          handwritingFont: isHw ? handwritingProfile.fontFamily : undefined,
          zIndex: maxZ + 1,
          isAI: true,
          citations: res.citations || [],
        };
        commitCanvas({ ...canvas, items: [...items, aiTextItem] }, true, mergedIndex);
      }

      setAiPopover(null);
      setAiPrompt('');
      onNotify(aiOutputMode === 'cloud' ? 'ZiinK AI Highlight Cloud attached.' : 'ZiinK AI annotation placed on canvas.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZiinK AI request failed.', 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const handleRecognizeSelection = async (sendToNotes = false) => {
    const region = selectedBounds || combineBounds(items.map(getItemBounds));
    if (!region) {
      onNotify('Draw or select handwriting first.', 'error');
      return;
    }
    setOcrBusy(true);
    try {
      const snapshot = await renderCanvasSnapshotDataUrl(items, region, darkMode, 20);
      const res = await callHandwritingOCR({ imageDataUrl: snapshot, handwritingProfile });
      if (!res.text.trim()) {
        onNotify('No readable handwriting detected in the selected area.', 'error');
        return;
      }
      const nextIndex = `${page.recognizedTextIndex || ''} ${res.text}`.trim();
      if (sendToNotes && onSendOcrToNotes) {
        onUpdateCanvas(canvas, nextIndex);
        onSendOcrToNotes(res.text);
        onNotify('Handwriting converted to editable text in Notes.');
      } else {
        const ocrItem: CanvasTextItem = {
          id: uid('ocr'),
          kind: 'text',
          x: region.x,
          y: region.y + region.h + 16,
          w: Math.max(240, region.w),
          h: 72,
          text: res.text,
          color: darkMode ? '#F3F4F6' : '#111827',
          bgColor: darkMode ? 'rgba(30,41,59,0.9)' : 'rgba(248,250,252,0.95)',
          fontSize: 13,
          isAI: true,
          zIndex: maxZ + 1,
        };
        commitCanvas({ ...canvas, items: [...items, ocrItem] }, true, nextIndex);
        onNotify('Handwriting recognized as text on canvas.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'OCR failed.', 'error');
    } finally {
      setOcrBusy(false);
    }
  };

  const handleExportPng = async () => {
    const b = combineBounds(items.map(getItemBounds)) || { x: 0, y: 0, w: 960, h: 640 };
    const url = await renderCanvasSnapshotDataUrl(items, b, darkMode, 40);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${page.title.replace(/[^a-z0-9-_]+/gi, '_')}.png`;
    a.click();
  };

  const handleExportSvg = () => {
    const svg = exportPageToSvg(page, darkMode);
    triggerFileDownload(svg, `${page.title.replace(/[^a-z0-9-_]+/gi, '_')}.svg`, 'image/svg+xml');
  };

  const bgPatternStyle = useMemo<React.CSSProperties>(() => {
    const isBlueprint = pattern === 'blueprint';
    const dotColor = isBlueprint
      ? 'rgba(255,255,255,0.22)'
      : darkMode
      ? 'rgba(148,163,184,0.22)'
      : 'rgba(116,96,74,0.26)';
    const minorColor = isBlueprint
      ? 'rgba(255,255,255,0.1)'
      : darkMode
      ? 'rgba(148,163,184,0.08)'
      : 'rgba(120,98,74,0.09)';
    const majorColor = isBlueprint
      ? 'rgba(255,255,255,0.22)'
      : darkMode
      ? 'rgba(148,163,184,0.18)'
      : 'rgba(120,98,74,0.18)';
    const size = Math.max(12, 24 * viewport.zoom);
    const majorSize = size * 4;
    const ox = viewport.x % size;
    const oy = viewport.y % size;
    const mox = viewport.x % majorSize;
    const moy = viewport.y % majorSize;
    if (pattern === 'dot') {
      return {
        backgroundImage: `radial-gradient(${dotColor} 1.15px, transparent 1.15px)`,
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${ox}px ${oy}px`,
      };
    }
    if (pattern === 'grid' || pattern === 'blueprint') {
      return {
        backgroundColor: isBlueprint ? '#163859' : undefined,
        backgroundImage: `linear-gradient(to right, ${majorColor} 1px, transparent 1px), linear-gradient(to bottom, ${majorColor} 1px, transparent 1px), linear-gradient(to right, ${minorColor} 1px, transparent 1px), linear-gradient(to bottom, ${minorColor} 1px, transparent 1px)`,
        backgroundSize: `${majorSize}px ${majorSize}px, ${majorSize}px ${majorSize}px, ${size}px ${size}px, ${size}px ${size}px`,
        backgroundPosition: `${mox}px ${moy}px, ${mox}px ${moy}px, ${ox}px ${oy}px, ${ox}px ${oy}px`,
      };
    }
    if (pattern === 'isometric') {
      const iso = Math.max(18, 32 * viewport.zoom);
      return {
        backgroundImage: `linear-gradient(30deg, ${minorColor} 1px, transparent 1px), linear-gradient(150deg, ${minorColor} 1px, transparent 1px), linear-gradient(90deg, ${minorColor} 1px, transparent 1px)`,
        backgroundSize: `${iso}px ${Math.round(iso * 1.732)}px`,
        backgroundPosition: `${ox}px ${oy}px`,
      };
    }
    if (pattern === 'ruled' || pattern === 'cornell') {
      return {
        backgroundImage: `linear-gradient(to bottom, ${majorColor} 1px, transparent 1px)`,
        backgroundSize: `${size}px ${Math.max(18, size * 1.3)}px`,
        backgroundPosition: `0 ${oy}px`,
      };
    }
    return {};
  }, [pattern, viewport, darkMode]);

  const applyStarterTemplate = (kind: 'flowchart' | 'brainstorm' | 'cornell' | 'formulas') => {
    setUndoStack((s) => [...s.slice(-29), canvas]);
    setRedoStack([]);
    const t = uid('st');
    const maxZ = items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
    const ink = darkMode ? '#E2E8F0' : '#2A221B';
    if (kind === 'flowchart') {
      const added: CanvasItem[] = [
        { id: `${t}_1`, kind: 'rect', x: 80, y: 120, w: 180, h: 80, strokeColor: '#1F5673', fillColor: 'rgba(31,86,115,0.08)', strokeWidth: 2, label: '1. Input / Problem', zIndex: maxZ + 1 },
        { id: `${t}_a1`, kind: 'arrow', x: 266, y: 160, w: 58, h: 0, strokeColor: '#6B5D4E', fillColor: 'transparent', strokeWidth: 2, zIndex: maxZ + 2 },
        { id: `${t}_2`, kind: 'diamond', x: 330, y: 112, w: 160, h: 96, strokeColor: '#8B5A2B', fillColor: 'rgba(139,90,43,0.08)', strokeWidth: 2, label: 'Decision?', zIndex: maxZ + 3 },
        { id: `${t}_a2`, kind: 'arrow', x: 496, y: 160, w: 58, h: 0, strokeColor: '#6B5D4E', fillColor: 'transparent', strokeWidth: 2, zIndex: maxZ + 4 },
        { id: `${t}_3`, kind: 'rect', x: 560, y: 120, w: 180, h: 80, strokeColor: '#2F6F4E', fillColor: 'rgba(47,111,78,0.08)', strokeWidth: 2, label: '3. Verified Output', zIndex: maxZ + 5 },
      ];
      onUpdateCanvas({ ...canvas, pattern: 'grid', items: [...items, ...added] });
    } else if (kind === 'brainstorm') {
      const added: CanvasItem[] = [
        { id: `${t}_c`, kind: 'ellipse', x: 290, y: 180, w: 200, h: 90, strokeColor: '#1F5673', fillColor: 'rgba(31,86,115,0.1)', strokeWidth: 2, label: 'Core Idea', zIndex: maxZ + 1 },
        { id: `${t}_s1`, kind: 'sticky', x: 70, y: 90, w: 185, h: 105, text: 'Key question or constraint...', color: '#2A221B', bgColor: '#FBF0C9', fontSize: 13, zIndex: maxZ + 2 },
        { id: `${t}_s2`, kind: 'sticky', x: 525, y: 90, w: 185, h: 105, text: 'Supporting evidence...', color: '#1E2A22', bgColor: '#DFECE1', fontSize: 13, zIndex: maxZ + 3 },
        { id: `${t}_s3`, kind: 'sticky', x: 70, y: 290, w: 185, h: 105, text: 'Risks / trade-offs...', color: '#332028', bgColor: '#F6DFE6', fontSize: 13, zIndex: maxZ + 4 },
        { id: `${t}_s4`, kind: 'sticky', x: 525, y: 290, w: 185, h: 105, text: 'Next action steps...', color: '#1E2733', bgColor: '#DCE8F5', fontSize: 13, zIndex: maxZ + 5 },
      ];
      onUpdateCanvas({ ...canvas, pattern: 'dot', items: [...items, ...added] });
    } else if (kind === 'cornell') {
      const added: CanvasItem[] = [
        { id: `${t}_h`, kind: 'text', x: 240, y: 36, w: 500, h: 42, text: 'Topic Title — Lecture / Chapter Notes', color: ink, bgColor: 'transparent', fontSize: 22, zIndex: maxZ + 1 },
        { id: `${t}_cue`, kind: 'sticky', x: 28, y: 105, w: 170, h: 260, text: 'Cues & Questions\n\n• Why?\n• Key terms?\n• Exam focus?', color: '#2A221B', bgColor: '#F6EFE2', fontSize: 12.5, zIndex: maxZ + 2 },
        { id: `${t}_sum`, kind: 'rect', x: 28, y: 400, w: 720, h: 110, strokeColor: '#8B5A2B', fillColor: 'rgba(139,90,43,0.05)', strokeWidth: 1.5, label: 'Summary (2–3 sentences synthesizing the main takeaway)', zIndex: maxZ + 3 },
      ];
      onUpdateCanvas({ ...canvas, pattern: 'cornell', items: [...items, ...added] });
    } else {
      const added: CanvasItem[] = [
        { id: `${t}_fh`, kind: 'text', x: 70, y: 46, w: 460, h: 40, text: 'Formula & Derivation Board', color: ink, bgColor: 'transparent', fontSize: 22, zIndex: maxZ + 1 },
        { id: `${t}_f1`, kind: 'rect', x: 70, y: 108, w: 290, h: 104, strokeColor: '#1F5673', fillColor: 'rgba(31,86,115,0.06)', strokeWidth: 1.8, label: 'Given / Formula\nPress ⌘/ to insert any equation', zIndex: maxZ + 2 },
        { id: `${t}_f2`, kind: 'rect', x: 390, y: 108, w: 290, h: 104, strokeColor: '#2F6F4E', fillColor: 'rgba(47,111,78,0.06)', strokeWidth: 1.8, label: 'Final Answer & Units\nUse Ruler & Smart Ink to sketch', zIndex: maxZ + 3 },
        { id: `${t}_fs`, kind: 'sticky', x: 70, y: 245, w: 610, h: 110, text: 'Step-by-step scratchpad — double-click to type (\\alpha, \\sum, 2+2 autocomplete supported!).', color: '#2A221B', bgColor: '#FBF0C9', fontSize: 13, zIndex: maxZ + 4 },
      ];
      onUpdateCanvas({ ...canvas, pattern: 'grid', items: [...items, ...added] });
    }
    onNotify('Starter layout placed on canvas.');
  };

  const sortedItems = useMemo(() => [...items].sort((a, b) => a.zIndex - b.zIndex), [items]);

  // Performance: cache SVG stroke path strings so pan/laser/UI updates never recompute stroke math
  const strokePathMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const it of items) {
      if (it.kind === 'stroke') {
        map.set(it.id, strokeToCubicSvgPath(it.points));
      }
    }
    return map;
  }, [items]);

  const tapeCount = useMemo(() => items.filter((it) => it.kind === 'tape').length, [items]);
  const hasHiddenTape = useMemo(
    () => items.some((it) => it.kind === 'tape' && !it.revealed),
    [items]
  );
  const selectedHasSticky = useMemo(
    () => items.some((it) => selectedIds.includes(it.id) && it.kind === 'sticky'),
    [items, selectedIds]
  );
  const selectedSingleImage = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    const found = items.find((it) => it.id === selectedIds[0] && it.kind === 'image');
    return found && found.kind === 'image' ? found : null;
  }, [items, selectedIds]);

  const minimapData = useMemo(() => {
    const allBounds = combineBounds(items.map(getItemBounds));
    const base = allBounds
      ? {
          x: Math.min(allBounds.x - 160, -100),
          y: Math.min(allBounds.y - 160, -100),
          w: Math.max(allBounds.w + 320, 900),
          h: Math.max(allBounds.h + 320, 620),
        }
      : { x: -100, y: -100, w: 900, h: 620 };
    return base;
  }, [items]);

  const cursorClass =
    spacePressed || tool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'pen' || tool === 'highlighter' || tool === 'ai' || tool === 'rect' || tool === 'ellipse' || tool === 'diamond' || tool === 'arrow' || tool === 'tape' || tool === 'laser'
      ? 'cursor-crosshair'
      : tool === 'eraser'
      ? 'cursor-none'
      : tool === 'text' || tool === 'sticky'
      ? 'cursor-text'
      : 'cursor-default';

  const shapeOptions: Array<{ id: 'rect' | 'ellipse' | 'diamond' | 'arrow'; icon: React.ReactNode; label: string }> = [
    { id: 'rect', icon: <Square className="w-4 h-4" />, label: 'Rectangle (R)' },
    { id: 'ellipse', icon: <Circle className="w-4 h-4" />, label: 'Ellipse (O)' },
    { id: 'diamond', icon: <Diamond className="w-4 h-4" />, label: 'Diamond' },
    { id: 'arrow', icon: <ArrowUpRight className="w-4 h-4" />, label: 'Arrow (A)' },
  ];
  const isShapeActive = tool === 'rect' || tool === 'ellipse' || tool === 'diamond' || tool === 'arrow';
  const activeShapeIcon = shapeOptions.find((s) => s.id === (isShapeActive ? tool : lastShapeTool))?.icon || <Square className="w-4 h-4" />;

  return (
    <div
      ref={containerRef}
      style={bgPatternStyle}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => setEraserCursor(null)}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement)?.closest('[data-canvas-ui]')) return;
        e.preventDefault();
        const rect = containerRef.current?.getBoundingClientRect();
        const worldX = rect ? (e.clientX - rect.left - viewport.x) / viewport.zoom : 100;
        const worldY = rect ? (e.clientY - rect.top - viewport.y) / viewport.zoom : 100;
        setCanvasCtx({ x: e.clientX, y: e.clientY, worldX, worldY });
      }}
      className={`relative w-full h-full overflow-hidden touch-none select-none zk-paper ${cursorClass}`}
    >
      {tool === 'eraser' && eraserCursor && (
        <div
          aria-hidden
          style={{
            left: eraserCursor.x,
            top: eraserCursor.y,
            width: Math.max(18, eraserSize * 2 * Math.min(2, Math.max(0.5, viewport.zoom))),
            height: Math.max(18, eraserSize * 2 * Math.min(2, Math.max(0.5, viewport.zoom))),
          }}
          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-30 rounded-full border-2 shadow-sm ${
            eraserMode === 'highlighter'
              ? 'border-amber-500 bg-amber-300/20'
              : eraserMode === 'partial'
              ? 'border-[var(--zk-accent)] bg-[var(--zk-accent-soft)]/50 border-dashed'
              : 'border-red-500 bg-red-400/15'
          }`}
        />
      )}
      <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

      {/* Subtle Starter Helper when sheet is completely empty */}
      {items.length === 0 && clouds.length === 0 && pattern !== 'blueprint' && (
        <div
          data-canvas-ui
          className="no-print absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-[92%] max-w-md rounded-2xl border zk-border bg-[var(--zk-card)]/90 backdrop-blur-sm p-5 text-center shadow-sm pointer-events-auto"
        >
          <p className="font-display text-sm font-semibold">Blank sheet — start with a click or sketch freely</p>
          <p className="text-[11.5px] zk-muted mt-1">
            Use the tool dock on the left, draw a <span className="font-mono font-bold">⌘</span> shape for ZiinK AI, or drop a starter layout:
          </p>
          <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs">
            <button type="button" onClick={() => applyStarterTemplate('flowchart')} className="px-3 py-2 rounded-lg border zk-border zk-paper zk-hover font-medium text-left">
              Flowchart Diagram
            </button>
            <button type="button" onClick={() => applyStarterTemplate('brainstorm')} className="px-3 py-2 rounded-lg border zk-border zk-paper zk-hover font-medium text-left">
              Sticky Brainstorm
            </button>
            <button type="button" onClick={() => applyStarterTemplate('cornell')} className="px-3 py-2 rounded-lg border zk-border zk-paper zk-hover font-medium text-left">
              Cornell Notes
            </button>
            <button type="button" onClick={() => applyStarterTemplate('formulas')} className="px-3 py-2 rounded-lg border zk-border zk-paper zk-hover font-medium text-left">
              Formula Board
            </button>
          </div>
        </div>
      )}

      {/* Cornell Notes Cue Margin Overlay */}
      {pattern === 'cornell' && (
        <div
          className="absolute inset-y-0 left-0 pointer-events-none border-r-2 border-rose-400/40 dark:border-rose-500/30"
          style={{ width: Math.max(120, Math.min(280, viewport.x + 210 * viewport.zoom)) }}
        />
      )}

      {/* Transformed Infinite World */}
      <div
        className="absolute inset-0 origin-top-left"
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        }}
      >
        {/* SVG layer for freehand strokes & shapes */}
        <svg
          className="absolute overflow-visible pointer-events-none transition-opacity duration-200 motion-reduce:transition-none"
          style={{ left: 0, top: 0, width: 1, height: 1, opacity: 'var(--zk-ink-opacity, 1)' }}
        >
          <defs>
            <marker id="zink-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
              <path d="M0,0 L0,6 L9,3 z" fill={isBlueprint ? '#E2E8F0' : '#64748B'} />
            </marker>
          </defs>

          {/* Highlight Cloud Soft Regions */}
          {clouds.map((c) => (
            <rect
              key={`hr-${c.id}`}
              x={c.x - 6}
              y={c.y - 6}
              width={c.w + 12}
              height={c.h + 12}
              rx={12}
              fill="rgba(37, 99, 235, 0.08)"
              stroke="rgba(37, 99, 235, 0.35)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
          ))}

          {/* Strokes */}
          {sortedItems
            .filter((it): it is CanvasStrokeItem => it.kind === 'stroke')
            .map((str) => (
              <path
                key={str.id}
                d={strokePathMap.get(str.id) || strokeToCubicSvgPath(str.points)}
                fill="none"
                stroke={str.color}
                strokeWidth={str.size}
                strokeOpacity={str.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={
                  str.lineStyle === 'dashed'
                    ? `${Math.max(8, str.size * 3.2)} ${Math.max(5, str.size * 2.2)}`
                    : str.lineStyle === 'dotted'
                    ? `1 ${Math.max(6, str.size * 2.4)}`
                    : undefined
                }
                className="pointer-events-stroke cursor-pointer"
                onPointerDown={(e) => startItemDrag(e as unknown as React.PointerEvent, str)}
              />
            ))}

          {/* Active Drawing Stroke */}
          {activeStroke && (
            <path
              d={strokeToCubicSvgPath(activeStroke.points)}
              fill="none"
              stroke={activeStroke.color}
              strokeWidth={activeStroke.size}
              strokeOpacity={activeStroke.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={tool === 'ai' ? '6 4' : undefined}
            />
          )}

          {/* Shape Draft */}
          {shapeDraft && shapeDraft.kind === 'arrow' && (
            <line
              x1={shapeDraft.startX}
              y1={shapeDraft.startY}
              x2={shapeDraft.curX}
              y2={shapeDraft.curY}
              stroke={inkColor}
              strokeWidth={2}
              markerEnd="url(#zink-arrow)"
            />
          )}
          {shapeDraft && shapeDraft.kind === 'rect' && (
            <rect
              x={Math.min(shapeDraft.startX, shapeDraft.curX)}
              y={Math.min(shapeDraft.startY, shapeDraft.curY)}
              width={Math.abs(shapeDraft.curX - shapeDraft.startX)}
              height={Math.abs(shapeDraft.curY - shapeDraft.startY)}
              rx={8}
              fill="rgba(37,99,235,0.06)"
              stroke={inkColor}
              strokeWidth={2}
            />
          )}
          {shapeDraft && shapeDraft.kind === 'ellipse' && (
            <ellipse
              cx={(shapeDraft.startX + shapeDraft.curX) / 2}
              cy={(shapeDraft.startY + shapeDraft.curY) / 2}
              rx={Math.abs(shapeDraft.curX - shapeDraft.startX) / 2}
              ry={Math.abs(shapeDraft.curY - shapeDraft.startY) / 2}
              fill="rgba(37,99,235,0.06)"
              stroke={inkColor}
              strokeWidth={2}
            />
          )}
          {shapeDraft && shapeDraft.kind === 'diamond' && (() => {
            const x = Math.min(shapeDraft.startX, shapeDraft.curX);
            const y = Math.min(shapeDraft.startY, shapeDraft.curY);
            const w = Math.abs(shapeDraft.curX - shapeDraft.startX);
            const h = Math.abs(shapeDraft.curY - shapeDraft.startY);
            return (
              <polygon
                points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`}
                fill="rgba(37,99,235,0.06)"
                stroke={inkColor}
                strokeWidth={2}
              />
            );
          })()}

          {shapeDraft && shapeDraft.kind === 'tape' && (
            <rect
              x={Math.min(shapeDraft.startX, shapeDraft.curX)}
              y={Math.min(shapeDraft.startY, shapeDraft.curY)}
              width={Math.abs(shapeDraft.curX - shapeDraft.startX)}
              height={Math.abs(shapeDraft.curY - shapeDraft.startY)}
              rx={6}
              fill="rgba(245,158,11,0.55)"
              stroke="#D97706"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
          )}

          {/* Laser Pointer Glowing Trail */}
          {laserTrail.length > 1 && (
            <path
              d={strokeToCubicSvgPath(laserTrail)}
              fill="none"
              stroke="#EF4444"
              strokeWidth={6}
              strokeOpacity={0.75}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Existing Arrows */}
          {sortedItems
            .filter((it) => it.kind === 'arrow')
            .map((arr) =>
              arr.kind === 'arrow' ? (
                <line
                  key={arr.id}
                  x1={arr.x}
                  y1={arr.y}
                  x2={arr.x + arr.w}
                  y2={arr.y + arr.h}
                  stroke={arr.strokeColor}
                  strokeWidth={arr.strokeWidth}
                  strokeDasharray={
                    arr.lineStyle === 'dashed' ? '8 6' : arr.lineStyle === 'dotted' ? '2 6' : undefined
                  }
                  markerEnd="url(#zink-arrow)"
                  className="pointer-events-stroke cursor-pointer"
                  onPointerDown={(e) => startItemDrag(e as unknown as React.PointerEvent, arr)}
                />
              ) : null
            )}
        </svg>

        {/* DOM Objects (Shapes with labels, Text, Sticky, Images/PDFs) */}
        {sortedItems.map((item) => {
          const isSelected = selectedIds.includes(item.id);
          if (item.kind === 'stroke' || item.kind === 'arrow') return null;

          if (item.kind === 'rect' || item.kind === 'ellipse' || item.kind === 'diamond') {
            return (
              <div
                key={item.id}
                onPointerDown={(e) => startItemDrag(e, item)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingTextId(item.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedIds([item.id]);
                  const rect = containerRef.current?.getBoundingClientRect();
                  const worldX = rect ? (e.clientX - rect.left - viewport.x) / viewport.zoom : item.x;
                  const worldY = rect ? (e.clientY - rect.top - viewport.y) / viewport.zoom : item.y;
                  setCanvasCtx({ x: e.clientX, y: e.clientY, worldX, worldY, itemId: item.id });
                }}
                style={{
                  left: item.x,
                  top: item.y,
                  width: item.w,
                  height: item.h,
                  zIndex: item.zIndex,
                }}
                className={`absolute flex items-center justify-center ${
                  isSelected ? 'ring-2 ring-blue-500 ring-offset-2 rounded-lg' : ''
                }`}
              >
                <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none">
                  {item.kind === 'rect' && (
                    <rect
                      x={1}
                      y={1}
                      width={Math.max(1, item.w - 2)}
                      height={Math.max(1, item.h - 2)}
                      rx={10}
                      fill={item.fillColor}
                      stroke={item.strokeColor}
                      strokeWidth={item.strokeWidth}
                      strokeDasharray={
                        item.lineStyle === 'dashed' ? '8 6' : item.lineStyle === 'dotted' ? '2 6' : undefined
                      }
                    />
                  )}
                  {item.kind === 'ellipse' && (
                    <ellipse
                      cx={item.w / 2}
                      cy={item.h / 2}
                      rx={Math.max(1, item.w / 2 - 2)}
                      ry={Math.max(1, item.h / 2 - 2)}
                      fill={item.fillColor}
                      stroke={item.strokeColor}
                      strokeWidth={item.strokeWidth}
                      strokeDasharray={
                        item.lineStyle === 'dashed' ? '8 6' : item.lineStyle === 'dotted' ? '2 6' : undefined
                      }
                    />
                  )}
                  {item.kind === 'diamond' && (
                    <polygon
                      points={`${item.w / 2},2 ${item.w - 2},${item.h / 2} ${item.w / 2},${item.h - 2} 2,${item.h / 2}`}
                      fill={item.fillColor}
                      stroke={item.strokeColor}
                      strokeWidth={item.strokeWidth}
                      strokeDasharray={
                        item.lineStyle === 'dashed' ? '8 6' : item.lineStyle === 'dotted' ? '2 6' : undefined
                      }
                    />
                  )}
                </svg>
                {editingTextId === item.id ? (
                  <textarea
                    autoFocus
                    value={item.label || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateCanvas({
                        ...canvas,
                        items: items.map((x) => (x.id === item.id ? { ...item, label: val } : x)),
                      });
                    }}
                    onBlur={() => setEditingTextId(null)}
                    className="relative z-10 w-[85%] bg-transparent text-center text-xs font-medium text-neutral-900 dark:text-neutral-100 resize-none focus:outline-none"
                  />
                ) : (
                  <span className="relative z-10 px-3 text-center text-xs font-medium text-neutral-800 dark:text-neutral-100 whitespace-pre-line pointer-events-none">
                    {item.label}
                  </span>
                )}
                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, item)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-blue-600 border-2 border-white rounded-sm cursor-se-resize"
                  />
                )}
              </div>
            );
          }

          if (item.kind === 'text' || item.kind === 'sticky') {
            const isEditing = editingTextId === item.id;
            const hwClass = item.isHandwritten
              ? HANDWRITING_CLASS[item.handwritingFont || handwritingProfile.fontFamily] || 'font-hand-kalam'
              : '';
            const hwStyle: React.CSSProperties = item.isHandwritten
              ? {
                  transform: `rotate(${item.rotation || 0}deg) skewX(${-handwritingProfile.slantDeg}deg)`,
                  letterSpacing: `${handwritingProfile.letterSpacingEm}em`,
                  fontWeight: handwritingProfile.strokeWeight === 'bold' ? 700 : 400,
                }
              : {
                  transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                };
            return (
              <div
                key={item.id}
                onPointerDown={(e) => startItemDrag(e, item)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingTextId(item.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedIds([item.id]);
                  const rect = containerRef.current?.getBoundingClientRect();
                  const worldX = rect ? (e.clientX - rect.left - viewport.x) / viewport.zoom : item.x;
                  const worldY = rect ? (e.clientY - rect.top - viewport.y) / viewport.zoom : item.y;
                  setCanvasCtx({ x: e.clientX, y: e.clientY, worldX, worldY, itemId: item.id });
                }}
                style={{
                  left: item.x,
                  top: item.y,
                  width: item.w,
                  minHeight: item.h,
                  zIndex: item.zIndex,
                  backgroundColor: item.bgColor,
                  ...hwStyle,
                }}
                className={`absolute rounded-lg transition-shadow ${
                  item.kind === 'sticky' ? 'p-3 shadow-sm border border-amber-300/60' : item.isAI && !item.isHandwritten ? 'p-3 border border-blue-200 dark:border-blue-800 shadow-xs' : 'p-1.5'
                } ${isSelected ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`}
              >
                {item.isAI && (
                  <div className="mb-1 flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    <span>AI</span>
                    {item.isHandwritten && <span>· user style</span>}
                  </div>
                )}
                {isEditing ? (
                  (() => {
                    const canvasSugs = canvasAutocomplete
                      ? getSmartAutocomplete(item.text, autocompleteCorpus)
                      : [];
                    const doApply = (sug: (typeof canvasSugs)[number]) => {
                      const nextText = applySmartSuggestion(item.text, sug);
                      onUpdateCanvas({
                        ...canvas,
                        items: items.map((x) => (x.id === item.id ? { ...x, text: nextText } : x)),
                      });
                    };
                    return (
                      <div className="relative">
                        <textarea
                          autoFocus
                          value={item.text}
                          placeholder="Type here… (\alpha, ;today, 15% of 200, 10 km to mi)"
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateCanvas({
                              ...canvas,
                              items: items.map((x) => (x.id === item.id ? { ...x, text: val } : x)),
                            });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab' && canvasSugs.length > 0) {
                              e.preventDefault();
                              doApply(canvasSugs[0]);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingTextId(null);
                            }
                          }}
                          onBlur={() => setEditingTextId(null)}
                          style={{ color: item.color, fontSize: item.fontSize }}
                          className={`w-full min-h-[36px] bg-transparent resize-none focus:outline-none leading-snug ${hwClass}`}
                        />
                        {(canvasSugs.length > 0 || item.text.trim().length >= 8) && (
                          <div
                            data-canvas-ui
                            className={`no-print absolute left-0 top-full mt-1 z-40 flex flex-wrap items-center gap-1 p-1.5 rounded-lg backdrop-blur-md border shadow-lg max-w-[360px] ${uiBarClass}`}
                          >
                            {canvasSugs.slice(0, 5).map((sug, si) => (
                              <button
                                key={`${sug.kind}-${si}`}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  doApply(sug);
                                }}
                                title={sug.detail}
                                className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                                  sug.kind === 'calc' || sug.kind === 'unit'
                                    ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-400/40'
                                    : sug.kind === 'symbol' || sug.kind === 'macro'
                                    ? 'zk-accent-soft zk-accent-text border border-[#1F5673]/25'
                                    : 'zk-paper border zk-border'
                                }`}
                              >
                                {sug.label}
                              </button>
                            ))}
                            {item.text.trim().length >= 8 && (
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const res = defaultZinkCoreAi.continueText({
                                    text: item.text,
                                    noteContext: noteTextContext || '',
                                    noteId: page.id,
                                    blockId: item.id,
                                  });
                                  if (res.routedToAsk || !res.completion.trim()) {
                                    onNotify?.('Question detected — use /ask or ?? in AI Chat to answer from sources.');
                                    return;
                                  }
                                  const merged = appendContinuationSafely(item.text, res.completion);
                                  if (merged !== item.text) {
                                    onUpdateCanvas({
                                      ...canvas,
                                      items: items.map((x) =>
                                        x.id === item.id ? { ...x, text: merged } : x
                                      ),
                                    });
                                  }
                                }}
                                title="Instant AI Continue"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium zk-accent-btn"
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                AI
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <div
                    style={{ color: item.color, fontSize: item.fontSize }}
                    className={`whitespace-pre-wrap leading-snug break-words ${hwClass}`}
                  >
                    {item.text || <span className="opacity-40 italic text-xs">Double-click to edit</span>}
                  </div>
                )}
                {item.citations && item.citations.length > 0 && (
                  <div className="mt-2 pt-1.5 border-t border-blue-200/60 dark:border-blue-800/60 flex flex-wrap gap-1 text-[10px]">
                    {item.citations.slice(0, 3).map((c, ci) => (
                      <button
                        key={ci}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveCite({ citation: c, indexNumber: ci + 1 });
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white transition-colors truncate max-w-full cursor-pointer"
                      >
                        <span className="font-mono font-semibold">[{ci + 1}]</span>
                        <span className="truncate">{c.sourceTitle}</span>
                      </button>
                    ))}
                  </div>
                )}
                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, item)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-blue-600 border-2 border-white rounded-sm cursor-se-resize"
                  />
                )}
              </div>
            );
          }

          if (item.kind === 'image') {
            return (
              <div
                key={item.id}
                onPointerDown={(e) => startItemDrag(e, item)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedIds([item.id]);
                  const rect = containerRef.current?.getBoundingClientRect();
                  const worldX = rect ? (e.clientX - rect.left - viewport.x) / viewport.zoom : item.x;
                  const worldY = rect ? (e.clientY - rect.top - viewport.y) / viewport.zoom : item.y;
                  setCanvasCtx({ x: e.clientX, y: e.clientY, worldX, worldY, itemId: item.id });
                }}
                style={{
                  left: item.x,
                  top: item.y,
                  width: item.w,
                  height: item.h,
                  zIndex: item.zIndex,
                  transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                }}
                className={`absolute rounded-lg overflow-hidden bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 shadow-sm ${
                  isSelected ? 'ring-2 ring-blue-500 ring-offset-2' : ''
                }`}
              >
                <img
                  src={item.dataUrl}
                  alt={item.title}
                  draggable={false}
                  className="w-full h-full object-contain pointer-events-none"
                />
                {item.pageNumber && (
                  <span className="absolute bottom-1.5 right-2 px-1.5 py-0.5 text-[10px] font-mono rounded bg-black/60 text-white">
                    p. {item.pageNumber}
                  </span>
                )}
                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, item)}
                    className="absolute right-0 bottom-0 w-4 h-4 bg-blue-600 border-2 border-white rounded-tl cursor-se-resize"
                  />
                )}
              </div>
            );
          }
          if (item.kind === 'tape') {
            return (
              <div
                key={item.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (tool === 'select') {
                    commitCanvas(
                      {
                        ...canvas,
                        items: items.map((x) =>
                          x.id === item.id && x.kind === 'tape' ? { ...x, revealed: !x.revealed } : x
                        ),
                      },
                      false
                    );
                  }
                }}
                style={{
                  left: item.x,
                  top: item.y,
                  width: item.w,
                  height: item.h,
                  zIndex: item.zIndex,
                }}
                title={item.revealed ? 'Click to hide again' : 'Click to peel & reveal answer'}
                className={`absolute rounded-md cursor-pointer flex items-center justify-center text-[11px] font-medium transition-all ${
                  item.revealed
                    ? 'bg-amber-400/15 border border-dashed border-amber-500/60 text-amber-700 dark:text-amber-400'
                    : 'bg-amber-400/95 border border-amber-500 text-amber-950 shadow-sm hover:brightness-95'
                }`}
              >
                {!item.revealed && <span>Tap to reveal</span>}
              </div>
            );
          }

          return null;
        })}

        {/* Unwritten Highlight Clouds */}
        {clouds.map((cloud) => (
          <div
            key={cloud.id}
            data-canvas-ui
            style={{ left: cloud.x + cloud.w + 18, top: cloud.y - 6, zIndex: maxZ + 20 }}
            className="absolute w-72 rounded-xl bg-white/95 dark:bg-[#1C2128]/95 backdrop-blur-sm border border-blue-200 dark:border-blue-800/80 shadow-lg"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-blue-100 dark:border-blue-900/60">
              <div className="flex items-center gap-1.5 min-w-0">
                <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 truncate">
                  ⌘ ZiinK AI Cloud
                </span>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    commitCanvas(
                      {
                        ...canvas,
                        clouds: clouds.map((c) => (c.id === cloud.id ? { ...c, collapsed: !c.collapsed } : c)),
                      },
                      false
                    )
                  }
                  aria-label="Toggle cloud"
                  className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500"
                >
                  {cloud.collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => commitCanvas({ ...canvas, clouds: clouds.filter((c) => c.id !== cloud.id) })}
                  aria-label="Remove cloud"
                  className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400 hover:text-red-500"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {!cloud.collapsed && (
              <div className="p-3 space-y-2 text-xs">
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">{cloud.query}</p>
                <p className="text-neutral-800 dark:text-neutral-200 leading-relaxed whitespace-pre-wrap">
                  {cloud.answer}
                </p>
                {cloud.notFoundInSources && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Not found in selected sources. Try enabling External Web Search.
                  </p>
                )}
                {cloud.citations.length > 0 && (
                  <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex flex-wrap gap-1">
                    {cloud.citations.map((cit: CitationRef, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveCite({ citation: cit, indexNumber: idx + 1 })}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/70 hover:bg-blue-600 hover:text-white text-[10px] transition-colors cursor-pointer"
                      >
                        <span className="font-mono font-semibold">[{idx + 1}]</span>
                        <span className="truncate max-w-[120px]">{cit.sourceTitle}</span>
                        <span className="opacity-70">· {cit.location}</span>
                      </button>
                    ))}
                  </div>
                )}
                {cloud.webCitations && cloud.webCitations.length > 0 && (
                  <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-1">
                    {cloud.webCitations.slice(0, 4).map((wc: WebCitationRef, idx) => (
                      <a
                        key={idx}
                        href={wc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 hover:underline truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{wc.title || wc.url}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {/* Lasso Selection Rectangle */}
        {lassoRect && (
          <div
            style={{ left: lassoRect.x, top: lassoRect.y, width: lassoRect.w, height: lassoRect.h }}
            className="absolute border border-blue-500 bg-blue-500/10 pointer-events-none"
          />
        )}
      </div>

      {/* Ergonomic Left Vertical Studio Tool Dock */}
      <div
        data-canvas-ui
        className={`no-print absolute left-1.5 sm:left-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-0.5 p-1 sm:p-1.5 rounded-2xl backdrop-blur-md border shadow-lg max-h-[calc(100%-6rem)] overflow-y-auto no-scrollbar ${uiBarClass}`}
      >
        {/* Navigate */}
        {(
          [
            { id: 'select' as CanvasTool, icon: <MousePointer2 className="w-4 h-4" />, label: 'Select / Lasso (V)' },
            { id: 'pan' as CanvasTool, icon: <Hand className="w-4 h-4" />, label: 'Pan (H or Space)' },
          ]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => { setTool(t.id); setShowShapesMenu(false); }}
            title={t.label}
            className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
              tool === t.id ? `${uiAccentBtnClass} shadow-xs` : uiIconMutedClass
            }`}
          >
            {t.icon}
          </button>
        ))}

        <div className={`w-5 h-px my-0.5 ${uiDividerClass}`} />

        {/* Draw */}
        {(
          [
            { id: 'pen' as CanvasTool, icon: <Pen className="w-4 h-4" />, label: 'Pen (P) · Draw ⌘ for ZiinK AI' },
            { id: 'highlighter' as CanvasTool, icon: <Highlighter className="w-4 h-4" />, label: 'Highlighter (M)' },
            { id: 'eraser' as CanvasTool, icon: <Eraser className="w-4 h-4" />, label: 'Eraser (E)' },
          ]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => { setTool(t.id); setShowShapesMenu(false); }}
            title={t.label}
            className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
              tool === t.id ? `${uiAccentBtnClass} shadow-xs` : uiIconMutedClass
            }`}
          >
            {t.icon}
          </button>
        ))}

        <div className={`w-5 h-px my-0.5 ${uiDividerClass}`} />

        {/* Build */}
        <button
          type="button"
          onClick={() => { setTool('text'); setShowShapesMenu(false); }}
          title="Text Box (T)"
          className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
            tool === 'text' ? `${uiAccentBtnClass} shadow-xs` : uiIconMutedClass
          }`}
        >
          <Type className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => { setTool('sticky'); setShowShapesMenu(false); }}
          title="Sticky Note (S)"
          className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
            tool === 'sticky' ? `${uiAccentBtnClass} shadow-xs` : uiIconMutedClass
          }`}
        >
          <StickyNote className="w-4 h-4" />
        </button>

        {/* Shapes Flyout Trigger */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              if (!isShapeActive) {
                setTool(lastShapeTool);
                setShowShapesMenu(true);
              } else {
                setShowShapesMenu((v) => !v);
              }
            }}
            title="Shapes & Connectors (R / O / A)"
            className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
              isShapeActive ? `${uiAccentBtnClass} shadow-xs` : uiIconMutedClass
            }`}
          >
            {activeShapeIcon}
          </button>
          {showShapesMenu && (
            <div className={`absolute left-12 top-0 flex items-center gap-1 p-1 rounded-xl border shadow-xl z-30 ${uiBarClass}`}>
              {shapeOptions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setLastShapeTool(s.id);
                    setTool(s.id);
                    setShowShapesMenu(false);
                  }}
                  title={s.label}
                  className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${
                    tool === s.id ? `${uiAccentSoftClass} font-semibold` : uiIconMutedClass
                  }`}
                >
                  {s.icon}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => { setTool('tape'); setShowShapesMenu(false); }}
          title="Study Tape (cover & tap to reveal)"
          className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
            tool === 'tape' ? `${uiAccentBtnClass} shadow-xs` : uiIconMutedClass
          }`}
        >
          <EyeOff className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => { setTool('laser'); setShowShapesMenu(false); }}
          title="Laser Pointer (L)"
          className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
            tool === 'laser' ? `${uiAccentBtnClass} shadow-xs` : uiIconMutedClass
          }`}
        >
          <Crosshair className="w-4 h-4" />
        </button>

        <div className={`w-5 h-px my-0.5 ${uiDividerClass}`} />

        {/* Power & Insert */}
        <button
          type="button"
          onClick={() => { setTool('ai'); setShowShapesMenu(false); }}
          title="ZiinK AI Region Trigger (⌘)"
          className={`w-9 h-9 flex items-center justify-center rounded-xl font-mono font-bold text-base transition-colors ${
            tool === 'ai'
              ? 'bg-blue-600 text-white shadow-xs'
              : isBlueprint
              ? 'text-sky-200 hover:text-white hover:bg-white/15'
              : 'text-blue-600 dark:text-blue-400 zk-hover'
          }`}
        >
          ⌘
        </button>
        {onOpenDomainToolkit && (
          <button
            type="button"
            onClick={onOpenDomainToolkit}
            title="Formula & Domain Toolkit (⌘/)"
            className={`w-9 h-9 flex items-center justify-center rounded-xl font-mono font-bold text-sm transition-colors ${
              isBlueprint ? 'text-white hover:bg-white/15' : 'zk-accent-text zk-hover'
            }`}
          >
            Σ
          </button>
        )}
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          title="Insert Image"
          className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${uiIconMutedClass}`}
        >
          <ImagePlus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onOpenPdfImport}
          title="Import PDF (Page-Range Selector)"
          className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${uiIconMutedClass}`}
        >
          <FileUp className="w-4 h-4" />
        </button>
        {onOpenMediaEditor && (
          <button
            type="button"
            onClick={() => onOpenMediaEditor({ mode: 'pdf' })}
            title="PDF & Image Studio (Edit, Save Modified PDF & AI Vision Reader)"
            className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${
              isBlueprint ? 'text-white bg-white/15 hover:bg-white/25' : 'zk-accent-text zk-accent-soft hover:opacity-90'
            }`}
          >
            <Wand2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Floating Contextual Tool Properties Strip (Top-Center, clean & never overcrowded) */}
      {(tool === 'pen' || tool === 'highlighter' || tool === 'eraser' || isShapeActive || tool === 'tape' || tool === 'text' || tool === 'sticky') && (
        <div
          data-canvas-ui
          className={`no-print absolute top-2 sm:top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl backdrop-blur-md border shadow-md text-xs max-w-[calc(100%-1rem)] overflow-x-auto no-scrollbar ${uiBarClass}`}
        >
          {(tool === 'pen' || tool === 'highlighter' || isShapeActive) && (
            <>
              <div className="flex items-center gap-1.5">
                {(tool === 'highlighter' ? HIGHLIGHT_SWATCHES : INK_SWATCHES).map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setInkColor(swatch)}
                    aria-label={`Color ${swatch}`}
                    style={{ backgroundColor: swatch }}
                    className={`w-4.5 h-4.5 rounded-full border transition-transform ${
                      inkColor === swatch
                        ? 'scale-125 ring-2 ring-[var(--zk-accent)] border-white'
                        : 'border-black/15 dark:border-white/20 hover:scale-110'
                    }`}
                  />
                ))}
                <label title="Custom ink color" className="relative w-5 h-5 rounded-full overflow-hidden border zk-border cursor-pointer shrink-0 flex items-center justify-center zk-paper text-[10px] font-bold">
                  +
                  <input
                    type="color"
                    value={inkColor}
                    onChange={(e) => setInkColor(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </label>
              </div>

              {(tool === 'pen' || tool === 'highlighter') && (
                <>
                  <div className={`w-px h-4 ${uiDividerClass}`} />
                  <div className="flex items-center gap-1" title="Stroke weight">
                    {[
                      { size: 2, dot: 5, label: 'Fine' },
                      { size: 3.5, dot: 8, label: 'Medium' },
                      { size: 6, dot: 11, label: 'Thick' },
                      { size: 10, dot: 15, label: 'Bold' },
                    ].map((opt) => (
                      <button
                        key={opt.size}
                        type="button"
                        onClick={() => setStrokeSize(opt.size)}
                        title={opt.label}
                        className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                          Math.abs(strokeSize - opt.size) < 0.8 ? uiAccentSoftClass : uiIconMutedClass
                        }`}
                      >
                        <span
                          style={{ width: opt.dot, height: opt.dot, backgroundColor: tool === 'highlighter' ? '#EAB308' : inkColor }}
                          className={`rounded-full block opacity-90 ${isBlueprint ? 'ring-1 ring-white/40' : ''}`}
                        />
                      </button>
                    ))}
                  </div>
                  <div className={`w-px h-4 hidden md:block ${uiDividerClass}`} />
                  <div className="hidden md:flex items-center gap-0.5 text-[10px]">
                    {(
                      [
                        { label: 'Fine', tool: 'pen', size: 1.5, op: 1, style: 'solid' },
                        { label: 'Fountain', tool: 'pen', size: 3.5, op: 0.92, style: 'solid' },
                        { label: 'Marker', tool: 'pen', size: 7, op: 0.85, style: 'solid' },
                        { label: 'Pastel', tool: 'highlighter', size: 4.5, op: 0.75, style: 'solid' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setTool(p.tool);
                          setStrokeSize(p.size);
                          setStrokeOpacity(p.op);
                          setLineStyle(p.style);
                        }}
                        className={`px-1.5 py-0.5 rounded whitespace-nowrap ${uiIconMutedClass}`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {(tool === 'pen' || isShapeActive) && (
                <>
                  <div className={`w-px h-4 ${uiDividerClass}`} />
                  <div className="flex items-center gap-0.5 text-[10px] font-mono">
                    {(['solid', 'dashed', 'dotted'] as const).map((ls) => (
                      <button
                        key={ls}
                        type="button"
                        onClick={() => setLineStyle(ls)}
                        title={`${ls} stroke`}
                        className={`px-1.5 py-0.5 rounded capitalize ${
                          lineStyle === ls ? `${uiAccentSoftClass} font-semibold` : uiIconMutedClass
                        }`}
                      >
                        {ls === 'solid' ? '—' : ls === 'dashed' ? '- -' : '···'}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {isShapeActive && tool !== 'arrow' && (
                <button
                  type="button"
                  onClick={() => setShapeFillTint((v) => !v)}
                  className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${
                    shapeFillTint ? uiAccentSoftClass : uiIconMutedClass
                  }`}
                >
                  {shapeFillTint ? 'Filled' : 'Outline'}
                </button>
              )}

              {(tool === 'pen' || tool === 'highlighter') && (
                <div className={`hidden sm:flex items-center gap-1 pl-1 text-[10px] ${uiSubtleTextClass}`}>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={strokeOpacity}
                    onChange={(e) => setStrokeOpacity(Number(e.target.value))}
                    title={`Opacity ${Math.round(strokeOpacity * 100)}%`}
                    className={`w-14 ${isBlueprint ? 'accent-sky-300' : 'accent-[#1F5673]'}`}
                  />
                </div>
              )}

              {tool === 'pen' && (
                <div className={`hidden lg:flex items-center gap-0.5 pl-1 border-l text-[10px] ${isBlueprint ? 'border-white/20' : 'zk-border'}`} title="Stroke stabilization / smoothing">
                  {(
                    [
                      { v: 0, label: 'Raw' },
                      { v: 1, label: 'Smooth' },
                      { v: 2, label: 'Silky' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setPenSmoothing(opt.v)}
                      className={`px-1.5 py-0.5 rounded whitespace-nowrap ${
                        penSmoothing === opt.v ? `${uiAccentSoftClass} font-semibold` : uiIconMutedClass
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {tool === 'eraser' && (
            <>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'partial', label: 'Partial Split' },
                    { id: 'stroke', label: 'Whole Stroke' },
                    { id: 'highlighter', label: 'Highlighter Only' },
                  ] as const
                ).map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => setEraserMode(em.id)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap ${
                      eraserMode === em.id ? uiAccentSoftClass : uiIconMutedClass
                    }`}
                  >
                    {em.label}
                  </button>
                ))}
              </div>
              <div className={`w-px h-4 ${uiDividerClass}`} />
              <div className={`flex items-center gap-1.5 text-[10.5px] ${uiSubtleTextClass}`}>
                <span>Size</span>
                <input
                  type="range"
                  min={10}
                  max={48}
                  step={2}
                  value={eraserSize}
                  onChange={(e) => setEraserSize(Number(e.target.value))}
                  className={`w-20 ${isBlueprint ? 'accent-sky-300' : 'accent-[#1F5673]'}`}
                />
                <span className="font-mono tabular-nums w-7">{eraserSize}px</span>
              </div>
              <div className={`w-px h-4 ${uiDividerClass}`} />
              {confirmClear ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      commitCanvas({ ...canvas, items: [], clouds: [] });
                      setConfirmClear(false);
                      onNotify('Canvas cleared (use Undo to restore).');
                    }}
                    className="px-2 py-0.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold whitespace-nowrap"
                  >
                    Confirm Clear?
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className={`px-1.5 py-0.5 rounded-md text-[11px] ${uiIconMutedClass}`}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  disabled={items.length === 0 && clouds.length === 0}
                  title="Clear all strokes, shapes, notes & AI clouds on this page (undo-safe)"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium disabled:opacity-40 whitespace-nowrap ${
                    isBlueprint ? 'text-rose-200 hover:bg-rose-500/25' : 'text-red-600 dark:text-red-400 hover:bg-red-500/10'
                  }`}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear All</span>
                </button>
              )}
            </>
          )}

          {tool === 'text' && (
            <span className={`text-[11px] whitespace-nowrap ${uiSubtleTextClass}`}>
              Click anywhere on paper to type · <code className="font-mono">\alpha</code> &amp; math autocomplete {canvasAutocomplete ? 'ON' : 'OFF'}
            </span>
          )}
          {tool === 'sticky' && (
            <span className={`text-[11px] whitespace-nowrap ${uiSubtleTextClass}`}>
              Click to drop a sticky note · Select any sticky to change its tint
            </span>
          )}
          {tool === 'tape' && (
            <span className={`text-[11px] whitespace-nowrap ${uiSubtleTextClass}`}>
              Drag over any answer to hide it · Click tape to peel &amp; reveal
            </span>
          )}
        </div>
      )}

      {/* Draggable Floating Calculator & Unit Converter */}
      {showCalc && (
        <FloatingCalculator
          title="Canvas Calculator"
          onClose={() => setShowCalc(false)}
          onInsertResult={(text) => {
            const z = canvas.viewport.zoom || 1;
            const cx = (-canvas.viewport.x + 280) / z;
            const cy = (-canvas.viewport.y + 180) / z;
            const calcItem: CanvasTextItem = {
              id: uid('calc'),
              kind: 'text',
              x: Math.round(cx),
              y: Math.round(cy),
              w: Math.max(200, Math.min(360, text.length * 8 + 40)),
              h: 52,
              text,
              color: isBlueprint ? '#F8FAFC' : darkMode ? '#F8FAFC' : '#111827',
              bgColor: isBlueprint ? 'rgba(12,39,64,0.92)' : darkMode ? 'rgba(30,41,59,0.92)' : 'rgba(255,252,245,0.95)',
              fontSize: 15,
              zIndex: items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0) + 1,
            };
            onUpdateCanvas({ ...canvas, items: [...items, calcItem] });
            onNotify('Inserted calculation onto Canvas.');
          }}
        />
      )}

      {/* Draggable & Rotatable Straightedge Ruler Overlay */}
      {showRuler && (
        <div
          data-canvas-ui
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            rulerDragRef.current = { sx: e.clientX, sy: e.clientY, ox: rulerState.x, oy: rulerState.y };
          }}
          onPointerMove={(e) => {
            if (!rulerDragRef.current) return;
            setRulerState((r) => ({
              ...r,
              x: rulerDragRef.current!.ox + (e.clientX - rulerDragRef.current!.sx),
              y: rulerDragRef.current!.oy + (e.clientY - rulerDragRef.current!.sy),
            }));
          }}
          onPointerUp={() => (rulerDragRef.current = null)}
          style={{
            left: rulerState.x,
            top: rulerState.y,
            transform: `rotate(${rulerState.angle}deg)`,
          }}
          className={`no-print absolute z-20 w-[520px] max-w-[85vw] h-14 rounded-lg backdrop-blur-md border shadow-lg cursor-move flex items-center justify-between px-3 select-none ${
            isBlueprint ? 'bg-[#0C2740]/85 border-white/25 text-white' : 'bg-[var(--zk-card)]/85 zk-border'
          }`}
        >
          <div
            className="absolute inset-x-0 top-0 h-3 opacity-60 pointer-events-none"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to right, currentColor 0, currentColor 1px, transparent 1px, transparent 16px)',
            }}
          />
          <span className={`font-mono text-[11px] font-semibold tabular-nums ${isBlueprint ? 'text-white' : 'text-neutral-700 dark:text-neutral-200'}`}>
            {rulerState.angle}°
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setRulerState((r) => ({ ...r, angle: (r.angle - 15 + 360) % 360 }))}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${isBlueprint ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-neutral-200/80 dark:bg-neutral-700'}`}
            >
              -15°
            </button>
            <button
              type="button"
              onClick={() => setRulerState((r) => ({ ...r, angle: 0 }))}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${isBlueprint ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-neutral-200/80 dark:bg-neutral-700'}`}
            >
              0°
            </button>
            <button
              type="button"
              onClick={() => setRulerState((r) => ({ ...r, angle: (r.angle + 15) % 360 }))}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${isBlueprint ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-neutral-200/80 dark:bg-neutral-700'}`}
            >
              +15°
            </button>
            <button
              type="button"
              onClick={() => setShowRuler(false)}
              className={`p-0.5 rounded ${isBlueprint ? 'hover:bg-white/20 text-white' : 'hover:bg-neutral-300/60 dark:hover:bg-neutral-600'}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Contextual Selection Action Bar */}
      {selectedIds.length > 0 && selectedBounds && (
        <div
          data-canvas-ui
          className={`no-print absolute bottom-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-2 py-1.5 rounded-xl border shadow-lg text-xs max-w-[calc(100%-1rem)] overflow-x-auto no-scrollbar backdrop-blur-md ${uiBarClass}`}
        >
          <button
            type="button"
            onClick={() =>
              setAiPopover({ region: selectedBounds, triggerLabel: `${selectedIds.length} selected item(s)` })
            }
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 font-medium whitespace-nowrap"
          >
            <span className="font-mono font-bold">⌘</span>
            <span>Ask ZiinK AI</span>
          </button>
          <button
            type="button"
            disabled={ocrBusy}
            onClick={() => handleRecognizeSelection(false)}
            title="Convert handwriting to editable text on canvas"
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg whitespace-nowrap ${uiControlMutedClass}`}
          >
            {ocrBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanText className="w-3.5 h-3.5" />}
            <span>To Text</span>
          </button>
          {onSendOcrToNotes && (
            <button
              type="button"
              disabled={ocrBusy}
              onClick={() => handleRecognizeSelection(true)}
              title="Convert handwriting to text in Notes editor"
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg whitespace-nowrap ${uiControlMutedClass}`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">To Notes</span>
            </button>
          )}
          {selectedSingleImage && onOpenMediaEditor && (
            <button
              type="button"
              onClick={() =>
                onOpenMediaEditor({
                  mode: 'image',
                  dataUrl: selectedSingleImage.dataUrl,
                  title: selectedSingleImage.title || 'Canvas Image',
                  itemId: selectedSingleImage.id,
                })
              }
              title="Edit, crop, annotate, or AI Vision Read this image"
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium whitespace-nowrap ${uiAccentSoftClass}`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Edit / AI Read</span>
            </button>
          )}
          {selectedHasSticky && (
            <>
              <div className={`w-px h-4 mx-0.5 ${uiDividerClass}`} />
              <div className="flex items-center gap-1 px-1">
                {STICKY_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title="Change sticky note color"
                    onClick={() =>
                      commitCanvas({
                        ...canvas,
                        items: items.map((it) =>
                          selectedIds.includes(it.id) && it.kind === 'sticky' ? { ...it, bgColor: c } : it
                        ),
                      })
                    }
                    style={{ backgroundColor: c }}
                    className="w-4 h-4 rounded-full border border-neutral-300 hover:scale-110 transition-transform"
                  />
                ))}
              </div>
            </>
          )}
          <div className={`w-px h-4 mx-0.5 ${uiDividerClass}`} />
          <button type="button" onClick={duplicateSelected} title="Duplicate" className={`p-1.5 rounded ${uiControlMutedClass}`}>
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={rotateSelected} title="Rotate 15°" className={`p-1.5 rounded ${uiControlMutedClass}`}>
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => moveLayer('front')} title="Bring to front" className={`p-1.5 rounded ${uiControlMutedClass}`}>
            <Layers className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              commitCanvas({ ...canvas, items: items.filter((it) => !selectedIds.includes(it.id)) });
              setSelectedIds([]);
            }}
            title="Delete selected"
            className={`p-1.5 rounded ${isBlueprint ? 'text-rose-200 hover:bg-rose-500/25' : 'hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400'}`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Contextual ZiinK AI Summon Popover */}
      {aiPopover && (
        <div
          data-canvas-ui
          className="fixed sm:absolute z-30 bottom-16 right-4 sm:bottom-auto sm:top-16 sm:right-4 w-[calc(100vw-2rem)] sm:w-96 rounded-xl bg-white dark:bg-[#1C2128] border border-blue-200 dark:border-blue-800 shadow-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-blue-600 dark:text-blue-400">⌘</span>
              <span className="text-sm font-display font-semibold text-neutral-900 dark:text-neutral-50">
                ZiinK AI on Canvas
              </span>
            </div>
            <button type="button" onClick={() => setAiPopover(null)} className="p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800">
              <X className="w-4 h-4 text-neutral-500" />
            </button>
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {aiPopover.triggerLabel} · Grounded in {sources.filter((s) => s.selected).length} selected source(s)
          </p>
          <textarea
            rows={2}
            autoFocus
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Ask ZiinK AI about this region, solve, or summarize..."
            className="w-full px-3 py-2 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 resize-none"
          />
          <label className="flex items-center gap-2 text-[11px] text-neutral-700 dark:text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={aiAllowWeb}
              onChange={(e) => setAiAllowWeb(e.target.checked)}
              className="rounded border-neutral-300 text-blue-600"
            />
            <Globe className={`w-3.5 h-3.5 ${aiAllowWeb ? 'text-blue-600' : 'text-neutral-400'}`} />
            <span>Allow external web search if needed</span>
          </label>
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
              Placement mode
            </span>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-[11px]">
              {(
                [
                  { id: 'cloud', label: 'Highlight Cloud' },
                  { id: 'direct_clean', label: 'Canvas Block' },
                  { id: 'direct_handwritten', label: 'Handwritten' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAiOutputMode(opt.id)}
                  className={`py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                    aiOutputMode === opt.id
                      ? 'bg-white dark:bg-[#161B22] text-blue-700 dark:text-blue-300 shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAiPopover(null)}
              className="px-3 py-1.5 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={aiBusy}
              onClick={handleRunCanvasAi}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {aiBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{aiBusy ? 'Thinking...' : 'Run ZiinK AI'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Controls: Undo/Redo, Pattern, Export, Zoom */}
      <div
        data-canvas-ui
        className={`no-print absolute bottom-3 left-3 z-20 flex items-center gap-1 px-1.5 py-1 rounded-lg backdrop-blur-md border shadow-sm text-xs ${uiBarClass}`}
      >
        <button
          type="button"
          disabled={undoStack.length === 0}
          onClick={() => {
            const prev = undoStack[undoStack.length - 1];
            setUndoStack((s) => s.slice(0, -1));
            setRedoStack((s) => [...s, canvas]);
            onUpdateCanvas(prev);
          }}
          title="Undo"
          className={`p-1.5 rounded disabled:opacity-30 ${uiControlMutedClass}`}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={redoStack.length === 0}
          onClick={() => {
            const next = redoStack[redoStack.length - 1];
            setRedoStack((s) => s.slice(0, -1));
            setUndoStack((s) => [...s, canvas]);
            onUpdateCanvas(next);
          }}
          title="Redo"
          className={`p-1.5 rounded disabled:opacity-30 ${uiControlMutedClass}`}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className={`w-px h-4 mx-0.5 ${uiDividerClass}`} />

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowPatternMenu((v) => !v)}
            title="Canvas Background Pattern"
            className={`flex items-center gap-1 px-2 py-1 rounded capitalize ${uiControlMutedClass}`}
          >
            {pattern === 'ruled' ? <AlignJustify className="w-3.5 h-3.5" /> : <Grid className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{pattern}</span>
          </button>
          {showPatternMenu && (
            <div className="absolute bottom-9 left-0 w-44 rounded-xl zk-card border zk-border shadow-xl py-1.5 z-30 text-[var(--zk-ink)]">
              {(['blank', 'dot', 'grid', 'ruled', 'cornell', 'isometric', 'blueprint'] as CanvasPattern[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    onUpdateCanvas({ ...canvas, pattern: p });
                    setShowPatternMenu(false);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs zk-hover ${
                    pattern === p ? 'zk-accent-text font-semibold' : ''
                  }`}
                >
                  {p === 'grid'
                    ? 'Engineering Graph'
                    : p === 'dot'
                    ? 'Dot Grid'
                    : p === 'ruled'
                    ? 'Ruled Lines'
                    : p === 'cornell'
                    ? 'Cornell Notes'
                    : p === 'isometric'
                    ? 'Isometric Grid'
                    : p === 'blueprint'
                    ? 'Blueprint'
                    : 'Blank Paper'}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setSnapToGrid((v) => !v)}
          title="Snap to Grid (G)"
          className={`p-1.5 rounded transition-colors ${
            snapToGrid
              ? isBlueprint ? 'bg-sky-400/30 text-white' : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
              : uiControlMutedClass
          }`}
        >
          <Magnet className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setShowRuler((v) => !v)}
          title="Straightedge Ruler"
          className={`p-1.5 rounded transition-colors ${
            showRuler
              ? isBlueprint ? 'bg-sky-400/30 text-white' : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
              : uiControlMutedClass
          }`}
        >
          <Ruler className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setShowCalc((v) => !v)}
          title="Quick Calculator & Unit Converter"
          className={`p-1.5 rounded transition-colors ${
            showCalc
              ? isBlueprint ? 'bg-sky-400/30 text-white' : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
              : uiControlMutedClass
          }`}
        >
          <Calculator className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !smartInkEnabled;
            setSmartInkEnabled(next);
            try {
              localStorage.setItem(SMART_INK_KEY, String(next));
            } catch {
              // ignore
            }
            onNotify(`Smart Ink (18-shape analyzer + Scribble erase) ${next ? 'ON' : 'OFF'}.`);
          }}
          title={`Smart Ink (QuickShape + Scribble-to-Erase): ${smartInkEnabled ? 'ON' : 'OFF'}`}
          className={`p-1.5 rounded transition-colors ${
            smartInkEnabled
              ? isBlueprint ? 'bg-sky-400/30 text-white' : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
              : isBlueprint ? 'text-white/55 hover:text-white hover:bg-white/15' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400'
          }`}
        >
          <Wand2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !stylusOnlyInk;
            setStylusOnlyInk(next);
            onNotify(next ? 'Stylus-only ink ON (palm rejection active).' : 'Touch + Stylus ink enabled.');
          }}
          title={`Palm Rejection / Stylus-Only Ink: ${stylusOnlyInk ? 'ON' : 'OFF'}`}
          className={`px-1.5 py-1 rounded text-[10.5px] font-medium transition-colors ${
            stylusOnlyInk
              ? isBlueprint ? 'bg-sky-400/30 text-white' : 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
              : isBlueprint ? 'text-white/70 hover:text-white hover:bg-white/15' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400'
          }`}
        >
          {stylusOnlyInk ? 'Pen Only' : 'Touch'}
        </button>

        {lastSmartSnap && (
          <div className="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-[10.5px] text-indigo-800 dark:text-indigo-200">
            <span className="font-medium capitalize">{lastSmartSnap.label}</span>
            <span className="font-mono opacity-80">{Math.round(lastSmartSnap.confidence * 100)}%</span>
            <button
              type="button"
              onClick={() => {
                if (lastSmartSnap.shapeId && lastSmartSnap.rawStroke) {
                  commitCanvas({
                    ...canvas,
                    items: [...items.filter((x) => x.id !== lastSmartSnap.shapeId), lastSmartSnap.rawStroke],
                  });
                  onNotify('Kept original raw stroke.');
                } else if (lastSmartSnap.prevItems) {
                  commitCanvas({ ...canvas, items: lastSmartSnap.prevItems });
                  onNotify('Restored scribble-erased items.');
                }
                setLastSmartSnap(null);
              }}
              className="underline font-semibold hover:opacity-80"
            >
              {lastSmartSnap.shapeId ? 'Keep Raw' : 'Undo'}
            </button>
            <button
              type="button"
              onClick={() => setLastSmartSnap(null)}
              aria-label="Dismiss snap notice"
              className="opacity-60 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            const next = !canvasAutocomplete;
            setCanvasAutocomplete(next);
            try {
              localStorage.setItem(CANVAS_AC_KEY, String(next));
            } catch {
              // ignore
            }
            onNotify(`Canvas & handwriting autocomplete ${next ? 'ON' : 'OFF'}.`);
          }}
          title={`Handwriting & Canvas Autocomplete: ${canvasAutocomplete ? 'ON' : 'OFF'} (click to toggle)`}
          className={`flex items-center gap-1 px-1.5 py-1 rounded text-[10.5px] font-medium transition-colors ${
            canvasAutocomplete
              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
              : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400'
          }`}
        >
          {canvasAutocomplete ? <Zap className="w-3 h-3" /> : <ZapOff className="w-3 h-3" />}
          <span className="hidden lg:inline">{canvasAutocomplete ? 'Auto' : 'Off'}</span>
        </button>

        {tapeCount > 0 && (
          <button
            type="button"
            onClick={() =>
              commitCanvas({
                ...canvas,
                items: items.map((it) => (it.kind === 'tape' ? { ...it, revealed: hasHiddenTape } : it)),
              })
            }
            title={hasHiddenTape ? 'Reveal all Study Tapes' : 'Hide all Study Tapes'}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-400"
          >
            {hasHiddenTape ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{hasHiddenTape ? 'Reveal' : 'Hide'}</span>
          </button>
        )}

        <button
          type="button"
          disabled={ocrBusy}
          onClick={() => handleRecognizeSelection(true)}
          title="Convert page handwriting to editable text in Notes"
          className={`flex items-center gap-1 px-2 py-1 rounded ${uiControlMutedClass}`}
        >
          {ocrBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanText className="w-3.5 h-3.5" />}
          <span className="hidden md:inline">OCR</span>
        </button>

        <div className={`w-px h-4 mx-0.5 ${uiDividerClass}`} />

        <button
          type="button"
          onClick={handleExportPng}
          title="Export PNG"
          className={`flex items-center gap-1 px-2 py-1 rounded ${uiControlMutedClass}`}
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">PNG</span>
        </button>
        <button
          type="button"
          onClick={handleExportSvg}
          title="Export SVG"
          className={`px-2 py-1 rounded hidden sm:inline ${uiControlMutedClass}`}
        >
          SVG
        </button>
        {items.length > 0 && (
          confirmClear ? (
            <button
              type="button"
              onClick={() => {
                commitCanvas({ ...canvas, items: [], clouds: [] });
                setSelectedIds([]);
                setConfirmClear(false);
                onNotify('Canvas cleared (Undo or Version History to restore).');
              }}
              className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-medium hover:bg-red-700"
            >
              Confirm
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              title="Clear page canvas"
              className={`p-1.5 rounded ${isBlueprint ? 'text-white/75 hover:bg-red-500/25 hover:text-red-200' : 'hover:bg-red-50 dark:hover:bg-red-950/40 text-neutral-400 hover:text-red-600'}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )
        )}
      </div>

      {/* Optional Interactive Canvas Minimap Radar */}
      {showMinimap && (
        <div
          data-canvas-ui
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const cRect = containerRef.current?.getBoundingClientRect();
            if (!cRect) return;
            const nx = (e.clientX - rect.left) / rect.width;
            const ny = (e.clientY - rect.top) / rect.height;
            const wx = minimapData.x + nx * minimapData.w;
            const wy = minimapData.y + ny * minimapData.h;
            onUpdateCanvas({
              ...canvas,
              viewport: {
                ...viewport,
                x: cRect.width / 2 - wx * viewport.zoom,
                y: cRect.height / 2 - wy * viewport.zoom,
              },
            });
          }}
          title="Click anywhere on minimap to navigate"
          className={`no-print hidden sm:block absolute bottom-14 right-3 z-20 w-44 h-28 rounded-xl backdrop-blur-md border shadow-lg overflow-hidden cursor-crosshair ${uiBarClass}`}
        >
          <svg
            viewBox={`${minimapData.x} ${minimapData.y} ${minimapData.w} ${minimapData.h}`}
            className="w-full h-full"
            preserveAspectRatio="none"
          >
            {items.map((it) => {
              const b = getItemBounds(it);
              return (
                <rect
                  key={it.id}
                  x={b.x}
                  y={b.y}
                  width={Math.max(12, b.w)}
                  height={Math.max(10, b.h)}
                  rx={4}
                  fill={it.kind === 'sticky' ? '#FACC15' : it.kind === 'image' ? '#3B82F6' : it.kind === 'tape' ? '#F59E0B' : isBlueprint ? '#E2E8F0' : '#64748B'}
                  fillOpacity={0.55}
                />
              );
            })}
            <rect
              x={-viewport.x / viewport.zoom}
              y={-viewport.y / viewport.zoom}
              width={(containerRef.current?.clientWidth || 800) / viewport.zoom}
              height={(containerRef.current?.clientHeight || 600) / viewport.zoom}
              fill={isBlueprint ? 'rgba(255,255,255,0.12)' : 'rgba(37, 99, 235, 0.12)'}
              stroke={isBlueprint ? '#FFFFFF' : '#2563EB'}
              strokeWidth={Math.max(6, minimapData.w / 90)}
            />
          </svg>
        </div>
      )}

      {/* Bottom Right Zoom & Minimap Controls */}
      <div
        data-canvas-ui
        className={`no-print absolute bottom-3 right-3 z-20 flex items-center gap-0.5 px-1.5 py-1 rounded-lg backdrop-blur-md border shadow-sm text-xs ${uiBarClass}`}
      >
        <button
          type="button"
          onClick={() => setShowMinimap((v) => !v)}
          title="Toggle Minimap Radar"
          className={`p-1.5 rounded transition-colors ${
            showMinimap
              ? isBlueprint ? 'bg-sky-400/30 text-white' : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
              : uiControlMutedClass
          }`}
        >
          <MapIcon className="w-3.5 h-3.5" />
        </button>
        <div className={`w-px h-4 mx-0.5 ${uiDividerClass}`} />
        <button
          type="button"
          onClick={() => onUpdateCanvas({ ...canvas, viewport: { ...viewport, zoom: Math.max(0.25, viewport.zoom * 0.85) } })}
          title="Zoom out"
          className={`p-1.5 rounded ${uiControlMutedClass}`}
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onUpdateCanvas({ ...canvas, viewport: { ...viewport, zoom: 1 } })}
          title="Reset to 100%"
          className={`px-2 py-1 font-mono tabular-nums text-[11px] rounded ${uiControlMutedClass}`}
        >
          {Math.round(viewport.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => onUpdateCanvas({ ...canvas, viewport: { ...viewport, zoom: Math.min(3, viewport.zoom * 1.18) } })}
          title="Zoom in"
          className={`p-1.5 rounded ${uiControlMutedClass}`}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={fitToContent}
          title="Fit to content"
          className={`p-1.5 rounded ${uiControlMutedClass}`}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {activeCite && (
        <CitationPopover
          citation={activeCite.citation}
          indexNumber={activeCite.indexNumber}
          onClose={() => setActiveCite(null)}
          onOpenSources={onOpenSources}
        />
      )}

      {canvasCtx && (() => {
        const targetItem = canvasCtx.itemId ? items.find((it) => it.id === canvasCtx.itemId) : undefined;
        let menuItems: ContextMenuItem[] = [];

        if (targetItem) {
          const isTextLike = targetItem.kind === 'text' || targetItem.kind === 'sticky';
          const isShape = targetItem.kind === 'rect' || targetItem.kind === 'ellipse' || targetItem.kind === 'diamond';
          const itemText = isTextLike ? targetItem.text : isShape ? targetItem.label || '' : '';

          if (isTextLike || isShape) {
            menuItems.push({
              id: 'edit',
              label: isTextLike ? 'Edit text' : 'Edit label',
              icon: <Type className="w-3.5 h-3.5" />,
              onSelect: () => setEditingTextId(targetItem.id),
            });
          }
          if (isTextLike) {
            menuItems.push({
              id: 'ai-continue',
              label: 'AI Continue text',
              icon: <Sparkles className="w-3.5 h-3.5 zk-accent-text" />,
              onSelect: () => {
                const base = targetItem.text || '';
                if (!base.trim()) {
                  onNotify?.('Type a few words first to continue.', 'error');
                  return;
                }
                const ctx = `${noteTextContext}\n${extractCanvasTextContext(items)}`;
                const res = defaultZinkCoreAi.continueText({
                  text: base,
                  noteContext: ctx,
                  noteId: page.id,
                  blockId: targetItem.id,
                });
                if (res.routedToAsk || !res.completion.trim()) {
                  onNotify?.('Question detected — use /ask or ?? in AI Chat to answer from sources.');
                  return;
                }
                const merged = appendContinuationSafely(base, res.completion);
                commitCanvas({
                  ...canvas,
                  items: items.map((it) => (it.id === targetItem.id && (it.kind === 'text' || it.kind === 'sticky') ? { ...it, text: merged } : it)),
                });
                onNotify?.(`Continued (${res.winnerSource || 'local'} · ${res.latencyMs}ms).`);
              },
            });
          }
          menuItems.push(
            {
              id: 'duplicate',
              label: 'Duplicate',
              icon: <Copy className="w-3.5 h-3.5" />,
              separatorBefore: menuItems.length > 0,
              onSelect: () => {
                const nid = uid(targetItem.kind);
                const dupe: CanvasItem =
                  targetItem.kind === 'stroke'
                    ? {
                        ...targetItem,
                        id: nid,
                        zIndex: maxZ + 1,
                        points: targetItem.points.map((p) => ({ ...p, x: p.x + 28, y: p.y + 28 })),
                      }
                    : {
                        ...targetItem,
                        id: nid,
                        x: targetItem.x + 28,
                        y: targetItem.y + 28,
                        zIndex: maxZ + 1,
                      };
                commitCanvas({ ...canvas, items: [...items, dupe] });
                setSelectedIds([nid]);
              },
            },
            {
              id: 'front',
              label: 'Bring to front',
              icon: <ChevronUp className="w-3.5 h-3.5" />,
              onSelect: () => {
                commitCanvas({
                  ...canvas,
                  items: items.map((it) => (it.id === targetItem.id ? { ...it, zIndex: maxZ + 1 } : it)),
                });
                setSelectedIds([targetItem.id]);
              },
            },
            {
              id: 'back',
              label: 'Send to back',
              icon: <ChevronDown className="w-3.5 h-3.5" />,
              onSelect: () => {
                const minZ = items.reduce((m, it) => Math.min(m, it.zIndex || 0), 0);
                commitCanvas({
                  ...canvas,
                  items: items.map((it) => (it.id === targetItem.id ? { ...it, zIndex: minZ - 1 } : it)),
                });
                setSelectedIds([targetItem.id]);
              },
            }
          );
          if (itemText.trim()) {
            menuItems.push({
              id: 'copy-text',
              label: 'Copy text',
              icon: <Copy className="w-3.5 h-3.5" />,
              onSelect: () => {
                navigator.clipboard?.writeText(itemText).then(
                  () => onNotify?.('Copied item text.'),
                  () => onNotify?.('Clipboard unavailable.', 'error')
                );
              },
            });
          }
          menuItems.push({
            id: 'delete',
            label: 'Delete item',
            icon: <Trash2 className="w-3.5 h-3.5" />,
            danger: true,
            separatorBefore: true,
            onSelect: () => {
              commitCanvas({ ...canvas, items: items.filter((it) => it.id !== targetItem.id) });
              setSelectedIds([]);
            },
          });
        } else {
          menuItems = [
            {
              id: 'add-text',
              label: 'Add text box here',
              icon: <Type className="w-3.5 h-3.5" />,
              onSelect: () => {
                const newText: CanvasTextItem = {
                  id: uid('txt'),
                  kind: 'text',
                  x: canvasCtx.worldX,
                  y: canvasCtx.worldY,
                  w: 240,
                  h: 64,
                  text: '',
                  color: darkMode ? '#F1F5F9' : '#262018',
                  bgColor: 'transparent',
                  fontSize: 16,
                  zIndex: maxZ + 1,
                };
                commitCanvas({ ...canvas, items: [...items, newText] });
                setSelectedIds([newText.id]);
                setEditingTextId(newText.id);
              },
            },
            {
              id: 'add-sticky',
              label: 'Add sticky note here',
              icon: <StickyNote className="w-3.5 h-3.5" />,
              onSelect: () => {
                const newSticky: CanvasTextItem = {
                  id: uid('stk'),
                  kind: 'sticky',
                  x: canvasCtx.worldX,
                  y: canvasCtx.worldY,
                  w: 210,
                  h: 130,
                  text: '',
                  color: '#2A221B',
                  bgColor: '#FBF0C9',
                  fontSize: 13.5,
                  zIndex: maxZ + 1,
                };
                commitCanvas({ ...canvas, items: [...items, newSticky] });
                setSelectedIds([newSticky.id]);
                setEditingTextId(newSticky.id);
              },
            },
            {
              id: 'fit-view',
              label: 'Fit to content',
              icon: <Maximize2 className="w-3.5 h-3.5" />,
              separatorBefore: true,
              onSelect: fitToContent,
            },
            {
              id: 'reset-zoom',
              label: 'Reset zoom (100%)',
              icon: <Crosshair className="w-3.5 h-3.5" />,
              onSelect: () => onUpdateCanvas({ ...canvas, viewport: { ...viewport, zoom: 1 } }),
            },
            {
              id: 'toggle-smart-ink',
              label: `Smart Ink: ${smartInkEnabled ? 'ON' : 'OFF'}`,
              icon: smartInkEnabled ? <Zap className="w-3.5 h-3.5" /> : <ZapOff className="w-3.5 h-3.5" />,
              separatorBefore: true,
              onSelect: () => {
                const next = !smartInkEnabled;
                setSmartInkEnabled(next);
                try { localStorage.setItem(SMART_INK_KEY, String(next)); } catch { /* ignore */ }
                onNotify?.(`Smart Ink ${next ? 'enabled' : 'disabled'}.`);
              },
            },
            {
              id: 'toggle-calc',
              label: showCalc ? 'Hide Calculator' : 'Open Calculator',
              icon: <Calculator className="w-3.5 h-3.5" />,
              onSelect: () => setShowCalc((v) => !v),
            },
          ];
        }

        return (
          <ContextMenu
            x={canvasCtx.x}
            y={canvasCtx.y}
            heading={targetItem ? `Canvas · ${targetItem.kind}` : 'Canvas'}
            items={menuItems}
            onClose={() => setCanvasCtx(null)}
          />
        );
      })()}
    </div>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Download,
  Eraser,
  FileDown,
  Grid3X3,
  Highlighter,
  ImageOff,
  ImagePlus,
  Layers,
  Minus,
  MousePointer2,
  PanelLeft,
  Pause,
  Pencil,
  PenTool,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  Shapes,
  Sparkles,
  Square,
  Stamp,
  StickyNote,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Users,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
  Calculator,
} from 'lucide-react';
import { openPdfFile } from '../services/documentParser';
import { analyzeSmartInkStroke, detectQuickShape, detectScribbleErase } from '../services/canvasUtils';
import { FloatingCalculator } from './FloatingCalculator';

type BoardBg = 'beige' | 'whiteboard' | 'dot' | 'grid' | 'lined' | 'cornell' | 'isometric' | 'blueprint' | 'chalkboard';
type BoardTool =
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'triangle'
  | 'text'
  | 'sticky'
  | 'laser'
  | 'spotlight';

interface BoardStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

interface BoardShape {
  id: string;
  kind: 'rect' | 'circle' | 'line' | 'arrow' | 'triangle' | 'stamp';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  strokeWidth: number;
  fillColor?: string;
  dashed?: boolean;
  stampId?: string;
}

interface BoardNoteItem {
  id: string;
  kind: 'text' | 'sticky';
  x: number;
  y: number;
  w: number;
  text: string;
  color: string;
  bg?: string;
}

interface BoardSlide {
  id: string;
  title: string;
  bg: BoardBg;
  bgImage?: string;
  strokes: BoardStroke[];
  shapes: BoardShape[];
  notes: BoardNoteItem[];
}

interface FacultyWhiteboardModalProps {
  pageTitle?: string;
  onExportSlideToCanvas?: (title: string, dataUrl: string) => void;
  onClose: () => void;
}

const BG_STYLES: Record<BoardBg, { label: string; bg: string; inkDefault: string; grid?: string; size?: string }> = {
  beige: {
    label: 'Paper',
    bg: '#FBF7F0',
    inkDefault: '#1F2937',
    grid: 'radial-gradient(#D9CCB6 1px, transparent 1px)',
    size: '28px 28px',
  },
  whiteboard: { label: 'White', bg: '#FFFFFF', inkDefault: '#0F172A' },
  dot: {
    label: 'Dot',
    bg: '#FAF8F5',
    inkDefault: '#1E293B',
    grid: 'radial-gradient(rgba(31,86,115,0.28) 1.25px, transparent 1.25px)',
    size: '24px 24px',
  },
  grid: {
    label: 'Grid',
    bg: '#FBF7F0',
    inkDefault: '#1E293B',
    grid: 'linear-gradient(to right, rgba(31,86,115,0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(31,86,115,0.11) 1px, transparent 1px)',
    size: '28px 28px',
  },
  lined: {
    label: 'Lined',
    bg: '#FDF9F2',
    inkDefault: '#1E293B',
    grid: 'linear-gradient(to bottom, rgba(31,86,115,0.16) 1px, transparent 1px)',
    size: '100% 34px',
  },
  cornell: {
    label: 'Cornell',
    bg: '#FDF9F2',
    inkDefault: '#1E293B',
    grid: 'linear-gradient(to right, transparent 0 185px, rgba(185,74,60,0.38) 185px 187px, transparent 187px), linear-gradient(to bottom, rgba(31,86,115,0.14) 1px, transparent 1px)',
    size: '100% 32px',
  },
  isometric: {
    label: 'Iso',
    bg: '#FAF7F1',
    inkDefault: '#1E293B',
    grid: 'linear-gradient(30deg, rgba(31,86,115,0.12) 1px, transparent 1px), linear-gradient(150deg, rgba(31,86,115,0.12) 1px, transparent 1px)',
    size: '28px 16px',
  },
  blueprint: {
    label: 'Blue',
    bg: '#103558',
    inkDefault: '#F8FAFC',
    grid: 'linear-gradient(to right, rgba(255,255,255,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.14) 1px, transparent 1px)',
    size: '28px 28px',
  },
  chalkboard: { label: 'Chalk', bg: '#16302B', inkDefault: '#F8FAFC' },
};

const PEN_COLORS = ['#1F2937', '#1F5673', '#DC2626', '#059669', '#D97706', '#7C3AED', '#F8FAFC', '#FDE047'];
const STICKY_COLORS = ['#FEF3C7', '#DBEAFE', '#DCFCE7', '#FCE7F3', '#EDE9FE'];

const STAMPS: Array<{ id: string; label: string }> = [
  { id: 'axes', label: 'XY Axes' },
  { id: 'right_tri', label: 'Right △' },
  { id: 'sine', label: 'Sine Wave' },
  { id: 'benzene', label: 'Benzene' },
  { id: 'circuit', label: 'RC Loop' },
  { id: 'sigma', label: 'Σ Sum' },
];

const DEFAULT_ROSTER = ['Aarav', 'Maya', 'Liam', 'Sophia', 'Noah', 'Priya', 'Lucas', 'Zara'];

const makeId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function strokeHitTest(st: BoardStroke, px: number, py: number, threshold = 16): boolean {
  const tol = Math.max(threshold, (st.tool === 'highlighter' ? st.width * 2.2 : st.width) + 8);
  if (st.points.length === 1) {
    return Math.hypot(st.points[0].x - px, st.points[0].y - py) <= tol;
  }
  for (let i = 1; i < st.points.length; i++) {
    const a = st.points[i - 1];
    const b = st.points[i];
    if (distToSegment(px, py, a.x, a.y, b.x, b.y) <= tol) return true;
  }
  return false;
}

function shapeHitTest(sh: BoardShape, px: number, py: number, pad = 12): boolean {
  if (sh.kind === 'line' || sh.kind === 'arrow') {
    return distToSegment(px, py, sh.x, sh.y, sh.x + sh.w, sh.y + sh.h) <= Math.max(pad, sh.strokeWidth + 8);
  }
  const minX = Math.min(sh.x, sh.x + sh.w) - pad;
  const maxX = Math.max(sh.x, sh.x + sh.w) + pad;
  const minY = Math.min(sh.y, sh.y + sh.h) - pad;
  const maxY = Math.max(sh.y, sh.y + sh.h) + pad;
  return px >= minX && px <= maxX && py >= minY && py <= maxY;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(Math.max(min, max), val));
}

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const result: string[] = [];
  const paragraphs = text.split('\n');
  for (const para of paragraphs) {
    if (!para) {
      result.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        if (line) result.push(line);
        // Break oversized single words safely
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              result.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          line = chunk;
        } else {
          line = word;
        }
      }
    }
    if (line) result.push(line);
  }
  return result.length > 0 ? result : [''];
}

function drawStampOnCanvas(ctx: CanvasRenderingContext2D, s: BoardShape) {
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = Math.max(2, s.strokeWidth);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const { x, y, w, h } = s;
  const cx = x + w / 2;
  const cy = y + h / 2;

  if (s.stampId === 'axes') {
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(x + w, cy);
    ctx.moveTo(cx, y + h);
    ctx.lineTo(cx, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w - 8, cy - 5);
    ctx.lineTo(x + w, cy);
    ctx.lineTo(x + w - 8, cy + 5);
    ctx.moveTo(cx - 5, y + 8);
    ctx.lineTo(cx, y);
    ctx.lineTo(cx + 5, y + 8);
    ctx.stroke();
    ctx.font = 'italic 14px Georgia, serif';
    ctx.fillText('x', x + w - 12, cy + 16);
    ctx.fillText('y', cx + 10, y + 14);
  } else if (s.stampId === 'right_tri') {
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeRect(x, y + h - 14, 14, 14);
  } else if (s.stampId === 'sine') {
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(x + w, cy);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const px = x + (i / 48) * w;
      const py = cy - Math.sin((i / 48) * Math.PI * 2) * (h * 0.4);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (s.stampId === 'benzene') {
    const r = Math.min(w, h) * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const px = cx + r * Math.cos(a);
      const py = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.6, 0, Math.PI * 2);
    ctx.stroke();
  } else if (s.stampId === 'circuit') {
    ctx.strokeRect(x + 12, y + 12, w - 24, h - 24);
    ctx.fillStyle = s.color;
    ctx.font = 'bold 12px monospace';
    ctx.fillText('R', cx - 4, y + 26);
    ctx.fillText('C', x + w - 28, cy + 4);
    ctx.fillText('V', x + 18, cy + 4);
  } else {
    ctx.font = `bold ${Math.round(Math.min(w, h) * 0.72)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Σ', cx, cy);
  }
  ctx.restore();
}

export const FacultyWhiteboardModal: React.FC<FacultyWhiteboardModalProps> = ({
  pageTitle,
  onExportSlideToCanvas,
  onClose,
}) => {
  const [slides, setSlides] = useState<BoardSlide[]>([
    {
      id: 's1',
      title: pageTitle ? `${pageTitle} · 1` : 'Slide 1',
      bg: 'beige',
      strokes: [],
      shapes: [],
      notes: [],
    },
  ]);
  const [activeIdx, setActiveIdx] = useState(0);
  // Default slide rail collapsed on mobile (<640px) so the board is immediately usable
  const [showThumbnails, setShowThumbnails] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [tool, setTool] = useState<BoardTool>('pen');
  const [color, setColor] = useState('#1F2937');
  const [width, setWidth] = useState(3.5);
  const [smartInk, setSmartInk] = useState(true);
  const [gridSnap, setGridSnap] = useState(false);
  const [shapeFill, setShapeFill] = useState(false);
  const [shapeDashed, setShapeDashed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [boardLayers, setBoardLayers] = useState({ grid: true, slides: true, ink: true });

  // Classroom widgets & grouped dock popovers
  const [activeWidget, setActiveWidget] = useState<
    'none' | 'timer' | 'picker' | 'poll' | 'stamps' | 'shapes' | 'ink' | 'tools' | 'class' | 'paper'
  >('none');
  const [showRuler, setShowRuler] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [ruler, setRuler] = useState({ x: 32, y: 120, angle: 0 });
  const rulerDragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  // Spotlight, laser & screen shade
  const [curtainHeight, setCurtainHeight] = useState(0);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [laserTrail, setLaserTrail] = useState<Array<{ x: number; y: number; t: number }>>([]);

  // Timer (countdown / stopwatch)
  const [timerMode, setTimerMode] = useState<'stopwatch' | 'countdown'>('countdown');
  const [timerSec, setTimerSec] = useState(300);
  const [timerRunning, setTimerRunning] = useState(false);

  // Student picker
  const [rosterText, setRosterText] = useState(DEFAULT_ROSTER.join('\n'));
  const [pickedStudents, setPickedStudents] = useState<string[]>([]);
  const [currentStudent, setCurrentStudent] = useState<string | null>(null);

  // Quick poll
  const [pollQuestion, setPollQuestion] = useState('How confident do you feel with this concept?');
  const [pollOptions, setPollOptions] = useState([
    { label: 'Got it clearly', votes: 0 },
    { label: 'Mostly there', votes: 0 },
    { label: 'Need one more example', votes: 0 },
  ]);

  // Notices & async flags
  const [toast, setToast] = useState('');
  const [lastSnapRevert, setLastSnapRevert] = useState<{
    label: string;
    slideIdx: number;
    kind: 'snap' | 'erase';
    shapeId?: string;
    rawStroke?: BoardStroke;
    prevStrokes?: BoardStroke[];
    prevShapes?: BoardShape[];
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingPng, setSavingPng] = useState(false);

  // Editing & dragging overlay notes / canvas shapes
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const dragItemRef = useRef<{
    kind: 'shape' | 'note';
    id: string;
    sx: number;
    sy: number;
    ox: number;
    oy: number;
    moved?: boolean;
  } | null>(null);
  const eraserPushedUndoRef = useRef(false);
  const isErasingRef = useRef(false);

  // Canvas refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const bgImgCache = useRef<Map<string, HTMLImageElement>>(new Map());
  const drawingStroke = useRef<BoardStroke | null>(null);
  const drawingShape = useRef<BoardShape | null>(null);
  const undoStack = useRef<Array<{ idx: number; slide: BoardSlide }>>([]);
  const redoStack = useRef<Array<{ idx: number; slide: BoardSlide }>>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const safeActiveIdx = clamp(activeIdx, 0, Math.max(0, slides.length - 1));
  const activeSlide = slides[safeActiveIdx];
  const bgStyle = BG_STYLES[activeSlide.bg];

  const notify = useCallback((msg: string, durationMs = 2400) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      setLastSnapRevert(null);
    }, durationMs);
  }, []);

  const revertLastSmartInk = useCallback(() => {
    if (!lastSnapRevert) return;
    const rev = lastSnapRevert;
    setLastSnapRevert(null);
    setSlides((prev) =>
      prev.map((sl, i) => {
        if (i !== rev.slideIdx) return sl;
        if (rev.kind === 'snap' && rev.shapeId && rev.rawStroke) {
          return {
            ...sl,
            shapes: sl.shapes.filter((sh) => sh.id !== rev.shapeId),
            strokes: [...sl.strokes, rev.rawStroke],
          };
        }
        if (rev.kind === 'erase' && rev.prevStrokes && rev.prevShapes) {
          return { ...sl, strokes: rev.prevStrokes, shapes: rev.prevShapes };
        }
        return sl;
      })
    );
    notify(rev.kind === 'snap' ? 'Kept original freehand stroke.' : 'Restored erased items.');
  }, [lastSnapRevert, notify]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Reset transient interactions when switching slides
  const selectSlide = useCallback((idx: number) => {
    setActiveIdx(idx);
    setEditingNoteId(null);
    setSelectedNoteId(null);
    setConfirmClear(false);
    drawingStroke.current = null;
    drawingShape.current = null;
    dragItemRef.current = null;
    isErasingRef.current = false;
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setShowThumbnails(false);
    }
  }, []);

  // Timer tick
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSec((s) => {
        if (timerMode === 'countdown') {
          if (s <= 1) {
            setTimerRunning(false);
            notify('Timer complete!');
            return 0;
          }
          return s - 1;
        }
        return s + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerMode, notify]);

  // Laser fade tick
  useEffect(() => {
    if (laserTrail.length === 0) return;
    const id = window.setInterval(() => {
      const cutoff = Date.now() - 650;
      setLaserTrail((prev) => prev.filter((p) => p.t > cutoff));
    }, 50);
    return () => window.clearInterval(id);
  }, [laserTrail.length]);

  const pushUndo = useCallback(() => {
    undoStack.current.push({
      idx: safeActiveIdx,
      slide: JSON.parse(JSON.stringify(activeSlide)) as BoardSlide,
    });
    if (undoStack.current.length > 35) undoStack.current.shift();
    redoStack.current = [];
  }, [safeActiveIdx, activeSlide]);

  const handleUndo = useCallback(() => {
    const last = undoStack.current.pop();
    if (!last) {
      notify('Nothing to undo.');
      return;
    }
    redoStack.current.push({
      idx: safeActiveIdx,
      slide: JSON.parse(JSON.stringify(activeSlide)) as BoardSlide,
    });
    setSlides((prev) => {
      const targetIdx = clamp(last.idx, 0, Math.max(0, prev.length - 1));
      return prev.map((sl, i) => (i === targetIdx ? last.slide : sl));
    });
    setActiveIdx(last.idx);
    setEditingNoteId(null);
    setSelectedNoteId(null);
  }, [activeSlide, notify, safeActiveIdx]);

  const handleRedo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) {
      notify('Nothing to redo.');
      return;
    }
    undoStack.current.push({
      idx: safeActiveIdx,
      slide: JSON.parse(JSON.stringify(activeSlide)) as BoardSlide,
    });
    setSlides((prev) => {
      const targetIdx = clamp(next.idx, 0, Math.max(0, prev.length - 1));
      return prev.map((sl, i) => (i === targetIdx ? next.slide : sl));
    });
    setActiveIdx(next.idx);
    setEditingNoteId(null);
    setSelectedNoteId(null);
  }, [activeSlide, notify, safeActiveIdx]);

  // Keyboard shortcuts (Undo, Escape, Slide arrows)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable;
      if (e.key === 'Escape') {
        if (editingNoteId) {
          setEditingNoteId(null);
          return;
        }
        if (activeWidget !== 'none') {
          setActiveWidget('none');
          return;
        }
        if (confirmClear) {
          setConfirmClear(false);
          return;
        }
        return;
      }
      if (inInput) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'ArrowLeft' && safeActiveIdx > 0) {
        selectSlide(safeActiveIdx - 1);
      } else if (e.key === 'ArrowRight' && safeActiveIdx < slides.length - 1) {
        selectSlide(safeActiveIdx + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeWidget, confirmClear, editingNoteId, handleRedo, handleUndo, safeActiveIdx, selectSlide, slides.length]);

  const renderSlideToCtx = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      slide: BoardSlide,
      previewShape?: BoardShape | null,
      previewStroke?: BoardStroke | null,
      onBgLoaded?: () => void
    ) => {
      ctx.clearRect(0, 0, w, h);

      if (boardLayers.slides && slide.bgImage) {
        const cached = bgImgCache.current.get(slide.bgImage);
        if (cached && cached.complete && cached.naturalWidth > 0) {
          const scale = Math.min(w / cached.naturalWidth, h / cached.naturalHeight);
          const dw = cached.naturalWidth * scale;
          const dh = cached.naturalHeight * scale;
          ctx.drawImage(cached, (w - dw) / 2, (h - dh) / 2, dw, dh);
        } else if (!cached) {
          const img = new Image();
          img.onload = () => {
            bgImgCache.current.set(slide.bgImage!, img);
            onBgLoaded?.();
          };
          img.src = slide.bgImage;
        }
      }

      const drawShape = (sh: BoardShape) => {
        if (sh.kind === 'stamp') {
          drawStampOnCanvas(ctx, sh);
          return;
        }
        ctx.save();
        ctx.strokeStyle = sh.color;
        ctx.lineWidth = sh.strokeWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (sh.dashed) ctx.setLineDash([Math.max(6, sh.strokeWidth * 2.5), Math.max(4, sh.strokeWidth * 1.8)]);
        if (sh.fillColor) {
          ctx.fillStyle = sh.fillColor;
          ctx.globalAlpha = 0.22;
        }
        if (sh.kind === 'rect') {
          if (sh.fillColor) {
            ctx.fillRect(sh.x, sh.y, sh.w, sh.h);
            ctx.globalAlpha = 1;
          }
          ctx.strokeRect(sh.x, sh.y, sh.w, sh.h);
        } else if (sh.kind === 'circle') {
          ctx.beginPath();
          ctx.ellipse(
            sh.x + sh.w / 2,
            sh.y + sh.h / 2,
            Math.abs(sh.w) / 2,
            Math.abs(sh.h) / 2,
            0,
            0,
            Math.PI * 2
          );
          if (sh.fillColor) {
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          ctx.stroke();
        } else if (sh.kind === 'triangle') {
          ctx.beginPath();
          ctx.moveTo(sh.x + sh.w / 2, sh.y);
          ctx.lineTo(sh.x + sh.w, sh.y + sh.h);
          ctx.lineTo(sh.x, sh.y + sh.h);
          ctx.closePath();
          if (sh.fillColor) {
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          ctx.stroke();
        } else if (sh.kind === 'line' || sh.kind === 'arrow') {
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.moveTo(sh.x, sh.y);
          ctx.lineTo(sh.x + sh.w, sh.y + sh.h);
          ctx.stroke();
          if (sh.kind === 'arrow') {
            ctx.setLineDash([]);
            const ang = Math.atan2(sh.h, sh.w);
            const head = Math.max(10, sh.strokeWidth * 3.2);
            ctx.beginPath();
            ctx.moveTo(sh.x + sh.w, sh.y + sh.h);
            ctx.lineTo(
              sh.x + sh.w - head * Math.cos(ang - Math.PI / 6),
              sh.y + sh.h - head * Math.sin(ang - Math.PI / 6)
            );
            ctx.moveTo(sh.x + sh.w, sh.y + sh.h);
            ctx.lineTo(
              sh.x + sh.w - head * Math.cos(ang + Math.PI / 6),
              sh.y + sh.h - head * Math.sin(ang + Math.PI / 6)
            );
            ctx.stroke();
          }
        }
        ctx.restore();
      };

      for (const sh of slide.shapes) drawShape(sh);
      if (previewShape) drawShape(previewShape);

      const drawStroke = (st: BoardStroke) => {
        if (st.points.length === 0) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = st.color;
        ctx.fillStyle = st.color;
        ctx.globalAlpha = st.tool === 'highlighter' ? 0.34 : 1;
        const lw = st.tool === 'highlighter' ? st.width * 4.5 : st.width;
        ctx.lineWidth = lw;
        if (st.points.length === 1) {
          ctx.beginPath();
          ctx.arc(st.points[0].x, st.points[0].y, lw / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(st.points[0].x, st.points[0].y);
          for (let i = 1; i < st.points.length; i++) {
            ctx.lineTo(st.points[i].x, st.points[i].y);
          }
          ctx.stroke();
        }
        ctx.restore();
      };

      if (boardLayers.ink) {
        for (const st of slide.strokes) drawStroke(st);
      }
      if (previewStroke) drawStroke(previewStroke);
    },
    [boardLayers.ink, boardLayers.slides]
  );

  const redrawRef = useRef<(previewShape?: BoardShape | null, previewStroke?: BoardStroke | null) => void>(() => {});
  const redraw = useCallback(
    (previewShape?: BoardShape | null, previewStroke?: BoardStroke | null) => {
      const canvas = canvasRef.current;
      const host = boardRef.current;
      if (!canvas || !host) return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderSlideToCtx(ctx, rect.width, rect.height, activeSlide, previewShape, previewStroke, () =>
        redrawRef.current()
      );
    },
    [activeSlide, renderSlideToCtx]
  );

  useEffect(() => {
    redrawRef.current = redraw;
  }, [redraw]);

  // Redraw on slide content changes and whenever board box resizes (sidebar toggle, rotation, window resize)
  useEffect(() => {
    redraw();
    const host = boardRef.current;
    if (!host) return;
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => redrawRef.current());
      ro.observe(host);
      return () => ro.disconnect();
    }
    const onResize = () => redrawRef.current();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [redraw]);

  const getPt = (e: React.PointerEvent) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom };
  };

  const eraseAt = (pt: { x: number; y: number }) => {
    setSlides((prev) =>
      prev.map((sl, i) => {
        if (i !== safeActiveIdx) return sl;
        const nextStrokes = sl.strokes.filter((st) => !strokeHitTest(st, pt.x, pt.y));
        const nextShapes = sl.shapes.filter((sh) => !shapeHitTest(sh, pt.x, pt.y, 10));
        if (nextStrokes.length === sl.strokes.length && nextShapes.length === sl.shapes.length) {
          return sl;
        }
        return { ...sl, strokes: nextStrokes, shapes: nextShapes };
      })
    );
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-board-overlay]')) return;
    // Only handle primary mouse button (touch/pen always allowed)
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = getPt(e);
    setSelectedNoteId(null);

    if (tool === 'laser' || tool === 'spotlight') {
      setPointerPos(p);
      if (tool === 'laser') {
        setLaserTrail([{ x: p.x, y: p.y, t: Date.now() }]);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      return;
    }

    if (tool === 'select') {
      // Hit-test shapes top-down
      for (let i = activeSlide.shapes.length - 1; i >= 0; i--) {
        const s = activeSlide.shapes[i];
        if (shapeHitTest(s, p.x, p.y, 12)) {
          pushUndo();
          dragItemRef.current = { kind: 'shape', id: s.id, sx: p.x, sy: p.y, ox: s.x, oy: s.y, moved: false };
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          return;
        }
      }
      return;
    }

    if (tool === 'text' || tool === 'sticky') {
      pushUndo();
      const rect = boardRef.current?.getBoundingClientRect();
      const maxW = rect ? Math.max(140, rect.width - 32) : 220;
      const itemW = Math.min(tool === 'sticky' ? 190 : 210, maxW);
      const id = makeId('n');
      const newItem: BoardNoteItem = {
        id,
        kind: tool,
        x: clamp(p.x - 16, 12, (rect?.width || 400) - itemW - 12),
        y: clamp(p.y - 16, 12, (rect?.height || 300) - 90),
        w: itemW,
        text: tool === 'sticky' ? 'Key idea…' : 'Type text…',
        color: tool === 'sticky' ? '#1F2937' : activeSlide.bg === 'chalkboard' ? '#F8FAFC' : '#1F2937',
        bg: tool === 'sticky' ? STICKY_COLORS[activeSlide.notes.length % STICKY_COLORS.length] : undefined,
      };
      setSlides((prev) =>
        prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, notes: [...sl.notes, newItem] } : sl))
      );
      setSelectedNoteId(id);
      setEditingNoteId(id);
      setTool('select');
      return;
    }

    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (tool === 'eraser') {
      isErasingRef.current = true;
      eraserPushedUndoRef.current = false;
      const hasHit =
        activeSlide.strokes.some((st) => strokeHitTest(st, p.x, p.y)) ||
        activeSlide.shapes.some((sh) => shapeHitTest(sh, p.x, p.y, 10));
      if (hasHit) {
        pushUndo();
        eraserPushedUndoRef.current = true;
        eraseAt(p);
      }
      return;
    }

    if (tool === 'rect' || tool === 'circle' || tool === 'line' || tool === 'arrow' || tool === 'triangle') {
      drawingShape.current = {
        id: makeId('sh'),
        kind: tool,
        x: p.x,
        y: p.y,
        w: 0,
        h: 0,
        color,
        strokeWidth: width,
        fillColor: shapeFill && !['line', 'arrow'].includes(tool) ? color : undefined,
        dashed: shapeDashed || undefined,
      };
      return;
    }

    const startStroke: BoardStroke = {
      id: makeId('st'),
      tool: tool === 'highlighter' ? 'highlighter' : 'pen',
      color,
      width,
      points: [p],
    };
    drawingStroke.current = startStroke;
    redraw(null, startStroke);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const p = getPt(e);

    if (tool === 'laser' || tool === 'spotlight') {
      setPointerPos(p);
      if (tool === 'laser' && (e.buttons === 1 || e.pointerType !== 'mouse')) {
        setLaserTrail((prev) => [...prev.slice(-28), { x: p.x, y: p.y, t: Date.now() }]);
      }
      return;
    }

    if (dragItemRef.current) {
      const d = dragItemRef.current;
      const dx = d.kind === 'shape' ? p.x - d.sx : (e.clientX - d.sx) / zoom;
      const dy = d.kind === 'shape' ? p.y - d.sy : (e.clientY - d.sy) / zoom;
      if (Math.hypot(dx, dy) > 2) d.moved = true;
      const snapCoord = (v: number) => (gridSnap ? Math.round(v / 20) * 20 : v);
      const nx = snapCoord(d.ox + dx);
      const ny = snapCoord(d.oy + dy);
      setSlides((prev) =>
        prev.map((sl, i) => {
          if (i !== safeActiveIdx) return sl;
          if (d.kind === 'shape') {
            return { ...sl, shapes: sl.shapes.map((s) => (s.id === d.id ? { ...s, x: nx, y: ny } : s)) };
          }
          const rect = boardRef.current?.getBoundingClientRect();
          const note = sl.notes.find((n) => n.id === d.id);
          const cx = rect ? clamp(nx, 4, rect.width - (note?.w || 160) - 4) : nx;
          const cy = rect ? clamp(ny, 4, rect.height - 48) : ny;
          return { ...sl, notes: sl.notes.map((n) => (n.id === d.id ? { ...n, x: cx, y: cy } : n)) };
        })
      );
      return;
    }

    if (tool === 'eraser' && isErasingRef.current) {
      const hasHit =
        activeSlide.strokes.some((st) => strokeHitTest(st, p.x, p.y)) ||
        activeSlide.shapes.some((sh) => shapeHitTest(sh, p.x, p.y, 10));
      if (hasHit && !eraserPushedUndoRef.current) {
        pushUndo();
        eraserPushedUndoRef.current = true;
      }
      if (hasHit) eraseAt(p);
      return;
    }

    if (drawingShape.current) {
      drawingShape.current = {
        ...drawingShape.current,
        w: p.x - drawingShape.current.x,
        h: p.y - drawingShape.current.y,
      };
      redraw(drawingShape.current, null);
      return;
    }

    if (drawingStroke.current) {
      const pts = drawingStroke.current.points;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= 1.5) {
        pts.push(p);
        redraw(null, drawingStroke.current);
      }
    }
  };

  const handlePointerUp = () => {
    dragItemRef.current = null;
    isErasingRef.current = false;
    eraserPushedUndoRef.current = false;

    if (drawingShape.current) {
      const sh = drawingShape.current;
      drawingShape.current = null;
      if (Math.hypot(sh.w, sh.h) > 6) {
        pushUndo();
        setSlides((prev) =>
          prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, shapes: [...sl.shapes, sh] } : sl))
        );
      } else {
        redraw();
      }
      return;
    }
    if (drawingStroke.current) {
      const st = drawingStroke.current;
      drawingStroke.current = null;
      if (st.points.length >= 1) {
        if (smartInk && st.tool === 'pen' && st.points.length >= 10) {
          // Scribble-to-erase gesture
          const scribble = detectScribbleErase(st.points);
          if (scribble) {
            const hitStroke = activeSlide.strokes.some((s) =>
              s.points.some(
                (pt) => pt.x >= scribble.x && pt.x <= scribble.x + scribble.w && pt.y >= scribble.y && pt.y <= scribble.y + scribble.h
              )
            );
            const hitShape = activeSlide.shapes.some(
              (sh) =>
                sh.x + Math.max(0, sh.w) >= scribble.x &&
                sh.x + Math.min(0, sh.w) <= scribble.x + scribble.w &&
                sh.y + Math.max(0, sh.h) >= scribble.y &&
                sh.y + Math.min(0, sh.h) <= scribble.y + scribble.h
            );
            if (hitStroke || hitShape) {
              pushUndo();
              const prevStrokes = activeSlide.strokes;
              const prevShapes = activeSlide.shapes;
              setSlides((prev) =>
                prev.map((sl, i) => {
                  if (i !== safeActiveIdx) return sl;
                  return {
                    ...sl,
                    strokes: sl.strokes.filter(
                      (s) =>
                        !s.points.some(
                          (pt) =>
                            pt.x >= scribble.x &&
                            pt.x <= scribble.x + scribble.w &&
                            pt.y >= scribble.y &&
                            pt.y <= scribble.y + scribble.h
                        )
                    ),
                    shapes: sl.shapes.filter(
                      (sh) =>
                        !(
                          sh.x + Math.max(0, sh.w) >= scribble.x &&
                          sh.x + Math.min(0, sh.w) <= scribble.x + scribble.w &&
                          sh.y + Math.max(0, sh.h) >= scribble.y &&
                          sh.y + Math.min(0, sh.h) <= scribble.y + scribble.h
                        )
                    ),
                  };
                })
              );
              setLastSnapRevert({
                label: 'Undo Erase',
                slideIdx: safeActiveIdx,
                kind: 'erase',
                prevStrokes,
                prevShapes,
              });
              notify('Smart Ink erased scribbled area.', 4500);
              return;
            }
          }

          // QuickShape snap (rectangle, circle/ellipse, triangle, diamond, line, arrow)
          const analysis = analyzeSmartInkStroke(st.points);
          const qs = detectQuickShape(st.points);
          if (qs) {
            pushUndo();
            const mappedKind: BoardShape['kind'] =
              qs.kind === 'ellipse'
                ? 'circle'
                : qs.kind === 'diamond'
                ? 'rect'
                : qs.kind;
            const isLinear = mappedKind === 'line' || mappedKind === 'arrow';
            const snapped: BoardShape = {
              id: makeId('sh'),
              kind: mappedKind,
              x: qs.x,
              y: qs.y,
              w: qs.w,
              h: qs.h,
              color: st.color,
              strokeWidth: st.width,
              fillColor: shapeFill && !isLinear ? st.color : undefined,
              dashed: shapeDashed || undefined,
            };
            setSlides((prev) =>
              prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, shapes: [...sl.shapes, snapped] } : sl))
            );
            setLastSnapRevert({
              label: 'Keep Raw Stroke',
              slideIdx: safeActiveIdx,
              kind: 'snap',
              shapeId: snapped.id,
              rawStroke: st,
            });
            const pct = Math.round((analysis?.confidence ?? qs.confidence ?? 0.85) * 100);
            notify(`Smart Ink snapped ${analysis?.label || mappedKind} (${pct}%).`, 4500);
            return;
          }
        }
        pushUndo();
        setSlides((prev) =>
          prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, strokes: [...sl.strokes, st] } : sl))
        );
      }
    }
  };

  const handleClearSlide = () => {
    pushUndo();
    setSlides((prev) =>
      prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, strokes: [], shapes: [], notes: [] } : sl))
    );
    setConfirmClear(false);
    setEditingNoteId(null);
    setSelectedNoteId(null);
    notify('Slide cleared (Undo available).');
  };

  const addStamp = (stampId: string) => {
    pushUndo();
    const rect = boardRef.current?.getBoundingClientRect();
    const w = rect ? Math.min(160, Math.max(100, Math.round(rect.width * 0.28))) : 150;
    const h = Math.round(w * 0.8);
    const cx = rect ? (rect.width - w) / 2 : 160;
    const cy = rect ? (rect.height - h) / 2 : 120;
    const sh: BoardShape = {
      id: makeId('stp'),
      kind: 'stamp',
      stampId,
      x: Math.max(16, Math.round(cx + (Math.random() - 0.5) * 36)),
      y: Math.max(16, Math.round(cy + (Math.random() - 0.5) * 28)),
      w,
      h,
      color: activeSlide.bg === 'chalkboard' ? '#F8FAFC' : color,
      strokeWidth: 2.5,
    };
    setSlides((prev) =>
      prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, shapes: [...sl.shapes, sh] } : sl))
    );
    setActiveWidget('none');
    setTool('select');
    notify('Stamp added — drag to reposition.');
  };

  const toggleRuler = () => {
    setShowRuler((prev) => {
      if (!prev) {
        const rect = boardRef.current?.getBoundingClientRect();
        if (rect) {
          const rulerW = Math.min(340, rect.width - 32);
          setRuler({
            x: Math.max(12, Math.round((rect.width - rulerW) / 2)),
            y: Math.max(44, Math.round(rect.height / 2 - 24)),
            angle: 0,
          });
        }
      }
      return !prev;
    });
  };

  // Slide management
  const addSlide = () => {
    const next: BoardSlide = {
      id: makeId('s'),
      title: `Slide ${slides.length + 1}`,
      bg: activeSlide.bg,
      strokes: [],
      shapes: [],
      notes: [],
    };
    const nextIndex = slides.length;
    setSlides((prev) => [...prev, next]);
    selectSlide(nextIndex);
  };

  const duplicateSlide = (idx: number) => {
    const copy: BoardSlide = {
      ...(JSON.parse(JSON.stringify(slides[idx])) as BoardSlide),
      id: makeId('s'),
      title: `${slides[idx].title} Copy`,
    };
    setSlides((prev) => [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)]);
    selectSlide(idx + 1);
  };

  const deleteSlide = (idx: number) => {
    if (slides.length <= 1) return;
    const nextLen = slides.length - 1;
    setSlides((prev) => prev.filter((_, i) => i !== idx));
    setActiveIdx((cur) => {
      if (cur > idx) return cur - 1;
      return Math.min(cur, nextLen - 1);
    });
    setEditingNoteId(null);
    setSelectedNoteId(null);
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
    setActiveIdx(target);
  };

  const setSlideBg = (bg: BoardBg) => {
    setSlides((prev) => prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, bg } : sl)));
    if (bg === 'chalkboard' && color === '#1F2937') setColor('#F8FAFC');
    if (bg !== 'chalkboard' && color === '#F8FAFC') setColor('#1F2937');
  };

  const applyBoardPreset = (preset: 'lecture' | 'derivation' | 'concept') => {
    pushUndo();
    const inkColor = '#1F2937';
    if (preset === 'lecture') {
      setSlides((prev) =>
        prev.map((sl, i) =>
          i === safeActiveIdx
            ? {
                ...sl,
                bg: 'cornell',
                notes: [
                  ...sl.notes,
                  { id: makeId('n'), kind: 'text', x: 24, y: 24, w: 150, text: 'Cues & Key Terms', color: '#7C2D12' },
                  { id: makeId('n'), kind: 'text', x: 210, y: 24, w: 320, text: 'Lecture Notes & Examples', color: inkColor },
                ],
              }
            : sl
        )
      );
      notify('Applied Lecture (Cornell) preset.');
    } else if (preset === 'derivation') {
      setSlides((prev) =>
        prev.map((sl, i) =>
          i === safeActiveIdx
            ? {
                ...sl,
                bg: 'grid',
                shapes: [
                  ...sl.shapes,
                  { id: makeId('sh'), kind: 'stamp', stampId: 'axes', x: 40, y: 90, w: 180, h: 140, color: '#1F5673', strokeWidth: 2 },
                ],
                notes: [
                  ...sl.notes,
                  { id: makeId('n'), kind: 'sticky', x: 250, y: 32, w: 220, text: 'Given / Assumptions:\n\nStep 1:\nStep 2:', color: inkColor, bg: '#DBEAFE' },
                ],
              }
            : sl
        )
      );
      notify('Applied Derivation preset (Grid + XY Axes).');
    } else {
      setSlides((prev) =>
        prev.map((sl, i) =>
          i === safeActiveIdx
            ? {
                ...sl,
                bg: 'dot',
                shapes: [
                  ...sl.shapes,
                  { id: makeId('sh'), kind: 'circle', x: 210, y: 120, w: 160, h: 80, color: '#1F5673', strokeWidth: 2 },
                  { id: makeId('sh'), kind: 'arrow', x: 150, y: 160, w: 54, h: 0, color: '#64748B', strokeWidth: 2 },
                  { id: makeId('sh'), kind: 'arrow', x: 376, y: 160, w: 54, h: 0, color: '#64748B', strokeWidth: 2 },
                ],
                notes: [
                  ...sl.notes,
                  { id: makeId('n'), kind: 'sticky', x: 24, y: 118, w: 122, text: 'Cause / Input', color: inkColor, bg: '#FEF3C7' },
                  { id: makeId('n'), kind: 'text', x: 235, y: 146, w: 110, text: 'Core Concept', color: '#1F5673' },
                  { id: makeId('n'), kind: 'sticky', x: 434, y: 118, w: 126, text: 'Effect / Proof', color: inkColor, bg: '#DCFCE7' },
                ],
              }
            : sl
        )
      );
      notify('Applied Concept Map preset.');
    }
    setActiveWidget('none');
  };

  // Import Image or PDF as background slide(s)
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const handle = await openPdfFile(file);
        const maxPages = Math.min(handle.pageCount, 8);
        const imported: BoardSlide[] = [];
        for (let p = 1; p <= maxPages; p++) {
          const page = await handle.doc.getPage(p);
          const vp = page.getViewport({ scale: 1.4 });
          const off = document.createElement('canvas');
          off.width = vp.width;
          off.height = vp.height;
          const ctx = off.getContext('2d');
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport: vp, canvas: off }).promise;
          imported.push({
            id: makeId(`pdf_${p}`),
            title: `${file.name.replace(/\.pdf$/i, '')} · p.${p}`,
            bg: 'whiteboard',
            bgImage: off.toDataURL('image/png'),
            strokes: [],
            shapes: [],
            notes: [],
          });
        }
        const firstNewIdx = slides.length;
        setSlides((prev) => [...prev, ...imported]);
        selectSlide(firstNewIdx);
        notify(`Imported ${imported.length} PDF page(s) as lecture slides.`);
      } else {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || ''));
          r.onerror = () => reject(new Error('Failed to read image.'));
          r.readAsDataURL(file);
        });
        setSlides((prev) =>
          prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, bgImage: dataUrl } : sl))
        );
        notify('Image placed onto active slide.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  // Render composite slide PNG matching live aspect ratio & dynamic sticky heights
  const composeSlideDataUrl = async (slide: BoardSlide, w = 1280, h = 720): Promise<string> => {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.fillStyle = BG_STYLES[slide.bg].bg;
    ctx.fillRect(0, 0, w, h);

    if (slide.bgImage) {
      await new Promise<void>((res) => {
        const img = new Image();
        img.onload = () => {
          const sc = Math.min(w / img.naturalWidth, h / img.naturalHeight);
          ctx.drawImage(
            img,
            (w - img.naturalWidth * sc) / 2,
            (h - img.naturalHeight * sc) / 2,
            img.naturalWidth * sc,
            img.naturalHeight * sc
          );
          res();
        };
        img.onerror = () => res();
        img.src = slide.bgImage!;
      });
    }

    const hostW = boardRef.current?.clientWidth || w;
    const hostH = boardRef.current?.clientHeight || h;
    const scale = Math.min(w / hostW, h / hostH);
    const ox = (w - hostW * scale) / 2;
    const oy = (h - hostH * scale) / 2;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    renderSlideToCtx(ctx, hostW, hostH, { ...slide, bgImage: undefined });

    for (const n of slide.notes) {
      ctx.font = '14px "DM Sans", sans-serif';
      const padX = n.kind === 'sticky' ? 10 : 4;
      const padY = n.kind === 'sticky' ? 10 : 4;
      const lines = wrapCanvasLines(ctx, n.text, Math.max(40, n.w - padX * 2));
      const boxH = Math.max(n.kind === 'sticky' ? 76 : 28, lines.length * 19 + padY * 2);
      if (n.kind === 'sticky') {
        ctx.fillStyle = n.bg || '#FEF3C7';
        ctx.fillRect(n.x, n.y, n.w, boxH);
        ctx.strokeStyle = 'rgba(0,0,0,0.12)';
        ctx.lineWidth = 1;
        ctx.strokeRect(n.x, n.y, n.w, boxH);
      }
      ctx.fillStyle = n.color;
      lines.forEach((line, idx) => {
        ctx.fillText(line, n.x + padX, n.y + padY + 14 + idx * 19);
      });
    }
    ctx.restore();
    return off.toDataURL('image/png');
  };

  const handleSaveSlidePng = async (forceDownload = false) => {
    if (savingPng) return;
    setSavingPng(true);
    try {
      const url = await composeSlideDataUrl(activeSlide);
      if (onExportSlideToCanvas && !forceDownload) {
        onExportSlideToCanvas(activeSlide.title, url);
        notify('Slide saved to your open Canvas!');
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(activeSlide.title || 'slide').replace(/[^a-z0-9-_]+/gi, '_')}.png`;
        a.click();
        notify('Downloaded slide PNG.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to export slide.');
    } finally {
      setSavingPng(false);
    }
  };

  const handleExportDeckPdf = async () => {
    setExportingPdf(true);
    try {
      const pdfDoc = await PDFDocument.create();
      for (const sl of slides) {
        const dataUrl = await composeSlideDataUrl(sl, 1280, 720);
        const pngBytes = await fetch(dataUrl).then((r) => r.arrayBuffer());
        const png = await pdfDoc.embedPng(pngBytes);
        const page = pdfDoc.addPage([960, 540]);
        page.drawImage(png, { x: 0, y: 0, width: 960, height: 540 });
      }
      const bytes = await pdfDoc.save();
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(pageTitle || 'ZiinK_Lecture_Deck').replace(/[^a-z0-9-_]+/gi, '_')}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(`Exported ${slides.length}-slide PDF deck!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExportingPdf(false);
    }
  };

  const pickRandomStudent = () => {
    const roster = rosterText.split('\n').map((s) => s.trim()).filter(Boolean);
    if (roster.length === 0) {
      notify('Add at least one student name first.');
      return;
    }
    let pool = roster.filter((name) => !pickedStudents.includes(name));
    if (pool.length === 0) {
      pool = roster;
      setPickedStudents([]);
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    setCurrentStudent(chosen);
    setPickedStudents((prev) => (prev.length >= roster.length ? [chosen] : [...prev, chosen]));
  };

  const fmtTimer = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const totalVotes = pollOptions.reduce((sum, o) => sum + o.votes, 0);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col h-[100dvh] w-full max-w-full bg-[var(--zk-app)] text-[var(--zk-ink)] overflow-hidden">
      {/* Top Bar */}
      <header className="h-12 shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 border-b border-[var(--zk-border)] bg-[var(--zk-chrome)] px-2 sm:px-3">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setShowThumbnails((v) => !v)}
            title="Toggle Slide Rail"
            aria-label="Toggle Slide Rail"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 transition-colors ${
              showThumbnails
                ? 'border-[var(--zk-accent)] bg-[var(--zk-accent-soft)] text-[var(--zk-accent)]'
                : 'border-[var(--zk-border)] hover:bg-[var(--zk-hover)]'
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <Layers className="hidden sm:block h-4 w-4 text-[var(--zk-accent)] shrink-0" />
          <input
            value={activeSlide.title}
            aria-label="Slide title"
            onChange={(e) =>
              setSlides((prev) =>
                prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, title: e.target.value } : sl))
              )
            }
            className="bg-transparent font-display text-sm font-semibold focus:outline-none focus:underline min-w-0 w-full max-w-[140px] sm:max-w-[220px] truncate"
          />
          <span className="text-[11px] font-mono tabular-nums text-[var(--zk-ink-muted)] shrink-0">
            {safeActiveIdx + 1}/{slides.length}
          </span>
        </div>

        {/* Slide Background & Export Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'paper' ? 'none' : 'paper'))}
            title="Board paper style & zoom"
            className={`hidden sm:flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors shrink-0 ${
              activeWidget === 'paper'
                ? 'border-transparent bg-[var(--zk-accent)] text-white'
                : 'border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
            }`}
          >
            <span
              className="h-3 w-3 rounded-sm border border-black/20 shrink-0"
              style={{ backgroundColor: bgStyle.bg }}
            />
            <span>{bgStyle.label}</span>
          </button>

          {activeSlide.bgImage && (
            <button
              type="button"
              onClick={() => {
                setSlides((prev) =>
                  prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, bgImage: undefined } : sl))
                );
                notify('Removed background image.');
              }}
              title="Remove background image"
              aria-label="Remove background image"
              className="flex h-8 w-8 sm:w-auto sm:px-2 items-center justify-center gap-1 rounded-lg border border-[var(--zk-border)] bg-[var(--zk-card)] text-xs hover:bg-[var(--zk-hover)] shrink-0"
            >
              <ImageOff className="h-3.5 w-3.5 text-rose-500" />
              <span className="hidden xl:inline">Clear BG</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            title="Import Image or PDF Slides"
            aria-label="Import Image or PDF Slides"
            className="flex h-8 items-center gap-1 rounded-lg border border-[var(--zk-border)] bg-[var(--zk-card)] px-2 text-xs hover:bg-[var(--zk-hover)] disabled:opacity-50 whitespace-nowrap"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{importing ? 'Loading…' : 'Import'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSaveSlidePng(false)}
            disabled={savingPng}
            title={onExportSlideToCanvas ? 'Save Slide to Open Canvas' : 'Download Slide PNG'}
            aria-label={onExportSlideToCanvas ? 'Save Slide to Open Canvas' : 'Download Slide PNG'}
            className="flex h-8 items-center gap-1 rounded-lg border border-[var(--zk-border)] bg-[var(--zk-card)] px-2 text-xs hover:bg-[var(--zk-hover)] disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{onExportSlideToCanvas ? 'Save' : 'PNG'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportDeckPdf}
            disabled={exportingPdf}
            title="Export All Slides as PDF Deck"
            aria-label="Export All Slides as PDF Deck"
            className="flex h-8 items-center gap-1 rounded-lg bg-[var(--zk-accent)] px-2 sm:px-2.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{exportingPdf ? 'Exporting…' : 'PDF'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Faculty Whiteboard"
            title="Exit Whiteboard"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--zk-border)] bg-[var(--zk-card)] text-[var(--zk-ink-muted)] hover:text-[var(--zk-ink)] hover:bg-[var(--zk-hover)] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Workspace Area */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* Mobile Backdrop for Slide Rail */}
        {showThumbnails && (
          <div
            className="fixed inset-0 top-12 z-30 bg-black/40 sm:hidden"
            onClick={() => setShowThumbnails(false)}
          />
        )}

        {/* Collapsible Slide Thumbnail Strip */}
        {showThumbnails && (
          <aside className="absolute inset-y-0 left-0 z-40 sm:static sm:z-auto flex w-56 sm:w-44 shrink-0 flex-col border-r border-[var(--zk-border)] bg-[var(--zk-sidebar)] p-2 gap-2 overflow-y-auto thin-scroll shadow-2xl sm:shadow-none">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--zk-ink-muted)]">
                Slides ({slides.length})
              </span>
              <button
                type="button"
                onClick={addSlide}
                className="flex items-center gap-0.5 rounded-md bg-[var(--zk-accent)] px-2 py-1 text-[10px] font-medium text-white hover:opacity-90"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>

            {/* Background selector on tablet/mobile */}
            <div className="lg:hidden grid grid-cols-3 gap-1 px-0.5 pb-1.5 border-b border-[var(--zk-border)]">
              {(Object.keys(BG_STYLES) as BoardBg[]).map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => setSlideBg(bg)}
                  className={`px-1 py-1 rounded text-[10px] border transition-colors ${
                    activeSlide.bg === bg
                      ? 'bg-[var(--zk-accent)] text-white border-transparent'
                      : 'border-[var(--zk-border)] bg-[var(--zk-card)] text-[var(--zk-ink-muted)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  {BG_STYLES[bg].label}
                </button>
              ))}
            </div>

            {slides.map((sl, i) => (
              <div
                key={sl.id}
                onClick={() => selectSlide(i)}
                className={`group rounded-xl border p-1.5 cursor-pointer transition-colors ${
                  i === safeActiveIdx
                    ? 'border-[var(--zk-accent)] bg-[var(--zk-accent-soft)]'
                    : 'border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
                }`}
              >
                <div
                  className="h-16 w-full rounded-lg border border-black/10 flex items-center justify-center text-[10px] font-mono overflow-hidden"
                  style={{ backgroundColor: BG_STYLES[sl.bg].bg }}
                >
                  {sl.bgImage ? (
                    <img src={sl.bgImage} alt="" className="h-full w-full object-contain" />
                  ) : (
                    <span className="text-neutral-500/80">
                      {sl.strokes.length + sl.shapes.length + sl.notes.length} items
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
                  <span className="truncate font-medium">
                    {i + 1}. {sl.title}
                  </span>
                </div>
                {/* Always visible on touch / subtle on desktop so mobile users can manage slides */}
                <div className="mt-1 flex items-center justify-end gap-0.5 text-[var(--zk-ink-muted)] sm:opacity-65 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    disabled={i === 0}
                    onClick={(e) => { e.stopPropagation(); moveSlide(i, -1); }}
                    title="Move up"
                    aria-label="Move slide up"
                    className="p-1 rounded hover:bg-[var(--zk-hover)] hover:text-[var(--zk-accent)] disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={i === slides.length - 1}
                    onClick={(e) => { e.stopPropagation(); moveSlide(i, 1); }}
                    title="Move down"
                    aria-label="Move slide down"
                    className="p-1 rounded hover:bg-[var(--zk-hover)] hover:text-[var(--zk-accent)] disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); duplicateSlide(i); }}
                    title="Duplicate slide"
                    aria-label="Duplicate slide"
                    className="p-1 rounded hover:bg-[var(--zk-hover)] hover:text-[var(--zk-accent)]"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  {slides.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); deleteSlide(i); }}
                      title="Delete slide"
                      aria-label="Delete slide"
                      className="p-1 rounded hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </aside>
        )}

        {/* Board Stage */}
        <div
          ref={boardRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (tool === 'laser' || tool === 'spotlight') setPointerPos(null);
          }}
          className="relative flex-1 min-w-0 min-h-0 touch-none overflow-hidden select-none"
          style={{
            backgroundColor: bgStyle.bg,
            backgroundImage: boardLayers.grid ? bgStyle.grid : undefined,
            backgroundSize: bgStyle.size || (activeSlide.bg === 'lined' ? '100% 34px' : '28px 28px'),
            transform: zoom !== 1 ? `scale(${zoom})` : undefined,
            transformOrigin: 'top left',
            cursor:
              tool === 'select'
                ? 'default'
                : tool === 'laser'
                  ? 'none'
                  : tool === 'eraser'
                    ? 'cell'
                    : 'crosshair',
          }}
        >
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full pointer-events-none" />

          {/* Text Boxes & Sticky Notes Overlay */}
          {activeSlide.notes.map((n) => {
            const isSelected = selectedNoteId === n.id || editingNoteId === n.id;
            return (
              <div
                key={n.id}
                data-board-overlay="true"
                style={{
                  left: n.x,
                  top: n.y,
                  width: n.w,
                  backgroundColor: n.kind === 'sticky' ? n.bg : 'transparent',
                  color: n.color,
                }}
                onPointerDown={(e) => {
                  if (editingNoteId === n.id) return;
                  if ((e.target as HTMLElement).closest('button')) return;
                  e.stopPropagation();
                  setSelectedNoteId(n.id);
                  pushUndo();
                  dragItemRef.current = {
                    kind: 'note',
                    id: n.id,
                    sx: e.clientX,
                    sy: e.clientY,
                    ox: n.x,
                    oy: n.y,
                    moved: false,
                  };
                  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                }}
                onPointerMove={(e) => {
                  if (!dragItemRef.current || dragItemRef.current.kind !== 'note' || dragItemRef.current.id !== n.id) return;
                  handlePointerMove(e);
                }}
                onPointerUp={() => {
                  dragItemRef.current = null;
                }}
                onPointerCancel={() => {
                  dragItemRef.current = null;
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingNoteId(n.id);
                  setSelectedNoteId(n.id);
                }}
                className={`group absolute rounded-lg transition-shadow ${
                  n.kind === 'sticky'
                    ? `p-2.5 shadow-md border ${isSelected ? 'border-[var(--zk-accent)] ring-2 ring-[var(--zk-accent)]/30' : 'border-black/15'}`
                    : `p-1 border border-dashed ${isSelected ? 'border-[var(--zk-accent)]' : 'border-transparent hover:border-[var(--zk-accent)]/60'}`
                }`}
              >
                {editingNoteId === n.id ? (
                  <textarea
                    autoFocus
                    value={n.text}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((sl, i) =>
                          i === safeActiveIdx
                            ? {
                                ...sl,
                                notes: sl.notes.map((item) =>
                                  item.id === n.id ? { ...item, text: e.target.value } : item
                                ),
                              }
                            : sl
                        )
                      )
                    }
                    onBlur={() => setEditingNoteId(null)}
                    rows={3}
                    className="w-full bg-transparent text-sm leading-snug focus:outline-none resize-none"
                  />
                ) : (
                  <div className="whitespace-pre-wrap break-words text-sm leading-snug cursor-move min-h-[1.4rem]">
                    {n.text}
                  </div>
                )}

                {/* Touch-friendly Edit & Delete buttons */}
                <div
                  className={`absolute -top-3 -right-2 flex items-center gap-1 transition-opacity ${
                    isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                  }`}
                >
                  {editingNoteId !== n.id && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingNoteId(n.id);
                      }}
                      aria-label="Edit text"
                      title="Edit"
                      className="h-6 w-6 rounded-full bg-[var(--zk-accent)] text-white flex items-center justify-center shadow"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      pushUndo();
                      setSlides((prev) =>
                        prev.map((sl, i) =>
                          i === safeActiveIdx ? { ...sl, notes: sl.notes.filter((x) => x.id !== n.id) } : sl
                        )
                      );
                      if (selectedNoteId === n.id) setSelectedNoteId(null);
                      if (editingNoteId === n.id) setEditingNoteId(null);
                    }}
                    aria-label="Remove item"
                    title="Delete"
                    className="h-6 w-6 rounded-full bg-neutral-900 text-white flex items-center justify-center shadow"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Draggable / Rotatable Responsive Ruler */}
          {showRuler && (
            <div
              data-board-overlay="true"
              style={{
                left: ruler.x,
                top: ruler.y,
                transform: `rotate(${ruler.angle}deg)`,
              }}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                e.stopPropagation();
                try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                rulerDragRef.current = { sx: e.clientX, sy: e.clientY, ox: ruler.x, oy: ruler.y };
              }}
              onPointerMove={(e) => {
                if (!rulerDragRef.current) return;
                const rect = boardRef.current?.getBoundingClientRect();
                const nx = rulerDragRef.current.ox + (e.clientX - rulerDragRef.current.sx);
                const ny = rulerDragRef.current.oy + (e.clientY - rulerDragRef.current.sy);
                setRuler((r) => ({
                  ...r,
                  x: rect ? clamp(nx, -80, rect.width - 80) : nx,
                  y: rect ? clamp(ny, 24, rect.height - 24) : ny,
                }));
              }}
              onPointerUp={() => { rulerDragRef.current = null; }}
              onPointerCancel={() => { rulerDragRef.current = null; }}
              className="absolute z-20 flex h-12 w-[min(340px,calc(100vw-32px))] items-end justify-between rounded-md border border-slate-500/60 bg-amber-100/90 backdrop-blur-xs px-3 pb-1 shadow-lg cursor-grab active:cursor-grabbing text-[9px] font-mono text-slate-800"
            >
              {Array.from({ length: 13 }).map((_, i) => (
                <div key={i} className="flex flex-col items-center">
                  <span>{i}</span>
                  <div className="h-3 w-px bg-slate-700" />
                </div>
              ))}
              <div className="absolute -top-8 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-full bg-slate-900 text-white px-2.5 py-0.5 text-[10px] whitespace-nowrap shadow">
                <button type="button" onClick={() => setRuler((r) => ({ ...r, angle: r.angle - 15 }))} className="px-1 hover:text-amber-300">-15°</button>
                <span className="tabular-nums">{ruler.angle}°</span>
                <button type="button" onClick={() => setRuler((r) => ({ ...r, angle: r.angle + 15 }))} className="px-1 hover:text-amber-300">+15°</button>
                <button type="button" onClick={() => setShowRuler(false)} aria-label="Close ruler" className="ml-1 text-rose-300 hover:text-rose-200">
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {/* Laser Pointer Trail */}
          {laserTrail.length > 0 && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full">
              {laserTrail.map((pt, i) => {
                const age = (Date.now() - pt.t) / 650;
                const opacity = Math.max(0.05, 0.72 * (1 - age));
                return (
                  <circle
                    key={`${pt.t}_${i}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={3.5 + (i / laserTrail.length) * 4.5}
                    fill={`rgba(239,68,68,${opacity.toFixed(2)})`}
                  />
                );
              })}
            </svg>
          )}
          {tool === 'laser' && pointerPos && (
            <div
              className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_16px_6px_rgba(239,68,68,0.7)]"
              style={{ left: pointerPos.x, top: pointerPos.y }}
            />
          )}

          {/* Spotlight */}
          {tool === 'spotlight' && pointerPos && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle 130px at ${pointerPos.x}px ${pointerPos.y}px, transparent 0%, rgba(15,23,42,0.78) 100%)`,
              }}
            />
          )}

          {/* Screen Shade Curtain */}
          {curtainHeight > 0 && (
            <div
              data-board-overlay="true"
              className="absolute inset-x-0 bottom-0 z-10 flex items-start justify-center bg-slate-900/95 border-t-2 border-amber-400"
              style={{ height: `${curtainHeight}%` }}
            >
              <button
                type="button"
                onClick={() => setCurtainHeight((h) => (h >= 75 ? 0 : h + 15))}
                className="mt-2 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-semibold text-slate-950 shadow"
              >
                Screen Shade ({curtainHeight}%) · Tap to Adjust
              </button>
            </div>
          )}

          {/* Toast with optional one-click Smart Ink Revert */}
          {toast && (
            <div
              data-board-overlay="true"
              className="absolute top-3 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100%-24px)] flex items-center gap-2.5 rounded-lg border border-white/10 bg-slate-900/95 px-3.5 py-1.5 text-xs text-white shadow-lg"
            >
              <span className="truncate">{toast}</span>
              {lastSnapRevert && (
                <button
                  type="button"
                  onClick={revertLastSmartInk}
                  className="shrink-0 rounded-md bg-white/15 hover:bg-white/25 px-2 py-0.5 text-[11px] font-semibold text-amber-200 transition-colors whitespace-nowrap"
                >
                  {lastSnapRevert.label}
                </button>
              )}
            </div>
          )}

          {/* Floating Classroom Widget Popovers */}
          {activeWidget === 'timer' && (
            <div
              data-board-overlay="true"
              className="absolute top-3 inset-x-2 sm:left-auto sm:right-3 z-30 sm:w-64 max-h-[calc(100%-24px)] overflow-y-auto rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-4 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[var(--zk-accent)]" /> Classroom Timer
                </span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close timer" className="p-0.5 rounded hover:bg-[var(--zk-hover)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="text-center font-mono text-3xl font-bold tabular-nums">{fmtTimer(timerSec)}</div>
              <div className="grid grid-cols-4 gap-1 text-[11px]">
                {[60, 300, 600, 900].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setTimerMode('countdown');
                      setTimerRunning(false);
                      setTimerSec(sec);
                    }}
                    className="rounded-lg border border-[var(--zk-border)] py-1 hover:bg-[var(--zk-hover)]"
                  >
                    {sec / 60}m
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-[var(--zk-accent)] py-1.5 text-xs font-medium text-white hover:opacity-90"
                >
                  {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {timerRunning ? 'Pause' : 'Start'}
                </button>
                <button
                  type="button"
                  title="Reset timer"
                  aria-label="Reset timer"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerSec(timerMode === 'stopwatch' ? 0 : 300);
                  }}
                  className="rounded-lg border border-[var(--zk-border)] px-3 py-1.5 text-xs hover:bg-[var(--zk-hover)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Switch Countdown / Stopwatch"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerMode((m) => {
                      const next = m === 'countdown' ? 'stopwatch' : 'countdown';
                      setTimerSec(next === 'stopwatch' ? 0 : 300);
                      return next;
                    });
                  }}
                  className="rounded-lg border border-[var(--zk-border)] px-2.5 py-1.5 text-[10px] font-semibold hover:bg-[var(--zk-hover)]"
                >
                  {timerMode === 'countdown' ? 'CD' : 'SW'}
                </button>
              </div>
            </div>
          )}

          {activeWidget === 'picker' && (
            <div
              data-board-overlay="true"
              className="absolute top-3 inset-x-2 sm:left-auto sm:right-3 z-30 sm:w-64 max-h-[calc(100%-24px)] overflow-y-auto rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-4 shadow-2xl space-y-2.5"
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-[var(--zk-accent)]" /> Student Picker
                </span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close student picker" className="p-0.5 rounded hover:bg-[var(--zk-hover)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {currentStudent && (
                <div className="rounded-xl bg-[var(--zk-accent-soft)] py-3 text-center font-display text-xl font-bold text-[var(--zk-accent)]">
                  {currentStudent}
                </div>
              )}
              <button
                type="button"
                onClick={pickRandomStudent}
                className="w-full rounded-lg bg-[var(--zk-accent)] py-2 text-xs font-medium text-white hover:opacity-90"
              >
                Pick Random (No Repeat)
              </button>
              <div className="text-[10px] text-[var(--zk-ink-muted)] flex justify-between">
                <span>Picked: {pickedStudents.length}</span>
                <button
                  type="button"
                  onClick={() => {
                    setPickedStudents([]);
                    setCurrentStudent(null);
                  }}
                  className="underline"
                >
                  Reset round
                </button>
              </div>
              <textarea
                value={rosterText}
                onChange={(e) => setRosterText(e.target.value)}
                rows={4}
                placeholder="One student name per line…"
                className="w-full rounded-lg border border-[var(--zk-border)] bg-[var(--zk-paper)] p-2 text-[11px] focus:outline-none focus:border-[var(--zk-accent)]"
              />
            </div>
          )}

          {activeWidget === 'poll' && (
            <div
              data-board-overlay="true"
              className="absolute top-3 inset-x-2 sm:left-auto sm:right-3 z-30 sm:w-72 max-h-[calc(100%-24px)] overflow-y-auto rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-4 shadow-2xl space-y-2.5"
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4 text-[var(--zk-accent)]" /> Live Quick Poll
                </span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close poll" className="p-0.5 rounded hover:bg-[var(--zk-hover)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                className="w-full rounded-lg border border-[var(--zk-border)] bg-[var(--zk-paper)] px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-[var(--zk-accent)]"
              />
              <div className="space-y-1.5">
                {pollOptions.map((opt, idx) => {
                  const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setPollOptions((prev) =>
                          prev.map((o, i) => (i === idx ? { ...o, votes: o.votes + 1 } : o))
                        )
                      }
                      className="relative w-full overflow-hidden rounded-lg border border-[var(--zk-border)] px-3 py-2 text-left text-xs hover:border-[var(--zk-accent)] transition-colors"
                    >
                      <div className="absolute inset-y-0 left-0 bg-[var(--zk-accent-soft)]" style={{ width: `${pct}%` }} />
                      <div className="relative flex justify-between gap-2 font-medium">
                        <span className="truncate">{opt.label}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {opt.votes} ({pct}%)
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-between text-[10px] text-[var(--zk-ink-muted)]">
                <span>Total votes: {totalVotes}</span>
                <button
                  type="button"
                  onClick={() => setPollOptions((p) => p.map((o) => ({ ...o, votes: 0 })))}
                  className="underline"
                >
                  Reset
                </button>
              </div>
            </div>
          )}

          {activeWidget === 'stamps' && (
            <div
              data-board-overlay="true"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-16px)] flex flex-wrap justify-center gap-1.5 rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-2 shadow-2xl"
            >
              {STAMPS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => addStamp(st.id)}
                  className="rounded-lg border border-[var(--zk-border)] bg-[var(--zk-paper)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--zk-accent)] hover:text-white transition-colors whitespace-nowrap"
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}

          {activeWidget === 'shapes' && (
            <div
              data-board-overlay="true"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-16px)] flex flex-wrap justify-center items-center gap-1 rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-1.5 shadow-2xl"
            >
              {(
                [
                  { id: 'rect', label: 'Rect', icon: Square },
                  { id: 'circle', label: 'Circle', icon: Circle },
                  { id: 'triangle', label: 'Triangle', icon: Triangle },
                  { id: 'line', label: 'Line', icon: Minus },
                  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTool(id);
                    setActiveWidget('none');
                  }}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors ${
                    tool === id ? 'bg-[var(--zk-accent)] text-white' : 'hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
              <span className="h-5 w-px bg-[var(--zk-border)] mx-0.5" />
              <button
                type="button"
                onClick={() => setShapeFill((v) => !v)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  shapeFill ? 'bg-[var(--zk-accent)] text-white' : 'border border-[var(--zk-border)] hover:bg-[var(--zk-hover)]'
                }`}
              >
                {shapeFill ? 'Fill: On' : 'Fill: Off'}
              </button>
              <button
                type="button"
                onClick={() => setShapeDashed((v) => !v)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  shapeDashed ? 'bg-[var(--zk-accent)] text-white' : 'border border-[var(--zk-border)] hover:bg-[var(--zk-hover)]'
                }`}
              >
                {shapeDashed ? 'Line: Dashed' : 'Line: Solid'}
              </button>
            </div>
          )}
          {activeWidget === 'ink' && (
            <div
              data-board-overlay="true"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(320px,calc(100%-16px))] rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-3.5 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--zk-ink-muted)]">
                <span>Ink & Stroke</span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close ink menu" className="p-0.5 rounded hover:bg-[var(--zk-hover)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {PEN_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={`Color ${c}`}
                    className={`h-7 w-7 rounded-full border-2 transition-transform shrink-0 ${
                      color === c ? 'border-[var(--zk-accent)] scale-110 ring-2 ring-[var(--zk-accent)]/25' : 'border-black/20'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--zk-border-soft)]">
                <span className="text-xs text-[var(--zk-ink-muted)]">Thickness</span>
                <div className="flex items-center gap-1">
                  {[
                    { sz: 2, label: 'Fine' },
                    { sz: 4, label: 'Med' },
                    { sz: 7, label: 'Bold' },
                    { sz: 11, label: 'Heavy' },
                  ].map((opt) => (
                    <button
                      key={opt.sz}
                      type="button"
                      onClick={() => setWidth(opt.sz)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                        Math.abs(width - opt.sz) < 1.3
                          ? 'bg-[var(--zk-accent)] text-white border-transparent'
                          : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeWidget === 'tools' && (
            <div
              data-board-overlay="true"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(340px,calc(100%-16px))] rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-3 shadow-2xl space-y-2"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--zk-ink-muted)] px-1">
                <span>Board Toolkit</span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close toolkit" className="p-0.5 rounded hover:bg-[var(--zk-hover)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSmartInk((v) => {
                      notify(`Smart Ink ${!v ? 'enabled (auto-shapes & scribble erase)' : 'paused'}.`);
                      return !v;
                    });
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    smartInk
                      ? 'bg-[var(--zk-accent-soft)] text-[var(--zk-accent)] border-[var(--zk-accent)]/35'
                      : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <Wand2 className="h-4 w-4 shrink-0" />
                  <span>Smart Ink: {smartInk ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { toggleRuler(); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    showRuler
                      ? 'bg-[var(--zk-accent-soft)] text-[var(--zk-accent)] border-[var(--zk-accent)]/35'
                      : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <Ruler className="h-4 w-4 shrink-0" />
                  <span>Straightedge</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setShowCalc((v) => !v); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    showCalc
                      ? 'bg-[var(--zk-accent-soft)] text-[var(--zk-accent)] border-[var(--zk-accent)]/35'
                      : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <Calculator className="h-4 w-4 shrink-0" />
                  <span>Calculator</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setTool('sticky'); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    tool === 'sticky'
                      ? 'bg-[var(--zk-accent-soft)] text-[var(--zk-accent)] border-[var(--zk-accent)]/35'
                      : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <StickyNote className="h-4 w-4 shrink-0" />
                  <span>Sticky Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGridSnap((v) => {
                      notify(`Grid snap ${!v ? 'on (20px grid)' : 'off'}.`);
                      return !v;
                    });
                  }}
                  className={`col-span-2 flex items-center justify-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    gridSnap
                      ? 'bg-[var(--zk-accent-soft)] text-[var(--zk-accent)] border-[var(--zk-accent)]/35'
                      : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <Grid3X3 className="h-4 w-4 shrink-0" />
                  <span>Snap to 20px Grid: {gridSnap ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWidget('stamps')}
                  className="col-span-2 flex items-center justify-center gap-2 rounded-xl border border-[var(--zk-border)] bg-[var(--zk-paper)] px-3 py-2 font-medium hover:bg-[var(--zk-hover)]"
                >
                  <Stamp className="h-4 w-4 shrink-0" />
                  <span>Math & Science Stamps (XY Axes, Sine, Benzene…)</span>
                </button>
              </div>
            </div>
          )}

          {activeWidget === 'class' && (
            <div
              data-board-overlay="true"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(340px,calc(100%-16px))] rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-3 shadow-2xl space-y-2"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--zk-ink-muted)] px-1">
                <span>Classroom Controls</span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close classroom menu" className="p-0.5 rounded hover:bg-[var(--zk-hover)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveWidget('timer')}
                  className="flex items-center gap-2 rounded-xl border border-[var(--zk-border)] bg-[var(--zk-paper)] px-3 py-2 font-medium hover:bg-[var(--zk-hover)]"
                >
                  <Clock className="h-4 w-4 text-[var(--zk-accent)] shrink-0" />
                  <span className="font-mono tabular-nums">{fmtTimer(timerSec)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWidget('picker')}
                  className="flex items-center gap-2 rounded-xl border border-[var(--zk-border)] bg-[var(--zk-paper)] px-3 py-2 font-medium hover:bg-[var(--zk-hover)]"
                >
                  <Users className="h-4 w-4 text-[var(--zk-accent)] shrink-0" />
                  <span>Student Picker</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWidget('poll')}
                  className="flex items-center gap-2 rounded-xl border border-[var(--zk-border)] bg-[var(--zk-paper)] px-3 py-2 font-medium hover:bg-[var(--zk-hover)]"
                >
                  <BarChart3 className="h-4 w-4 text-[var(--zk-accent)] shrink-0" />
                  <span>Quick Poll</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setTool((t) => (t === 'laser' ? 'pen' : 'laser')); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    tool === 'laser'
                      ? 'bg-[var(--zk-accent-soft)] text-[var(--zk-accent)] border-[var(--zk-accent)]/35'
                      : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>Laser Pointer</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setTool((t) => (t === 'spotlight' ? 'pen' : 'spotlight')); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    tool === 'spotlight'
                      ? 'bg-[var(--zk-accent-soft)] text-[var(--zk-accent)] border-[var(--zk-accent)]/35'
                      : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <span className="text-sm leading-none">◎</span>
                  <span>Spotlight</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCurtainHeight((h) => (h === 0 ? 45 : h >= 75 ? 0 : h + 15))}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    curtainHeight > 0
                      ? 'bg-amber-400 text-slate-950 border-transparent'
                      : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <span>Screen Shade {curtainHeight > 0 ? `${curtainHeight}%` : ''}</span>
                </button>
              </div>
            </div>
          )}

          {activeWidget === 'paper' && (
            <div
              data-board-overlay="true"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(360px,calc(100%-16px))] rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] p-3.5 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--zk-ink-muted)]">
                <span>Paper, Zoom & Slide</span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close paper menu" className="p-0.5 rounded hover:bg-[var(--zk-hover)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(Object.keys(BG_STYLES) as BoardBg[]).map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => setSlideBg(bg)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 font-medium transition-colors ${
                      activeSlide.bg === bg
                        ? 'bg-[var(--zk-accent)] text-white border-transparent'
                        : 'border-[var(--zk-border)] bg-[var(--zk-paper)] hover:bg-[var(--zk-hover)]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-xs border border-black/20 shrink-0"
                      style={{ backgroundColor: BG_STYLES[bg].bg }}
                    />
                    <span className="truncate">{BG_STYLES[bg].label}</span>
                  </button>
                ))}
              </div>
              <div className="pt-2 border-t border-[var(--zk-border-soft)] space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--zk-ink-muted)]">
                  Board Presets
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => applyBoardPreset('lecture')}
                    className="rounded-lg border border-[var(--zk-border)] bg-[var(--zk-paper)] py-1.5 font-medium hover:bg-[var(--zk-hover)]"
                  >
                    Lecture
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBoardPreset('derivation')}
                    className="rounded-lg border border-[var(--zk-border)] bg-[var(--zk-paper)] py-1.5 font-medium hover:bg-[var(--zk-hover)]"
                  >
                    Derivation
                  </button>
                  <button
                    type="button"
                    onClick={() => applyBoardPreset('concept')}
                    className="rounded-lg border border-[var(--zk-border)] bg-[var(--zk-paper)] py-1.5 font-medium hover:bg-[var(--zk-hover)]"
                  >
                    Concept
                  </button>
                </div>
              </div>
              <div className="pt-2 border-t border-[var(--zk-border-soft)] space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--zk-ink-muted)]">
                  Layers Visibility
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {(['grid', 'slides', 'ink'] as const).map((layer) => (
                    <button
                      key={layer}
                      type="button"
                      onClick={() => setBoardLayers((prev) => ({ ...prev, [layer]: !prev[layer] }))}
                      className={`rounded-lg border py-1.5 font-medium capitalize transition-colors ${
                        boardLayers[layer]
                          ? 'border-[var(--zk-accent)] bg-[var(--zk-accent-soft)] text-[var(--zk-accent)]'
                          : 'border-[var(--zk-border)] opacity-55 hover:opacity-100'
                      }`}
                    >
                      {layer === 'grid' ? 'Grid' : layer === 'slides' ? 'Slides' : 'Ink'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--zk-border-soft)] text-xs">
                <div className="flex items-center rounded-lg border border-[var(--zk-border)] bg-[var(--zk-paper)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100))}
                    aria-label="Zoom out"
                    className="flex h-8 w-8 items-center justify-center hover:bg-[var(--zk-hover)]"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="h-8 px-2 font-mono tabular-nums border-x border-[var(--zk-border)] hover:bg-[var(--zk-hover)]"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.15) * 100) / 100))}
                    aria-label="Zoom in"
                    className="flex h-8 w-8 items-center justify-center hover:bg-[var(--zk-hover)]"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>
                {confirmClear ? (
                  <div className="flex items-center gap-1.5 rounded-lg border border-rose-400 bg-rose-500/10 px-2.5 py-1.5">
                    <button
                      type="button"
                      onClick={() => { handleClearSlide(); setActiveWidget('none'); }}
                      className="font-semibold text-rose-600 dark:text-rose-400"
                    >
                      Confirm Clear
                    </button>
                    <button type="button" onClick={() => setConfirmClear(false)} className="text-[var(--zk-ink-muted)]">
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--zk-border)] bg-[var(--zk-paper)] px-2.5 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear Slide</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Calm, Slider-Free Single-Row Grouped Dock */}
      <footer className="shrink-0 flex items-center justify-between gap-2 border-t border-[var(--zk-border)] bg-[var(--zk-chrome)] px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {/* Primary Drawing Essentials */}
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'select', icon: MousePointer2, label: 'Select' },
              { id: 'pen', icon: PenTool, label: 'Pen' },
              { id: 'highlighter', icon: Highlighter, label: 'Highlight' },
              { id: 'eraser', icon: Eraser, label: 'Eraser' },
              { id: 'text', icon: Type, label: 'Text' },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTool(id);
                setActiveWidget('none');
              }}
              title={label}
              aria-label={label}
              className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors shrink-0 ${
                tool === id
                  ? 'bg-[var(--zk-accent)] text-white shadow-xs'
                  : 'border border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'shapes' ? 'none' : 'shapes'))}
            title="Shapes"
            aria-label="Shapes"
            className={`flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium shrink-0 transition-colors ${
              activeWidget === 'shapes' || ['rect', 'circle', 'triangle', 'line', 'arrow'].includes(tool)
                ? 'border-transparent bg-[var(--zk-accent)] text-white'
                : 'border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
            }`}
          >
            <Shapes className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Shapes</span>
          </button>
        </div>

        {/* Center: Ink Swatch Pill + Undo/Redo */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'ink' ? 'none' : 'ink'))}
            title="Ink color & stroke width"
            aria-label="Ink color and thickness"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors shrink-0 ${
              activeWidget === 'ink'
                ? 'border-transparent bg-[var(--zk-accent)] text-white'
                : 'border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
            }`}
          >
            <span
              className="h-4 w-4 rounded-full border border-black/25 shrink-0"
              style={{ backgroundColor: color }}
            />
            <span className="hidden sm:inline font-mono tabular-nums">{Math.round(width)}px</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)] shrink-0"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)] shrink-0"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right: Clean Grouped Popover Menus (Tools · Class · Paper) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'tools' ? 'none' : 'tools'))}
            title="Smart Ink, Straightedge Ruler, Calculator, Sticky Note & Stamps"
            aria-label="Board tools menu"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors shrink-0 ${
              activeWidget === 'tools' || activeWidget === 'stamps' || showRuler || showCalc || tool === 'sticky'
                ? 'border-transparent bg-[var(--zk-accent)] text-white'
                : 'border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tools</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'class' ? 'none' : 'class'))}
            title="Timer, Student Picker, Quick Poll, Laser, Spotlight & Screen Shade"
            aria-label="Classroom controls menu"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors shrink-0 ${
              activeWidget === 'class' || ['timer', 'picker', 'poll'].includes(activeWidget) || tool === 'laser' || tool === 'spotlight' || curtainHeight > 0
                ? 'border-transparent bg-[var(--zk-accent)] text-white'
                : 'border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Class</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'paper' ? 'none' : 'paper'))}
            title="Paper style, Zoom & Clear Slide"
            aria-label="Paper and zoom menu"
            className={`flex sm:hidden h-9 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors shrink-0 ${
              activeWidget === 'paper'
                ? 'border-transparent bg-[var(--zk-accent)] text-white'
                : 'border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
            }`}
          >
            <span className="h-3 w-3 rounded-xs border border-black/25" style={{ backgroundColor: bgStyle.bg }} />
          </button>

          {/* Compact Mobile Slide Arrows */}
          <div className="flex items-center gap-1 sm:hidden shrink-0">
            <button
              type="button"
              disabled={safeActiveIdx === 0}
              onClick={() => selectSlide(Math.max(0, safeActiveIdx - 1))}
              aria-label="Previous slide"
              className="h-9 w-8 flex items-center justify-center rounded-lg border border-[var(--zk-border)] bg-[var(--zk-card)] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => (safeActiveIdx < slides.length - 1 ? selectSlide(safeActiveIdx + 1) : addSlide())}
              aria-label={safeActiveIdx < slides.length - 1 ? 'Next slide' : 'Add slide'}
              className="h-9 w-8 flex items-center justify-center rounded-lg border border-[var(--zk-border)] bg-[var(--zk-card)]"
            >
              {safeActiveIdx < slides.length - 1 ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </footer>
      {showCalc && (
        <FloatingCalculator
          title="Board Calculator"
          onClose={() => setShowCalc(false)}
          onInsertResult={(text) => {
            pushUndo();
            const newItem: BoardNoteItem = {
              id: makeId('n'),
              kind: 'sticky',
              x: 40 + (activeSlide.notes.length % 4) * 28,
              y: 44 + (activeSlide.notes.length % 4) * 28,
              w: Math.max(190, Math.min(300, text.length * 8 + 36)),
              text,
              color: '#1F2937',
              bg: '#FEF3C7',
            };
            setSlides((prev) =>
              prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, notes: [...sl.notes, newItem] } : sl))
            );
            notify('Inserted calculation on slide.');
          }}
        />
      )}
    </div>
  );
};

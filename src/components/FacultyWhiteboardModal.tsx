import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Diamond,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  Grid3X3,
  Hand,
  Highlighter,
  ImageOff,
  ImagePlus,
  Layers,
  Magnet,
  Map as MapIcon,
  Maximize2,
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
  RotateCw,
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
} from 'lucide-react';
import { openPdfFile } from '../services/documentParser';
import { analyzeSmartInkStroke, detectQuickShape, detectScribbleErase } from '../services/canvasUtils';
import { FloatingCalculator } from './FloatingCalculator';

type BoardBg =
  | 'beige'
  | 'whiteboard'
  | 'dot'
  | 'grid'
  | 'lined'
  | 'cornell'
  | 'isometric'
  | 'blueprint'
  | 'chalkboard';

type BoardTool =
  | 'select'
  | 'pan'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'rect'
  | 'circle'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'triangle'
  | 'tape'
  | 'text'
  | 'sticky'
  | 'laser'
  | 'spotlight';

type LineStyle = 'solid' | 'dashed' | 'dotted';
type EraserMode = 'partial' | 'stroke' | 'highlighter';

interface BoardViewport {
  x: number;
  y: number;
  zoom: number;
}

interface BoardStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  width: number;
  opacity?: number;
  lineStyle?: LineStyle;
  points: Array<{ x: number; y: number }>;
}

interface BoardShape {
  id: string;
  kind: 'rect' | 'circle' | 'diamond' | 'line' | 'arrow' | 'triangle' | 'stamp' | 'tape';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  strokeWidth: number;
  fillColor?: string;
  dashed?: boolean;
  lineStyle?: LineStyle;
  rotation?: number;
  stampId?: string;
  revealed?: boolean;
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
  rotation?: number;
}

interface BoardSlide {
  id: string;
  title: string;
  bg: BoardBg;
  bgImage?: string;
  viewport: BoardViewport;
  strokes: BoardStroke[];
  shapes: BoardShape[];
  notes: BoardNoteItem[];
}

interface FacultyWhiteboardModalProps {
  pageTitle?: string;
  onExportSlideToCanvas?: (title: string, dataUrl: string) => void;
  onClose: () => void;
}

const DEFAULT_VP: BoardViewport = { x: 0, y: 0, zoom: 1 };

const BG_STYLES: Record<BoardBg, { label: string; bg: string; inkDefault: string; isDark?: boolean }> = {
  beige: { label: 'Paper', bg: '#FBF7F0', inkDefault: '#1F2937' },
  whiteboard: { label: 'White', bg: '#FFFFFF', inkDefault: '#0F172A' },
  dot: { label: 'Dot', bg: '#FAF8F5', inkDefault: '#1E293B' },
  grid: { label: 'Grid', bg: '#FBF7F0', inkDefault: '#1E293B' },
  lined: { label: 'Lined', bg: '#FDF9F2', inkDefault: '#1E293B' },
  cornell: { label: 'Cornell', bg: '#FDF9F2', inkDefault: '#1E293B' },
  isometric: { label: 'Iso', bg: '#FAF7F1', inkDefault: '#1E293B' },
  blueprint: { label: 'Blue', bg: '#103558', inkDefault: '#F8FAFC', isDark: true },
  chalkboard: { label: 'Chalk', bg: '#16302B', inkDefault: '#F8FAFC', isDark: true },
};

const PEN_COLORS = ['#1F2937', '#1F5673', '#DC2626', '#059669', '#D97706', '#7C3AED', '#F8FAFC', '#FDE047', '#38BDF8'];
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

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(Math.max(min, max), val));
}

function isDarkBg(bg: BoardBg): boolean {
  return Boolean(BG_STYLES[bg].isDark);
}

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

function splitStrokeByEraser(st: BoardStroke, px: number, py: number, radius: number): BoardStroke[] {
  const segs: Array<Array<{ x: number; y: number }>> = [];
  let cur: Array<{ x: number; y: number }> = [];
  for (const pt of st.points) {
    if (Math.hypot(pt.x - px, pt.y - py) <= radius) {
      if (cur.length >= 2) segs.push(cur);
      cur = [];
    } else {
      cur.push(pt);
    }
  }
  if (cur.length >= 2) segs.push(cur);
  if (segs.length === 0) return [];
  if (segs.length === 1 && segs[0].length === st.points.length) return [st];
  return segs.map((points, i) => ({
    ...st,
    id: i === 0 ? st.id : makeId('st'),
    points,
  }));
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

function getSlideContentBounds(slide: BoardSlide): { x: number; y: number; w: number; h: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const st of slide.strokes) {
    for (const pt of st.points) {
      const r = st.tool === 'highlighter' ? st.width * 2.5 : st.width;
      minX = Math.min(minX, pt.x - r);
      minY = Math.min(minY, pt.y - r);
      maxX = Math.max(maxX, pt.x + r);
      maxY = Math.max(maxY, pt.y + r);
    }
  }
  for (const sh of slide.shapes) {
    minX = Math.min(minX, sh.x, sh.x + sh.w);
    minY = Math.min(minY, sh.y, sh.y + sh.h);
    maxX = Math.max(maxX, sh.x, sh.x + sh.w);
    maxY = Math.max(maxY, sh.y, sh.y + sh.h);
  }
  for (const n of slide.notes) {
    const estH = Math.max(n.kind === 'sticky' ? 84 : 36, Math.ceil((n.text.length + 12) / 24) * 20);
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + estH);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, w: Math.max(10, maxX - minX), h: Math.max(10, maxY - minY) };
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
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  if (s.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate((s.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = Math.max(2, s.strokeWidth);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const { x, y, w, h } = s;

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
      viewport: { ...DEFAULT_VP },
      strokes: [],
      shapes: [],
      notes: [],
    },
  ]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showThumbnails, setShowThumbnails] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [tool, setTool] = useState<BoardTool>('pen');
  const [color, setColor] = useState('#1F2937');
  const [width, setWidth] = useState(3.5);
  const [opacity, setOpacity] = useState(1);
  const [lineStyle, setLineStyle] = useState<LineStyle>('solid');
  const [penSmoothing, setPenSmoothing] = useState<0 | 1 | 2>(1);
  const [eraserMode, setEraserMode] = useState<EraserMode>('partial');
  const [eraserSize, setEraserSize] = useState(22);
  const [eraserCursor, setEraserCursor] = useState<{ x: number; y: number } | null>(null);
  const [smartInk, setSmartInk] = useState(true);
  const [gridSnap, setGridSnap] = useState(false);
  const [shapeFill, setShapeFill] = useState(false);
  const [showMinimap, setShowMinimap] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [boardLayers, setBoardLayers] = useState({ grid: true, slides: true, ink: true });
  const [boardDims, setBoardDims] = useState({ w: 1200, h: 720 });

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

  // Timer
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

  // Editing & dragging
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
  const panRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const touchPtsRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; cx: number; cy: number; vp: BoardViewport } | null>(null);
  const eraserPushedUndoRef = useRef(false);
  const isErasingRef = useRef(false);

  // Refs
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
  const viewport = activeSlide.viewport || DEFAULT_VP;
  const bgStyle = BG_STYLES[activeSlide.bg];
  const isBlueprint = activeSlide.bg === 'blueprint';
  const darkSurface = isDarkBg(activeSlide.bg);

  // Blueprint / dark-board high-contrast chrome & crisp WHITE icon styling
  const barSurfaceCls = isBlueprint
    ? 'bg-[#0B253E]/92 border-white/25 text-white'
    : activeSlide.bg === 'chalkboard'
    ? 'bg-[#102420]/92 border-white/25 text-white'
    : 'bg-[var(--zk-chrome)] border-[var(--zk-border)] text-[var(--zk-ink)]';

  const dockCardCls = isBlueprint
    ? 'bg-[#0B253E]/92 border-white/25 text-white'
    : activeSlide.bg === 'chalkboard'
    ? 'bg-[#102420]/92 border-white/25 text-white'
    : 'bg-[var(--zk-card)] border-[var(--zk-border)] text-[var(--zk-ink)]';

  const dockBtnCls = isBlueprint
    ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
    : activeSlide.bg === 'chalkboard'
    ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
    : 'border-[var(--zk-border)] bg-[var(--zk-card)] text-[var(--zk-ink)] hover:bg-[var(--zk-hover)]';

  const dockBtnActiveCls = isBlueprint
    ? 'bg-sky-500 text-white border-transparent shadow-xs'
    : activeSlide.bg === 'chalkboard'
    ? 'bg-emerald-500 text-white border-transparent shadow-xs'
    : 'bg-[var(--zk-accent)] text-white border-transparent shadow-xs';

  const dockMutedTextCls = darkSurface ? 'text-white/75' : 'text-[var(--zk-ink-muted)]';
  const dockDividerCls = darkSurface ? 'bg-white/20' : 'bg-[var(--zk-border)]';

  const tapeCount = useMemo(
    () => activeSlide.shapes.filter((s) => s.kind === 'tape').length,
    [activeSlide.shapes]
  );
  const hasHiddenTape = useMemo(
    () => activeSlide.shapes.some((s) => s.kind === 'tape' && !s.revealed),
    [activeSlide.shapes]
  );
  const selectedShape = useMemo(
    () => activeSlide.shapes.find((s) => s.id === selectedShapeId) || null,
    [activeSlide.shapes, selectedShapeId]
  );
  const selectedNote = useMemo(
    () => activeSlide.notes.find((n) => n.id === selectedNoteId) || null,
    [activeSlide.notes, selectedNoteId]
  );

  const minimapBounds = useMemo(() => {
    const b = getSlideContentBounds(activeSlide);
    if (!b) return { x: -200, y: -150, w: Math.max(1200, boardDims.w + 400), h: Math.max(800, boardDims.h + 300) };
    return {
      x: Math.min(b.x - 180, -viewport.x / viewport.zoom - 120),
      y: Math.min(b.y - 180, -viewport.y / viewport.zoom - 120),
      w: Math.max(b.w + 360, boardDims.w / viewport.zoom + 240),
      h: Math.max(b.h + 360, boardDims.h / viewport.zoom + 240),
    };
  }, [activeSlide, boardDims.h, boardDims.w, viewport.x, viewport.y, viewport.zoom]);

  const setViewport = useCallback(
    (updater: BoardViewport | ((vp: BoardViewport) => BoardViewport)) => {
      setSlides((prev) =>
        prev.map((sl, i) => {
          if (i !== safeActiveIdx) return sl;
          const next = typeof updater === 'function' ? updater(sl.viewport || DEFAULT_VP) : updater;
          return {
            ...sl,
            viewport: {
              x: next.x,
              y: next.y,
              zoom: clamp(next.zoom, 0.2, 4),
            },
          };
        })
      );
    },
    [safeActiveIdx]
  );

  const fitToContent = useCallback(() => {
    const b = getSlideContentBounds(activeSlide);
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || !b) {
      setViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const pad = 64;
    const z = clamp(
      Math.min((rect.width - pad * 2) / b.w, (rect.height - pad * 2) / b.h),
      0.2,
      2.5
    );
    setViewport({
      zoom: z,
      x: rect.width / 2 - (b.x + b.w / 2) * z,
      y: rect.height / 2 - (b.y + b.h / 2) * z,
    });
  }, [activeSlide, setViewport]);

  const zoomBy = useCallback(
    (factor: number) => {
      const rect = boardRef.current?.getBoundingClientRect();
      const cx = rect ? rect.width / 2 : 400;
      const cy = rect ? rect.height / 2 : 300;
      setViewport((vp) => {
        const nextZoom = clamp(vp.zoom * factor, 0.2, 4);
        const wx = (cx - vp.x) / vp.zoom;
        const wy = (cy - vp.y) / vp.zoom;
        return {
          zoom: nextZoom,
          x: cx - wx * nextZoom,
          y: cy - wy * nextZoom,
        };
      });
    },
    [setViewport]
  );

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

  const selectSlide = useCallback((idx: number) => {
    setActiveIdx(idx);
    setEditingNoteId(null);
    setSelectedNoteId(null);
    setSelectedShapeId(null);
    setConfirmClear(false);
    drawingStroke.current = null;
    drawingShape.current = null;
    dragItemRef.current = null;
    panRef.current = null;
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
    if (undoStack.current.length > 40) undoStack.current.shift();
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
    setSelectedShapeId(null);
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
    setSelectedShapeId(null);
  }, [activeSlide, notify, safeActiveIdx]);

  const deleteSelectedItem = useCallback(() => {
    if (!selectedShapeId && !selectedNoteId) return;
    pushUndo();
    setSlides((prev) =>
      prev.map((sl, i) => {
        if (i !== safeActiveIdx) return sl;
        return {
          ...sl,
          shapes: selectedShapeId ? sl.shapes.filter((s) => s.id !== selectedShapeId) : sl.shapes,
          notes: selectedNoteId ? sl.notes.filter((n) => n.id !== selectedNoteId) : sl.notes,
        };
      })
    );
    setSelectedShapeId(null);
    setSelectedNoteId(null);
    setEditingNoteId(null);
  }, [pushUndo, safeActiveIdx, selectedNoteId, selectedShapeId]);

  const duplicateSelectedItem = useCallback(() => {
    if (selectedShape) {
      pushUndo();
      const copy: BoardShape = {
        ...selectedShape,
        id: makeId('sh'),
        x: selectedShape.x + 28,
        y: selectedShape.y + 28,
      };
      setSlides((prev) =>
        prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, shapes: [...sl.shapes, copy] } : sl))
      );
      setSelectedShapeId(copy.id);
      return;
    }
    if (selectedNote) {
      pushUndo();
      const copy: BoardNoteItem = {
        ...selectedNote,
        id: makeId('n'),
        x: selectedNote.x + 28,
        y: selectedNote.y + 28,
      };
      setSlides((prev) =>
        prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, notes: [...sl.notes, copy] } : sl))
      );
      setSelectedNoteId(copy.id);
    }
  }, [pushUndo, safeActiveIdx, selectedNote, selectedShape]);

  const rotateSelectedItem = useCallback(
    (delta = 15) => {
      if (selectedShape) {
        pushUndo();
        setSlides((prev) =>
          prev.map((sl, i) =>
            i === safeActiveIdx
              ? {
                  ...sl,
                  shapes: sl.shapes.map((s) =>
                    s.id === selectedShape.id ? { ...s, rotation: ((s.rotation || 0) + delta + 360) % 360 } : s
                  ),
                }
              : sl
          )
        );
      } else if (selectedNote) {
        pushUndo();
        setSlides((prev) =>
          prev.map((sl, i) =>
            i === safeActiveIdx
              ? {
                  ...sl,
                  notes: sl.notes.map((n) =>
                    n.id === selectedNote.id ? { ...n, rotation: ((n.rotation || 0) + delta + 360) % 360 } : n
                  ),
                }
              : sl
          )
        );
      }
    },
    [pushUndo, safeActiveIdx, selectedNote, selectedShape]
  );

  const reorderSelectedShape = useCallback(
    (dir: 'front' | 'back') => {
      if (!selectedShapeId) return;
      pushUndo();
      setSlides((prev) =>
        prev.map((sl, i) => {
          if (i !== safeActiveIdx) return sl;
          const target = sl.shapes.find((s) => s.id === selectedShapeId);
          if (!target) return sl;
          const rest = sl.shapes.filter((s) => s.id !== selectedShapeId);
          return { ...sl, shapes: dir === 'front' ? [...rest, target] : [target, ...rest] };
        })
      );
    },
    [pushUndo, safeActiveIdx, selectedShapeId]
  );

  // Full Canvas-grade Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable;
      if (e.code === 'Space' && !inInput) {
        setSpacePressed(true);
      }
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
        setSelectedNoteId(null);
        setSelectedShapeId(null);
        return;
      }
      if (inInput) return;

      const lower = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && lower === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && lower === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        setViewport({ x: 0, y: 0, zoom: 1 });
      } else if (e.shiftKey && e.key === '!') {
        e.preventDefault();
        fitToContent();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedShapeId || selectedNoteId)) {
        e.preventDefault();
        deleteSelectedItem();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (lower === 'v') setTool('select');
        else if (lower === 'h') setTool('pan');
        else if (lower === 'p') setTool('pen');
        else if (lower === 'm') setTool('highlighter');
        else if (lower === 'e') setTool('eraser');
        else if (lower === 't') setTool('text');
        else if (lower === 's') setTool('sticky');
        else if (lower === 'r') setTool('rect');
        else if (lower === 'o') setTool('circle');
        else if (lower === 'a') setTool('arrow');
        else if (lower === 'l') setTool('laser');
        else if (lower === 'g') {
          setGridSnap((v) => {
            notify(`Grid snap ${!v ? 'on (20px)' : 'off'}.`);
            return !v;
          });
        } else if (e.key === 'ArrowLeft' && safeActiveIdx > 0) {
          selectSlide(safeActiveIdx - 1);
        } else if (e.key === 'ArrowRight' && safeActiveIdx < slides.length - 1) {
          selectSlide(safeActiveIdx + 1);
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
  }, [
    activeWidget,
    confirmClear,
    deleteSelectedItem,
    editingNoteId,
    fitToContent,
    handleRedo,
    handleUndo,
    notify,
    safeActiveIdx,
    selectSlide,
    selectedNoteId,
    selectedShapeId,
    setViewport,
    slides.length,
  ]);

  // Infinite tiling background style synced to viewport pan & zoom
  const infiniteBgStyle = useMemo<React.CSSProperties>(() => {
    const base: React.CSSProperties = { backgroundColor: bgStyle.bg };
    if (!boardLayers.grid) return base;
    const z = viewport.zoom;
    const size = Math.max(12, 26 * z);
    const major = size * 4;
    const ox = viewport.x % size;
    const oy = viewport.y % size;
    const mox = viewport.x % major;
    const moy = viewport.y % major;

    if (activeSlide.bg === 'beige') {
      return {
        ...base,
        backgroundImage: 'radial-gradient(rgba(160,136,104,0.34) 1.1px, transparent 1.1px)',
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${ox}px ${oy}px`,
      };
    }
    if (activeSlide.bg === 'dot') {
      return {
        ...base,
        backgroundImage: 'radial-gradient(rgba(31,86,115,0.28) 1.25px, transparent 1.25px)',
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${ox}px ${oy}px`,
      };
    }
    if (activeSlide.bg === 'grid' || activeSlide.bg === 'blueprint') {
      const minorColor = isBlueprint ? 'rgba(255,255,255,0.11)' : 'rgba(31,86,115,0.10)';
      const majorColor = isBlueprint ? 'rgba(255,255,255,0.24)' : 'rgba(31,86,115,0.20)';
      return {
        ...base,
        backgroundImage: `linear-gradient(to right, ${majorColor} 1px, transparent 1px), linear-gradient(to bottom, ${majorColor} 1px, transparent 1px), linear-gradient(to right, ${minorColor} 1px, transparent 1px), linear-gradient(to bottom, ${minorColor} 1px, transparent 1px)`,
        backgroundSize: `${major}px ${major}px, ${major}px ${major}px, ${size}px ${size}px, ${size}px ${size}px`,
        backgroundPosition: `${mox}px ${moy}px, ${mox}px ${moy}px, ${ox}px ${oy}px, ${ox}px ${oy}px`,
      };
    }
    if (activeSlide.bg === 'lined' || activeSlide.bg === 'cornell') {
      const lineGap = Math.max(18, 34 * z);
      return {
        ...base,
        backgroundImage: 'linear-gradient(to bottom, rgba(31,86,115,0.16) 1px, transparent 1px)',
        backgroundSize: `100% ${lineGap}px`,
        backgroundPosition: `0 ${viewport.y % lineGap}px`,
      };
    }
    if (activeSlide.bg === 'isometric') {
      const iso = Math.max(18, 32 * z);
      const col = 'rgba(31,86,115,0.12)';
      return {
        ...base,
        backgroundImage: `linear-gradient(30deg, ${col} 1px, transparent 1px), linear-gradient(150deg, ${col} 1px, transparent 1px), linear-gradient(90deg, ${col} 1px, transparent 1px)`,
        backgroundSize: `${iso}px ${Math.round(iso * 1.732)}px`,
        backgroundPosition: `${ox}px ${oy}px`,
      };
    }
    return base;
  }, [activeSlide.bg, bgStyle.bg, boardLayers.grid, isBlueprint, viewport.x, viewport.y, viewport.zoom]);

  const drawSlideContents = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      slide: BoardSlide,
      bgBoxW: number,
      bgBoxH: number,
      previewShape?: BoardShape | null,
      previewStroke?: BoardStroke | null,
      highlightShapeId?: string | null,
      onBgLoaded?: () => void
    ) => {
      if (boardLayers.slides && slide.bgImage) {
        const cached = bgImgCache.current.get(slide.bgImage);
        if (cached && cached.complete && cached.naturalWidth > 0) {
          const scale = Math.min(bgBoxW / cached.naturalWidth, bgBoxH / cached.naturalHeight);
          const dw = cached.naturalWidth * scale;
          const dh = cached.naturalHeight * scale;
          ctx.drawImage(cached, (bgBoxW - dw) / 2, (bgBoxH - dh) / 2, dw, dh);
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
        } else if (sh.kind === 'tape') {
          ctx.save();
          const rx = Math.min(sh.x, sh.x + sh.w);
          const ry = Math.min(sh.y, sh.y + sh.h);
          const rw = Math.abs(sh.w);
          const rh = Math.abs(sh.h);
          if (sh.revealed) {
            ctx.strokeStyle = 'rgba(217,119,6,0.55)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([5, 4]);
            ctx.strokeRect(rx, ry, rw, rh);
          } else {
            ctx.fillStyle = 'rgba(245,158,11,0.92)';
            ctx.strokeStyle = '#B45309';
            ctx.lineWidth = 1.5;
            ctx.fillRect(rx, ry, rw, rh);
            ctx.strokeRect(rx, ry, rw, rh);
            if (rw >= 48 && rh >= 22) {
              ctx.fillStyle = '#451A03';
              ctx.font = 'bold 11px "DM Sans", sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('Tap to reveal', rx + rw / 2, ry + rh / 2);
            }
          }
          ctx.restore();
        } else {
          ctx.save();
          const cx = sh.x + sh.w / 2;
          const cy = sh.y + sh.h / 2;
          if (sh.rotation) {
            ctx.translate(cx, cy);
            ctx.rotate((sh.rotation * Math.PI) / 180);
            ctx.translate(-cx, -cy);
          }
          ctx.strokeStyle = sh.color;
          ctx.lineWidth = sh.strokeWidth;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          const effectiveStyle: LineStyle = sh.lineStyle || (sh.dashed ? 'dashed' : 'solid');
          if (effectiveStyle === 'dashed') {
            ctx.setLineDash([Math.max(6, sh.strokeWidth * 2.5), Math.max(4, sh.strokeWidth * 1.8)]);
          } else if (effectiveStyle === 'dotted') {
            ctx.setLineDash([1, Math.max(5, sh.strokeWidth * 2.2)]);
          }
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
          } else if (sh.kind === 'diamond') {
            const x = sh.x;
            const y = sh.y;
            const w = sh.w;
            const h = sh.h;
            ctx.beginPath();
            ctx.moveTo(x + w / 2, y);
            ctx.lineTo(x + w, y + h / 2);
            ctx.lineTo(x + w / 2, y + h);
            ctx.lineTo(x, y + h / 2);
            ctx.closePath();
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
        }

        // Selection highlight outline in world space
        if (highlightShapeId && sh.id === highlightShapeId) {
          ctx.save();
          const minX = Math.min(sh.x, sh.x + sh.w) - 6;
          const minY = Math.min(sh.y, sh.y + sh.h) - 6;
          const bw = Math.abs(sh.w) + 12;
          const bh = Math.abs(sh.h) + 12;
          ctx.strokeStyle = isDarkBg(slide.bg) ? '#7DD3FC' : '#1F5673';
          ctx.lineWidth = 1.6 / Math.max(0.4, (slide.viewport?.zoom || 1));
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(minX, minY, bw, bh);
          ctx.restore();
        }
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
        const baseOp = st.opacity ?? 1;
        ctx.globalAlpha = st.tool === 'highlighter' ? Math.min(0.65, baseOp * 0.36) : baseOp;
        const lw = st.tool === 'highlighter' ? st.width * 4.5 : st.width;
        ctx.lineWidth = lw;
        if (st.lineStyle === 'dashed') ctx.setLineDash([Math.max(8, lw * 3), Math.max(5, lw * 2)]);
        else if (st.lineStyle === 'dotted') ctx.setLineDash([1, Math.max(6, lw * 2.4)]);

        if (st.points.length === 1) {
          ctx.beginPath();
          ctx.arc(st.points[0].x, st.points[0].y, lw / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(st.points[0].x, st.points[0].y);
          for (let i = 1; i < st.points.length; i++) {
            const p0 = st.points[i - 1];
            const p1 = st.points[i];
            if (i < st.points.length - 1) {
              const mx = (p0.x + p1.x) / 2;
              const my = (p0.y + p1.y) / 2;
              ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
            } else {
              ctx.lineTo(p1.x, p1.y);
            }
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
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.setTransform(
        dpr * viewport.zoom,
        0,
        0,
        dpr * viewport.zoom,
        dpr * viewport.x,
        dpr * viewport.y
      );
      drawSlideContents(
        ctx,
        activeSlide,
        rect.width,
        rect.height,
        previewShape,
        previewStroke,
        selectedShapeId,
        () => redrawRef.current()
      );
    },
    [activeSlide, drawSlideContents, selectedShapeId, viewport.x, viewport.y, viewport.zoom]
  );

  useEffect(() => {
    redrawRef.current = redraw;
  }, [redraw]);

  useEffect(() => {
    redraw();
    const host = boardRef.current;
    if (!host) return;
    const syncDims = () => {
      const r = host.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setBoardDims({ w: r.width, h: r.height });
      redrawRef.current();
    };
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncDims);
      ro.observe(host);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncDims);
    return () => window.removeEventListener('resize', syncDims);
  }, [redraw]);

  const clientToWorld = (clientX: number, clientY: number) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - viewport.x) / viewport.zoom,
      y: (clientY - rect.top - viewport.y) / viewport.zoom,
    };
  };

  const getPt = (e: React.PointerEvent) => clientToWorld(e.clientX, e.clientY);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (e.ctrlKey || e.metaKey) {
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setViewport((vp) => {
        const nextZoom = clamp(vp.zoom * factor, 0.2, 4);
        const wx = (mx - vp.x) / vp.zoom;
        const wy = (my - vp.y) / vp.zoom;
        return { zoom: nextZoom, x: mx - wx * nextZoom, y: my - wy * nextZoom };
      });
    } else {
      setViewport((vp) => ({ ...vp, x: vp.x - e.deltaX, y: vp.y - e.deltaY }));
    }
  };

  const eraseAt = (pt: { x: number; y: number }) => {
    const r = eraserSize / Math.max(0.5, viewport.zoom);
    setSlides((prev) =>
      prev.map((sl, i) => {
        if (i !== safeActiveIdx) return sl;
        let nextStrokes: BoardStroke[];
        if (eraserMode === 'partial') {
          nextStrokes = sl.strokes.flatMap((st) => splitStrokeByEraser(st, pt.x, pt.y, r));
        } else if (eraserMode === 'highlighter') {
          nextStrokes = sl.strokes.filter(
            (st) => st.tool !== 'highlighter' || !strokeHitTest(st, pt.x, pt.y, r)
          );
        } else {
          nextStrokes = sl.strokes.filter((st) => !strokeHitTest(st, pt.x, pt.y, r));
        }
        const nextShapes =
          eraserMode === 'highlighter'
            ? sl.shapes
            : sl.shapes.filter((sh) => !shapeHitTest(sh, pt.x, pt.y, 10));
        if (nextStrokes.length === sl.strokes.length && nextShapes.length === sl.shapes.length) {
          return sl;
        }
        return { ...sl, strokes: nextStrokes, shapes: nextShapes };
      })
    );
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-board-overlay]')) return;

    // Track multi-touch pointers for smooth two-finger pinch-zoom & pan
    if (e.pointerType === 'touch') {
      touchPtsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPtsRef.current.size === 2) {
        const pts = Array.from(touchPtsRef.current.values());
        drawingStroke.current = null;
        drawingShape.current = null;
        pinchStartRef.current = {
          dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
          cx: (pts[0].x + pts[1].x) / 2,
          cy: (pts[0].y + pts[1].y) / 2,
          vp: { ...viewport },
        };
        return;
      }
    }

    // Pan mode: Hand tool, Spacebar, or middle mouse button
    if (tool === 'pan' || spacePressed || (e.pointerType === 'mouse' && e.button === 1)) {
      panRef.current = { sx: e.clientX, sy: e.clientY, ox: viewport.x, oy: viewport.y };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      return;
    }

    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const p = getPt(e);
    setSelectedNoteId(null);
    setSelectedShapeId(null);

    if (tool === 'laser' || tool === 'spotlight') {
      const rect = boardRef.current?.getBoundingClientRect();
      if (rect) setPointerPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      if (tool === 'laser' && rect) {
        setLaserTrail([{ x: e.clientX - rect.left, y: e.clientY - rect.top, t: Date.now() }]);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      return;
    }

    if (tool === 'select') {
      for (let i = activeSlide.shapes.length - 1; i >= 0; i--) {
        const s = activeSlide.shapes[i];
        if (shapeHitTest(s, p.x, p.y, 12)) {
          // Click a study tape to peel / reveal it!
          if (s.kind === 'tape') {
            pushUndo();
            setSlides((prev) =>
              prev.map((sl, idx) =>
                idx === safeActiveIdx
                  ? {
                      ...sl,
                      shapes: sl.shapes.map((sh) =>
                        sh.id === s.id ? { ...sh, revealed: !sh.revealed } : sh
                      ),
                    }
                  : sl
              )
            );
            setSelectedShapeId(s.id);
            return;
          }
          setSelectedShapeId(s.id);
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
      const id = makeId('n');
      const newItem: BoardNoteItem = {
        id,
        kind: tool,
        x: Math.round(p.x - 16),
        y: Math.round(p.y - 16),
        w: tool === 'sticky' ? 200 : 220,
        text: tool === 'sticky' ? 'Key idea…' : 'Type text…',
        color: tool === 'sticky' ? '#1F2937' : darkSurface ? '#F8FAFC' : '#1F2937',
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
      const r = eraserSize / Math.max(0.5, viewport.zoom);
      const hasHit =
        activeSlide.strokes.some((st) =>
          eraserMode === 'highlighter' ? st.tool === 'highlighter' && strokeHitTest(st, p.x, p.y, r) : strokeHitTest(st, p.x, p.y, r)
        ) || (eraserMode !== 'highlighter' && activeSlide.shapes.some((sh) => shapeHitTest(sh, p.x, p.y, 10)));
      if (hasHit) {
        pushUndo();
        eraserPushedUndoRef.current = true;
        eraseAt(p);
      }
      return;
    }

    if (
      tool === 'rect' ||
      tool === 'circle' ||
      tool === 'diamond' ||
      tool === 'line' ||
      tool === 'arrow' ||
      tool === 'triangle' ||
      tool === 'tape'
    ) {
      const isLinear = tool === 'line' || tool === 'arrow';
      drawingShape.current = {
        id: makeId(tool === 'tape' ? 'tp' : 'sh'),
        kind: tool,
        x: gridSnap ? Math.round(p.x / 20) * 20 : p.x,
        y: gridSnap ? Math.round(p.y / 20) * 20 : p.y,
        w: 0,
        h: 0,
        color: tool === 'tape' ? '#D97706' : color,
        strokeWidth: width,
        fillColor: shapeFill && !isLinear && tool !== 'tape' ? color : undefined,
        dashed: lineStyle === 'dashed' || undefined,
        lineStyle: tool === 'tape' ? 'solid' : lineStyle,
        revealed: tool === 'tape' ? false : undefined,
      };
      return;
    }

    const startStroke: BoardStroke = {
      id: makeId('st'),
      tool: tool === 'highlighter' ? 'highlighter' : 'pen',
      color,
      width,
      opacity,
      lineStyle: tool === 'pen' ? lineStyle : 'solid',
      points: [p],
    };
    drawingStroke.current = startStroke;
    redraw(null, startStroke);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (tool === 'eraser' && rect) {
      setEraserCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }

    // Pinch-zoom & pan on two-finger touch
    if (e.pointerType === 'touch' && touchPtsRef.current.has(e.pointerId)) {
      touchPtsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPtsRef.current.size === 2 && pinchStartRef.current && rect) {
        const pts = Array.from(touchPtsRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const cx = (pts[0].x + pts[1].x) / 2;
        const cy = (pts[0].y + pts[1].y) / 2;
        const start = pinchStartRef.current;
        const nextZoom = clamp(start.vp.zoom * (dist / Math.max(10, start.dist)), 0.2, 4);
        const anchorX = start.cx - rect.left;
        const anchorY = start.cy - rect.top;
        const wx = (anchorX - start.vp.x) / start.vp.zoom;
        const wy = (anchorY - start.vp.y) / start.vp.zoom;
        setViewport({
          zoom: nextZoom,
          x: cx - rect.left - wx * nextZoom,
          y: cy - rect.top - wy * nextZoom,
        });
        return;
      }
    }

    if (panRef.current) {
      const dx = e.clientX - panRef.current.sx;
      const dy = e.clientY - panRef.current.sy;
      setViewport((vp) => ({ ...vp, x: panRef.current!.ox + dx, y: panRef.current!.oy + dy }));
      return;
    }

    if (tool === 'laser' || tool === 'spotlight') {
      if (rect) {
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        setPointerPos({ x: sx, y: sy });
        if (tool === 'laser' && (e.buttons === 1 || e.pointerType !== 'mouse')) {
          setLaserTrail((prev) => [...prev.slice(-28), { x: sx, y: sy, t: Date.now() }]);
        }
      }
      return;
    }

    const p = getPt(e);

    if (dragItemRef.current) {
      const d = dragItemRef.current;
      const dx = d.kind === 'shape' ? p.x - d.sx : (e.clientX - d.sx) / viewport.zoom;
      const dy = d.kind === 'shape' ? p.y - d.sy : (e.clientY - d.sy) / viewport.zoom;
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
          return { ...sl, notes: sl.notes.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)) };
        })
      );
      return;
    }

    if (tool === 'eraser' && isErasingRef.current) {
      const r = eraserSize / Math.max(0.5, viewport.zoom);
      const hasHit =
        activeSlide.strokes.some((st) =>
          eraserMode === 'highlighter' ? st.tool === 'highlighter' && strokeHitTest(st, p.x, p.y, r) : strokeHitTest(st, p.x, p.y, r)
        ) || (eraserMode !== 'highlighter' && activeSlide.shapes.some((sh) => shapeHitTest(sh, p.x, p.y, 10)));
      if (hasHit && !eraserPushedUndoRef.current) {
        pushUndo();
        eraserPushedUndoRef.current = true;
      }
      if (hasHit) eraseAt(p);
      return;
    }

    if (drawingShape.current) {
      const tx = gridSnap ? Math.round(p.x / 20) * 20 : p.x;
      const ty = gridSnap ? Math.round(p.y / 20) * 20 : p.y;
      drawingShape.current = {
        ...drawingShape.current,
        w: tx - drawingShape.current.x,
        h: ty - drawingShape.current.y,
      };
      redraw(drawingShape.current, null);
      return;
    }

    if (drawingStroke.current) {
      const pts = drawingStroke.current.points;
      const last = pts[pts.length - 1];
      const minStep = 1.5 / Math.max(0.5, viewport.zoom);
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= minStep) {
        const factor = tool === 'pen' ? (penSmoothing === 2 ? 0.35 : penSmoothing === 1 ? 0.62 : 1) : 0.72;
        const smoothed =
          last && factor < 1
            ? { x: last.x + (p.x - last.x) * factor, y: last.y + (p.y - last.y) * factor }
            : p;
        pts.push(smoothed);
        redraw(null, drawingStroke.current);
      }
    }
  };

  const handlePointerUp = (e?: React.PointerEvent) => {
    if (e?.pointerType === 'touch') {
      touchPtsRef.current.delete(e.pointerId);
      if (touchPtsRef.current.size < 2) pinchStartRef.current = null;
    }
    panRef.current = null;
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
        if (sh.kind !== 'tape') setSelectedShapeId(sh.id);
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

          const analysis = analyzeSmartInkStroke(st.points);
          const qs = detectQuickShape(st.points);
          if (qs) {
            pushUndo();
            const mappedKind: BoardShape['kind'] =
              qs.kind === 'ellipse' ? 'circle' : qs.kind === 'diamond' ? 'diamond' : qs.kind;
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
              dashed: lineStyle === 'dashed' || undefined,
              lineStyle,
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
    setSelectedShapeId(null);
    notify('Slide cleared (Undo available).');
  };

  const addStamp = (stampId: string) => {
    pushUndo();
    const rect = boardRef.current?.getBoundingClientRect();
    const w = 150;
    const h = 120;
    const cx = rect ? (rect.width / 2 - viewport.x) / viewport.zoom - w / 2 : 160;
    const cy = rect ? (rect.height / 2 - viewport.y) / viewport.zoom - h / 2 : 120;
    const sh: BoardShape = {
      id: makeId('stp'),
      kind: 'stamp',
      stampId,
      x: Math.round(cx + (Math.random() - 0.5) * 32),
      y: Math.round(cy + (Math.random() - 0.5) * 24),
      w,
      h,
      color: darkSurface ? '#F8FAFC' : color,
      strokeWidth: 2.5,
    };
    setSlides((prev) =>
      prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, shapes: [...sl.shapes, sh] } : sl))
    );
    setSelectedShapeId(sh.id);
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

  const addSlide = () => {
    const next: BoardSlide = {
      id: makeId('s'),
      title: `Slide ${slides.length + 1}`,
      bg: activeSlide.bg,
      viewport: { ...DEFAULT_VP },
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
    setSelectedShapeId(null);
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
    const nextDark = isDarkBg(bg);
    if (nextDark && (color === '#1F2937' || color === '#111827')) setColor('#F8FAFC');
    if (!nextDark && color === '#F8FAFC') setColor('#1F2937');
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
                viewport: { ...DEFAULT_VP },
                notes: [
                  ...sl.notes,
                  { id: makeId('n'), kind: 'text', x: 24, y: 24, w: 150, text: 'Cues & Key Terms', color: '#7C2D12' },
                  { id: makeId('n'), kind: 'text', x: 210, y: 24, w: 320, text: 'Lecture Notes & Examples', color: inkColor },
                ],
              }
            : sl
        )
      );
      setColor('#1F2937');
      notify('Applied Lecture (Cornell) preset.');
    } else if (preset === 'derivation') {
      setSlides((prev) =>
        prev.map((sl, i) =>
          i === safeActiveIdx
            ? {
                ...sl,
                bg: 'grid',
                viewport: { ...DEFAULT_VP },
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
      setColor('#1F2937');
      notify('Applied Derivation preset (Grid + XY Axes).');
    } else {
      setSlides((prev) =>
        prev.map((sl, i) =>
          i === safeActiveIdx
            ? {
                ...sl,
                bg: 'dot',
                viewport: { ...DEFAULT_VP },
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
      setColor('#1F2937');
      notify('Applied Concept Map preset.');
    }
    setActiveWidget('none');
  };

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
            viewport: { ...DEFAULT_VP },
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

  // Smart bounding-box export so off-origin infinite content is never clipped
  const composeSlideDataUrl = async (slide: BoardSlide, w = 1280, h = 720): Promise<string> => {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.fillStyle = BG_STYLES[slide.bg].bg;
    ctx.fillRect(0, 0, w, h);

    const hostW = boardRef.current?.clientWidth || w;
    const hostH = boardRef.current?.clientHeight || h;
    const cb = getSlideContentBounds(slide);
    const box = cb
      ? {
          x: slide.bgImage ? Math.min(0, cb.x - 40) : cb.x - 40,
          y: slide.bgImage ? Math.min(0, cb.y - 40) : cb.y - 40,
          w: slide.bgImage
            ? Math.max(hostW, cb.x + cb.w + 40) - Math.min(0, cb.x - 40)
            : cb.w + 80,
          h: slide.bgImage
            ? Math.max(hostH, cb.y + cb.h + 40) - Math.min(0, cb.y - 40)
            : cb.h + 80,
        }
      : { x: 0, y: 0, w: hostW, h: hostH };

    const scale = Math.min(w / Math.max(10, box.w), h / Math.max(10, box.h));
    const ox = (w - box.w * scale) / 2 - box.x * scale;
    const oy = (h - box.h * scale) / 2 - box.y * scale;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    if (slide.bgImage) {
      await new Promise<void>((res) => {
        const img = new Image();
        img.onload = () => {
          const sc = Math.min(hostW / img.naturalWidth, hostH / img.naturalHeight);
          ctx.drawImage(
            img,
            (hostW - img.naturalWidth * sc) / 2,
            (hostH - img.naturalHeight * sc) / 2,
            img.naturalWidth * sc,
            img.naturalHeight * sc
          );
          res();
        };
        img.onerror = () => res();
        img.src = slide.bgImage!;
      });
    }

    drawSlideContents(ctx, { ...slide, bgImage: undefined }, hostW, hostH);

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
      {/* Top Bar — shifts to white icons on Blueprint / Chalkboard */}
      <header className={`h-12 shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 border-b px-2 sm:px-3 transition-colors ${barSurfaceCls}`}>
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setShowThumbnails((v) => !v)}
            title="Toggle Slide Rail"
            aria-label="Toggle Slide Rail"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 transition-colors ${
              showThumbnails ? dockBtnActiveCls : dockBtnCls
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <Layers className={`hidden sm:block h-4 w-4 shrink-0 ${darkSurface ? 'text-white' : 'text-[var(--zk-accent)]'}`} />
          <input
            value={activeSlide.title}
            aria-label="Slide title"
            onChange={(e) =>
              setSlides((prev) =>
                prev.map((sl, i) => (i === safeActiveIdx ? { ...sl, title: e.target.value } : sl))
              )
            }
            className={`bg-transparent font-display text-sm font-semibold focus:outline-none focus:underline min-w-0 w-full max-w-[140px] sm:max-w-[220px] truncate ${
              darkSurface ? 'text-white' : ''
            }`}
          />
          <span className={`text-[11px] font-mono tabular-nums shrink-0 ${dockMutedTextCls}`}>
            {safeActiveIdx + 1}/{slides.length}
          </span>
        </div>

        {/* Slide Background & Export Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'paper' ? 'none' : 'paper'))}
            title="Board paper style, presets & layers"
            className={`hidden sm:flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors shrink-0 ${
              activeWidget === 'paper' ? dockBtnActiveCls : dockBtnCls
            }`}
          >
            <span
              className={`h-3 w-3 rounded-sm border shrink-0 ${darkSurface ? 'border-white/50' : 'border-black/20'}`}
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
              className={`flex h-8 w-8 sm:w-auto sm:px-2 items-center justify-center gap-1 rounded-lg border text-xs shrink-0 ${dockBtnCls}`}
            >
              <ImageOff className={`h-3.5 w-3.5 ${darkSurface ? 'text-rose-200' : 'text-rose-500'}`} />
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
            className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-xs disabled:opacity-50 whitespace-nowrap ${dockBtnCls}`}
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
            className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-xs disabled:opacity-50 whitespace-nowrap ${dockBtnCls}`}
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
            className={`flex h-8 items-center gap-1 rounded-lg px-2 sm:px-2.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap ${
              isBlueprint ? 'bg-sky-500' : 'bg-[var(--zk-accent)]'
            }`}
          >
            <FileDown className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{exportingPdf ? 'Exporting…' : 'PDF'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit Faculty Whiteboard"
            title="Exit Whiteboard"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 ${dockBtnCls}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Workspace Area */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {showThumbnails && (
          <div
            className="fixed inset-0 top-12 z-30 bg-black/40 sm:hidden"
            onClick={() => setShowThumbnails(false)}
          />
        )}

        {/* Collapsible Slide Thumbnail Strip */}
        {showThumbnails && (
          <aside
            className={`absolute inset-y-0 left-0 z-40 sm:static sm:z-auto flex w-56 sm:w-44 shrink-0 flex-col border-r p-2 gap-2 overflow-y-auto thin-scroll shadow-2xl sm:shadow-none transition-colors ${
              isBlueprint
                ? 'bg-[#092036] border-white/20 text-white'
                : activeSlide.bg === 'chalkboard'
                ? 'bg-[#0E211D] border-white/20 text-white'
                : 'border-[var(--zk-border)] bg-[var(--zk-sidebar)] text-[var(--zk-ink)]'
            }`}
          >
            <div className="flex items-center justify-between px-1">
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${dockMutedTextCls}`}>
                Slides ({slides.length})
              </span>
              <button
                type="button"
                onClick={addSlide}
                className={`flex items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-medium text-white hover:opacity-90 ${
                  isBlueprint ? 'bg-sky-500' : 'bg-[var(--zk-accent)]'
                }`}
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>

            <div className={`lg:hidden grid grid-cols-3 gap-1 px-0.5 pb-1.5 border-b ${darkSurface ? 'border-white/20' : 'border-[var(--zk-border)]'}`}>
              {(Object.keys(BG_STYLES) as BoardBg[]).map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => setSlideBg(bg)}
                  className={`px-1 py-1 rounded text-[10px] border transition-colors ${
                    activeSlide.bg === bg ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  {BG_STYLES[bg].label}
                </button>
              ))}
            </div>

            {slides.map((sl, i) => {
              const thumbDark = isDarkBg(sl.bg);
              return (
                <div
                  key={sl.id}
                  onClick={() => selectSlide(i)}
                  className={`group rounded-xl border p-1.5 cursor-pointer transition-colors ${
                    i === safeActiveIdx
                      ? isBlueprint
                        ? 'border-sky-400 bg-sky-500/20'
                        : 'border-[var(--zk-accent)] bg-[var(--zk-accent-soft)] text-[var(--zk-ink)]'
                      : darkSurface
                      ? 'border-white/15 bg-white/5 hover:bg-white/10'
                      : 'border-[var(--zk-border)] bg-[var(--zk-card)] hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <div
                    className={`h-16 w-full rounded-lg border flex items-center justify-center text-[10px] font-mono overflow-hidden ${
                      thumbDark ? 'border-white/25' : 'border-black/10'
                    }`}
                    style={{ backgroundColor: BG_STYLES[sl.bg].bg }}
                  >
                    {sl.bgImage ? (
                      <img src={sl.bgImage} alt="" className="h-full w-full object-contain" />
                    ) : (
                      <span className={thumbDark ? 'text-white/85' : 'text-neutral-500/80'}>
                        {sl.strokes.length + sl.shapes.length + sl.notes.length} items
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
                    <span className="truncate font-medium">
                      {i + 1}. {sl.title}
                    </span>
                  </div>
                  <div className={`mt-1 flex items-center justify-end gap-0.5 sm:opacity-70 sm:group-hover:opacity-100 transition-opacity ${dockMutedTextCls}`}>
                    <button
                      type="button"
                      disabled={i === 0}
                      onClick={(e) => { e.stopPropagation(); moveSlide(i, -1); }}
                      title="Move up"
                      aria-label="Move slide up"
                      className={`p-1 rounded disabled:opacity-30 ${darkSurface ? 'hover:bg-white/15 hover:text-white' : 'hover:bg-[var(--zk-hover)] hover:text-[var(--zk-accent)]'}`}
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={i === slides.length - 1}
                      onClick={(e) => { e.stopPropagation(); moveSlide(i, 1); }}
                      title="Move down"
                      aria-label="Move slide down"
                      className={`p-1 rounded disabled:opacity-30 ${darkSurface ? 'hover:bg-white/15 hover:text-white' : 'hover:bg-[var(--zk-hover)] hover:text-[var(--zk-accent)]'}`}
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); duplicateSlide(i); }}
                      title="Duplicate slide"
                      aria-label="Duplicate slide"
                      className={`p-1 rounded ${darkSurface ? 'hover:bg-white/15 hover:text-white' : 'hover:bg-[var(--zk-hover)] hover:text-[var(--zk-accent)]'}`}
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    {slides.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); deleteSlide(i); }}
                        title="Delete slide"
                        aria-label="Delete slide"
                        className={`p-1 rounded ${darkSurface ? 'hover:bg-rose-500/25 hover:text-rose-200' : 'hover:bg-rose-500/10 hover:text-rose-500'}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </aside>
        )}

        {/* TRUE INFINITE ZOOMABLE BOARD STAGE */}
        <div
          ref={boardRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            setEraserCursor(null);
            if (tool === 'laser' || tool === 'spotlight') setPointerPos(null);
          }}
          className="relative flex-1 min-w-0 min-h-0 touch-none overflow-hidden select-none"
          style={{
            ...infiniteBgStyle,
            cursor:
              spacePressed || tool === 'pan'
                ? 'grab'
                : tool === 'select'
                ? 'default'
                : tool === 'laser'
                ? 'none'
                : tool === 'eraser'
                ? 'none'
                : tool === 'text' || tool === 'sticky'
                ? 'text'
                : 'crosshair',
          }}
        >
          {/* Cornell margin line follows infinite world X */}
          {boardLayers.grid && activeSlide.bg === 'cornell' && (
            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-rose-500/40"
              style={{ left: viewport.x + 190 * viewport.zoom }}
            />
          )}

          {/* Crisp Full-Viewport World-Transformed Canvas */}
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full pointer-events-none" />

          {/* Transformed Infinite World Layer for Text Boxes & Sticky Notes */}
          <div
            className="absolute inset-0 origin-top-left pointer-events-none"
            style={{
              transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
            }}
          >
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
                    transform: n.rotation ? `rotate(${n.rotation}deg)` : undefined,
                  }}
                  onPointerDown={(e) => {
                    if (editingNoteId === n.id) return;
                    if ((e.target as HTMLElement).closest('button')) return;
                    if (tool === 'pan' || spacePressed) return;
                    e.stopPropagation();
                    setSelectedShapeId(null);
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
                  className={`group pointer-events-auto absolute rounded-lg transition-shadow ${
                    n.kind === 'sticky'
                      ? `p-2.5 shadow-md border ${isSelected ? 'border-[var(--zk-accent)] ring-2 ring-[var(--zk-accent)]/30' : 'border-black/15'}`
                      : `p-1 border border-dashed ${
                          isSelected
                            ? isBlueprint ? 'border-sky-300' : 'border-[var(--zk-accent)]'
                            : isBlueprint ? 'border-transparent hover:border-white/50' : 'border-transparent hover:border-[var(--zk-accent)]/60'
                        }`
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
          </div>

          {/* Live Eraser Cursor Ring */}
          {tool === 'eraser' && eraserCursor && (
            <div
              aria-hidden
              style={{
                left: eraserCursor.x,
                top: eraserCursor.y,
                width: Math.max(18, eraserSize * 2),
                height: Math.max(18, eraserSize * 2),
              }}
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-20 rounded-full border-2 shadow-sm ${
                eraserMode === 'highlighter'
                  ? 'border-amber-400 bg-amber-300/20'
                  : eraserMode === 'partial'
                  ? isBlueprint
                    ? 'border-white bg-white/15 border-dashed'
                    : 'border-[var(--zk-accent)] bg-[var(--zk-accent-soft)]/50 border-dashed'
                  : 'border-rose-400 bg-rose-400/15'
              }`}
            />
          )}

          {/* Contextual Eraser Mode Strip */}
          {tool === 'eraser' && (
            <div
              data-board-overlay="true"
              className={`absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 shadow-lg text-xs backdrop-blur-md max-w-[calc(100%-24px)] overflow-x-auto no-scrollbar ${dockCardCls}`}
            >
              {(
                [
                  { id: 'partial', label: 'Partial Split' },
                  { id: 'stroke', label: 'Whole Stroke' },
                  { id: 'highlighter', label: 'Highlighter' },
                ] as const
              ).map((em) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => setEraserMode(em.id)}
                  className={`px-2 py-0.5 rounded-lg font-medium whitespace-nowrap transition-colors ${
                    eraserMode === em.id ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  {em.label}
                </button>
              ))}
              <div className={`w-px h-4 ${dockDividerCls}`} />
              <input
                type="range"
                min={10}
                max={48}
                step={2}
                value={eraserSize}
                onChange={(e) => setEraserSize(Number(e.target.value))}
                aria-label="Eraser size"
                className={`w-20 ${isBlueprint ? 'accent-sky-300' : 'accent-[var(--zk-accent)]'}`}
              />
              <span className="font-mono text-[11px] tabular-nums w-8">{eraserSize}px</span>
            </div>
          )}

          {/* Contextual Selected Shape / Note Action Bar */}
          {(selectedShape || selectedNote) && (
            <div
              data-board-overlay="true"
              className={`absolute bottom-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-xl border px-2 py-1.5 shadow-lg text-xs backdrop-blur-md max-w-[calc(100%-1rem)] overflow-x-auto no-scrollbar ${dockCardCls}`}
            >
              {selectedNote && (
                <>
                  <button
                    type="button"
                    onClick={() => setEditingNoteId(selectedNote.id)}
                    className={`flex items-center gap-1 px-2 py-1 rounded-lg border ${dockBtnCls}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  {selectedNote.kind === 'sticky' && (
                    <div className="flex items-center gap-1 px-1">
                      {STICKY_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          title="Change sticky tint"
                          onClick={() => {
                            pushUndo();
                            setSlides((prev) =>
                              prev.map((sl, i) =>
                                i === safeActiveIdx
                                  ? { ...sl, notes: sl.notes.map((n) => (n.id === selectedNote.id ? { ...n, bg: c } : n)) }
                                  : sl
                              )
                            );
                          }}
                          style={{ backgroundColor: c }}
                          className="h-4 w-4 rounded-full border border-black/20 hover:scale-110 transition-transform"
                        />
                      ))}
                    </div>
                  )}
                  <div className={`w-px h-4 mx-0.5 ${dockDividerCls}`} />
                </>
              )}
              <button
                type="button"
                onClick={duplicateSelectedItem}
                title="Duplicate"
                className={`p-1.5 rounded-lg border ${dockBtnCls}`}
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => rotateSelectedItem(15)}
                title="Rotate 15°"
                className={`p-1.5 rounded-lg border ${dockBtnCls}`}
              >
                <RotateCw className="h-3.5 w-3.5" />
              </button>
              {selectedShape && (
                <>
                  <button
                    type="button"
                    onClick={() => reorderSelectedShape('front')}
                    title="Bring to front"
                    className={`px-2 py-1 rounded-lg border text-[11px] whitespace-nowrap ${dockBtnCls}`}
                  >
                    Front
                  </button>
                  <button
                    type="button"
                    onClick={() => reorderSelectedShape('back')}
                    title="Send to back"
                    className={`px-2 py-1 rounded-lg border text-[11px] whitespace-nowrap ${dockBtnCls}`}
                  >
                    Back
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={deleteSelectedItem}
                title="Delete selected"
                className={`p-1.5 rounded-lg border ${
                  darkSurface ? 'border-rose-400/40 bg-rose-500/20 text-rose-200 hover:bg-rose-500/35' : 'border-rose-200 text-rose-600 hover:bg-rose-50'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Always-Visible Infinite Minimap Radar (when toggled) */}
          {showMinimap && (
            <div
              data-board-overlay="true"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const nx = (e.clientX - r.left) / r.width;
                const ny = (e.clientY - r.top) / r.height;
                const wx = minimapBounds.x + nx * minimapBounds.w;
                const wy = minimapBounds.y + ny * minimapBounds.h;
                setViewport((vp) => ({
                  ...vp,
                  x: boardDims.w / 2 - wx * vp.zoom,
                  y: boardDims.h / 2 - wy * vp.zoom,
                }));
              }}
              title="Click anywhere on minimap to jump across the infinite board"
              className={`hidden sm:block absolute bottom-14 right-3 z-20 w-44 h-28 rounded-xl border shadow-lg overflow-hidden cursor-crosshair backdrop-blur-md ${dockCardCls}`}
            >
              <svg
                viewBox={`${minimapBounds.x} ${minimapBounds.y} ${minimapBounds.w} ${minimapBounds.h}`}
                className="w-full h-full"
                preserveAspectRatio="none"
              >
                {activeSlide.shapes.map((sh) => (
                  <rect
                    key={sh.id}
                    x={Math.min(sh.x, sh.x + sh.w)}
                    y={Math.min(sh.y, sh.y + sh.h)}
                    width={Math.max(16, Math.abs(sh.w))}
                    height={Math.max(14, Math.abs(sh.h))}
                    rx={4}
                    fill={sh.kind === 'tape' ? '#F59E0B' : darkSurface ? '#E2E8F0' : '#475569'}
                    fillOpacity={0.55}
                  />
                ))}
                {activeSlide.notes.map((n) => (
                  <rect
                    key={n.id}
                    x={n.x}
                    y={n.y}
                    width={Math.max(20, n.w)}
                    height={40}
                    rx={4}
                    fill={n.kind === 'sticky' ? '#FACC15' : darkSurface ? '#FFFFFF' : '#1F5673'}
                    fillOpacity={0.65}
                  />
                ))}
                <rect
                  x={-viewport.x / viewport.zoom}
                  y={-viewport.y / viewport.zoom}
                  width={boardDims.w / viewport.zoom}
                  height={boardDims.h / viewport.zoom}
                  fill={darkSurface ? 'rgba(255,255,255,0.12)' : 'rgba(31,86,115,0.12)'}
                  stroke={darkSurface ? '#FFFFFF' : '#1F5673'}
                  strokeWidth={Math.max(6, minimapBounds.w / 85)}
                />
              </svg>
            </div>
          )}

          {/* Always-Visible Bottom-Right Infinite Zoom, Fit & Minimap HUD */}
          <div
            data-board-overlay="true"
            className={`absolute bottom-3 right-3 z-20 flex items-center gap-0.5 rounded-xl border px-1.5 py-1 shadow-md backdrop-blur-md text-xs ${dockCardCls}`}
          >
            {tapeCount > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    pushUndo();
                    setSlides((prev) =>
                      prev.map((sl, i) =>
                        i === safeActiveIdx
                          ? { ...sl, shapes: sl.shapes.map((s) => (s.kind === 'tape' ? { ...s, revealed: hasHiddenTape } : s)) }
                          : sl
                      )
                    );
                  }}
                  title={hasHiddenTape ? 'Reveal all Study Tapes' : 'Hide all Study Tapes'}
                  className={`p-1.5 rounded-lg transition-colors ${
                    darkSurface ? 'text-amber-300 hover:bg-white/15' : 'text-amber-700 hover:bg-amber-50'
                  }`}
                >
                  {hasHiddenTape ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
                <div className={`w-px h-4 mx-0.5 ${dockDividerCls}`} />
              </>
            )}
            <button
              type="button"
              onClick={() => setShowMinimap((v) => !v)}
              title="Toggle Minimap Radar"
              className={`hidden sm:flex p-1.5 rounded-lg transition-colors ${
                showMinimap ? dockBtnActiveCls : darkSurface ? 'text-white hover:bg-white/15' : 'hover:bg-[var(--zk-hover)]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(0.84)}
              aria-label="Zoom out"
              title="Zoom out"
              className={`p-1.5 rounded-lg ${darkSurface ? 'text-white hover:bg-white/15' : 'hover:bg-[var(--zk-hover)]'}`}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport({ x: 0, y: 0, zoom: 1 })}
              title="Reset view to 100% (Ctrl+0)"
              className={`px-1.5 py-1 rounded-lg font-mono tabular-nums text-[11px] ${
                darkSurface ? 'text-white hover:bg-white/15' : 'hover:bg-[var(--zk-hover)]'
              }`}
            >
              {Math.round(viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1.18)}
              aria-label="Zoom in"
              title="Zoom in"
              className={`p-1.5 rounded-lg ${darkSurface ? 'text-white hover:bg-white/15' : 'hover:bg-[var(--zk-hover)]'}`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={fitToContent}
              aria-label="Fit to content"
              title="Fit all content in view (Shift+1)"
              className={`p-1.5 rounded-lg ${darkSurface ? 'text-white hover:bg-white/15' : 'hover:bg-[var(--zk-hover)]'}`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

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
              className={`absolute z-20 flex h-12 w-[min(340px,calc(100vw-32px))] items-end justify-between rounded-md border backdrop-blur-xs px-3 pb-1 shadow-lg cursor-grab active:cursor-grabbing text-[9px] font-mono ${
                isBlueprint
                  ? 'border-white/40 bg-[#0C2740]/85 text-white'
                  : 'border-slate-500/60 bg-amber-100/90 text-slate-800'
              }`}
            >
              {Array.from({ length: 13 }).map((_, i) => (
                <div key={i} className="flex flex-col items-center">
                  <span>{i}</span>
                  <div className={`h-3 w-px ${isBlueprint ? 'bg-white/75' : 'bg-slate-700'}`} />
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
                const op = Math.max(0.05, 0.72 * (1 - age));
                return (
                  <circle
                    key={`${pt.t}_${i}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={3.5 + (i / laserTrail.length) * 4.5}
                    fill={`rgba(239,68,68,${op.toFixed(2)})`}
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

          {/* Toast */}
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
              className="absolute top-3 inset-x-2 sm:left-auto sm:right-3 z-30 sm:w-64 max-h-[calc(100%-24px)] overflow-y-auto rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] text-[var(--zk-ink)] p-4 shadow-2xl space-y-3"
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
              className="absolute top-3 inset-x-2 sm:left-auto sm:right-3 z-30 sm:w-64 max-h-[calc(100%-24px)] overflow-y-auto rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] text-[var(--zk-ink)] p-4 shadow-2xl space-y-2.5"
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
              className="absolute top-3 inset-x-2 sm:left-auto sm:right-3 z-30 sm:w-72 max-h-[calc(100%-24px)] overflow-y-auto rounded-2xl border border-[var(--zk-border)] bg-[var(--zk-card)] text-[var(--zk-ink)] p-4 shadow-2xl space-y-2.5"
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
              className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-16px)] flex flex-wrap justify-center gap-1.5 rounded-2xl border p-2 shadow-2xl ${dockCardCls}`}
            >
              {STAMPS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => addStamp(st.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${dockBtnCls}`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}

          {activeWidget === 'shapes' && (
            <div
              data-board-overlay="true"
              className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-16px)] flex flex-wrap justify-center items-center gap-1 rounded-2xl border p-1.5 shadow-2xl ${dockCardCls}`}
            >
              {(
                [
                  { id: 'rect', label: 'Rect', icon: Square },
                  { id: 'circle', label: 'Circle', icon: Circle },
                  { id: 'diamond', label: 'Diamond', icon: Diamond },
                  { id: 'triangle', label: 'Triangle', icon: Triangle },
                  { id: 'line', label: 'Line', icon: Minus },
                  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
                  { id: 'tape', label: 'Study Tape', icon: EyeOff },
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
                    tool === id ? dockBtnActiveCls : darkSurface ? 'text-white hover:bg-white/15' : 'hover:bg-[var(--zk-hover)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
              <span className={`h-5 w-px mx-0.5 ${dockDividerCls}`} />
              <button
                type="button"
                onClick={() => setShapeFill((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  shapeFill ? dockBtnActiveCls : dockBtnCls
                }`}
              >
                {shapeFill ? 'Fill: On' : 'Fill: Off'}
              </button>
              <div className="flex items-center gap-0.5 text-[10px] font-mono">
                {(['solid', 'dashed', 'dotted'] as const).map((ls) => (
                  <button
                    key={ls}
                    type="button"
                    onClick={() => setLineStyle(ls)}
                    className={`rounded-lg border px-2 py-1.5 whitespace-nowrap ${
                      lineStyle === ls ? dockBtnActiveCls : dockBtnCls
                    }`}
                  >
                    {ls === 'solid' ? '—' : ls === 'dashed' ? '- -' : '···'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeWidget === 'ink' && (
            <div
              data-board-overlay="true"
              className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(340px,calc(100%-16px))] rounded-2xl border p-3.5 shadow-2xl space-y-3 ${dockCardCls}`}
            >
              <div className={`flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider ${dockMutedTextCls}`}>
                <span>Ink &amp; Stroke</span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close ink menu" className="p-0.5 rounded hover:bg-white/15">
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
                      color === c
                        ? isBlueprint ? 'border-white scale-110 ring-2 ring-sky-300/60' : 'border-[var(--zk-accent)] scale-110 ring-2 ring-[var(--zk-accent)]/25'
                        : darkSurface ? 'border-white/30' : 'border-black/20'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <label
                  title="Custom ink color"
                  className={`relative h-7 w-7 rounded-full border cursor-pointer flex items-center justify-center text-xs font-bold ${dockBtnCls}`}
                >
                  +
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </label>
              </div>
              <div className={`flex items-center justify-between gap-2 pt-1 border-t ${darkSurface ? 'border-white/20' : 'border-[var(--zk-border-soft)]'}`}>
                <span className={`text-xs ${dockMutedTextCls}`}>Thickness</span>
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
                        Math.abs(width - opt.sz) < 1.3 ? dockBtnActiveCls : dockBtnCls
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className={dockMutedTextCls}>Opacity {Math.round(opacity * 100)}%</span>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                  className={`w-36 ${isBlueprint ? 'accent-sky-300' : 'accent-[var(--zk-accent)]'}`}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className={dockMutedTextCls}>Smoothing</span>
                <div className="flex items-center gap-1">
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
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium border ${
                        penSmoothing === opt.v ? dockBtnActiveCls : dockBtnCls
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
              className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(350px,calc(100%-16px))] rounded-2xl border p-3 shadow-2xl space-y-2 ${dockCardCls}`}
            >
              <div className={`flex items-center justify-between text-xs font-semibold px-1 ${dockMutedTextCls}`}>
                <span>Board Toolkit</span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close toolkit" className="p-0.5 rounded hover:bg-white/15">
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
                    smartInk ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  <Wand2 className="h-4 w-4 shrink-0" />
                  <span>Smart Ink: {smartInk ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { toggleRuler(); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    showRuler ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  <Ruler className="h-4 w-4 shrink-0" />
                  <span>Straightedge</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setShowCalc((v) => !v); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    showCalc ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  <Calculator className="h-4 w-4 shrink-0" />
                  <span>Calculator</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setTool('sticky'); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    tool === 'sticky' ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  <StickyNote className="h-4 w-4 shrink-0" />
                  <span>Sticky Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setTool('tape'); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    tool === 'tape' ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  <EyeOff className="h-4 w-4 shrink-0" />
                  <span>Study Tape</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGridSnap((v) => {
                      notify(`Grid snap ${!v ? 'on (20px grid)' : 'off'}.`);
                      return !v;
                    });
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    gridSnap ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  <Magnet className="h-4 w-4 shrink-0" />
                  <span>Snap: {gridSnap ? 'On' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWidget('stamps')}
                  className={`col-span-2 flex items-center justify-center gap-2 rounded-xl border px-3 py-2 font-medium ${dockBtnCls}`}
                >
                  <Stamp className="h-4 w-4 shrink-0" />
                  <span>Math &amp; Science Stamps (XY Axes, Sine, Benzene…)</span>
                </button>
              </div>
            </div>
          )}

          {activeWidget === 'class' && (
            <div
              data-board-overlay="true"
              className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(340px,calc(100%-16px))] rounded-2xl border p-3 shadow-2xl space-y-2 ${dockCardCls}`}
            >
              <div className={`flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider px-1 ${dockMutedTextCls}`}>
                <span>Classroom Controls</span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close classroom menu" className="p-0.5 rounded hover:bg-white/15">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveWidget('timer')}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium ${dockBtnCls}`}
                >
                  <Clock className="h-4 w-4 shrink-0" />
                  <span className="font-mono tabular-nums">{fmtTimer(timerSec)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWidget('picker')}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium ${dockBtnCls}`}
                >
                  <Users className="h-4 w-4 shrink-0" />
                  <span>Student Picker</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveWidget('poll')}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium ${dockBtnCls}`}
                >
                  <BarChart3 className="h-4 w-4 shrink-0" />
                  <span>Quick Poll</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setTool((t) => (t === 'laser' ? 'pen' : 'laser')); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    tool === 'laser' ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>Laser Pointer</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setTool((t) => (t === 'spotlight' ? 'pen' : 'spotlight')); setActiveWidget('none'); }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    tool === 'spotlight' ? dockBtnActiveCls : dockBtnCls
                  }`}
                >
                  <span className="text-sm leading-none">◎</span>
                  <span>Spotlight</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCurtainHeight((h) => (h === 0 ? 45 : h >= 75 ? 0 : h + 15))}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 font-medium transition-colors ${
                    curtainHeight > 0 ? 'bg-amber-400 text-slate-950 border-transparent' : dockBtnCls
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
              className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(360px,calc(100%-16px))] rounded-2xl border p-3.5 shadow-2xl space-y-3 ${dockCardCls}`}
            >
              <div className={`flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider ${dockMutedTextCls}`}>
                <span>Paper, Zoom &amp; Slide</span>
                <button type="button" onClick={() => setActiveWidget('none')} aria-label="Close paper menu" className="p-0.5 rounded hover:bg-white/15">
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
                      activeSlide.bg === bg ? dockBtnActiveCls : dockBtnCls
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-xs border shrink-0 ${darkSurface ? 'border-white/40' : 'border-black/20'}`}
                      style={{ backgroundColor: BG_STYLES[bg].bg }}
                    />
                    <span className="truncate">{BG_STYLES[bg].label}</span>
                  </button>
                ))}
              </div>
              <div className={`pt-2 border-t space-y-1.5 ${darkSurface ? 'border-white/20' : 'border-[var(--zk-border-soft)]'}`}>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${dockMutedTextCls}`}>
                  Board Presets
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  <button type="button" onClick={() => applyBoardPreset('lecture')} className={`rounded-lg border py-1.5 font-medium ${dockBtnCls}`}>Lecture</button>
                  <button type="button" onClick={() => applyBoardPreset('derivation')} className={`rounded-lg border py-1.5 font-medium ${dockBtnCls}`}>Derivation</button>
                  <button type="button" onClick={() => applyBoardPreset('concept')} className={`rounded-lg border py-1.5 font-medium ${dockBtnCls}`}>Concept</button>
                </div>
              </div>
              <div className={`pt-2 border-t space-y-1.5 ${darkSurface ? 'border-white/20' : 'border-[var(--zk-border-soft)]'}`}>
                <div className={`text-[10px] font-semibold uppercase tracking-wider ${dockMutedTextCls}`}>
                  Layers Visibility
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {(['grid', 'slides', 'ink'] as const).map((layer) => (
                    <button
                      key={layer}
                      type="button"
                      onClick={() => setBoardLayers((prev) => ({ ...prev, [layer]: !prev[layer] }))}
                      className={`rounded-lg border py-1.5 font-medium capitalize transition-colors ${
                        boardLayers[layer] ? dockBtnActiveCls : `${dockBtnCls} opacity-60`
                      }`}
                    >
                      {layer === 'grid' ? 'Grid' : layer === 'slides' ? 'Slides' : 'Ink'}
                    </button>
                  ))}
                </div>
              </div>
              <div className={`flex items-center justify-between gap-2 pt-2 border-t text-xs ${darkSurface ? 'border-white/20' : 'border-[var(--zk-border-soft)]'}`}>
                <div className={`flex items-center rounded-lg border overflow-hidden ${dockBtnCls}`}>
                  <button
                    type="button"
                    onClick={() => zoomBy(0.84)}
                    aria-label="Zoom out"
                    className="flex h-8 w-8 items-center justify-center hover:bg-white/15"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport({ x: 0, y: 0, zoom: 1 })}
                    className={`h-8 px-2 font-mono tabular-nums border-x hover:bg-white/15 ${darkSurface ? 'border-white/20' : 'border-[var(--zk-border)]'}`}
                  >
                    {Math.round(viewport.zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => zoomBy(1.18)}
                    aria-label="Zoom in"
                    className="flex h-8 w-8 items-center justify-center hover:bg-white/15"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>
                {confirmClear ? (
                  <div className="flex items-center gap-1.5 rounded-lg border border-rose-400 bg-rose-500/20 px-2.5 py-1.5">
                    <button
                      type="button"
                      onClick={() => { handleClearSlide(); setActiveWidget('none'); }}
                      className={`font-semibold ${darkSurface ? 'text-rose-200' : 'text-rose-600'}`}
                    >
                      Confirm Clear
                    </button>
                    <button type="button" onClick={() => setConfirmClear(false)} className={dockMutedTextCls}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 ${
                      darkSurface ? 'border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25' : 'border-[var(--zk-border)] bg-[var(--zk-paper)] text-rose-500 hover:bg-rose-500/10'
                    }`}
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

      {/* Bottom Dock — shifts to white icons on Blueprint / Chalkboard */}
      <footer className={`shrink-0 flex items-center justify-between gap-2 border-t px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] transition-colors ${barSurfaceCls}`}>
        {/* Primary Drawing & Navigation Essentials */}
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'select', icon: MousePointer2, label: 'Select' },
              { id: 'pan', icon: Hand, label: 'Pan' },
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
              className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors shrink-0 ${
                tool === id ? dockBtnActiveCls : dockBtnCls
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'shapes' ? 'none' : 'shapes'))}
            title="Shapes & Study Tape"
            aria-label="Shapes"
            className={`flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium shrink-0 transition-colors ${
              activeWidget === 'shapes' || ['rect', 'circle', 'diamond', 'triangle', 'line', 'arrow', 'tape'].includes(tool)
                ? dockBtnActiveCls
                : dockBtnCls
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
            title="Ink color, thickness, opacity & smoothing"
            aria-label="Ink color and thickness"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors shrink-0 ${
              activeWidget === 'ink' ? dockBtnActiveCls : dockBtnCls
            }`}
          >
            <span
              className={`h-4 w-4 rounded-full border shrink-0 ${darkSurface ? 'border-white/55' : 'border-black/25'}`}
              style={{ backgroundColor: color }}
            />
            <span className="hidden sm:inline font-mono tabular-nums">{Math.round(width)}px</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className={`flex h-9 w-9 items-center justify-center rounded-lg border shrink-0 ${dockBtnCls}`}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className={`flex h-9 w-9 items-center justify-center rounded-lg border shrink-0 ${dockBtnCls}`}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Right: Clean Grouped Popover Menus (Tools · Class · Paper) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveWidget((w) => (w === 'tools' ? 'none' : 'tools'))}
            title="Smart Ink, Ruler, Calculator, Sticky Note, Study Tape & Stamps"
            aria-label="Board tools menu"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors shrink-0 ${
              activeWidget === 'tools' || activeWidget === 'stamps' || showRuler || showCalc || tool === 'sticky' || tool === 'tape'
                ? dockBtnActiveCls
                : dockBtnCls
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
                ? dockBtnActiveCls
                : dockBtnCls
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
              activeWidget === 'paper' ? dockBtnActiveCls : dockBtnCls
            }`}
          >
            <span
              className={`h-3 w-3 rounded-xs border ${darkSurface ? 'border-white/50' : 'border-black/25'}`}
              style={{ backgroundColor: bgStyle.bg }}
            />
          </button>

          <div className="flex items-center gap-1 sm:hidden shrink-0">
            <button
              type="button"
              disabled={safeActiveIdx === 0}
              onClick={() => selectSlide(Math.max(0, safeActiveIdx - 1))}
              aria-label="Previous slide"
              className={`h-9 w-8 flex items-center justify-center rounded-lg border disabled:opacity-40 ${dockBtnCls}`}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => (safeActiveIdx < slides.length - 1 ? selectSlide(safeActiveIdx + 1) : addSlide())}
              aria-label={safeActiveIdx < slides.length - 1 ? 'Next slide' : 'Add slide'}
              className={`h-9 w-8 flex items-center justify-center rounded-lg border ${dockBtnCls}`}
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
              x: Math.round((-viewport.x + 80 + (activeSlide.notes.length % 4) * 28) / viewport.zoom),
              y: Math.round((-viewport.y + 80 + (activeSlide.notes.length % 4) * 28) / viewport.zoom),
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

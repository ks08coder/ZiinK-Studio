import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PDFDocument, PDFName, PDFString, StandardFonts, degrees, rgb } from 'pdf-lib';
import type * as pdfjsLib from 'pdfjs-dist';
import {
  AlertCircle,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Bold,
  BookOpen,
  Camera,
  Check,
  CheckSquare,
  Copy,
  Crop,
  Download,
  Eraser,
  FilePlus2,
  FileText,
  FlipHorizontal,
  FlipVertical,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Layers,
  Link2,
  Loader2,
  Minus,
  MoreHorizontal,
  PenLine,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Circle,
  Stamp,
  StickyNote,
  Strikethrough,
  Trash2,
  Type,
  Undo2,
  Upload,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
  FileSignature,
  Lock,
  MousePointer2,
  AlignLeft,
  AlignCenterHorizontal,
  AlignRight,
  AlignStartHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  Grid3x3,
  Magnet,
  Settings2,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { fileToDataUrl, openPdfFile, renderPdfThumbnail } from '../services/documentParser';
import { callReadDocument, type DocReadMode } from '../services/aiClient';
import { computeContentFingerprint } from '../services/docSecurity';
import { formatFriendlyErrorLine } from '../services/errorGuide';
import {
  PDF_CAPABILITY_MATRIX,
  PDF_EXECUTION_TIER_LABELS,
  summarizePdfCapabilityMatrix,
} from '../services/pdfCapabilityMatrix';
import {
  alignBoxes,
  canUsePdfTool,
  computeSnapAndGuides,
  convertPdfUnit,
  cycleOverlappingHit,
  distributeBoxes,
  getItemsInMarquee,
  getRedactionPixelBoxes,
  hitTestItems,
  resolveFontMetadata,
  type PdfPermissionRole,
  type PdfRect,
  type PdfUnit,
  type ResolvedFontInfo,
  type SnapGuide,
} from '../services/pdfGeometry';
import {
  alternateMixPdfPages,
  autoDetectFormFieldHints,
  buildCsvFromPdfPages,
  buildNUpPdf,
  buildPdfFromImages,
  computeArrowGeometry,
  eraseStrokeSegments,
  mergePdfByteArrays,
  parseSplitGroups,
  repairPdfBytes,
  sanitizePdfHyperlink,
  smoothStrokeSvgPathXY,
  snapLineAngle,
  sortFormFieldsByTabOrder,
  splitPdfInHalf,
  strokeIntersectsBrush,
  suggestPdfFilenameFromText,
  type PdfFormFieldKind,
  type PdfTabOrderMode,
} from '../services/pdfOperations';
import {
  FALLBACK_FONT_OPTIONS,
  applyNativeInlineTextEdits,
  extractColorAwareTextSpans,
  extractPdfPageFontNames,
  hasUnsupportedWinAnsiGlyphs,
  normalizeHexColor,
  pickReadableEditorBgHex,
  type InlineTextEditPayload,
  type InlineTextEditSource,
  type InlineTextSpan,
  type PdfJsFontHint,
} from '../services/pdfInlineTextEdit';
import {
  PdfToolsDrawer,
  type PdfAttachmentDraft,
  type PdfBookmarkDraft,
  type PdfFormFieldDraft,
  type ToolsDrawerTab,
} from './PdfToolsDrawer';
import { PdfSuitePanel } from './PdfSuitePanel';
import { uid } from '../services/storage';

export type StudioMode = 'pdf' | 'image';

type EditorTool =
  | 'select'
  | 'pen'
  | 'highlighter'
  | 'text'
  | 'edit_text'
  | 'sticky'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'whiteout'
  | 'strikethrough'
  | 'link'
  | 'image'
  | 'checkmark'
  | 'redact'
  | 'stamp'
  | 'signature'
  | 'eraser';

type TextFontFamily = 'Helvetica' | 'TimesRoman' | 'Courier';

interface Point {
  x: number; // normalized 0..1 relative to page width
  y: number; // normalized 0..1 relative to page height
}

type StudioAnnotation =
  | {
      id: string;
      kind: 'stroke';
      tool: 'pen' | 'highlighter';
      color: string;
      width: number; // normalized to 1000px base width
      opacity: number;
      cap?: 'round' | 'square';
      points: Point[];
    }
  | {
      id: string;
      kind: 'shape';
      shape: 'rect' | 'ellipse' | 'line' | 'arrow' | 'redact' | 'whiteout' | 'strikethrough';
      color: string;
      fillColor?: string;
      width: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      id: string;
      kind: 'text' | 'sticky' | 'stamp';
      text: string;
      color: string;
      x: number;
      y: number;
      fontSize: number; // relative to 1000px width
      fontFamily?: TextFontFamily;
      bold?: boolean;
      italic?: boolean;
      bgColor?: string;
      coverW?: number; // optional normalized width for manual text background masks
      coverH?: number; // optional normalized height for manual text background masks
      align?: 'left' | 'center' | 'right';
      letterSpacingPt?: number;
      lineHeightRatio?: number;
      inlineSource?: InlineTextEditSource; // native PDF content-stream inline edit metadata (no whiteout box on export)
      inlineOrigX?: number; // initial normalized X when opened from PDF text span
      inlineOrigY?: number; // initial normalized Y when opened from PDF text span
      previewBgHex?: string; // DOM-only canvas preview cover color (never written into exported PDF)
    }
  | {
      id: string;
      kind: 'link';
      url: string;
      label: string;
      x: number;
      y: number;
      w: number;
      h: number;
    }
  | {
      id: string;
      kind: 'signature';
      dataUrl: string;
      x: number;
      y: number;
      w: number;
      h: number;
    };

interface PdfPageEntry {
  id: string;
  sourcePageIndex: number | null; // 0-based index in original PDF, null if inserted blank page
  rotation: number; // added rotation: 0 | 90 | 180 | 270
  thumbnail: string;
  label: string;
}

interface ImageAdjustments {
  brightness: number; // 50..180
  contrast: number; // 50..180
  saturate: number; // 0..200
  grayscale: boolean;
  sepia: boolean;
  invert: boolean;
  rotation: number; // 0 | 90 | 180 | 270
  flipH: boolean;
  flipV: boolean;
}

const DEFAULT_ADJ: ImageAdjustments = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  grayscale: false,
  sepia: false,
  invert: false,
  rotation: 0,
  flipH: false,
  flipV: false,
};

const PALETTE = ['#1F2937', '#DC2626', '#1F5673', '#2563EB', '#059669', '#D97706', '#7C3AED', '#FACC15'];
const STAMPS = ['APPROVED', 'REVIEWED', 'CONFIDENTIAL', 'URGENT', 'DRAFT', 'EXCELLENT'];

function hexToRgb01(hex: string) {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0.12,
    Number.isFinite(g) ? g : 0.16,
    Number.isFinite(b) ? b : 0.22
  );
}

function getAnnotationNormRect(a: StudioAnnotation): PdfRect {
  if (a.kind === 'stroke') {
    const xs = a.points.map((p) => p.x);
    const ys = a.points.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return { x: minX, y: minY, w: Math.max(0.012, maxX - minX), h: Math.max(0.012, maxY - minY) };
  }
  if (a.kind === 'shape') {
    const x = Math.min(a.x1, a.x2);
    const y = Math.min(a.y1, a.y2);
    return { x, y, w: Math.max(0.008, Math.abs(a.x2 - a.x1)), h: Math.max(0.008, Math.abs(a.y2 - a.y1)) };
  }
  if (a.kind === 'signature' || a.kind === 'link') {
    return { x: a.x, y: a.y, w: a.w, h: a.h };
  }
  if (a.kind === 'sticky') {
    return { x: a.x, y: a.y, w: 0.2, h: 0.08 };
  }
  if (a.kind === 'stamp') {
    return { x: a.x, y: a.y, w: Math.max(0.11, a.text.length * 0.017), h: 0.045 };
  }
  return { x: a.x, y: a.y, w: Math.max(0.08, Math.min(0.42, a.text.length * 0.011)), h: 0.036 };
}

function translateAnnotation(a: StudioAnnotation, dx: number, dy: number): StudioAnnotation {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  if (a.kind === 'stroke') {
    return { ...a, points: a.points.map((p) => ({ x: clamp01(p.x + dx), y: clamp01(p.y + dy) })) };
  }
  if (a.kind === 'shape') {
    return {
      ...a,
      x1: clamp01(a.x1 + dx),
      y1: clamp01(a.y1 + dy),
      x2: clamp01(a.x2 + dx),
      y2: clamp01(a.y2 + dy),
    };
  }
  if (a.kind === 'signature' || a.kind === 'link') {
    return { ...a, x: Math.max(0, Math.min(1 - a.w, a.x + dx)), y: Math.max(0, Math.min(1 - a.h, a.y + dy)) };
  }
  return { ...a, x: clamp01(a.x + dx), y: clamp01(a.y + dy) };
}

function applyNormRectToAnnotation(a: StudioAnnotation, r: PdfRect): StudioAnnotation {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const nx = clamp01(r.x);
  const ny = clamp01(r.y);
  const nw = Math.max(0.008, Math.min(1 - nx, r.w));
  const nh = Math.max(0.008, Math.min(1 - ny, r.h));
  if (a.kind === 'shape') {
    return { ...a, x1: nx, y1: ny, x2: nx + nw, y2: ny + nh };
  }
  if (a.kind === 'signature' || a.kind === 'link') {
    return { ...a, x: nx, y: ny, w: nw, h: nh };
  }
  if (a.kind === 'stroke') {
    const old = getAnnotationNormRect(a);
    const sx = old.w > 0 ? nw / old.w : 1;
    const sy = old.h > 0 ? nh / old.h : 1;
    return {
      ...a,
      points: a.points.map((p) => ({
        x: clamp01(nx + (p.x - old.x) * sx),
        y: clamp01(ny + (p.y - old.y) * sy),
      })),
    };
  }
  return { ...a, x: nx, y: ny };
}

interface MediaPdfEditorModalProps {
  initialMode?: StudioMode;
  initialImageDataUrl?: string;
  initialImageTitle?: string;
  initialCanvasItemId?: string;
  /** Render inline inside a host container without a fixed fullscreen modal backdrop. */
  embedded?: boolean;
  /** Optional host-supplied PDF source (File, raw bytes, ArrayBuffer, or URL). */
  initialPdfSource?: File | Uint8Array | ArrayBuffer | string;
  /** Host-app role permission gate. Defaults to full 'redact' access for Solo Free vaults. */
  permissionRole?: PdfPermissionRole;
  /** Notifies host app on document/page/annotation/dirty changes. */
  onChange?: (state: { pageCount: number; activePageIndex: number; annotationCount: number; dirty: boolean }) => void;
  /** Notifies host app with real exported PDF bytes on save. */
  onSavePdf?: (bytes: Uint8Array, fileName: string) => void;
  /** Notifies host app on PDF load/save errors. */
  onError?: (message: string) => void;
  onSaveImageToCanvas: (dataUrl: string, title: string, replaceItemId?: string) => void;
  onInsertAiResultToNotes: (title: string, markdown: string, equations: string[]) => void;
  onInsertAiResultToCanvas: (title: string, text: string) => void;
  onClose: () => void;
}

export const MediaPdfEditorModal: React.FC<MediaPdfEditorModalProps> = ({
  initialMode = 'pdf',
  initialImageDataUrl,
  initialImageTitle,
  initialCanvasItemId,
  embedded = false,
  initialPdfSource,
  permissionRole = 'redact',
  onChange,
  onSavePdf,
  onError,
  onSaveImageToCanvas,
  onInsertAiResultToNotes,
  onInsertAiResultToCanvas,
  onClose,
}) => {
  const [mode, setMode] = useState<StudioMode>(initialImageDataUrl ? 'image' : initialMode);
  const [docTitle, setDocTitle] = useState(initialImageTitle || 'Untitled Document');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  // PDF state
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfPages, setPdfPages] = useState<PdfPageEntry[]>([]);
  const [activePdfIdx, setActivePdfIdx] = useState(0);
  const [pdfPageText, setPdfPageText] = useState('');
  const [pageSizePt, setPageSizePt] = useState<{ w: number; h: number }>({ w: 612, h: 792 });
  const [detectedFonts, setDetectedFonts] = useState<ResolvedFontInfo[]>([]);
  const [originalReadOnly, setOriginalReadOnly] = useState(permissionRole === 'view');
  const [sourceFingerprint, setSourceFingerprint] = useState<string | null>(null);

  // Export / Document options state
  const [docOptionsOpen, setDocOptionsOpen] = useState(false);
  const [watermarkText, setWatermarkText] = useState('');
  const [headerFooterText, setHeaderFooterText] = useState('');
  const [batesPrefix, setBatesPrefix] = useState('');
  const [addPageNumbers, setAddPageNumbers] = useState(false);
  const [scrubMetadata, setScrubMetadata] = useState(false);
  const [metaAuthor, setMetaAuthor] = useState('');
  const [metaSubject, setMetaSubject] = useState('');
  const [metaKeywords, setMetaKeywords] = useState('');
  const [cropMarginPt, setCropMarginPt] = useState(0);
  const [resizePreset, setResizePreset] = useState<'keep' | 'letter' | 'a4' | 'legal' | 'a3'>('keep');
  const [grayscaleExport, setGrayscaleExport] = useState(false);
  const [compressExport, setCompressExport] = useState(true);
  const [deskewDeg, setDeskewDeg] = useState(0);
  const [flattenOnSave, setFlattenOnSave] = useState(false);
  const [flippedByKey, setFlippedByKey] = useState<Record<string, { h: boolean; v: boolean }>>({});
  const [allPageTexts, setAllPageTexts] = useState<string[]>([]);

  // Toolbox drawer, 40-tool suite, bookmarks, attachments, forms & connected tasks
  const [toolsOpen, setToolsOpen] = useState(false);
  const [suiteOpen, setSuiteOpen] = useState(false);
  const [moreBarOpen, setMoreBarOpen] = useState(false);
  const [moreMenuPos, setMoreMenuPos] = useState<{ top: number; right: number } | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const [toolsTab, setToolsTab] = useState<ToolsDrawerTab>('edit');
  const [bookmarks, setBookmarks] = useState<PdfBookmarkDraft[]>([]);
  const [attachments, setAttachments] = useState<PdfAttachmentDraft[]>([]);
  const [formFields, setFormFields] = useState<PdfFormFieldDraft[]>([]);
  const [tabOrderMode, setTabOrderMode] = useState<PdfTabOrderMode>('rows');
  const [existingAcroFields, setExistingAcroFields] = useState<Array<{ name: string; type: string; value: string }>>([]);
  const [lastExportedBytes, setLastExportedBytes] = useState<Uint8Array | null>(null);
  const [lastExportedName, setLastExportedName] = useState<string | null>(null);

  // Image state
  const [imageSrc, setImageSrc] = useState<string | null>(initialImageDataUrl || null);
  const [imageNaturalSize, setImageNaturalSize] = useState<{ w: number; h: number }>({ w: 960, h: 640 });
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(DEFAULT_ADJ);
  const [cropAspect, setCropAspect] = useState<'none' | '16:9' | '4:3' | '1:1' | '3:4'>('none');
  const [showFilters, setShowFilters] = useState(false);
  const [pagesOpen, setPagesOpen] = useState(false);

  // Shared editor viewport, upgraded Pen/Eraser, Text & Shape styling
  const [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<EditorTool>(permissionRole === 'view' ? 'select' : 'pen');
  const [color, setColor] = useState('#DC2626');
  const [shapeFillColor, setShapeFillColor] = useState<string>('transparent');
  const [strokeSize, setStrokeSize] = useState(3.5);
  const [penOpacity, setPenOpacity] = useState(1);
  const [penCap, setPenCap] = useState<'round' | 'square'>('round');
  const [eraserMode, setEraserMode] = useState<'segment' | 'stroke'>('segment');
  const [eraserSize, setEraserSize] = useState(22); // normalized to 1000px base width
  const [cursorNorm, setCursorNorm] = useState<Point | null>(null);
  const [textFontFamily, setTextFontFamily] = useState<TextFontFamily>('Helvetica');
  const [textBold, setTextBold] = useState(false);
  const [textItalic, setTextItalic] = useState(false);
  const [textSizePt, setTextSizePt] = useState(16);
  const [selectedStamp, setSelectedStamp] = useState('APPROVED');
  const [annotationsByKey, setAnnotationsByKey] = useState<Record<string, StudioAnnotation[]>>({});
  const [redoByKey, setRedoByKey] = useState<Record<string, StudioAnnotation[]>>({});
  const [draftAnno, setDraftAnno] = useState<StudioAnnotation | null>(null);
  const [pendingText, setPendingText] = useState<{
    id?: string; // present when re-editing an existing annotation inline
    x: number;
    y: number;
    w?: number;
    value: string;
    kind: 'text' | 'sticky';
    fontFamily?: TextFontFamily;
    fontSizePt?: number;
    bold?: boolean;
    italic?: boolean;
    color?: string;
    bgColor?: string;
    coverW?: number;
    coverH?: number;
    align?: 'left' | 'center' | 'right';
    letterSpacingPt?: number;
    lineHeightRatio?: number;
    inlineSource?: InlineTextEditSource;
    inlineOrigX?: number;
    inlineOrigY?: number;
    previewBgHex?: string;
  } | null>(null);
  const [pageTextRuns, setPageTextRuns] = useState<InlineTextSpan[]>([]);
  const [hoveredRunId, setHoveredRunId] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<{ x: number; y: number; url: string; label: string } | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Selection, snapping, units & numeric inspector state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [marqueeRect, setMarqueeRect] = useState<PdfRect | null>(null);
  const [unit, setUnit] = useState<PdfUnit>('pt');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [gridEnabled, setGridEnabled] = useState(false);
  const [aspectLock, setAspectLock] = useState(true);
  const [liveHud, setLiveHud] = useState<string | null>(null);
  const dragMoveRef = useRef<{
    startPt: Point;
    ids: string[];
    origMap: Record<string, StudioAnnotation>;
    moved: boolean;
  } | null>(null);
  const handleDragRef = useRef<{
    id: string;
    handle: 'start' | 'end' | 'nw' | 'ne' | 'sw' | 'se';
    orig: StudioAnnotation;
    origRect: PdfRect;
  } | null>(null);
  const marqueeStartRef = useRef<Point | null>(null);
  const lastClickRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const inlineTextRef = useRef<HTMLTextAreaElement | null>(null);
  const inlineToolbarFocusRef = useRef(false);
  const inlineOpenedAtRef = useRef(0);
  const inlineCancelledRef = useRef(false);
  const inlineCommittingRef = useRef(false);
  const [overlayDisplayW, setOverlayDisplayW] = useState(0);

  // Track unscaled overlay clientWidth so PDF point font sizes scale 1:1 with the rendered canvas
  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setOverlayDisplayW(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, pdfDoc, activePdfIdx]);

  // Reliably focus the direct inline text editor after pointerup finishes (prevents immediate blur dismiss)
  useEffect(() => {
    if (!pendingText) return;
    inlineOpenedAtRef.current = Date.now();
    inlineCancelledRef.current = false;
    inlineCommittingRef.current = false;
    const raf = requestAnimationFrame(() => {
      const el = inlineTextRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // ignore unsupported selectionRange
        }
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [pendingText?.id, pendingText?.x, pendingText?.y]);

  // Signature pad modal (Draw / Type / Upload-Camera)
  const [sigOpen, setSigOpen] = useState(false);
  const [sigTab, setSigTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedSig, setTypedSig] = useState('');
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigDrawingRef = useRef(false);
  const sigUploadRef = useRef<HTMLInputElement | null>(null);
  const placeImgInputRef = useRef<HTMLInputElement | null>(null);
  const [savedSignature, setSavedSignature] = useState<string | null>(null);

  // AI Deep Reader state
  const [aiOpen, setAiOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true));
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMode, setAiMode] = useState<DocReadMode>('full_ocr');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiResult, setAiResult] = useState<{
    markdown: string;
    extractedText: string;
    keyPoints: string[];
    equations: string[];
  } | null>(null);
  const [copiedAi, setCopiedAi] = useState(false);
  const [showCapMatrix, setShowCapMatrix] = useState(false);

  // Rendered base canvas (PDF page or filtered/transformed image)
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const isDrawingRef = useRef(false);

  const activeKey = mode === 'pdf' ? pdfPages[activePdfIdx]?.id || 'pdf-none' : 'image';
  const currentAnnotations = annotationsByKey[activeKey] || [];
  const currentRedo = redoByKey[activeKey] || [];
  const totalAnnotationCount = Object.values(annotationsByKey).reduce((sum, list) => sum + list.length, 0);

  const reportError = useCallback(
    (msg: string) => {
      setErrorMsg(msg);
      onError?.(msg);
    },
    [onError]
  );

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setErrorMsg(null);
    window.setTimeout(() => setStatusMsg((prev) => (prev === msg ? null : prev)), 2800);
  };

  const requestClose = useCallback(() => {
    if (dirty && !confirmDiscardOpen) {
      setConfirmDiscardOpen(true);
      return;
    }
    setConfirmDiscardOpen(false);
    onClose();
  }, [dirty, confirmDiscardOpen, onClose]);

  useEffect(() => {
    onChange?.({
      pageCount: mode === 'pdf' ? pdfPages.length : imageSrc ? 1 : 0,
      activePageIndex: activePdfIdx,
      annotationCount: totalAnnotationCount,
      dirty,
    });
  }, [mode, pdfPages.length, imageSrc, activePdfIdx, totalAnnotationCount, dirty, onChange]);

  // Load PDF file (supports File, Uint8Array, ArrayBuffer, or URL via host prop)
  const handleLoadPdf = useCallback(async (file: File) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const bytesCopy = new Uint8Array(buf.slice(0));
      const handle = await openPdfFile(file);
      const entries: PdfPageEntry[] = [];
      for (let i = 1; i <= handle.pageCount; i++) {
        const thumb = await renderPdfThumbnail(handle.doc, i, 150);
        entries.push({
          id: uid('pg'),
          sourcePageIndex: i - 1,
          rotation: 0,
          thumbnail: thumb,
          label: `Page ${i}`,
        });
      }
      setMode('pdf');
      setDocTitle(file.name.replace(/\.pdf$/i, '') || 'Document');
      setPdfBytes(bytesCopy);
      setPdfDoc(handle.doc);
      setPdfPages(entries);
      setActivePdfIdx(0);
      setAnnotationsByKey({});
      setRedoByKey({});
      setSelectedIds([]);
      setSnapGuides([]);
      setAiResult(null);
      setDirty(false);
      setConfirmDiscardOpen(false);
      setOriginalReadOnly(permissionRole === 'view');
      setSourceFingerprint(
        computeContentFingerprint(`${file.name}|${bytesCopy.byteLength}|${entries.length}|${bytesCopy.slice(0, 256).join(',')}`)
      );
      // Extract page text & existing AcroForm fields asynchronously for Find/Replace, Auto-Rename & Form Filling
      const texts: string[] = [];
      for (let i = 1; i <= handle.pageCount; i++) {
        try {
          const p = await handle.doc.getPage(i);
          const tc = await p.getTextContent();
          texts.push(
            tc.items
              .map((it) => ('str' in it ? it.str : ''))
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim()
          );
        } catch {
          texts.push('');
        }
      }
      setAllPageTexts(texts);
      try {
        const parsedLib = await PDFDocument.load(bytesCopy, { ignoreEncryption: true });
        const form = parsedLib.getForm();
        const found = form.getFields().map((f) => {
          const ctor = f.constructor.name;
          let value = '';
          try {
            const anyF = f as unknown as { getText?: () => string; isChecked?: () => boolean; getSelected?: () => string[] };
            if (typeof anyF.getText === 'function') value = anyF.getText() || '';
            else if (typeof anyF.isChecked === 'function') value = anyF.isChecked() ? 'true' : 'false';
            else if (typeof anyF.getSelected === 'function') value = (anyF.getSelected() || []).join(', ');
          } catch {
            value = '';
          }
          return { name: f.getName(), type: ctor.replace(/^PDF/, ''), value };
        });
        setExistingAcroFields(found);
      } catch {
        setExistingAcroFields([]);
      }
      notify(`Loaded ${entries.length} PDF page${entries.length === 1 ? '' : 's'} (Editable Copy ready)`);
    } catch (err) {
      reportError(formatFriendlyErrorLine(err, 'pdf'));
    } finally {
      setBusy(false);
    }
  }, [permissionRole, reportError]);

  useEffect(() => {
    if (!initialPdfSource) return;
    let cancelled = false;
    (async () => {
      try {
        let file: File;
        if (initialPdfSource instanceof File) {
          file = initialPdfSource;
        } else if (typeof initialPdfSource === 'string') {
          const res = await fetch(initialPdfSource);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          const name = initialPdfSource.split('/').pop()?.split('?')[0] || 'document.pdf';
          file = new File([blob], name.endsWith('.pdf') ? name : `${name}.pdf`, { type: 'application/pdf' });
        } else if (initialPdfSource instanceof Uint8Array) {
          const copy = new Uint8Array(initialPdfSource.byteLength);
          copy.set(initialPdfSource);
          file = new File([copy], 'document.pdf', { type: 'application/pdf' });
        } else {
          file = new File([new Uint8Array(initialPdfSource.slice(0))], 'document.pdf', { type: 'application/pdf' });
        }
        if (!cancelled) await handleLoadPdf(file);
      } catch (err) {
        if (!cancelled) reportError(formatFriendlyErrorLine(err, 'pdf'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialPdfSource, handleLoadPdf, reportError]);

  // Load Image file
  const handleLoadImage = async (file: File) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      setMode('image');
      setDocTitle(file.name.replace(/\.[^.]+$/, '') || 'Image');
      setImageSrc(dataUrl);
      setAdjustments(DEFAULT_ADJ);
      setCropAspect('none');
      setAnnotationsByKey((prev) => ({ ...prev, image: [] }));
      setAiResult(null);
      notify('Image loaded into Studio');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to open image.');
    } finally {
      setBusy(false);
    }
  };

  // Render active PDF page onto base canvas
  useEffect(() => {
    if (mode !== 'pdf') return;
    const entry = pdfPages[activePdfIdx];
    const canvas = baseCanvasRef.current;
    if (!canvas || !entry) return;

    let cancelled = false;
    (async () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (entry.sourcePageIndex === null || !pdfDoc) {
        // Blank inserted page (US Letter aspect)
        const isLandscape = entry.rotation % 180 !== 0;
        canvas.width = isLandscape ? 1188 : 918;
        canvas.height = isLandscape ? 918 : 1188;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#E5DFD3';
        ctx.lineWidth = 1;
        for (let y = 60; y < canvas.height - 40; y += 36) {
          ctx.beginPath();
          ctx.moveTo(48, y);
          ctx.lineTo(canvas.width - 48, y);
          ctx.stroke();
        }
        if (!cancelled) {
          setPdfPageText('');
          setPageTextRuns([]);
        }
        return;
      }

      try {
        const page = await pdfDoc.getPage(entry.sourcePageIndex + 1);
        const vp0 = page.getViewport({ scale: 1, rotation: (page.rotate + entry.rotation) % 360 });
        const targetW = 1040;
        const scale = Math.min(2.2, targetW / vp0.width);
        const vp = page.getViewport({ scale, rotation: (page.rotate + entry.rotation) % 360 });
        if (cancelled) return;
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

        const tc = await page.getTextContent();
        const extracted = tc.items
          .map((it) => ('str' in it ? it.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        const seenFonts = new Map<string, ResolvedFontInfo>();
        const styles = (tc as unknown as { styles?: Record<string, { fontFamily?: string }> }).styles || {};
        for (const key of Object.keys(styles)) {
          const raw = styles[key]?.fontFamily || key;
          const info = resolveFontMetadata(raw);
          if (info.cleanFamily && !seenFonts.has(info.cleanFamily)) {
            seenFonts.set(info.cleanFamily, info);
          }
        }
        let operatorList: { fnArray: number[]; argsArray: unknown[] } | undefined;
        try {
          const ol = await page.getOperatorList();
          operatorList = { fnArray: ol.fnArray, argsArray: ol.argsArray };
        } catch {
          operatorList = undefined;
        }
        const fontHints: Record<string, PdfJsFontHint> = {};
        for (const key of Object.keys(styles)) {
          try {
            const obj = (page as unknown as { commonObjs?: { has?: (k: string) => boolean; get: (k: string) => Record<string, unknown> | undefined } }).commonObjs;
            if (obj && (!obj.has || obj.has(key))) {
              const fd = obj.get(key);
              if (fd && typeof fd === 'object') {
                fontHints[key] = {
                  name: typeof fd.name === 'string' ? fd.name : undefined,
                  bold: typeof fd.bold === 'boolean' ? fd.bold : undefined,
                  italic: typeof fd.italic === 'boolean' ? fd.italic : undefined,
                  isSerifFont: typeof fd.isSerifFont === 'boolean' ? fd.isSerifFont : undefined,
                  isMonospace: typeof fd.isMonospace === 'boolean' ? fd.isMonospace : undefined,
                };
              }
            }
          } catch {
            // commonObj may not be resolved on synthetic/fallback fonts
          }
        }
        const embeddedFontNames =
          pdfBytes && entry.sourcePageIndex !== null
            ? await extractPdfPageFontNames(pdfBytes, entry.sourcePageIndex)
            : [];
        if (!cancelled) {
          setPageSizePt({ w: Number(vp0.width.toFixed(2)), h: Number(vp0.height.toFixed(2)) });
          setPdfPageText(extracted);
          setDetectedFonts(Array.from(seenFonts.values()).slice(0, 6));
          setPageTextRuns(
            extractColorAwareTextSpans(
              tc.items as Array<{ str?: string; transform?: number[]; width?: number; height?: number; fontName?: string }>,
              styles as Record<string, { fontFamily?: string; ascent?: number; descent?: number }>,
              vp0.width,
              vp0.height,
              {
                operatorList,
                embeddedFontNames,
                fontHints,
                convertPoint: (xPt, yPt) => vp0.convertToViewportPoint(xPt, yPt) as [number, number],
              }
            )
          );
        }
      } catch (err) {
        console.error(err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode, pdfDoc, pdfPages, activePdfIdx]);

  // Render active Image with adjustments & transforms onto base canvas
  useEffect(() => {
    if (mode !== 'image' || !imageSrc) return;
    const canvas = baseCanvasRef.current;
    if (!canvas) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setImageNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      const rot = ((adjustments.rotation % 360) + 360) % 360;
      const swap = rot === 90 || rot === 270;
      let drawW = swap ? img.naturalHeight : img.naturalWidth;
      let drawH = swap ? img.naturalWidth : img.naturalHeight;

      // Limit max canvas dimension for crisp performance
      const maxDim = 1400;
      if (Math.max(drawW, drawH) > maxDim) {
        const s = maxDim / Math.max(drawW, drawH);
        drawW = Math.round(drawW * s);
        drawH = Math.round(drawH * s);
      }

      canvas.width = Math.max(1, drawW);
      canvas.height = Math.max(1, drawH);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      const filterParts = [
        `brightness(${adjustments.brightness}%)`,
        `contrast(${adjustments.contrast}%)`,
        `saturate(${adjustments.saturate}%)`,
        adjustments.grayscale ? 'grayscale(100%)' : '',
        adjustments.sepia ? 'sepia(100%)' : '',
        adjustments.invert ? 'invert(100%)' : '',
      ].filter(Boolean);
      ctx.filter = filterParts.join(' ');
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.scale(adjustments.flipH ? -1 : 1, adjustments.flipV ? -1 : 1);
      const iw = swap ? canvas.height : canvas.width;
      const ih = swap ? canvas.width : canvas.height;
      ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
      ctx.restore();
    };
    img.src = imageSrc;
  }, [mode, imageSrc, adjustments]);

  const applyCropPreset = () => {
    if (cropAspect === 'none' || !baseCanvasRef.current) return;
    const srcCanvas = baseCanvasRef.current;
    const [rw, rh] = cropAspect.split(':').map(Number);
    const targetRatio = rw / rh;
    const curRatio = srcCanvas.width / srcCanvas.height;
    let cw = srcCanvas.width;
    let ch = srcCanvas.height;
    if (curRatio > targetRatio) {
      cw = Math.round(ch * targetRatio);
    } else {
      ch = Math.round(cw / targetRatio);
    }
    const sx = Math.round((srcCanvas.width - cw) / 2);
    const sy = Math.round((srcCanvas.height - ch) / 2);
    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, cw, ch);
    setImageSrc(out.toDataURL('image/png'));
    setAdjustments(DEFAULT_ADJ);
    setCropAspect('none');
    notify(`Cropped to ${cropAspect}`);
  };

  // Push annotation helper
  const pushAnnotation = useCallback(
    (anno: StudioAnnotation) => {
      setAnnotationsByKey((prev) => ({ ...prev, [activeKey]: [...(prev[activeKey] || []), anno] }));
      setRedoByKey((prev) => ({ ...prev, [activeKey]: [] }));
      setDirty(true);
    },
    [activeKey]
  );

  const handleUndo = useCallback(() => {
    setAnnotationsByKey((prev) => {
      const list = prev[activeKey] || [];
      if (list.length === 0) return prev;
      const last = list[list.length - 1];
      setRedoByKey((rp) => ({ ...rp, [activeKey]: [...(rp[activeKey] || []), last] }));
      return { ...prev, [activeKey]: list.slice(0, -1) };
    });
    setDirty(true);
  }, [activeKey]);

  const handleRedo = useCallback(() => {
    setRedoByKey((rp) => {
      const list = rp[activeKey] || [];
      if (list.length === 0) return rp;
      const last = list[list.length - 1];
      setAnnotationsByKey((ap) => ({ ...ap, [activeKey]: [...(ap[activeKey] || []), last] }));
      return { ...rp, [activeKey]: list.slice(0, -1) };
    });
    setDirty(true);
  }, [activeKey]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const drop = new Set(selectedIds);
    setAnnotationsByKey((prev) => ({
      ...prev,
      [activeKey]: (prev[activeKey] || []).filter((a) => !drop.has(a.id)),
    }));
    setSelectedIds([]);
    setDirty(true);
  }, [activeKey, selectedIds]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const sel = new Set(selectedIds);
    const copies: StudioAnnotation[] = [];
    setAnnotationsByKey((prev) => {
      const list = prev[activeKey] || [];
      for (const a of list) {
        if (!sel.has(a.id)) continue;
        const cloned = translateAnnotation({ ...a, id: uid('ann') }, 0.02, 0.02);
        copies.push(cloned);
      }
      return copies.length ? { ...prev, [activeKey]: [...list, ...copies] } : prev;
    });
    if (copies.length) {
      setSelectedIds(copies.map((c) => c.id));
      setDirty(true);
      notify(`Duplicated ${copies.length} item${copies.length > 1 ? 's' : ''}`);
    }
  }, [activeKey, selectedIds]);

  const commitPendingText = useCallback(() => {
    if (!pendingText || inlineCancelledRef.current || inlineCommittingRef.current) return;
    inlineCommittingRef.current = true;
    const trimmed = pendingText.value.replace(/\s+$/g, '');
    if (!trimmed.trim()) {
      setPendingText(null);
      return;
    }
    const fontFamily = pendingText.fontFamily || textFontFamily;
    const fontSize = pendingText.kind === 'sticky' ? 16 : (pendingText.fontSizePt ?? textSizePt);
    const bold = pendingText.bold ?? textBold;
    const italic = pendingText.italic ?? textItalic;
    const textColor = normalizeHexColor(pendingText.color || color, '#111827');
    const align = pendingText.align || 'left';
    const letterSpacingPt = pendingText.letterSpacingPt ?? pendingText.inlineSource?.letterSpacingPt;
    const lineHeightRatio = pendingText.lineHeightRatio ?? pendingText.inlineSource?.lineHeightRatio;
    if (pendingText.inlineSource) {
      const liveW = overlayRef.current?.clientWidth || overlayDisplayW || 0;
      const effPtToPx = liveW > 0 && pageSizePt.w > 0 ? liveW / pageSizePt.w : 1040 / Math.max(1, pageSizePt.w);
      console.info('[InlineTextEdit] Submitted edit', {
        originalText: pendingText.inlineSource.originalText,
        newText: trimmed,
        rawFontName: pendingText.inlineSource.rawFontName,
        normalizedFontName: pendingText.inlineSource.normalizedFontName,
        isSubsetted: pendingText.inlineSource.isSubsetted,
        mappedFont: { family: fontFamily, bold, italic },
        fontSizePt: fontSize,
        renderedCssPx: Number((fontSize * effPtToPx).toFixed(2)),
        colorHex: textColor,
        align,
        letterSpacingPt,
        lineHeightRatio,
        ascentRatio: pendingText.inlineSource.ascentRatio,
        originPdfPt: { x: pendingText.inlineSource.originXPt, y: pendingText.inlineSource.originYPt },
        bboxNorm: {
          x: Number(pendingText.x.toFixed(4)),
          y: Number(pendingText.y.toFixed(4)),
          w: Number((pendingText.coverW ?? 0).toFixed(4)),
          h: Number((pendingText.coverH ?? 0).toFixed(4)),
        },
        bboxPdfPt: {
          x: Number((pendingText.x * pageSizePt.w).toFixed(2)),
          y: Number((pageSizePt.h - pendingText.y * pageSizePt.h).toFixed(2)),
          w: Number(pendingText.inlineSource.widthPt.toFixed(2)),
          h: Number(pendingText.inlineSource.heightPt.toFixed(2)),
        },
        ptToPxScale: Number(effPtToPx.toFixed(4)),
        overlayWidthPx: liveW,
        pageSizePt,
        zoom,
      });
    }
    if (pendingText.id) {
      setAnnotationsByKey((prev) => ({
        ...prev,
        [activeKey]: (prev[activeKey] || []).map((a) =>
          a.id === pendingText.id && (a.kind === 'text' || a.kind === 'sticky')
            ? {
                ...a,
                text: trimmed,
                color: textColor,
                fontSize,
                fontFamily,
                bold,
                italic,
                bgColor: pendingText.inlineSource ? undefined : pendingText.bgColor,
                coverW: pendingText.coverW ?? a.coverW,
                coverH: pendingText.coverH ?? a.coverH,
                align,
                letterSpacingPt: letterSpacingPt ?? a.letterSpacingPt,
                lineHeightRatio: lineHeightRatio ?? a.lineHeightRatio,
                inlineSource: pendingText.inlineSource ?? a.inlineSource,
                inlineOrigX: pendingText.inlineOrigX ?? a.inlineOrigX,
                inlineOrigY: pendingText.inlineOrigY ?? a.inlineOrigY,
                previewBgHex: pendingText.previewBgHex ?? a.previewBgHex,
              }
            : a
        ),
      }));
      setDirty(true);
    } else {
      pushAnnotation({
        id: uid('ann'),
        kind: pendingText.kind,
        text: trimmed,
        color: textColor,
        x: pendingText.x,
        y: pendingText.y,
        fontSize,
        fontFamily,
        bold,
        italic,
        bgColor: pendingText.inlineSource ? undefined : pendingText.bgColor,
        coverW: pendingText.coverW,
        coverH: pendingText.coverH,
        align,
        letterSpacingPt,
        lineHeightRatio,
        inlineSource: pendingText.inlineSource,
        inlineOrigX: pendingText.inlineOrigX,
        inlineOrigY: pendingText.inlineOrigY,
        previewBgHex: pendingText.previewBgHex,
      });
    }
    setPendingText(null);
  }, [activeKey, color, overlayDisplayW, pageSizePt, pendingText, textBold, textFontFamily, textItalic, textSizePt, zoom]);

  const handleClearAnnotations = () => {
    setAnnotationsByKey((prev) => ({ ...prev, [activeKey]: [] }));
    setRedoByKey((prev) => ({ ...prev, [activeKey]: [] }));
    setSelectedIds([]);
    setDirty(true);
  };

  // Clear selection when changing active page
  useEffect(() => {
    setSelectedIds([]);
    setSnapGuides([]);
    setMarqueeRect(null);
    setLiveHud(null);
  }, [activeKey]);

  // Session-scoped keyboard shortcuts (Undo/Redo, Escape, Delete, Arrow nudging)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape') {
        if (suiteOpen) {
          setSuiteOpen(false);
          return;
        }
        if (pendingText) {
          inlineCancelledRef.current = true;
          setPendingText(null);
          return;
        }
        if (showCapMatrix) {
          setShowCapMatrix(false);
          return;
        }
        if (sigOpen) {
          setSigOpen(false);
          return;
        }
        if (moreBarOpen) {
          setMoreBarOpen(false);
          return;
        }
        if (docOptionsOpen) {
          setDocOptionsOpen(false);
          return;
        }
        if (selectedIds.length > 0) {
          setSelectedIds([]);
          return;
        }
        if (confirmDiscardOpen) {
          setConfirmDiscardOpen(false);
          return;
        }
        requestClose();
        return;
      }
      if (isTyping) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd' && selectedIds.length > 0 && !originalReadOnly) {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0 && !originalReadOnly) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) &&
        selectedIds.length > 0 &&
        !originalReadOnly
      ) {
        e.preventDefault();
        const stepPt = e.shiftKey ? 10 : 1;
        const dx = (e.key === 'ArrowRight' ? stepPt : e.key === 'ArrowLeft' ? -stepPt : 0) / Math.max(1, pageSizePt.w);
        const dy = (e.key === 'ArrowDown' ? stepPt : e.key === 'ArrowUp' ? -stepPt : 0) / Math.max(1, pageSizePt.h);
        const sel = new Set(selectedIds);
        setAnnotationsByKey((prev) => {
          const nextList = (prev[activeKey] || []).map((a) => (sel.has(a.id) ? translateAnnotation(a, dx, dy) : a));
          const first = nextList.find((a) => sel.has(a.id));
          if (first) {
            const r = getAnnotationNormRect(first);
            const ux = convertPdfUnit(r.x * pageSizePt.w, 'pt', unit).toFixed(unit === 'pt' ? 0 : 2);
            const uy = convertPdfUnit(r.y * pageSizePt.h, 'pt', unit).toFixed(unit === 'pt' ? 0 : 2);
            setLiveHud(`X: ${ux}${unit}  Y: ${uy}${unit}`);
          }
          return { ...prev, [activeKey]: nextList };
        });
        setDirty(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeKey,
    confirmDiscardOpen,
    docOptionsOpen,
    moreBarOpen,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleRedo,
    handleUndo,
    originalReadOnly,
    pageSizePt.h,
    pageSizePt.w,
    pendingText,
    requestClose,
    selectedIds,
    showCapMatrix,
    sigOpen,
    suiteOpen,
    unit,
  ]);

  // Pointer drawing handlers on normalized overlay
  const getNormPoint = (e: React.PointerEvent): Point => {
    const el = overlayRef.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height))),
    };
  };

  // Precision Eraser (Segment split OR Whole-Stroke removal)
  const eraseAt = (pt: Point) => {
    const radius = Math.max(0.008, eraserSize / 1000);
    setAnnotationsByKey((prev) => {
      const list = prev[activeKey] || [];
      let changed = false;
      const next: StudioAnnotation[] = [];
      for (const a of list) {
        if (a.kind === 'stroke') {
          if (eraserMode === 'segment') {
            if (strokeIntersectsBrush(a.points, pt, radius)) {
              changed = true;
              const pieces = eraseStrokeSegments(a.points, pt, radius);
              for (const piece of pieces) {
                next.push({ ...a, id: uid('ann'), points: piece });
              }
            } else {
              next.push(a);
            }
          } else {
            if (strokeIntersectsBrush(a.points, pt, radius)) {
              changed = true;
            } else {
              next.push(a);
            }
          }
        } else if (a.kind === 'shape') {
          const minX = Math.min(a.x1, a.x2) - radius;
          const maxX = Math.max(a.x1, a.x2) + radius;
          const minY = Math.min(a.y1, a.y2) - radius;
          const maxY = Math.max(a.y1, a.y2) + radius;
          if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
            changed = true;
          } else {
            next.push(a);
          }
        } else if (a.kind === 'signature' || a.kind === 'link') {
          if (pt.x >= a.x - radius && pt.x <= a.x + a.w + radius && pt.y >= a.y - radius && pt.y <= a.y + a.h + radius) {
            changed = true;
          } else {
            next.push(a);
          }
        } else {
          if (Math.hypot(a.x - pt.x, a.y - pt.y) <= Math.max(radius * 1.4, 0.04)) {
            changed = true;
          } else {
            next.push(a);
          }
        }
      }
      return changed ? { ...prev, [activeKey]: next } : prev;
    });
    setDirty(true);
  };

  const onOverlayPointerDown = (e: React.PointerEvent) => {
    if (pendingText || pendingLink) return;
    const pt = getNormPoint(e);
    setCursorNorm(pt);
    if (tool === 'select') {
      const hitItems = currentAnnotations.map((a, idx) => ({
        id: a.id,
        rect: getAnnotationNormRect(a),
        zIndex: idx,
      }));
      const hits = hitTestItems(hitItems, pt, 0.012);
      if (hits.length > 0) {
        const last = lastClickRef.current;
        const isRepeatClick =
          last &&
          Math.hypot(last.x - pt.x, last.y - pt.y) < 0.015 &&
          Date.now() - last.time < 900 &&
          hits.length > 1;
        lastClickRef.current = { x: pt.x, y: pt.y, time: Date.now() };
        const picked = isRepeatClick
          ? cycleOverlappingHit(hits, selectedIds[0] || null)
          : hits[0];
        if (!picked) return;
        let nextSel: string[];
        if (e.shiftKey) {
          nextSel = selectedIds.includes(picked.id)
            ? selectedIds.filter((id) => id !== picked.id)
            : [...selectedIds, picked.id];
        } else {
          nextSel = selectedIds.includes(picked.id) ? selectedIds : [picked.id];
        }
        setSelectedIds(nextSel);
        if (!originalReadOnly && permissionRole !== 'view') {
          const origMap: Record<string, StudioAnnotation> = {};
          for (const a of currentAnnotations) {
            if (nextSel.includes(a.id)) origMap[a.id] = a;
          }
          dragMoveRef.current = { startPt: pt, ids: nextSel, origMap, moved: false };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }
        return;
      }
      if (!e.shiftKey) setSelectedIds([]);
      marqueeStartRef.current = pt;
      setMarqueeRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (originalReadOnly) {
      notify('Viewing Original (read-only). Toggle "Editable Copy" to annotate.');
      return;
    }
    if (!canUsePdfTool(permissionRole, tool)) {
      notify(`Role "${permissionRole}" cannot use the ${tool} tool.`);
      return;
    }
    const sampleCanvasBgHex = (nx: number, ny: number): string => {
      const c = baseCanvasRef.current;
      if (!c || c.width < 2 || c.height < 2) return '#FFFFFF';
      const ctx = c.getContext('2d');
      if (!ctx) return '#FFFFFF';
      try {
        const px = Math.max(0, Math.min(c.width - 1, Math.floor(nx * c.width)));
        const py = Math.max(0, Math.min(c.height - 1, Math.floor(ny * c.height)));
        const d = ctx.getImageData(px, py, 1, 1).data;
        const hx = (v: number) => v.toString(16).padStart(2, '0');
        return `#${hx(d[0])}${hx(d[1])}${hx(d[2])}`;
      } catch {
        return '#FFFFFF';
      }
    };

    const openInlineEditForSpan = (hitRun: InlineTextSpan) => {
      inlineOpenedAtRef.current = Date.now();
      inlineCancelledRef.current = false;
      inlineCommittingRef.current = false;
      const normalizedColor = normalizeHexColor(hitRun.colorHex || '#111827', '#111827');
      const source: InlineTextEditSource = {
        originalText: hitRun.text,
        originXPt: hitRun.originXPt,
        originYPt: hitRun.originYPt,
        widthPt: hitRun.widthPt,
        heightPt: hitRun.heightPt,
        fontSizePt: hitRun.fontSizePt,
        rawFontName: hitRun.rawFontName,
        normalizedFontName: hitRun.normalizedFontName,
        isSubsetted: hitRun.isSubsetted,
        colorHex: normalizedColor,
        ascentRatio: hitRun.ascentRatio,
        opOccurrence: hitRun.opOccurrence,
        letterSpacingPt: hitRun.letterSpacingPt,
        lineHeightRatio: hitRun.lineHeightRatio,
      };
      setPendingText({
        x: hitRun.x,
        y: hitRun.y,
        w: Math.max(hitRun.w, 0.14),
        value: hitRun.text,
        kind: 'text',
        fontFamily: hitRun.fontFamily,
        fontSizePt: hitRun.fontSizePt,
        bold: hitRun.bold,
        italic: hitRun.italic,
        color: normalizedColor,
        coverW: hitRun.w,
        coverH: hitRun.h,
        align: 'left',
        letterSpacingPt: hitRun.letterSpacingPt,
        lineHeightRatio: hitRun.lineHeightRatio,
        inlineSource: source,
        inlineOrigX: hitRun.x,
        inlineOrigY: hitRun.y,
        previewBgHex: sampleCanvasBgHex(Math.max(0.002, hitRun.x - 0.004), hitRun.y + hitRun.h * 0.5),
      });
    };

    if (tool === 'text' || tool === 'sticky') {
      // Inline Text Edit: clicking an existing PDF text span opens a native inline input in place
      if (tool === 'text' && mode === 'pdf' && pageTextRuns.length > 0) {
        const hitRun = pageTextRuns.find(
          (r) => pt.x >= r.x - 0.004 && pt.x <= r.x + r.w + 0.006 && pt.y >= r.y - 0.004 && pt.y <= r.y + r.h + 0.004
        );
        if (hitRun) {
          openInlineEditForSpan(hitRun);
          return;
        }
      }
      inlineOpenedAtRef.current = Date.now();
      setPendingText({
        x: pt.x,
        y: pt.y,
        value: '',
        kind: tool,
        fontFamily: textFontFamily,
        fontSizePt: tool === 'sticky' ? 16 : textSizePt,
        bold: textBold,
        italic: textItalic,
        color,
      });
      return;
    }
    if (tool === 'edit_text') {
      const hitRun = pageTextRuns.find(
        (r) => pt.x >= r.x - 0.006 && pt.x <= r.x + r.w + 0.008 && pt.y >= r.y - 0.005 && pt.y <= r.y + r.h + 0.005
      );
      if (hitRun) {
        openInlineEditForSpan(hitRun);
      } else {
        inlineOpenedAtRef.current = Date.now();
        setPendingText({
          x: pt.x,
          y: pt.y,
          value: '',
          kind: 'text',
          fontFamily: textFontFamily,
          fontSizePt: textSizePt,
          bold: textBold,
          italic: textItalic,
          color,
        });
      }
      return;
    }
    if (tool === 'link') {
      setLinkError(null);
      setPendingLink({ x: pt.x, y: pt.y, url: 'https://', label: 'Link' });
      return;
    }
    if (tool === 'checkmark') {
      pushAnnotation({
        id: uid('ann'),
        kind: 'text',
        text: '✓',
        color: '#059669',
        x: pt.x,
        y: pt.y,
        fontSize: Math.max(20, textSizePt * 1.4),
        fontFamily: 'Helvetica',
        bold: true,
      });
      return;
    }
    if (tool === 'image') {
      placeImgInputRef.current?.click();
      return;
    }
    if (tool === 'stamp') {
      pushAnnotation({
        id: uid('ann'),
        kind: 'stamp',
        text: selectedStamp,
        color:
          selectedStamp === 'APPROVED' || selectedStamp === 'EXCELLENT'
            ? '#059669'
            : selectedStamp === 'CONFIDENTIAL' || selectedStamp === 'URGENT'
              ? '#DC2626'
              : '#1F5673',
        x: Math.max(0.05, Math.min(0.75, pt.x - 0.09)),
        y: Math.max(0.05, Math.min(0.92, pt.y - 0.02)),
        fontSize: 22,
      });
      return;
    }
    if (tool === 'signature') {
      if (!savedSignature) {
        setSigOpen(true);
        return;
      }
      pushAnnotation({
        id: uid('ann'),
        kind: 'signature',
        dataUrl: savedSignature,
        x: Math.max(0.04, Math.min(0.72, pt.x - 0.12)),
        y: Math.max(0.04, Math.min(0.86, pt.y - 0.05)),
        w: 0.24,
        h: 0.09,
      });
      return;
    }
    if (tool === 'eraser') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      eraseAt(pt);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    if (tool === 'pen' || tool === 'highlighter') {
      setDraftAnno({
        id: uid('ann'),
        kind: 'stroke',
        tool,
        color: tool === 'highlighter' ? (color === '#1F2937' ? '#FACC15' : color) : color,
        width: tool === 'highlighter' ? strokeSize * 5.2 : strokeSize,
        opacity: tool === 'highlighter' ? 0.36 : penOpacity,
        cap: tool === 'highlighter' ? 'square' : penCap,
        points: [pt],
      });
    } else if (
      tool === 'rect' ||
      tool === 'ellipse' ||
      tool === 'line' ||
      tool === 'arrow' ||
      tool === 'redact' ||
      tool === 'whiteout' ||
      tool === 'strikethrough'
    ) {
      setDraftAnno({
        id: uid('ann'),
        kind: 'shape',
        shape: tool,
        color: tool === 'redact' ? '#09090B' : tool === 'whiteout' ? '#FFFFFF' : color,
        fillColor: tool === 'whiteout' ? '#FFFFFF' : shapeFillColor !== 'transparent' ? shapeFillColor : undefined,
        width: strokeSize,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      });
    }
  };

  const startHandleDrag = (
    e: React.PointerEvent,
    a: StudioAnnotation,
    handle: 'start' | 'end' | 'nw' | 'ne' | 'sw' | 'se'
  ) => {
    e.stopPropagation();
    if (originalReadOnly || permissionRole === 'view') return;
    handleDragRef.current = { id: a.id, handle, orig: a, origRect: getAnnotationNormRect(a) };
    overlayRef.current?.setPointerCapture(e.pointerId);
  };

  const onOverlayPointerMove = (e: React.PointerEvent) => {
    const pt = getNormPoint(e);
    setCursorNorm(pt);
    const aspectY = pageSizePt.h / Math.max(1, pageSizePt.w);
    if (handleDragRef.current) {
      const hd = handleDragRef.current;
      const orig = hd.orig;
      if (orig.kind === 'shape' && (hd.handle === 'start' || hd.handle === 'end')) {
        const anchor = hd.handle === 'start' ? { x: orig.x2, y: orig.y2 } : { x: orig.x1, y: orig.y1 };
        const nextPt = e.shiftKey ? snapLineAngle(anchor, pt, 15, aspectY) : pt;
        const angleDeg = Math.round(
          (Math.atan2((nextPt.y - anchor.y) * aspectY, nextPt.x - anchor.x) * 180) / Math.PI
        );
        const lenPt = Math.round(
          Math.hypot((nextPt.x - anchor.x) * pageSizePt.w, (nextPt.y - anchor.y) * pageSizePt.h)
        );
        setLiveHud(`${lenPt}pt  ${angleDeg}°${e.shiftKey ? ' (snap)' : ''}`);
        setAnnotationsByKey((prev) => ({
          ...prev,
          [activeKey]: (prev[activeKey] || []).map((a) => {
            if (a.id !== hd.id || a.kind !== 'shape') return a;
            return hd.handle === 'start'
              ? { ...a, x1: nextPt.x, y1: nextPt.y }
              : { ...a, x2: nextPt.x, y2: nextPt.y };
          }),
        }));
        setDirty(true);
        return;
      }
      if (hd.handle === 'nw' || hd.handle === 'ne' || hd.handle === 'sw' || hd.handle === 'se') {
        const r = hd.origRect;
        let x1 = r.x;
        let y1 = r.y;
        let x2 = r.x + r.w;
        let y2 = r.y + r.h;
        if (hd.handle.includes('w')) x1 = Math.min(x2 - 0.015, pt.x);
        if (hd.handle.includes('e')) x2 = Math.max(x1 + 0.015, pt.x);
        if (hd.handle.includes('n')) y1 = Math.min(y2 - 0.015, pt.y);
        if (hd.handle.includes('s')) y2 = Math.max(y1 + 0.015, pt.y);
        const nextRect: PdfRect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        setLiveHud(
          `${Math.round(nextRect.w * pageSizePt.w)}×${Math.round(nextRect.h * pageSizePt.h)}pt`
        );
        setAnnotationsByKey((prev) => ({
          ...prev,
          [activeKey]: (prev[activeKey] || []).map((a) =>
            a.id === hd.id ? applyNormRectToAnnotation(a, nextRect) : a
          ),
        }));
        setDirty(true);
        return;
      }
    }
    if (tool === 'select') {
      if (dragMoveRef.current) {
        const drag = dragMoveRef.current;
        let dx = pt.x - drag.startPt.x;
        let dy = pt.y - drag.startPt.y;
        const primaryOrig = drag.origMap[drag.ids[0]];
        if (snapEnabled && primaryOrig && drag.ids.length === 1) {
          const rNorm = getAnnotationNormRect(primaryOrig);
          const movingPt: PdfRect = {
            x: (rNorm.x + dx) * pageSizePt.w,
            y: (rNorm.y + dy) * pageSizePt.h,
            w: rNorm.w * pageSizePt.w,
            h: rNorm.h * pageSizePt.h,
          };
          const sibs = currentAnnotations
            .filter((a) => !drag.ids.includes(a.id))
            .map((a) => {
              const rn = getAnnotationNormRect(a);
              return { x: rn.x * pageSizePt.w, y: rn.y * pageSizePt.h, w: rn.w * pageSizePt.w, h: rn.h * pageSizePt.h };
            });
          const snapRes = computeSnapAndGuides(movingPt, sibs, {
            width: pageSizePt.w,
            height: pageSizePt.h,
            margin: 36,
            gridStep: gridEnabled ? 18 : 0,
            threshold: 6,
          });
          dx = snapRes.snapped.x / pageSizePt.w - rNorm.x;
          dy = snapRes.snapped.y / pageSizePt.h - rNorm.y;
          setSnapGuides(snapRes.guides);
          setLiveHud(
            `X: ${convertPdfUnit(snapRes.snapped.x, 'pt', unit).toFixed(unit === 'pt' ? 0 : 2)}${unit}  Y: ${convertPdfUnit(snapRes.snapped.y, 'pt', unit).toFixed(unit === 'pt' ? 0 : 2)}${unit}`
          );
        } else {
          setSnapGuides([]);
        }
        if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) drag.moved = true;
        setAnnotationsByKey((prev) => ({
          ...prev,
          [activeKey]: (prev[activeKey] || []).map((a) =>
            drag.origMap[a.id] ? translateAnnotation(drag.origMap[a.id], dx, dy) : a
          ),
        }));
        return;
      }
      if (marqueeStartRef.current) {
        const s = marqueeStartRef.current;
        setMarqueeRect({
          x: Math.min(s.x, pt.x),
          y: Math.min(s.y, pt.y),
          w: Math.abs(pt.x - s.x),
          h: Math.abs(pt.y - s.y),
        });
        return;
      }
      return;
    }
    if (!isDrawingRef.current) return;
    if (tool === 'eraser') {
      eraseAt(pt);
      return;
    }
    setDraftAnno((prev) => {
      if (!prev) return null;
      if (prev.kind === 'stroke') {
        const last = prev.points[prev.points.length - 1];
        if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.0025) return prev;
        return { ...prev, points: [...prev.points, pt] };
      }
      if (prev.kind === 'shape') {
        const isLinear = prev.shape === 'line' || prev.shape === 'arrow' || prev.shape === 'strikethrough';
        const endPt =
          isLinear && (e.shiftKey || prev.shape === 'strikethrough')
            ? prev.shape === 'strikethrough'
              ? { x: pt.x, y: prev.y1 }
              : snapLineAngle({ x: prev.x1, y: prev.y1 }, pt, 15, aspectY)
            : pt;
        if (isLinear) {
          const deg = Math.round((Math.atan2((endPt.y - prev.y1) * aspectY, endPt.x - prev.x1) * 180) / Math.PI);
          const len = Math.round(Math.hypot((endPt.x - prev.x1) * pageSizePt.w, (endPt.y - prev.y1) * pageSizePt.h));
          setLiveHud(`${len}pt  ${deg}°`);
        }
        return { ...prev, x2: endPt.x, y2: endPt.y };
      }
      return prev;
    });
  };

  const onOverlayPointerUp = () => {
    if (handleDragRef.current) {
      handleDragRef.current = null;
      setLiveHud(null);
      return;
    }
    if (tool === 'select') {
      if (dragMoveRef.current) {
        if (dragMoveRef.current.moved) setDirty(true);
        dragMoveRef.current = null;
        setSnapGuides([]);
        setLiveHud(null);
      }
      if (marqueeStartRef.current && marqueeRect) {
        if (marqueeRect.w > 0.01 || marqueeRect.h > 0.01) {
          const hitItems = currentAnnotations.map((a, idx) => ({
            id: a.id,
            rect: getAnnotationNormRect(a),
            zIndex: idx,
          }));
          const found = getItemsInMarquee(hitItems, marqueeRect).map((it) => it.id);
          setSelectedIds(found);
        }
        marqueeStartRef.current = null;
        setMarqueeRect(null);
      }
      return;
    }
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    setLiveHud(null);
    if (draftAnno) {
      if (draftAnno.kind === 'stroke' && draftAnno.points.length >= 2) {
        pushAnnotation(draftAnno);
      } else if (
        draftAnno.kind === 'shape' &&
        (Math.abs(draftAnno.x2 - draftAnno.x1) > 0.008 || Math.abs(draftAnno.y2 - draftAnno.y1) > 0.008)
      ) {
        pushAnnotation(draftAnno);
      }
      setDraftAnno(null);
    }
  };

  const handleAlignSelected = (alignment: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom') => {
    if (selectedIds.length < 2) return;
    const selItems = currentAnnotations
      .filter((a) => selectedIds.includes(a.id))
      .map((a, idx) => ({ id: a.id, rect: getAnnotationNormRect(a), zIndex: idx }));
    const aligned = new Map(alignBoxes(selItems, alignment).map((it) => [it.id, it.rect]));
    setAnnotationsByKey((prev) => ({
      ...prev,
      [activeKey]: (prev[activeKey] || []).map((a) => {
        const nextRect = aligned.get(a.id);
        return nextRect ? applyNormRectToAnnotation(a, nextRect) : a;
      }),
    }));
    setDirty(true);
  };

  const handleDistributeSelected = (axis: 'x' | 'y') => {
    if (selectedIds.length < 3) return;
    const selItems = currentAnnotations
      .filter((a) => selectedIds.includes(a.id))
      .map((a, idx) => ({ id: a.id, rect: getAnnotationNormRect(a), zIndex: idx }));
    const dist = new Map(distributeBoxes(selItems, axis).map((it) => [it.id, it.rect]));
    setAnnotationsByKey((prev) => ({
      ...prev,
      [activeKey]: (prev[activeKey] || []).map((a) => {
        const nextRect = dist.get(a.id);
        return nextRect ? applyNormRectToAnnotation(a, nextRect) : a;
      }),
    }));
    setDirty(true);
  };

  const handleZOrderSelected = (dir: 'up' | 'down') => {
    if (selectedIds.length === 0) return;
    const sel = new Set(selectedIds);
    setAnnotationsByKey((prev) => {
      const list = [...(prev[activeKey] || [])];
      if (dir === 'up') {
        for (let i = list.length - 2; i >= 0; i--) {
          if (sel.has(list[i].id) && !sel.has(list[i + 1].id)) {
            [list[i], list[i + 1]] = [list[i + 1], list[i]];
          }
        }
      } else {
        for (let i = 1; i < list.length; i++) {
          if (sel.has(list[i].id) && !sel.has(list[i - 1].id)) {
            [list[i], list[i - 1]] = [list[i - 1], list[i]];
          }
        }
      }
      return { ...prev, [activeKey]: list };
    });
    setDirty(true);
  };

  const updateSelectedInspectorField = (field: 'x' | 'y' | 'w' | 'h', rawUnitValue: number) => {
    if (selectedIds.length !== 1 || !Number.isFinite(rawUnitValue)) return;
    const targetId = selectedIds[0];
    const targetValPt = convertPdfUnit(rawUnitValue, unit, 'pt');
    setAnnotationsByKey((prev) => ({
      ...prev,
      [activeKey]: (prev[activeKey] || []).map((a) => {
        if (a.id !== targetId) return a;
        const r = getAnnotationNormRect(a);
        const ptRect = {
          x: r.x * pageSizePt.w,
          y: r.y * pageSizePt.h,
          w: r.w * pageSizePt.w,
          h: r.h * pageSizePt.h,
        };
        const aspect = ptRect.h > 0 ? ptRect.w / ptRect.h : 1;
        if (field === 'x') ptRect.x = targetValPt;
        if (field === 'y') ptRect.y = targetValPt;
        if (field === 'w') {
          ptRect.w = Math.max(4, targetValPt);
          if (aspectLock && aspect > 0) ptRect.h = ptRect.w / aspect;
        }
        if (field === 'h') {
          ptRect.h = Math.max(4, targetValPt);
          if (aspectLock && aspect > 0) ptRect.w = ptRect.h * aspect;
        }
        return applyNormRectToAnnotation(a, {
          x: ptRect.x / pageSizePt.w,
          y: ptRect.y / pageSizePt.h,
          w: ptRect.w / pageSizePt.w,
          h: ptRect.h / pageSizePt.h,
        });
      }),
    }));
    setDirty(true);
  };

  // Flatten base canvas + annotations into a single image dataUrl
  const renderFlattenedCanvas = async (format: 'image/png' | 'image/jpeg' = 'image/png'): Promise<string> => {
    const base = baseCanvasRef.current;
    if (!base) return '';
    const out = document.createElement('canvas');
    out.width = base.width;
    out.height = base.height;
    const ctx = out.getContext('2d');
    if (!ctx) return '';
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, out.width, out.height);
    }
    ctx.drawImage(base, 0, 0);

    const w = out.width;
    const h = out.height;
    const unit = w / 1000;

    for (const a of currentAnnotations) {
      ctx.save();
      if (a.kind === 'stroke') {
        ctx.strokeStyle = a.color;
        ctx.globalAlpha = a.opacity;
        ctx.lineWidth = Math.max(1.5, a.width * unit);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        a.points.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x * w, p.y * h);
          else ctx.lineTo(p.x * w, p.y * h);
        });
        ctx.stroke();
      } else if (a.kind === 'shape') {
        const x1 = a.x1 * w;
        const y1 = a.y1 * h;
        const x2 = a.x2 * w;
        const y2 = a.y2 * h;
        if (a.shape === 'redact') {
          ctx.fillStyle = '#09090B';
          ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        } else if (a.shape === 'rect') {
          ctx.strokeStyle = a.color;
          ctx.lineWidth = Math.max(2, a.width * unit);
          ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        } else if (a.shape === 'ellipse') {
          ctx.strokeStyle = a.color;
          ctx.lineWidth = Math.max(2, a.width * unit);
          ctx.beginPath();
          ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (a.shape === 'arrow') {
          ctx.strokeStyle = a.color;
          ctx.fillStyle = a.color;
          ctx.lineWidth = Math.max(2, a.width * unit);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          const angle = Math.atan2(y2 - y1, x2 - x1);
          const head = 14 * unit;
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
          ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
        }
      } else if (a.kind === 'text') {
        ctx.fillStyle = a.color;
        ctx.font = `600 ${Math.max(12, a.fontSize * unit)}px "DM Sans", sans-serif`;
        ctx.fillText(a.text, a.x * w, a.y * h + a.fontSize * unit);
      } else if (a.kind === 'sticky') {
        const fs = Math.max(12, a.fontSize * unit);
        const bw = Math.max(130 * unit, Math.min(260 * unit, a.text.length * fs * 0.6 + 24 * unit));
        const bh = Math.max(60 * unit, fs * 3.1);
        ctx.fillStyle = '#FEF3C7';
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 1.5 * unit;
        ctx.fillRect(a.x * w, a.y * h, bw, bh);
        ctx.strokeRect(a.x * w, a.y * h, bw, bh);
        ctx.fillStyle = '#451A03';
        ctx.font = `500 ${fs * 0.85}px "DM Sans", sans-serif`;
        ctx.fillText(a.text.slice(0, 42), a.x * w + 10 * unit, a.y * h + fs * 1.3);
        if (a.text.length > 42) {
          ctx.fillText(a.text.slice(42, 84), a.x * w + 10 * unit, a.y * h + fs * 2.4);
        }
      } else if (a.kind === 'stamp') {
        const fs = Math.max(16, a.fontSize * unit);
        ctx.font = `800 ${fs}px "DM Sans", sans-serif`;
        const tw = ctx.measureText(a.text).width;
        ctx.translate(a.x * w + tw / 2, a.y * h + fs / 2);
        ctx.rotate(-0.1);
        ctx.strokeStyle = a.color;
        ctx.lineWidth = 3 * unit;
        ctx.strokeRect(-tw / 2 - 12 * unit, -fs * 0.72, tw + 24 * unit, fs * 1.25);
        ctx.fillStyle = a.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(a.text, 0, -fs * 0.08);
      } else if (a.kind === 'signature') {
        await new Promise<void>((res) => {
          const simg = new Image();
          simg.onload = () => {
            ctx.drawImage(simg, a.x * w, a.y * h, a.w * w, a.h * h);
            res();
          };
          simg.onerror = () => res();
          simg.src = a.dataUrl;
        });
      }
      ctx.restore();
    }

    return out.toDataURL(format, format === 'image/jpeg' ? 0.92 : undefined);
  };

  // Export REAL modified PDF with pdf-lib — including TRUE permanent raster-burned redaction
  const handleSaveRealPdf = async () => {
    if (!pdfPages.length) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const outDoc = await PDFDocument.create();
      const srcDoc = pdfBytes ? await PDFDocument.load(pdfBytes, { ignoreEncryption: true }) : null;
      const fonts = {
        Helvetica: {
          reg: await outDoc.embedFont(StandardFonts.Helvetica),
          bold: await outDoc.embedFont(StandardFonts.HelveticaBold),
          italic: await outDoc.embedFont(StandardFonts.HelveticaOblique),
          boldItalic: await outDoc.embedFont(StandardFonts.HelveticaBoldOblique),
        },
        TimesRoman: {
          reg: await outDoc.embedFont(StandardFonts.TimesRoman),
          bold: await outDoc.embedFont(StandardFonts.TimesRomanBold),
          italic: await outDoc.embedFont(StandardFonts.TimesRomanItalic),
          boldItalic: await outDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
        },
        Courier: {
          reg: await outDoc.embedFont(StandardFonts.Courier),
          bold: await outDoc.embedFont(StandardFonts.CourierBold),
          italic: await outDoc.embedFont(StandardFonts.CourierOblique),
          boldItalic: await outDoc.embedFont(StandardFonts.CourierBoldOblique),
        },
      };
      const fontBold = fonts.Helvetica.bold;
      const fontReg = fonts.Helvetica.reg;
      const pickFont = (fam: TextFontFamily = 'Helvetica', bold = false, italic = false) => {
        const g = fonts[fam] || fonts.Helvetica;
        if (bold && italic) return g.boldItalic;
        if (bold) return g.bold;
        if (italic) return g.italic;
        return g.reg;
      };
      const RESIZE_DIMS: Record<string, [number, number]> = {
        letter: [612, 792],
        a4: [595.28, 841.89],
        legal: [612, 1008],
        a3: [841.89, 1190.55],
      };

      // Update existing AcroForm field values on srcDoc before copying pages
      if (srcDoc && existingAcroFields.length > 0) {
        try {
          const srcForm = srcDoc.getForm();
          for (const ef of existingAcroFields) {
            try {
              const f = srcForm.getField(ef.name) as unknown as {
                setText?: (v: string) => void;
                check?: () => void;
                uncheck?: () => void;
                select?: (v: string) => void;
              };
              if (typeof f.setText === 'function') f.setText(ef.value);
              else if (typeof f.check === 'function' && typeof f.uncheck === 'function') {
                if (ef.value === 'true') f.check();
                else f.uncheck();
              } else if (typeof f.select === 'function' && ef.value) f.select(ef.value);
            } catch {
              // ignore incompatible field updates
            }
          }
          if (flattenOnSave) srcForm.flatten();
        } catch {
          // no form present
        }
      }

      let anyRedacted = false;
      let totalInlineRemoved = 0;
      let totalInlineUnremoved = 0;
      const createdPages: Array<ReturnType<typeof outDoc.addPage>> = [];

      for (let pageIdx = 0; pageIdx < pdfPages.length; pageIdx++) {
        const entry = pdfPages[pageIdx];
        const allAnns = annotationsByKey[entry.id] || [];
        const redactShapes = allAnns.filter(
          (a): a is Extract<StudioAnnotation, { kind: 'shape' }> => a.kind === 'shape' && a.shape === 'redact'
        );
        const nonRedactAnns = allAnns.filter((a) => !(a.kind === 'shape' && a.shape === 'redact'));
        const flip = flippedByKey[entry.id] || { h: false, v: false };
        const needsRaster =
          redactShapes.length > 0 || grayscaleExport || Math.abs(deskewDeg) > 0.05 || flip.h || flip.v;

        let outPage;
        if (needsRaster) {
          if (redactShapes.length > 0) anyRedacted = true;
          let pw = 612;
          let ph = 792;
          const off = document.createElement('canvas');
          if (entry.sourcePageIndex !== null && pdfDoc) {
            const p = await pdfDoc.getPage(entry.sourcePageIndex + 1);
            const vp1 = p.getViewport({ scale: 1, rotation: (p.rotate + entry.rotation) % 360 });
            pw = vp1.width;
            ph = vp1.height;
            const vp = p.getViewport({ scale: 2, rotation: (p.rotate + entry.rotation) % 360 });
            off.width = Math.max(1, Math.floor(vp.width));
            off.height = Math.max(1, Math.floor(vp.height));
            const ctx = off.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, off.width, off.height);
              const tmp = document.createElement('canvas');
              tmp.width = off.width;
              tmp.height = off.height;
              const tctx = tmp.getContext('2d');
              if (tctx) {
                tctx.fillStyle = '#FFFFFF';
                tctx.fillRect(0, 0, tmp.width, tmp.height);
                await p.render({ canvasContext: tctx, viewport: vp, canvas: tmp }).promise;
                ctx.save();
                if (grayscaleExport) ctx.filter = 'grayscale(100%)';
                ctx.translate(off.width / 2, off.height / 2);
                if (Math.abs(deskewDeg) > 0.05) ctx.rotate((deskewDeg * Math.PI) / 180);
                ctx.scale(flip.h ? -1 : 1, flip.v ? -1 : 1);
                ctx.drawImage(tmp, -off.width / 2, -off.height / 2);
                ctx.restore();
              }
              if (redactShapes.length > 0) {
                const boxes = getRedactionPixelBoxes(redactShapes, off.width, off.height, 3);
                ctx.fillStyle = '#000000';
                for (const b of boxes) ctx.fillRect(b.x, b.y, b.w, b.h);
              }
            }
          } else {
            const isLandscape = entry.rotation % 180 !== 0;
            pw = isLandscape ? 792 : 612;
            ph = isLandscape ? 612 : 792;
            off.width = Math.round(pw * 2);
            off.height = Math.round(ph * 2);
            const ctx = off.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, off.width, off.height);
              if (redactShapes.length > 0) {
                const boxes = getRedactionPixelBoxes(redactShapes, off.width, off.height, 3);
                ctx.fillStyle = '#000000';
                for (const b of boxes) ctx.fillRect(b.x, b.y, b.w, b.h);
              }
            }
          }
          const dataUrl = compressExport && redactShapes.length === 0 ? off.toDataURL('image/jpeg', 0.85) : off.toDataURL('image/png');
          const base64 = dataUrl.split(',')[1] || '';
          const imgBytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const embedded = dataUrl.startsWith('data:image/jpeg') ? await outDoc.embedJpg(imgBytes) : await outDoc.embedPng(imgBytes);
          const targetDims = RESIZE_DIMS[resizePreset] || [pw, ph];
          outPage = outDoc.addPage(targetDims);
          const scaleFit = Math.min(targetDims[0] / pw, targetDims[1] / ph);
          outPage.drawImage(embedded, {
            x: (targetDims[0] - pw * scaleFit) / 2,
            y: (targetDims[1] - ph * scaleFit) / 2,
            width: pw * scaleFit,
            height: ph * scaleFit,
          });
        } else if (entry.sourcePageIndex !== null && srcDoc) {
          const [copied] = await outDoc.copyPages(srcDoc, [entry.sourcePageIndex]);
          const existingRot = copied.getRotation().angle;
          copied.setRotation(degrees((existingRot + entry.rotation) % 360));
          outPage = outDoc.addPage(copied);
          if (resizePreset !== 'keep' && RESIZE_DIMS[resizePreset]) {
            const [rw, rh] = RESIZE_DIMS[resizePreset];
            outPage.setSize(rw, rh);
          }
        } else {
          const isLandscape = entry.rotation % 180 !== 0;
          const baseDims: [number, number] = RESIZE_DIMS[resizePreset] || (isLandscape ? [792, 612] : [612, 792]);
          outPage = outDoc.addPage(baseDims);
        }

        if (cropMarginPt > 0) {
          const s = outPage.getSize();
          const m = Math.min(cropMarginPt, Math.min(s.width, s.height) * 0.35);
          outPage.setCropBox(m, m, s.width - m * 2, s.height - m * 2);
        }
        createdPages.push(outPage);

        const { width: pw, height: ph } = outPage.getSize();
        const unitScale = pw / 1000;

        // Native inline text edits: remove original PDF content-stream text operators first (no whiteout box)
        const nativeInlineEdits: InlineTextEditPayload[] = [];
        const remainingAnns: StudioAnnotation[] = [];
        for (const a of nonRedactAnns) {
          if (!needsRaster && a.kind === 'text' && a.inlineSource) {
            const dxPt = a.inlineOrigX !== undefined ? (a.x - a.inlineOrigX) * pw : 0;
            const dyPt = a.inlineOrigY !== undefined ? (a.inlineOrigY - a.y) * ph : 0;
            nativeInlineEdits.push({
              source: a.inlineSource,
              newText: a.text,
              fontFamily: a.fontFamily || 'Helvetica',
              fontSizePt: a.fontSize || a.inlineSource.fontSizePt,
              bold: Boolean(a.bold),
              italic: Boolean(a.italic),
              colorHex: normalizeHexColor(a.color || a.inlineSource.colorHex || '#111827', '#111827'),
              align: a.align,
              letterSpacingPt: a.letterSpacingPt ?? a.inlineSource.letterSpacingPt,
              lineHeightRatio: a.lineHeightRatio ?? a.inlineSource.lineHeightRatio,
              originXPt: a.inlineSource.originXPt + dxPt,
              originYPt: a.inlineSource.originYPt + dyPt,
            });
          } else {
            remainingAnns.push(a);
          }
        }
        if (nativeInlineEdits.length > 0) {
          const summary = applyNativeInlineTextEdits(outDoc, outPage, nativeInlineEdits, pickFont);
          console.info('[InlineTextEdit] Export applied', { pageIdx, edits: nativeInlineEdits, summary });
          totalInlineRemoved += summary.removedCount;
          totalInlineUnremoved += summary.unremovedCount;
        }

        for (const a of remainingAnns) {
          if (a.kind === 'stroke') {
            const strokeColor = hexToRgb01(a.color);
            const thick = Math.max(0.8, a.width * unitScale);
            for (let i = 1; i < a.points.length; i++) {
              const p1 = a.points[i - 1];
              const p2 = a.points[i];
              outPage.drawLine({
                start: { x: p1.x * pw, y: ph - p1.y * ph },
                end: { x: p2.x * pw, y: ph - p2.y * ph },
                thickness: thick,
                color: strokeColor,
                opacity: a.opacity,
              });
            }
          } else if (a.kind === 'shape') {
            const x = Math.min(a.x1, a.x2) * pw;
            const yTop = Math.min(a.y1, a.y2) * ph;
            const w = Math.abs(a.x2 - a.x1) * pw;
            const h = Math.abs(a.y2 - a.y1) * ph;
            const yBottom = ph - yTop - h;
            if (a.shape === 'whiteout') {
              outPage.drawRectangle({ x, y: yBottom, width: w, height: h, color: rgb(1, 1, 1) });
            } else if (a.shape === 'rect') {
              outPage.drawRectangle({
                x,
                y: yBottom,
                width: w,
                height: h,
                ...(a.fillColor ? { color: hexToRgb01(a.fillColor), opacity: 0.25 } : {}),
                borderColor: hexToRgb01(a.color),
                borderWidth: Math.max(1, a.width * unitScale),
              });
            } else if (a.shape === 'ellipse') {
              outPage.drawEllipse({
                x: x + w / 2,
                y: yBottom + h / 2,
                xScale: w / 2,
                yScale: h / 2,
                ...(a.fillColor ? { color: hexToRgb01(a.fillColor), opacity: 0.25 } : {}),
                borderColor: hexToRgb01(a.color),
                borderWidth: Math.max(1, a.width * unitScale),
              });
            } else if (a.shape === 'line') {
              outPage.drawLine({
                start: { x: a.x1 * pw, y: ph - a.y1 * ph },
                end: { x: a.x2 * pw, y: ph - a.y2 * ph },
                thickness: Math.max(1, a.width * unitScale),
                color: hexToRgb01(a.color),
              });
            } else if (a.shape === 'strikethrough') {
              const my = ph - ((a.y1 + a.y2) / 2) * ph;
              outPage.drawLine({
                start: { x: a.x1 * pw, y: my },
                end: { x: a.x2 * pw, y: my },
                thickness: Math.max(1.5, a.width * unitScale),
                color: hexToRgb01(a.color),
              });
            } else if (a.shape === 'arrow') {
              const x1 = a.x1 * pw;
              const y1 = ph - a.y1 * ph;
              const x2 = a.x2 * pw;
              const y2 = ph - a.y2 * ph;
              const thick = Math.max(1.2, a.width * unitScale);
              const geo = computeArrowGeometry(x1, y1, x2, y2, Math.max(9, thick * 4.5), Math.max(4, thick * 2));
              const col = hexToRgb01(a.color);
              outPage.drawLine({
                start: { x: x1, y: y1 },
                end: geo.shaftEnd,
                thickness: thick,
                color: col,
              });
              // Draw filled crisp triangular arrowhead in exact page point space
              const headPath = `M ${geo.tip.x.toFixed(2)} ${(ph - geo.tip.y).toFixed(2)} L ${geo.left.x.toFixed(2)} ${(ph - geo.left.y).toFixed(2)} L ${geo.right.x.toFixed(2)} ${(ph - geo.right.y).toFixed(2)} Z`;
              outPage.drawSvgPath(headPath, { x: 0, y: ph, color: col });
            }
          } else if (a.kind === 'text') {
            const fs = Math.max(8, a.fontSize * unitScale);
            const fnt = pickFont(a.fontFamily, a.bold, a.italic);
            const lines = a.text.split('\n');
            const lineH = fs * 1.24;
            const maxW = Math.max(...lines.map((l) => fnt.widthOfTextAtSize(l || ' ', fs)));
            if (a.bgColor) {
              const coverWidthPt = Math.max(maxW + 5, (a.coverW || 0) * pw + 4);
              const coverHeightPt = Math.max(lines.length * lineH + 4, (a.coverH || 0) * ph + 3);
              outPage.drawRectangle({
                x: a.x * pw - 2,
                y: ph - a.y * ph - coverHeightPt + 3,
                width: coverWidthPt,
                height: coverHeightPt,
                color: hexToRgb01(a.bgColor),
              });
            }
            lines.forEach((line, li) => {
              if (!line) return;
              const lw = fnt.widthOfTextAtSize(line, fs);
              const lx =
                a.align === 'center'
                  ? a.x * pw + (maxW - lw) / 2
                  : a.align === 'right'
                    ? a.x * pw + (maxW - lw)
                    : a.x * pw;
              outPage.drawText(line, {
                x: lx,
                y: ph - a.y * ph - fs - li * lineH,
                size: fs,
                font: fnt,
                color: hexToRgb01(a.color),
              });
            });
          } else if (a.kind === 'sticky') {
            const fs = Math.max(8.5, a.fontSize * unitScale * 0.85);
            const bw = Math.max(95, Math.min(200, a.text.length * fs * 0.58 + 20));
            const bh = Math.max(44, fs * 3.2);
            const bx = a.x * pw;
            const by = ph - a.y * ph - bh;
            outPage.drawRectangle({
              x: bx,
              y: by,
              width: bw,
              height: bh,
              color: rgb(0.996, 0.953, 0.78),
              borderColor: rgb(0.85, 0.47, 0.02),
              borderWidth: 1,
            });
            outPage.drawText(a.text.slice(0, 44), {
              x: bx + 8,
              y: by + bh - fs - 8,
              size: fs,
              font: fontReg,
              color: rgb(0.27, 0.1, 0.01),
            });
          } else if (a.kind === 'stamp') {
            const fs = Math.max(12, a.fontSize * unitScale * 0.9);
            const tw = fontBold.widthOfTextAtSize(a.text, fs);
            const sx = a.x * pw;
            const sy = ph - a.y * ph - fs;
            outPage.drawRectangle({
              x: sx - 8,
              y: sy - 6,
              width: tw + 16,
              height: fs + 12,
              borderColor: hexToRgb01(a.color),
              borderWidth: 2,
              rotate: degrees(6),
            });
            outPage.drawText(a.text, {
              x: sx,
              y: sy,
              size: fs,
              font: fontBold,
              color: hexToRgb01(a.color),
              rotate: degrees(6),
            });
          } else if (a.kind === 'link') {
            const lx = a.x * pw;
            const ly = ph - (a.y + a.h) * ph;
            const lw = a.w * pw;
            const lh = a.h * ph;
            outPage.drawText(a.label, {
              x: lx + 2,
              y: ly + lh * 0.25,
              size: Math.max(9, lh * 0.55),
              font: fontReg,
              color: rgb(0.08, 0.35, 0.78),
            });
            outPage.drawLine({
              start: { x: lx, y: ly + 1 },
              end: { x: lx + lw, y: ly + 1 },
              thickness: 0.75,
              color: rgb(0.08, 0.35, 0.78),
            });
            const validated = sanitizePdfHyperlink(a.url, pdfPages.length);
            if (validated.ok && validated.kind === 'external') {
              const linkAnnot = outDoc.context.obj({
                Type: 'Annot',
                Subtype: 'Link',
                Rect: [lx, ly, lx + lw, ly + lh],
                Border: [0, 0, 0],
                A: { Type: 'Action', S: 'URI', URI: PDFString.of(validated.target) },
              });
              const ref = outDoc.context.register(linkAnnot);
              const existing = outPage.node.lookup(PDFName.of('Annots'));
              if (existing && 'push' in existing) {
                (existing as unknown as { push: (v: unknown) => void }).push(ref);
              } else {
                outPage.node.set(PDFName.of('Annots'), outDoc.context.obj([ref]));
              }
            }
          } else if (a.kind === 'signature') {
            const base64 = a.dataUrl.split(',')[1];
            if (base64) {
              const sigBytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
              const pngImg = await outDoc.embedPng(sigBytes);
              outPage.drawImage(pngImg, {
                x: a.x * pw,
                y: ph - (a.y + a.h) * ph,
                width: a.w * pw,
                height: a.h * ph,
              });
            }
          }
        }

        const wm = watermarkText.trim();
        if (wm) {
          const fs = Math.max(28, Math.min(64, pw * 0.075));
          const tw = fontBold.widthOfTextAtSize(wm, fs);
          outPage.drawText(wm, {
            x: (pw - tw * 0.7) / 2,
            y: ph * 0.35,
            size: fs,
            font: fontBold,
            color: rgb(0.45, 0.45, 0.5),
            opacity: 0.18,
            rotate: degrees(35),
          });
        }
        const hf = headerFooterText.trim();
        if (hf) {
          outPage.drawText(hf.slice(0, 96), {
            x: 36,
            y: ph - 24,
            size: 9,
            font: fontReg,
            color: rgb(0.35, 0.35, 0.4),
          });
        }
        if (addPageNumbers) {
          const label = `Page ${pageIdx + 1} of ${pdfPages.length}`;
          const tw = fontReg.widthOfTextAtSize(label, 9);
          outPage.drawText(label, {
            x: (pw - tw) / 2,
            y: 18,
            size: 9,
            font: fontReg,
            color: rgb(0.35, 0.35, 0.4),
          });
        }
        const bp = batesPrefix.trim();
        if (bp) {
          const bates = `${bp}-${String(pageIdx + 1).padStart(6, '0')}`;
          const tw = fontBold.widthOfTextAtSize(bates, 9);
          outPage.drawText(bates, {
            x: pw - tw - 28,
            y: 18,
            size: 9,
            font: fontBold,
            color: rgb(0.18, 0.22, 0.28),
          });
        }
      }

      // Create real AcroForm fields ordered by tabOrderMode
      if (formFields.length > 0) {
        const outForm = outDoc.getForm();
        const ordered = sortFormFieldsByTabOrder(formFields, tabOrderMode);
        for (const ff of ordered) {
          const targetPage = createdPages[ff.pageIndex];
          if (!targetPage) continue;
          const { width: pw, height: ph } = targetPage.getSize();
          const opts = {
            x: ff.x * pw,
            y: ph - (ff.y + ff.h) * ph,
            width: Math.max(16, ff.w * pw),
            height: Math.max(14, ff.h * ph),
          };
          const uniqueName = `${ff.name}_${ff.id.slice(-4)}`;
          try {
            if (ff.fieldType === 'checkbox') {
              const cb = outForm.createCheckBox(uniqueName);
              cb.addToPage(targetPage, opts);
              if (ff.defaultValue === 'true' || ff.defaultValue === '1') cb.check();
            } else if (ff.fieldType === 'dropdown') {
              const dd = outForm.createDropdown(uniqueName);
              const list = ff.options.length > 0 ? ff.options : ['Option A', 'Option B'];
              dd.addOptions(list);
              if (ff.defaultValue && list.includes(ff.defaultValue)) dd.select(ff.defaultValue);
              dd.addToPage(targetPage, opts);
            } else if (ff.fieldType === 'radio') {
              const rg = outForm.createRadioGroup(uniqueName);
              const list = ff.options.length > 0 ? ff.options : ['Yes', 'No'];
              list.slice(0, 4).forEach((opt, oi) => {
                rg.addOptionToPage(opt, targetPage, { ...opts, x: opts.x + oi * 46, width: 16, height: 16 });
              });
              if (ff.defaultValue && list.includes(ff.defaultValue)) rg.select(ff.defaultValue);
            } else if (ff.fieldType === 'signature') {
              const sigField = outForm.createTextField(uniqueName);
              sigField.setText(ff.defaultValue || '');
              sigField.addToPage(targetPage, { ...opts, borderColor: rgb(0.12, 0.34, 0.45), borderWidth: 1 });
              targetPage.drawText('SIGN HERE', {
                x: opts.x + 4,
                y: opts.y + opts.height + 2,
                size: 7,
                font: fontBold,
                color: rgb(0.12, 0.34, 0.45),
              });
            } else {
              const tf = outForm.createTextField(uniqueName);
              if (ff.fieldType === 'multiline') tf.enableMultiline();
              if (ff.defaultValue) tf.setText(ff.defaultValue);
              tf.addToPage(targetPage, opts);
            }
          } catch {
            // ignore duplicate name collision
          }
        }
        if (flattenOnSave) outForm.flatten();
      }

      // Attach bundled files
      for (const att of attachments) {
        await outDoc.attach(att.bytes, att.name, { mimeType: att.mime || 'application/octet-stream' });
      }

      if (scrubMetadata || anyRedacted) {
        outDoc.setTitle('');
        outDoc.setAuthor('');
        outDoc.setSubject('');
        outDoc.setKeywords([]);
        outDoc.setCreator('');
        outDoc.setProducer('');
      } else {
        outDoc.setTitle(docTitle);
        if (metaAuthor.trim()) outDoc.setAuthor(metaAuthor.trim());
        if (metaSubject.trim()) outDoc.setSubject(metaSubject.trim());
        if (metaKeywords.trim()) outDoc.setKeywords(metaKeywords.split(',').map((k) => k.trim()).filter(Boolean));
      }

      const saved = await outDoc.save({ useObjectStreams: compressExport });
      const savedBytes = new Uint8Array(saved);
      const fileName = `${docTitle.replace(/[^a-z0-9-_ ]/gi, '_')}_edited.pdf`;
      setLastExportedBytes(savedBytes);
      setLastExportedName(fileName);
      onSavePdf?.(savedBytes, fileName);
      const blob = new Blob([savedBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
      setDirty(false);
      notify(
        anyRedacted
          ? `Saved PDF with permanent raster-burned redaction & scrubbed metadata (${pdfPages.length} pages)`
          : totalInlineUnremoved > 0
            ? `Saved PDF (${pdfPages.length} pages) — ${totalInlineRemoved} inline edit(s) replaced in stream; ${totalInlineUnremoved} custom-encoded span(s) could not be safely removed`
            : totalInlineRemoved > 0
              ? `Saved PDF with ${totalInlineRemoved} native inline text edit(s) (${pdfPages.length} pages)`
              : `Saved modified PDF (${pdfPages.length} pages) — ready to chain next task`
      );
    } catch (err) {
      reportError(formatFriendlyErrorLine(err, 'pdf'));
    } finally {
      setBusy(false);
    }
  };

  // Safe single-page PDF extract (leaves source bytes completely untouched)
  const handleExtractCurrentPage = async () => {
    const entry = pdfPages[activePdfIdx];
    if (!entry) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const outDoc = await PDFDocument.create();
      if (entry.sourcePageIndex !== null && pdfBytes) {
        const srcDoc = await PDFDocument.load(pdfBytes);
        const [copied] = await outDoc.copyPages(srcDoc, [entry.sourcePageIndex]);
        copied.setRotation(degrees((copied.getRotation().angle + entry.rotation) % 360));
        outDoc.addPage(copied);
      } else {
        const isLandscape = entry.rotation % 180 !== 0;
        outDoc.addPage(isLandscape ? [792, 612] : [612, 792]);
      }
      const saved = await outDoc.save();
      const blob = new Blob([new Uint8Array(saved)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${docTitle.replace(/[^a-z0-9-_ ]/gi, '_')}_page_${activePdfIdx + 1}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      notify(`Extracted Page ${activePdfIdx + 1} as a standalone PDF`);
    } catch (err) {
      setErrorMsg(formatFriendlyErrorLine(err, 'pdf'));
    } finally {
      setBusy(false);
    }
  };

  // Run ZiinK AI Deep Reader on active page / image
  const handleRunAiReader = async (requestedMode: DocReadMode) => {
    setAiMode(requestedMode);
    setAiBusy(true);
    setErrorMsg(null);
    try {
      const snapshot = await renderFlattenedCanvas('image/jpeg');
      if (!snapshot) {
        setErrorMsg('Open a PDF page or image first to run ZiinK AI Reader.');
        setAiBusy(false);
        return;
      }
      const res = await callReadDocument({
        imageDataUrl: snapshot,
        mode: requestedMode,
        question: aiPrompt.trim() || undefined,
        extractedText: mode === 'pdf' ? pdfPageText : undefined,
        pageLabel: mode === 'pdf' ? `${docTitle} — Page ${activePdfIdx + 1}` : docTitle,
      });
      setAiResult(res);
      notify('ZiinK AI finished reading document');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ZiinK AI document read failed.');
    } finally {
      setAiBusy(false);
    }
  };

  // PDF page management actions
  const rotatePdfPage = (idx: number, delta: number) => {
    setPdfPages((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, rotation: ((p.rotation + delta) % 360 + 360) % 360 } : p))
    );
  };
  const movePdfPage = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= pdfPages.length) return;
    setPdfPages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
    setActivePdfIdx(nextIdx);
  };
  const insertBlankPageAfter = (idx: number) => {
    const blank: PdfPageEntry = {
      id: uid('pg'),
      sourcePageIndex: null,
      rotation: 0,
      thumbnail: '',
      label: 'Blank Page',
    };
    setPdfPages((prev) => {
      const copy = [...prev];
      copy.splice(idx + 1, 0, blank);
      return copy;
    });
    setActivePdfIdx(idx + 1);
    notify('Inserted blank page');
  };
  const deletePdfPage = (idx: number) => {
    if (pdfPages.length <= 1) return;
    setPdfPages((prev) => prev.filter((_, i) => i !== idx));
    setActivePdfIdx((prev) => Math.max(0, Math.min(prev, pdfPages.length - 2)));
  };

  // Signature pad helpers
  const startSigDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = sigCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const r = c.getBoundingClientRect();
    sigDrawingRef.current = true;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
  };
  const moveSigDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sigDrawingRef.current) return;
    const c = sigCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const r = c.getBoundingClientRect();
    ctx.lineTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
    ctx.stroke();
  };
  const endSigDraw = () => {
    sigDrawingRef.current = false;
  };
  const saveSigAndApply = () => {
    if (sigTab === 'type') {
      const txt = typedSig.trim() || 'Signature';
      const off = document.createElement('canvas');
      off.width = 480;
      off.height = 160;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, off.width, off.height);
        ctx.fillStyle = '#0F172A';
        ctx.font = 'italic 64px Georgia, "Times New Roman", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, off.width / 2, off.height / 2);
      }
      setSavedSignature(off.toDataURL('image/png'));
      setSigOpen(false);
      setTool('signature');
      notify('Typed signature ready — click page to place');
      return;
    }
    const c = sigCanvasRef.current;
    if (!c) return;
    const url = c.toDataURL('image/png');
    setSavedSignature(url);
    setSigOpen(false);
    setTool('signature');
    notify('Signature ready — click page to place');
  };

  const svgViewH = Math.max(200, Math.round(1000 * (pageSizePt.h / Math.max(1, pageSizePt.w))));
  // Legacy non-inline annotations use normalized 1000-unit width (matches pdf-lib export unitScale = pw / 1000)
  const pageZoomScaleRef = overlayDisplayW > 0
    ? overlayDisplayW / 1000
    : overlayRef.current?.clientWidth
      ? overlayRef.current.clientWidth / 1000
      : Math.max(0.65, zoom * 0.9);
  // Exact 1:1 PDF-point (72 pt/in) -> CSS px scale inside the unscaled overlayRef (which sits inside transform: scale(zoom))
  const ptToPxScale =
    overlayDisplayW > 0 && pageSizePt.w > 0
      ? overlayDisplayW / pageSizePt.w
      : overlayRef.current?.clientWidth && pageSizePt.w > 0
        ? overlayRef.current.clientWidth / pageSizePt.w
        : 1040 / Math.max(1, pageSizePt.w);

  const renderAnnoSvg = (a: StudioAnnotation) => {
    if (a.kind === 'stroke') {
      const d = smoothStrokeSvgPathXY(a.points, 1000, svgViewH);
      return (
        <path
          key={a.id}
          d={d}
          fill="none"
          stroke={a.color}
          strokeWidth={a.width}
          strokeOpacity={a.opacity}
          strokeLinecap={a.cap || 'round'}
          strokeLinejoin="round"
        />
      );
    }
    if (a.kind === 'shape') {
      const x = Math.min(a.x1, a.x2) * 1000;
      const y = Math.min(a.y1, a.y2) * svgViewH;
      const w = Math.abs(a.x2 - a.x1) * 1000;
      const h = Math.abs(a.y2 - a.y1) * svgViewH;
      if (a.shape === 'redact') {
        return <rect key={a.id} x={x} y={y} width={w} height={h} fill="#09090B" />;
      }
      if (a.shape === 'whiteout') {
        return <rect key={a.id} x={x} y={y} width={w} height={h} fill="#FFFFFF" stroke="#E2E8F0" strokeWidth={0.8} strokeDasharray="4 4" />;
      }
      if (a.shape === 'rect') {
        return <rect key={a.id} x={x} y={y} width={w} height={h} fill={a.fillColor || 'none'} fillOpacity={a.fillColor ? 0.25 : 0} stroke={a.color} strokeWidth={a.width} />;
      }
      if (a.shape === 'ellipse') {
        return (
          <ellipse
            key={a.id}
            cx={x + w / 2}
            cy={y + h / 2}
            rx={w / 2}
            ry={h / 2}
            fill={a.fillColor || 'none'}
            fillOpacity={a.fillColor ? 0.25 : 0}
            stroke={a.color}
            strokeWidth={a.width}
          />
        );
      }
      if (a.shape === 'line') {
        return (
          <line
            key={a.id}
            x1={a.x1 * 1000}
            y1={a.y1 * svgViewH}
            x2={a.x2 * 1000}
            y2={a.y2 * svgViewH}
            stroke={a.color}
            strokeWidth={a.width}
            strokeLinecap="round"
          />
        );
      }
      if (a.shape === 'strikethrough') {
        const my = ((a.y1 + a.y2) / 2) * svgViewH;
        return (
          <line
            key={a.id}
            x1={a.x1 * 1000}
            y1={my}
            x2={a.x2 * 1000}
            y2={my}
            stroke={a.color}
            strokeWidth={Math.max(2, a.width)}
            strokeLinecap="round"
          />
        );
      }
      if (a.shape === 'arrow') {
        const x1 = a.x1 * 1000;
        const y1 = a.y1 * svgViewH;
        const x2 = a.x2 * 1000;
        const y2 = a.y2 * svgViewH;
        const geo = computeArrowGeometry(x1, y1, x2, y2, Math.max(14, a.width * 4.5), Math.max(6, a.width * 2));
        return (
          <g key={a.id}>
            <line
              x1={x1}
              y1={y1}
              x2={geo.shaftEnd.x}
              y2={geo.shaftEnd.y}
              stroke={a.color}
              strokeWidth={a.width}
              strokeLinecap="round"
            />
            <polygon
              points={`${geo.tip.x.toFixed(2)},${geo.tip.y.toFixed(2)} ${geo.left.x.toFixed(2)},${geo.left.y.toFixed(2)} ${geo.right.x.toFixed(2)},${geo.right.y.toFixed(2)}`}
              fill={a.color}
            />
          </g>
        );
      }
    }
    return null;
  };

  const hasContent = mode === 'pdf' ? pdfPages.length > 0 : Boolean(imageSrc);

  return (
    <div
      className={
        embedded
          ? 'w-full h-full flex flex-col overflow-hidden'
          : 'fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4'
      }
      onClick={
        embedded
          ? undefined
          : (e) => {
              if (e.target === e.currentTarget) requestClose();
            }
      }
    >
      <div
        className={
          embedded
            ? 'w-full h-full zk-card border zk-border rounded-xl flex flex-col overflow-hidden'
            : 'w-full h-full max-w-[1440px] max-h-[100dvh] sm:max-h-[94dvh] rounded-none sm:rounded-2xl zk-card border zk-border shadow-2xl flex flex-col overflow-hidden'
        }
      >
        {/* Top Studio Bar */}
        <div className="flex items-center justify-between gap-2 px-2.5 sm:px-4 py-2 border-b zk-border zk-chrome shrink-0 overflow-x-auto thin-scroll">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink">
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg border zk-border-soft bg-black/[0.04] dark:bg-white/[0.06] text-xs font-medium shrink-0">
              <button
                type="button"
                onClick={() => setMode('pdf')}
                className={`flex items-center gap-1 px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                  mode === 'pdf' ? 'zk-card shadow-xs font-semibold' : 'zk-muted'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('image')}
                className={`flex items-center gap-1 px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                  mode === 'image' ? 'zk-card shadow-xs font-semibold' : 'zk-muted'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Image</span>
              </button>
            </div>
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              className="hidden sm:block text-sm font-semibold bg-transparent outline-none truncate max-w-[180px] lg:max-w-[240px] border-b border-transparent focus:border-current"
              aria-label="Document title"
            />
            {statusMsg && (
              <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                <Check className="w-3 h-3" /> {statusMsg}
              </span>
            )}
            {errorMsg && (
              <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400 truncate max-w-[240px]">
                <AlertCircle className="w-3 h-3 shrink-0" /> {errorMsg}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleLoadPdf(f);
                e.target.value = '';
              }}
            />
            <input
              ref={imgInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleLoadImage(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => (mode === 'pdf' ? pdfInputRef.current?.click() : imgInputRef.current?.click())}
              title={mode === 'pdf' ? 'Open PDF' : 'Open Image'}
              className="flex h-8 items-center gap-1 px-2 sm:px-2.5 rounded-lg text-xs font-medium border zk-border zk-hover whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Open</span>
            </button>

            {mode === 'pdf' && hasContent && (
              <>
                <div className="relative">
                  <button
                    ref={moreBtnRef}
                    type="button"
                    onClick={() => {
                      if (!moreBarOpen && moreBtnRef.current) {
                        const r = moreBtnRef.current.getBoundingClientRect();
                        setMoreMenuPos({
                          top: r.bottom + 6,
                          right: Math.max(8, window.innerWidth - r.right),
                        });
                      }
                      setMoreBarOpen((v) => !v);
                    }}
                    title="More PDF options"
                    aria-label="More PDF options"
                    aria-expanded={moreBarOpen}
                    aria-haspopup="menu"
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                      moreBarOpen ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover'
                    }`}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {moreBarOpen && (
                    <>
                      <div className="fixed inset-0 z-[85]" onClick={() => setMoreBarOpen(false)} />
                      <div
                        role="menu"
                        style={
                          moreMenuPos
                            ? { top: `${moreMenuPos.top}px`, right: `${moreMenuPos.right}px` }
                            : { top: '56px', right: '16px' }
                        }
                        className="fixed z-[90] w-56 rounded-xl border zk-border zk-card shadow-2xl p-1.5 text-xs space-y-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => { setOriginalReadOnly((v) => !v); setMoreBarOpen(false); }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg zk-hover text-left"
                        >
                          {originalReadOnly ? <Lock className="w-3.5 h-3.5 text-amber-600" /> : <Unlock className="w-3.5 h-3.5" />}
                          <span>{originalReadOnly ? 'Switch to Editable Copy' : 'Lock Original (Read-only)'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => { setMoreBarOpen(false); handleExtractCurrentPage(); }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg zk-hover text-left disabled:opacity-50"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          <span>Extract Page {activePdfIdx + 1}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setMoreBarOpen(false);
                            const url = await renderFlattenedCanvas('image/png');
                            if (url) {
                              onSaveImageToCanvas(url, `${docTitle} — p.${activePdfIdx + 1}`);
                              notify('Pinned page to Canvas');
                            }
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg zk-hover text-left"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>Pin Page to Canvas</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setMoreBarOpen(false); setToolsOpen(true); }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg zk-hover text-left"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          <span>Quick Controls Drawer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setMoreBarOpen(false); setShowCapMatrix(true); }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg zk-hover text-left"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Execution Capabilities</span>
                        </button>
                        {sourceFingerprint && (
                          <div className="px-2.5 pt-1.5 pb-1 border-t zk-border-soft font-mono text-[10px] zk-muted truncate">
                            SHA: {sourceFingerprint.slice(0, 12)}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveRealPdf}
                  className="flex h-8 items-center gap-1.5 px-3 rounded-lg text-xs font-semibold zk-accent-btn shadow-xs disabled:opacity-60 whitespace-nowrap"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>Save</span>
                </button>
              </>
            )}

            {mode === 'image' && hasContent && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const url = await renderFlattenedCanvas('image/png');
                    if (!url) return;
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${docTitle.replace(/[^a-z0-9-_ ]/gi, '_')}.png`;
                    a.click();
                    notify('Downloaded PNG');
                  }}
                  title="Download PNG"
                  className="hidden sm:flex h-8 items-center gap-1 px-2.5 rounded-lg text-xs font-medium border zk-border zk-hover whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">PNG</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const url = await renderFlattenedCanvas('image/png');
                    if (url) {
                      onSaveImageToCanvas(url, docTitle, initialCanvasItemId);
                      notify(initialCanvasItemId ? 'Updated on Canvas' : 'Added to Canvas');
                      onClose();
                    }
                  }}
                  className="flex h-8 items-center gap-1 px-2.5 sm:px-3 rounded-lg text-xs font-semibold zk-accent-btn shadow-xs whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{initialCanvasItemId ? 'Apply' : 'Save'}</span>
                </button>
              </>
            )}

            {mode === 'pdf' && hasContent && (
              <button
                type="button"
                onClick={() => setPagesOpen((v) => !v)}
                className={`lg:hidden flex h-8 items-center gap-1 px-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  pagesOpen ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover'
                }`}
                title="Toggle PDF Pages"
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Pages</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSuiteOpen(true)}
              title="Open ZiinK PDF Suite (Organize, Edit, Convert, Security, Inspector/Pipeline, Extras)"
              className="flex h-8 items-center gap-1 px-2.5 rounded-lg text-xs font-medium border zk-border zk-hover transition-colors whitespace-nowrap"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Suite</span>
            </button>

            <button
              type="button"
              onClick={() => setAiOpen((v) => !v)}
              title="Toggle AI Reader"
              className={`flex h-8 items-center gap-1 px-2 sm:px-2.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                aiOpen ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden md:inline">AI</span>
            </button>

            <button
              type="button"
              onClick={requestClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg zk-muted zk-hover shrink-0"
              title="Close Studio (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline Unsaved-Changes Guard (never window.confirm) */}
        {confirmDiscardOpen && (
          <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-amber-500/40 bg-amber-500/10 text-xs shrink-0">
            <span className="font-medium text-amber-800 dark:text-amber-200">
              You have unsaved edits in this session. Save a copy before closing?
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {mode === 'pdf' && hasContent && (
                <button
                  type="button"
                  onClick={handleSaveRealPdf}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold zk-accent-btn"
                >
                  Save Copy
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscardOpen(false);
                  onClose();
                }}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-red-600 text-white hover:bg-red-700"
              >
                Discard &amp; Close
              </button>
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="px-2.5 py-1 rounded-md text-[11px] border zk-border zk-card zk-hover"
              >
                Keep Editing
              </button>
            </div>
          </div>
        )}

        {/* Annotation Toolbar */}
        <div className="flex items-center gap-2 px-3 py-1.5 border-b zk-border zk-paper overflow-x-auto thin-scroll shrink-0">
          <div className="flex items-center gap-0.5 pr-2 border-r zk-border-soft shrink-0">
            {permissionRole !== 'redact' && (
              <span
                title={`Host role permission: ${permissionRole}`}
                className="mr-1 px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
              >
                {permissionRole}
              </span>
            )}
            {(
              [
                { id: 'select', label: 'Select', icon: <MousePointer2 className="w-3.5 h-3.5" /> },
                { id: 'pen', label: 'Pen', icon: <PenLine className="w-3.5 h-3.5" /> },
                { id: 'eraser', label: 'Erase', icon: <Eraser className="w-3.5 h-3.5" /> },
                { id: 'highlighter', label: 'Highlight', icon: <Highlighter className="w-3.5 h-3.5" /> },
                { id: 'strikethrough', label: 'Strike', icon: <Strikethrough className="w-3.5 h-3.5" /> },
                { id: 'text', label: 'Text', icon: <Type className="w-3.5 h-3.5" /> },
                { id: 'edit_text', label: 'Inline Text Edit', icon: <Type className="w-3.5 h-3.5 opacity-70" /> },
                { id: 'sticky', label: 'Comment', icon: <StickyNote className="w-3.5 h-3.5" /> },
                { id: 'rect', label: 'Box', icon: <Square className="w-3.5 h-3.5" /> },
                { id: 'ellipse', label: 'Circle', icon: <Circle className="w-3.5 h-3.5" /> },
                { id: 'line', label: 'Line', icon: <Minus className="w-3.5 h-3.5" /> },
                { id: 'arrow', label: 'Arrow', icon: <ArrowRight className="w-3.5 h-3.5" /> },
                { id: 'whiteout', label: 'Whiteout', icon: <Square className="w-3.5 h-3.5 fill-white" /> },
                { id: 'link', label: 'Link', icon: <Link2 className="w-3.5 h-3.5" /> },
                { id: 'image', label: 'Image', icon: <ImageIcon className="w-3.5 h-3.5" /> },
                { id: 'checkmark', label: 'Check', icon: <CheckSquare className="w-3.5 h-3.5" /> },
                { id: 'redact', label: 'Redact', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
                { id: 'stamp', label: 'Stamp', icon: <Stamp className="w-3.5 h-3.5" /> },
                { id: 'signature', label: 'Sign', icon: <FileSignature className="w-3.5 h-3.5" /> },
              ] as const
            ).map((t) => {
              const allowed = canUsePdfTool(permissionRole, t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!allowed}
                  onClick={() => {
                    if (!allowed) return;
                    setTool(t.id);
                    if (t.id === 'signature' && !savedSignature) setSigOpen(true);
                    if (t.id === 'image') placeImgInputRef.current?.click();
                  }}
                  title={allowed ? t.label : `${t.label} disabled for role "${permissionRole}"`}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11.5px] font-medium transition-colors whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed ${
                    tool === t.id ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'
                  }`}
                >
                  {t.icon}
                  <span className="hidden 2xl:inline">{t.label}</span>
                </button>
              );
            })}
            <input
              ref={placeImgInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const url = await fileToDataUrl(f);
                pushAnnotation({ id: uid('ann'), kind: 'signature', dataUrl: url, x: 0.12, y: 0.14, w: 0.28, h: 0.2 });
                setTool('select');
                notify('Image added — drag to move with Select');
              }}
            />
          </div>

          {tool === 'stamp' && (
            <select
              value={selectedStamp}
              onChange={(e) => setSelectedStamp(e.target.value)}
              className="text-xs px-2 py-1 rounded-md border zk-border zk-card outline-none"
            >
              {STAMPS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}

          {tool === 'signature' && (
            <button
              type="button"
              onClick={() => setSigOpen(true)}
              className="text-[11px] font-medium px-2 py-1 rounded-md border zk-border zk-hover whitespace-nowrap"
            >
              {savedSignature ? 'Edit Signature' : 'Create Signature'}
            </button>
          )}

          {/* Colors */}
          <div className="flex items-center gap-1 pr-2 border-r zk-border-soft shrink-0">
            {PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                style={{ backgroundColor: c }}
                className={`w-4 h-4 rounded-full transition-transform ${
                  color === c ? 'ring-2 ring-offset-1 ring-slate-500 scale-110' : 'opacity-80 hover:opacity-100'
                }`}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>

          {/* Contextual Pen / Eraser / Text / Shape Controls */}
          {tool === 'eraser' ? (
            <div className="flex items-center gap-1.5 pr-2 border-r zk-border-soft shrink-0 text-[11px]">
              <button
                type="button"
                onClick={() => setEraserMode('segment')}
                className={`px-1.5 py-0.5 rounded ${eraserMode === 'segment' ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-muted zk-hover'}`}
                title="Precision cut-through eraser (splits strokes where brush touches)"
              >
                Precision
              </button>
              <button
                type="button"
                onClick={() => setEraserMode('stroke')}
                className={`px-1.5 py-0.5 rounded ${eraserMode === 'stroke' ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-muted zk-hover'}`}
                title="Whole-stroke eraser"
              >
                Stroke
              </button>
              <span className="zk-muted">{eraserSize}px</span>
              <input
                type="range"
                min={8}
                max={48}
                step={2}
                value={eraserSize}
                onChange={(e) => setEraserSize(Number(e.target.value))}
                className="w-16 accent-[#1F5673]"
                aria-label="Eraser brush size"
              />
            </div>
          ) : tool === 'text' || tool === 'edit_text' ? (
            <div className="flex items-center gap-1 pr-2 border-r zk-border-soft shrink-0 text-[11px]">
              <select
                value={textFontFamily}
                onChange={(e) => setTextFontFamily(e.target.value as TextFontFamily)}
                className="px-1 py-0.5 rounded border zk-border zk-card text-[10.5px]"
              >
                <option value="Helvetica">Sans</option>
                <option value="TimesRoman">Serif</option>
                <option value="Courier">Mono</option>
              </select>
              <input
                type="number"
                min={8}
                max={72}
                value={textSizePt}
                onChange={(e) => setTextSizePt(Math.max(8, Math.min(72, Number(e.target.value))))}
                className="w-11 px-1 py-0.5 rounded border zk-border zk-card tabular-nums text-[10.5px]"
                aria-label="Text font size"
              />
              <button type="button" onClick={() => setTextBold((v) => !v)} className={`p-1 rounded ${textBold ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'}`} title="Bold"><Bold className="w-3 h-3" /></button>
              <button type="button" onClick={() => setTextItalic((v) => !v)} className={`p-1 rounded ${textItalic ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'}`} title="Italic"><Italic className="w-3 h-3" /></button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 pr-2 border-r zk-border-soft shrink-0 text-[11px] zk-muted">
              <span>Size</span>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={strokeSize}
                onChange={(e) => setStrokeSize(Number(e.target.value))}
                className="w-14 accent-[#1F5673]"
              />
              {tool === 'pen' && (
                <>
                  <button
                    type="button"
                    onClick={() => setPenCap((c) => (c === 'round' ? 'square' : 'round'))}
                    className="px-1 py-0.5 rounded border zk-border text-[10px]"
                    title="Pen nib tip style"
                  >
                    {penCap === 'round' ? 'Round' : 'Chisel'}
                  </button>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={penOpacity}
                    onChange={(e) => setPenOpacity(Number(e.target.value))}
                    className="w-12 accent-[#1F5673]"
                    title={`Pen opacity ${Math.round(penOpacity * 100)}%`}
                  />
                </>
              )}
              {(tool === 'rect' || tool === 'ellipse') && (
                <button
                  type="button"
                  onClick={() => setShapeFillColor((f) => (f === 'transparent' ? color : 'transparent'))}
                  className={`px-1.5 py-0.5 rounded border text-[10px] ${shapeFillColor !== 'transparent' ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border'}`}
                  title="Toggle shape background fill"
                >
                  {shapeFillColor !== 'transparent' ? 'Fill On' : 'No Fill'}
                </button>
              )}
            </div>
          )}

          {/* Undo / Redo / Clear / Zoom */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!currentAnnotations.length}
              className="p-1 rounded zk-hover disabled:opacity-35"
              title="Undo annotation"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!currentRedo.length}
              className="p-1 rounded zk-hover disabled:opacity-35"
              title="Redo annotation"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClearAnnotations}
              disabled={!currentAnnotations.length}
              className="px-2 py-0.5 text-[11px] rounded zk-muted zk-hover disabled:opacity-35"
            >
              Clear
            </button>
          </div>

          <div className="flex items-center gap-1 ml-auto shrink-0">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="p-1 rounded zk-hover"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] tabular-nums w-10 text-center zk-muted">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
              className="p-1 rounded zk-hover"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSnapEnabled((v) => !v)}
              className={`p-1 rounded zk-hover ${snapEnabled ? 'zk-accent-soft zk-accent-text' : 'zk-muted'}`}
              title="Toggle smart snap guides (margins, centerlines, sibling edges)"
            >
              <Magnet className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setGridEnabled((v) => !v)}
              className={`p-1 rounded zk-hover ${gridEnabled ? 'zk-accent-soft zk-accent-text' : 'zk-muted'}`}
              title="Toggle 18pt alignment grid"
            >
              <Grid3x3 className="w-3.5 h-3.5" />
            </button>
            {mode === 'pdf' && (
              <button
                type="button"
                onClick={() => setDocOptionsOpen((v) => !v)}
                className={`ml-0.5 flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium zk-hover ${docOptionsOpen ? 'zk-accent-soft zk-accent-text' : 'zk-muted'}`}
                title="Document Export Options (Watermark, Header/Footer, Page #, Bates, Scrub Metadata)"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Export</span>
              </button>
            )}
            {mode === 'image' && (
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`ml-1 p-1 rounded zk-hover ${showFilters ? 'zk-accent-soft zk-accent-text' : ''}`}
                title="Toggle Image Adjustments"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Document Export Options Bar (PDF) */}
        {mode === 'pdf' && docOptionsOpen && (
          <div className="px-3 py-2 border-b zk-border zk-card text-[11px] flex flex-wrap items-center gap-3 shrink-0">
            <label className="flex items-center gap-1.5">
              <span className="zk-muted">Watermark</span>
              <input
                type="text"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="e.g. CONFIDENTIAL"
                className="w-32 px-2 py-1 rounded border zk-border zk-paper outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="zk-muted">Header</span>
              <input
                type="text"
                value={headerFooterText}
                onChange={(e) => setHeaderFooterText(e.target.value)}
                placeholder="Document header text"
                className="w-36 px-2 py-1 rounded border zk-border zk-paper outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="zk-muted">Bates</span>
              <input
                type="text"
                value={batesPrefix}
                onChange={(e) => setBatesPrefix(e.target.value)}
                placeholder="EXH"
                className="w-20 px-2 py-1 rounded border zk-border zk-paper outline-none font-mono"
              />
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={addPageNumbers} onChange={(e) => setAddPageNumbers(e.target.checked)} />
              <span>Page #</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={scrubMetadata} onChange={(e) => setScrubMetadata(e.target.checked)} />
              <span>Scrub metadata</span>
            </label>
            <span className="ml-auto zk-muted text-[10px]">
              Redactions raster-burn at 2× PNG &amp; auto-scrub metadata. PDF/A-X-UA, PKI/CA signing &amp; Office conversion require external workers.
            </span>
          </div>
        )}

        {/* Compact Numeric Inspector & Embedded Font Metadata Bar */}
        {hasContent && (selectedIds.length > 0 || (mode === 'pdf' && detectedFonts.length > 0)) && (
          <div className="px-3 py-1.5 border-b zk-border-soft zk-paper text-[11px] flex flex-wrap items-center gap-2 shrink-0">
            {selectedIds.length === 1 && (() => {
              const sel = currentAnnotations.find((a) => a.id === selectedIds[0]);
              if (!sel) return null;
              const nr = getAnnotationNormRect(sel);
              const px = convertPdfUnit(nr.x * pageSizePt.w, 'pt', unit);
              const py = convertPdfUnit(nr.y * pageSizePt.h, 'pt', unit);
              const pw = convertPdfUnit(nr.w * pageSizePt.w, 'pt', unit);
              const ph = convertPdfUnit(nr.h * pageSizePt.h, 'pt', unit);
              return (
                <>
                  <span className="font-semibold text-[10.5px] uppercase tracking-wide zk-muted">Selected</span>
                  {(['x', 'y', 'w', 'h'] as const).map((f) => {
                    const val = f === 'x' ? px : f === 'y' ? py : f === 'w' ? pw : ph;
                    return (
                      <label key={f} className="flex items-center gap-1">
                        <span className="uppercase zk-muted text-[10px]">{f}</span>
                        <input
                          type="number"
                          step={unit === 'pt' || unit === 'px' ? 1 : 0.05}
                          value={Number(val.toFixed(unit === 'pt' || unit === 'px' ? 1 : 2))}
                          onChange={(e) => updateSelectedInspectorField(f, Number(e.target.value))}
                          className="w-16 px-1.5 py-0.5 rounded border zk-border zk-card tabular-nums outline-none"
                        />
                      </label>
                    );
                  })}
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as PdfUnit)}
                    className="px-1 py-0.5 rounded border zk-border zk-card text-[10.5px] outline-none"
                    aria-label="Measurement unit"
                  >
                    <option value="pt">pt</option>
                    <option value="px">px</option>
                    <option value="mm">mm</option>
                    <option value="cm">cm</option>
                    <option value="in">in</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setAspectLock((v) => !v)}
                    className={`px-1.5 py-0.5 rounded border text-[10px] ${aspectLock ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-muted'}`}
                    title="Lock aspect ratio"
                  >
                    {aspectLock ? 'Locked' : 'Free'}
                  </button>
                </>
              );
            })()}
            {selectedIds.length >= 2 && (
              <div className="flex items-center gap-0.5 pr-2 border-r zk-border-soft">
                <span className="mr-1 zk-muted">{selectedIds.length} selected</span>
                <button type="button" onClick={() => handleAlignSelected('left')} title="Align Left" className="p-1 rounded zk-hover"><AlignLeft className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => handleAlignSelected('centerX')} title="Align Center X" className="p-1 rounded zk-hover"><AlignCenterHorizontal className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => handleAlignSelected('right')} title="Align Right" className="p-1 rounded zk-hover"><AlignRight className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => handleAlignSelected('top')} title="Align Top" className="p-1 rounded zk-hover"><AlignStartHorizontal className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => handleAlignSelected('centerY')} title="Align Center Y" className="p-1 rounded zk-hover"><AlignCenterVertical className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => handleAlignSelected('bottom')} title="Align Bottom" className="p-1 rounded zk-hover"><AlignEndHorizontal className="w-3.5 h-3.5" /></button>
                {selectedIds.length >= 3 && (
                  <>
                    <button type="button" onClick={() => handleDistributeSelected('x')} title="Distribute Horizontally" className="px-1.5 py-0.5 rounded zk-hover text-[10px]">Dist X</button>
                    <button type="button" onClick={() => handleDistributeSelected('y')} title="Distribute Vertically" className="px-1.5 py-0.5 rounded zk-hover text-[10px]">Dist Y</button>
                  </>
                )}
              </div>
            )}
            {selectedIds.length > 0 && (
              <div className="flex items-center gap-0.5">
                <button type="button" onClick={() => handleZOrderSelected('up')} title="Bring Forward" className="p-1 rounded zk-hover"><ArrowUp className="w-3 h-3" /></button>
                <button type="button" onClick={() => handleZOrderSelected('down')} title="Send Backward" className="p-1 rounded zk-hover"><ArrowDown className="w-3 h-3" /></button>
                <button type="button" onClick={handleDeleteSelected} title="Delete selected (Del)" className="p-1 rounded text-red-600 zk-hover"><Trash2 className="w-3 h-3" /></button>
              </div>
            )}
            {mode === 'pdf' && detectedFonts.length > 0 && (
              <div className="ml-auto flex items-center gap-1 overflow-x-auto thin-scroll">
                <span className="text-[10px] zk-muted">Fonts:</span>
                {detectedFonts.slice(0, 3).map((f) => (
                  <span
                    key={f.raw}
                    title={`Raw: ${f.raw} → fallback ${f.standardFallback} (asc ${f.ascenderRatio}, xH ${f.xHeightRatio})`}
                    className="px-1.5 py-0.5 rounded border zk-border-soft font-mono text-[9.5px] zk-muted whitespace-nowrap"
                  >
                    {f.cleanFamily}{f.isSubsetted ? ' (subset)' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main 3-Pane Studio Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          <PdfToolsDrawer
            open={toolsOpen}
            tab={toolsTab}
            onTabChange={setToolsTab}
            onClose={() => setToolsOpen(false)}
            busy={busy}
            pageCount={pdfPages.length}
            activePageIndex={activePdfIdx}
            allPageTexts={allPageTexts}
            docTitle={docTitle}
            onDocTitleChange={setDocTitle}
            metaAuthor={metaAuthor}
            onMetaAuthorChange={setMetaAuthor}
            metaSubject={metaSubject}
            onMetaSubjectChange={setMetaSubject}
            metaKeywords={metaKeywords}
            onMetaKeywordsChange={setMetaKeywords}
            onAutoRename={() => {
              const name = suggestPdfFilenameFromText(allPageTexts[0] || pdfPageText, docTitle);
              setDocTitle(name);
              notify(`Renamed to "${name}"`);
            }}
            onJumpToPage={(idx) => setActivePdfIdx(Math.max(0, Math.min(pdfPages.length - 1, idx)))}
            onReplaceTextAcrossPdf={(find, rep, cs) => {
              const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs ? 'g' : 'gi');
              let hits = 0;
              setAnnotationsByKey((prev) => {
                const next = { ...prev };
                for (const key of Object.keys(next)) {
                  next[key] = next[key].map((a) => {
                    if (a.kind === 'text' || a.kind === 'sticky' || a.kind === 'stamp') {
                      const updated = a.text.replace(re, () => {
                        hits += 1;
                        return rep;
                      });
                      return { ...a, text: updated };
                    }
                    return a;
                  });
                }
                return next;
              });
              setDirty(true);
              notify(hits > 0 ? `Replaced ${hits} match(es) in text layers` : 'No overlay matches — use Replace Text tool for baked source glyphs');
            }}
            onBatchRemoveAnnotations={(scope) => {
              setAnnotationsByKey((prev) => {
                const next: Record<string, StudioAnnotation[]> = {};
                for (const [k, list] of Object.entries(prev)) {
                  if (scope === 'all') next[k] = [];
                  else if (scope === 'highlights') next[k] = list.filter((a) => !(a.kind === 'stroke' && a.tool === 'highlighter'));
                  else if (scope === 'strikes') next[k] = list.filter((a) => !(a.kind === 'shape' && a.shape === 'strikethrough'));
                  else next[k] = list.filter((a) => a.kind !== 'stroke' && a.kind !== 'shape');
                }
                return next;
              });
              setSelectedIds([]);
              setDirty(true);
              notify(`Cleared ${scope} across all pages`);
            }}
            bookmarks={bookmarks}
            onAddBookmark={(title, pageIndex) => setBookmarks((b) => [...b, { id: uid('bm'), title, pageIndex }])}
            onDeleteBookmark={(id) => setBookmarks((b) => b.filter((x) => x.id !== id))}
            attachments={attachments}
            onAddAttachmentFile={async (file) => {
              const buf = new Uint8Array(await file.arrayBuffer());
              setAttachments((a) => [...a, { id: uid('att'), name: file.name, bytes: buf, mime: file.type }]);
              setDirty(true);
              notify(`Attached ${file.name}`);
            }}
            onDeleteAttachment={(id) => setAttachments((a) => a.filter((x) => x.id !== id))}
            formFields={formFields}
            tabOrderMode={tabOrderMode}
            onTabOrderModeChange={setTabOrderMode}
            onAddFormFieldPreset={(kind: PdfFormFieldKind, name, defaultValue, optsCsv) => {
              setFormFields((prev) => [
                ...prev,
                {
                  id: uid('ff'),
                  name,
                  fieldType: kind,
                  defaultValue,
                  options: optsCsv.split(',').map((s) => s.trim()).filter(Boolean),
                  pageIndex: activePdfIdx,
                  x: 0.14 + (prev.length % 2) * 0.38,
                  y: Math.min(0.84, 0.2 + Math.floor(prev.length / 2) * 0.08),
                  w: kind === 'checkbox' ? 0.032 : 0.28,
                  h: kind === 'multiline' ? 0.09 : kind === 'checkbox' ? 0.032 : 0.04,
                },
              ]);
              setDirty(true);
              notify(`Added ${kind} form field "${name}"`);
            }}
            onUpdateFormFieldValue={(id, val) => setFormFields((prev) => prev.map((f) => (f.id === id ? { ...f, defaultValue: val } : f)))}
            onDeleteFormField={(id) => setFormFields((prev) => prev.filter((f) => f.id !== id))}
            onReorderFormField={(id, dir) => {
              setFormFields((prev) => {
                const idx = prev.findIndex((x) => x.id === id);
                if (idx === -1) return prev;
                const target = dir === 'up' ? idx - 1 : idx + 1;
                if (target < 0 || target >= prev.length) return prev;
                const copy = [...prev];
                [copy[idx], copy[target]] = [copy[target], copy[idx]];
                return copy;
              });
            }}
            onAutoDetectForms={() => {
              const hints = autoDetectFormFieldHints(pdfPageText);
              if (hints.length === 0) {
                notify('No labeled blanks detected on this page');
                return;
              }
              setFormFields((prev) => [
                ...prev,
                ...hints.map((h) => ({ id: uid('ff'), ...h, defaultValue: '', options: [], pageIndex: activePdfIdx })),
              ]);
              setDirty(true);
              notify(`Auto-detected ${hints.length} form field(s)`);
            }}
            flattenOnSave={flattenOnSave}
            onFlattenOnSaveChange={setFlattenOnSave}
            existingAcroFields={existingAcroFields}
            onExistingAcroChange={(name, value) =>
              setExistingAcroFields((prev) => prev.map((f) => (f.name === name ? { ...f, value } : f)))
            }
            cropMarginPt={cropMarginPt}
            onCropMarginPtChange={setCropMarginPt}
            resizePreset={resizePreset}
            onResizePresetChange={setResizePreset}
            grayscaleExport={grayscaleExport}
            onGrayscaleExportChange={setGrayscaleExport}
            compressExport={compressExport}
            onCompressExportChange={setCompressExport}
            deskewDeg={deskewDeg}
            onDeskewDegChange={setDeskewDeg}
            onFlipActivePage={(axis) => {
              const key = pdfPages[activePdfIdx]?.id;
              if (!key) return;
              setFlippedByKey((prev) => {
                const cur = prev[key] || { h: false, v: false };
                return { ...prev, [key]: { h: axis === 'h' ? !cur.h : cur.h, v: axis === 'v' ? !cur.v : cur.v } };
              });
              setDirty(true);
              notify(`Flipped page ${axis === 'h' ? 'horizontally' : 'vertically'} (applied on Save)`);
            }}
            onMergeFiles={async (files) => {
              setBusy(true);
              try {
                const parts: Uint8Array[] = [];
                if (pdfBytes) parts.push(pdfBytes);
                for (const f of Array.from(files)) {
                  const ab = new Uint8Array(await f.arrayBuffer());
                  if (f.type.includes('pdf') || f.name.toLowerCase().endsWith('.pdf')) parts.push(ab);
                  else parts.push(await buildPdfFromImages([{ bytes: ab, mime: f.type }]));
                }
                const merged = await mergePdfByteArrays(parts);
                setLastExportedBytes(merged);
                setLastExportedName(`${docTitle}_merged.pdf`);
                await handleLoadPdf(new File([new Uint8Array(merged)], `${docTitle}_merged.pdf`, { type: 'application/pdf' }));
                notify(`Merged ${files.length} file(s)`);
              } catch (err) {
                reportError(formatFriendlyErrorLine(err, 'pdf'));
              } finally {
                setBusy(false);
              }
            }}
            onAlternateMixFile={async (file, reverseB) => {
              if (!pdfBytes) return;
              setBusy(true);
              try {
                const b = new Uint8Array(await file.arrayBuffer());
                const mixed = await alternateMixPdfPages(pdfBytes, b, reverseB);
                setLastExportedBytes(mixed);
                setLastExportedName(`${docTitle}_mixed.pdf`);
                await handleLoadPdf(new File([new Uint8Array(mixed)], `${docTitle}_mixed.pdf`, { type: 'application/pdf' }));
                notify('Alternated odd/even pages');
              } catch (err) {
                reportError(formatFriendlyErrorLine(err, 'pdf'));
              } finally {
                setBusy(false);
              }
            }}
            onSplitByRanges={async (expr) => {
              if (!pdfBytes) return;
              setBusy(true);
              try {
                const src = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
                const groups = parseSplitGroups(expr, src.getPageCount());
                for (let gi = 0; gi < groups.length; gi++) {
                  const out = await PDFDocument.create();
                  const copied = await out.copyPages(src, groups[gi]);
                  for (const p of copied) out.addPage(p);
                  const b = new Uint8Array(await out.save({ useObjectStreams: true }));
                  const url = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }));
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${docTitle}_part${gi + 1}.pdf`;
                  a.click();
                  URL.revokeObjectURL(url);
                }
                notify(`Exported ${groups.length} split PDF file(s)`);
              } catch (err) {
                reportError(formatFriendlyErrorLine(err, 'pdf'));
              } finally {
                setBusy(false);
              }
            }}
            onSplitInHalf={async () => {
              if (!pdfBytes) return;
              setBusy(true);
              try {
                const out = await splitPdfInHalf(pdfBytes);
                setLastExportedBytes(out);
                setLastExportedName(`${docTitle}_halved.pdf`);
                await handleLoadPdf(new File([new Uint8Array(out)], `${docTitle}_halved.pdf`, { type: 'application/pdf' }));
                notify('Split wide spreads in half');
              } catch (err) {
                reportError(formatFriendlyErrorLine(err, 'pdf'));
              } finally {
                setBusy(false);
              }
            }}
            onBuildNUp={async (perSheet) => {
              if (!pdfBytes) return;
              setBusy(true);
              try {
                const out = await buildNUpPdf(pdfBytes, perSheet);
                setLastExportedBytes(out);
                setLastExportedName(`${docTitle}_${perSheet}up.pdf`);
                await handleLoadPdf(new File([new Uint8Array(out)], `${docTitle}_${perSheet}up.pdf`, { type: 'application/pdf' }));
                notify(`Built ${perSheet}-up sheet layout`);
              } catch (err) {
                reportError(formatFriendlyErrorLine(err, 'pdf'));
              } finally {
                setBusy(false);
              }
            }}
            onRepairPdf={async () => {
              if (!pdfBytes) return;
              setBusy(true);
              try {
                const clean = await repairPdfBytes(pdfBytes);
                setLastExportedBytes(clean);
                setLastExportedName(`${docTitle}_repaired.pdf`);
                await handleLoadPdf(new File([new Uint8Array(clean)], `${docTitle}_repaired.pdf`, { type: 'application/pdf' }));
                notify('Rebuilt clean PDF structure');
              } catch (err) {
                reportError(formatFriendlyErrorLine(err, 'pdf'));
              } finally {
                setBusy(false);
              }
            }}
            lastExportedName={lastExportedName}
            onReopenLastExport={async () => {
              if (!lastExportedBytes || !lastExportedName) return;
              await handleLoadPdf(new File([new Uint8Array(lastExportedBytes)], lastExportedName, { type: 'application/pdf' }));
            }}
            onExportText={() => {
              const txt = allPageTexts.map((t, i) => `--- Page ${i + 1} ---\n${t}`).join('\n\n');
              const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = `${docTitle}.txt`;
              a.click();
              URL.revokeObjectURL(url);
              notify('Exported plain text');
            }}
            onExportCsv={() => {
              const csv = buildCsvFromPdfPages(allPageTexts);
              const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = `${docTitle}.csv`;
              a.click();
              URL.revokeObjectURL(url);
              notify('Exported CSV');
            }}
            onExportImages={async (fmt) => {
              if (!pdfDoc) return;
              setBusy(true);
              try {
                for (let i = 1; i <= pdfDoc.numPages; i++) {
                  const p = await pdfDoc.getPage(i);
                  const vp = p.getViewport({ scale: 1.5 });
                  const c = document.createElement('canvas');
                  c.width = Math.floor(vp.width);
                  c.height = Math.floor(vp.height);
                  const ctx = c.getContext('2d');
                  if (!ctx) continue;
                  ctx.fillStyle = '#FFFFFF';
                  ctx.fillRect(0, 0, c.width, c.height);
                  await p.render({ canvasContext: ctx, viewport: vp, canvas: c }).promise;
                  const a = document.createElement('a');
                  a.href = c.toDataURL(`image/${fmt}`, 0.9);
                  a.download = `${docTitle}_p${i}.${fmt === 'jpeg' ? 'jpg' : 'png'}`;
                  a.click();
                }
                notify(`Exported ${pdfDoc.numPages} ${fmt.toUpperCase()} image(s)`);
              } finally {
                setBusy(false);
              }
            }}
            onImagesToPdf={async (files) => {
              setBusy(true);
              try {
                const imgs = await Promise.all(
                  Array.from(files).map(async (f) => ({ bytes: new Uint8Array(await f.arrayBuffer()), mime: f.type }))
                );
                const out = await buildPdfFromImages(imgs);
                setLastExportedBytes(out);
                setLastExportedName('images_combined.pdf');
                await handleLoadPdf(new File([new Uint8Array(out)], 'images_combined.pdf', { type: 'application/pdf' }));
                notify(`Created PDF from ${files.length} image(s)`);
              } catch (err) {
                reportError(formatFriendlyErrorLine(err, 'pdf'));
              } finally {
                setBusy(false);
              }
            }}
            onExtractPageAsImage={async () => {
              const url = await renderFlattenedCanvas('image/png');
              if (!url) return;
              const a = document.createElement('a');
              a.href = url;
              a.download = `${docTitle}_p${activePdfIdx + 1}.png`;
              a.click();
              notify(`Extracted Page ${activePdfIdx + 1} as PNG`);
            }}
          />
          {/* Left Rail: PDF Page Manager OR Image Adjustments */}
          {mode === 'pdf' && hasContent && pagesOpen && (
            <aside className="flex absolute inset-y-0 left-0 z-30 shadow-2xl lg:static lg:z-auto lg:shadow-none w-48 lg:w-44 shrink-0 border-r zk-border zk-sidebar flex-col overflow-hidden">
              <div className="px-2.5 py-2 text-[11px] font-semibold zk-muted flex items-center justify-between border-b zk-border-soft">
                <span>Pages ({pdfPages.length})</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => insertBlankPageAfter(activePdfIdx)}
                    title="Insert blank page after current"
                    className="p-0.5 rounded zk-hover zk-accent-text"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPagesOpen(false)}
                    aria-label="Collapse Pages sidebar"
                    title="Collapse Pages sidebar"
                    className="p-0.5 rounded zk-hover zk-muted hover:text-current"
                  >
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto thin-scroll p-2 space-y-2">
                {pdfPages.map((pg, idx) => (
                  <div
                    key={pg.id}
                    onClick={() => {
                      setActivePdfIdx(idx);
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) setPagesOpen(false);
                    }}
                    className={`rounded-lg border p-1.5 cursor-pointer transition-all ${
                      idx === activePdfIdx
                        ? 'zk-card border-[#1F5673] dark:border-blue-500 ring-1 ring-[#1F5673]/30 shadow-xs'
                        : 'zk-border-soft opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="aspect-[3/4] bg-white rounded overflow-hidden flex items-center justify-center border border-black/5">
                      {pg.thumbnail ? (
                        <img
                          src={pg.thumbnail}
                          alt={pg.label}
                          style={{ transform: `rotate(${pg.rotation}deg)` }}
                          className="max-w-full max-h-full object-contain transition-transform"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">Blank Page</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-[10.5px] font-medium tabular-nums">
                        {idx + 1}
                        {(annotationsByKey[pg.id]?.length || 0) > 0 && (
                          <span className="ml-1 inline-block w-1.5 h-1.5 rounded-full bg-amber-500" />
                        )}
                      </span>
                      <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => rotatePdfPage(idx, -90)}
                          title="Rotate left"
                          className="p-0.5 rounded hover:bg-black/10"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => rotatePdfPage(idx, 90)}
                          title="Rotate right"
                          className="p-0.5 rounded hover:bg-black/10"
                        >
                          <RotateCw className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePdfPage(idx, -1)}
                          title="Move up"
                          className="p-0.5 rounded hover:bg-black/10 disabled:opacity-25"
                        >
                          <ArrowUp className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pdfPages.length - 1}
                          onClick={() => movePdfPage(idx, 1)}
                          title="Move down"
                          className="p-0.5 rounded hover:bg-black/10 disabled:opacity-25"
                        >
                          <ArrowDown className="w-2.5 h-2.5" />
                        </button>
                        {pdfPages.length > 1 && (
                          <button
                            type="button"
                            onClick={() => deletePdfPage(idx)}
                            title="Delete page"
                            className="p-0.5 rounded text-red-600 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </aside>
          )}

          {mode === 'image' && hasContent && showFilters && (
            <aside className="absolute inset-y-0 left-0 z-30 lg:static lg:z-auto w-[min(240px,85vw)] lg:w-56 shrink-0 border-r zk-border zk-sidebar p-3 overflow-y-auto thin-scroll space-y-4 text-xs shadow-2xl lg:shadow-none">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold">Transform & Crop</span>
                  <button
                    type="button"
                    onClick={() => setShowFilters(false)}
                    aria-label="Collapse Transform & Crop sidebar"
                    title="Collapse sidebar"
                    className="p-1 rounded zk-muted zk-hover hover:text-current"
                  >
                    <PanelLeftClose className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1 mb-2">
                  <button
                    type="button"
                    onClick={() => setAdjustments((a) => ({ ...a, rotation: (a.rotation + 270) % 360 }))}
                    className="p-1.5 rounded-lg border zk-border zk-hover flex justify-center"
                    title="Rotate left 90°"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustments((a) => ({ ...a, rotation: (a.rotation + 90) % 360 }))}
                    className="p-1.5 rounded-lg border zk-border zk-hover flex justify-center"
                    title="Rotate right 90°"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustments((a) => ({ ...a, flipH: !a.flipH }))}
                    className={`p-1.5 rounded-lg border zk-border zk-hover flex justify-center ${
                      adjustments.flipH ? 'zk-accent-soft zk-accent-text' : ''
                    }`}
                    title="Flip horizontal"
                  >
                    <FlipHorizontal className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustments((a) => ({ ...a, flipV: !a.flipV }))}
                    className={`p-1.5 rounded-lg border zk-border zk-hover flex justify-center ${
                      adjustments.flipV ? 'zk-accent-soft zk-accent-text' : ''
                    }`}
                    title="Flip vertical"
                  >
                    <FlipVertical className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1 mb-1.5">
                  {(['16:9', '4:3', '1:1', '3:4'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setCropAspect((c) => (c === ratio ? 'none' : ratio))}
                      className={`px-2 py-1 rounded-md border text-[11px] font-medium ${
                        cropAspect === ratio ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
                {cropAspect !== 'none' && (
                  <button
                    type="button"
                    onClick={applyCropPreset}
                    className="w-full flex items-center justify-center gap-1 py-1.5 rounded-lg zk-accent-btn text-[11px] font-semibold"
                  >
                    <Crop className="w-3 h-3" /> Apply {cropAspect} Crop
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="font-semibold">Color & Exposure</div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] zk-muted">
                    <span>Brightness</span>
                    <span>{adjustments.brightness}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={180}
                    value={adjustments.brightness}
                    onChange={(e) => setAdjustments((a) => ({ ...a, brightness: Number(e.target.value) }))}
                    className="w-full accent-[#1F5673]"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] zk-muted">
                    <span>Contrast</span>
                    <span>{adjustments.contrast}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={180}
                    value={adjustments.contrast}
                    onChange={(e) => setAdjustments((a) => ({ ...a, contrast: Number(e.target.value) }))}
                    className="w-full accent-[#1F5673]"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] zk-muted">
                    <span>Saturation</span>
                    <span>{adjustments.saturate}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={adjustments.saturate}
                    onChange={(e) => setAdjustments((a) => ({ ...a, saturate: Number(e.target.value) }))}
                    className="w-full accent-[#1F5673]"
                  />
                </label>
              </div>

              <div>
                <div className="font-semibold mb-2">Filters</div>
                <div className="grid grid-cols-1 gap-1">
                  {(
                    [
                      { key: 'grayscale', label: 'Document Grayscale' },
                      { key: 'sepia', label: 'Warm Archival Sepia' },
                      { key: 'invert', label: 'Invert Colors' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setAdjustments((a) => ({ ...a, [f.key]: !a[f.key] }))}
                      className={`px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-medium ${
                        adjustments[f.key] ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAdjustments(DEFAULT_ADJ)}
                    className="mt-1 px-2.5 py-1 rounded-lg zk-muted zk-hover text-[11px]"
                  >
                    Reset Adjustments
                  </button>
                </div>
                <div className="mt-3 text-[10.5px] zk-muted">
                  Original: {imageNaturalSize.w} × {imageNaturalSize.h}px
                </div>
              </div>
            </aside>
          )}

          {/* Center Editor Viewport */}
          {/* Slim edge pull-tabs for 1-click re-expanding collapsed editor sidebars */}
          {hasContent && mode === 'pdf' && !pagesOpen && (
            <button
              type="button"
              onClick={() => setPagesOpen(true)}
              aria-label="Expand Pages sidebar"
              title="Expand Pages sidebar"
              className="hidden sm:flex absolute left-0 top-1/2 -translate-y-1/2 z-20 items-center justify-center w-5 h-12 rounded-r-lg border border-l-0 zk-border zk-chrome/90 hover:w-7 hover:zk-accent-soft hover:zk-accent-text shadow-sm transition-all"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
          {hasContent && mode === 'image' && !showFilters && (
            <button
              type="button"
              onClick={() => setShowFilters(true)}
              aria-label="Expand Transform & Crop sidebar"
              title="Expand Transform & Crop sidebar"
              className="hidden sm:flex absolute left-0 top-1/2 -translate-y-1/2 z-20 items-center justify-center w-5 h-12 rounded-r-lg border border-l-0 zk-border zk-chrome/90 hover:w-7 hover:zk-accent-soft hover:zk-accent-text shadow-sm transition-all"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
          {hasContent && !aiOpen && (
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              aria-label="Expand AI Reader panel"
              title="Expand AI Reader panel"
              className="hidden sm:flex absolute right-0 top-1/2 -translate-y-1/2 z-20 items-center justify-center w-5 h-12 rounded-l-lg border border-r-0 zk-border zk-chrome/90 hover:w-7 hover:zk-accent-soft hover:zk-accent-text shadow-sm transition-all"
            >
              <PanelRightOpen className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          <main className="flex-1 overflow-auto zk-app p-4 sm:p-6 flex items-start justify-center min-w-0">
            {!hasContent ? (
              <div className="m-auto max-w-md w-full rounded-2xl border-2 border-dashed zk-border zk-card p-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl zk-accent-soft zk-accent-text flex items-center justify-center mx-auto">
                  {mode === 'pdf' ? <FileText className="w-6 h-6" /> : <ImageIcon className="w-6 h-6" />}
                </div>
                <div>
                  <h3 className="text-base font-semibold">
                    {mode === 'pdf' ? 'Open a PDF to Edit & Save' : 'Open an Image to Edit & Annotate'}
                  </h3>
                  <p className="text-xs zk-muted mt-1.5 leading-relaxed">
                    {mode === 'pdf'
                      ? 'Annotate, highlight, redact, stamp, sign, rotate, reorder, delete or insert blank pages — then export a real modified PDF or analyze with ZiinK AI Vision.'
                      : 'Crop, rotate, adjust exposure, apply document filters, annotate with ink/arrows/redactions, and read text or diagrams with ZiinK AI Vision.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => (mode === 'pdf' ? pdfInputRef.current?.click() : imgInputRef.current?.click())}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold zk-accent-btn shadow-xs"
                >
                  <Upload className="w-4 h-4" />
                  Choose {mode === 'pdf' ? 'PDF File' : 'Image File'}
                </button>
              </div>
            ) : (
              <div
                style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
                className="relative shadow-2xl rounded-lg overflow-hidden bg-white select-none shrink-0"
              >
                <canvas ref={baseCanvasRef} className="block max-w-full h-auto" />

                {/* Interactive Annotation Overlay */}
                <div
                  ref={overlayRef}
                  onPointerDown={onOverlayPointerDown}
                  onPointerMove={onOverlayPointerMove}
                  onPointerUp={onOverlayPointerUp}
                  onPointerLeave={() => setCursorNorm(null)}
                  className={`absolute inset-0 touch-none ${
                    tool === 'select'
                      ? 'cursor-default'
                      : tool === 'text' || tool === 'edit_text'
                        ? 'cursor-text'
                        : tool === 'eraser' || tool === 'pen'
                          ? 'cursor-none'
                          : 'cursor-crosshair'
                  }`}
                >
                  {/* Live Pen / Precision Eraser Circular Brush Cursor */}
                  {cursorNorm && (tool === 'eraser' || tool === 'pen') && (
                    <div
                      style={{
                        left: `${cursorNorm.x * 100}%`,
                        top: `${cursorNorm.y * 100}%`,
                        width: `${((tool === 'eraser' ? eraserSize * 2 : Math.max(4, strokeSize)) / 1000) * 100}%`,
                        aspectRatio: '1 / 1',
                        transform: 'translate(-50%, -50%)',
                        borderColor: tool === 'eraser' ? '#EF4444' : color,
                        backgroundColor: tool === 'eraser' ? 'rgba(239, 68, 68, 0.14)' : 'transparent',
                      }}
                      className="absolute rounded-full border-2 pointer-events-none z-30 shadow-xs"
                    />
                  )}
                  {/* Optional 18pt alignment grid */}
                  {gridEnabled && (
                    <div
                      className="absolute inset-0 pointer-events-none opacity-25"
                      style={{
                        backgroundImage:
                          'linear-gradient(to right, #06B6D4 1px, transparent 1px), linear-gradient(to bottom, #06B6D4 1px, transparent 1px)',
                        backgroundSize: `${(18 / Math.max(1, pageSizePt.w)) * 100}% ${(18 / Math.max(1, pageSizePt.h)) * 100}%`,
                      }}
                    />
                  )}

                  {/* Smart Snap Guides */}
                  {snapGuides.map((g, i) =>
                    g.axis === 'x' ? (
                      <div
                        key={`gx-${i}`}
                        style={{ left: `${(g.position / Math.max(1, pageSizePt.w)) * 100}%` }}
                        className="absolute inset-y-0 w-px bg-fuchsia-500/80 pointer-events-none z-20"
                      />
                    ) : (
                      <div
                        key={`gy-${i}`}
                        style={{ top: `${(g.position / Math.max(1, pageSizePt.h)) * 100}%` }}
                        className="absolute inset-x-0 h-px bg-fuchsia-500/80 pointer-events-none z-20"
                      />
                    )
                  )}

                  {/* Marquee Selection Box */}
                  {marqueeRect && (
                    <div
                      style={{
                        left: `${marqueeRect.x * 100}%`,
                        top: `${marqueeRect.y * 100}%`,
                        width: `${marqueeRect.w * 100}%`,
                        height: `${marqueeRect.h * 100}%`,
                      }}
                      className="absolute border border-sky-500 bg-sky-500/10 pointer-events-none z-20"
                    />
                  )}

                  {/* Hoverable Existing PDF Text Runs (click-to-edit Inline Text Edit) */}
                  {mode === 'pdf' && (tool === 'text' || tool === 'edit_text') && !pendingText && pageTextRuns.length > 0 && (
                    <div className="absolute inset-0 pointer-events-none z-[5]">
                      {pageTextRuns.map((run) => (
                        <div
                          key={run.id}
                          style={{
                            left: `${run.x * 100}%`,
                            top: `${run.y * 100}%`,
                            width: `${run.w * 100}%`,
                            height: `${run.h * 100}%`,
                          }}
                          className={`absolute rounded-xs transition-colors pointer-events-auto cursor-text ${
                            hoveredRunId === run.id
                              ? 'border border-sky-500/90 bg-sky-500/10'
                              : tool === 'edit_text'
                                ? 'border border-dashed border-sky-400/35 hover:border-sky-500/90 hover:bg-sky-500/10'
                                : 'border border-transparent hover:border-sky-400/70 hover:bg-sky-500/5'
                          }`}
                          onPointerEnter={() => setHoveredRunId(run.id)}
                          onPointerLeave={() => setHoveredRunId((cur) => (cur === run.id ? null : cur))}
                          onPointerDown={(e) => {
                            if (originalReadOnly || !canUsePdfTool(permissionRole, tool)) return;
                            e.preventDefault();
                            e.stopPropagation();
                            inlineOpenedAtRef.current = Date.now();
                            let previewBgHex = '#FFFFFF';
                            const c = baseCanvasRef.current;
                            if (c && c.width > 1 && c.height > 1) {
                              const ctx = c.getContext('2d');
                              if (ctx) {
                                try {
                                  const px = Math.max(0, Math.min(c.width - 1, Math.floor(Math.max(0.002, run.x - 0.004) * c.width)));
                                  const py = Math.max(0, Math.min(c.height - 1, Math.floor((run.y + run.h * 0.5) * c.height)));
                                  const d = ctx.getImageData(px, py, 1, 1).data;
                                  const hx = (v: number) => v.toString(16).padStart(2, '0');
                                  previewBgHex = `#${hx(d[0])}${hx(d[1])}${hx(d[2])}`;
                                } catch {
                                  previewBgHex = '#FFFFFF';
                                }
                              }
                            }
                            inlineOpenedAtRef.current = Date.now();
                            inlineCancelledRef.current = false;
                            inlineCommittingRef.current = false;
                            const normalizedColor = normalizeHexColor(run.colorHex || '#111827', '#111827');
                            setPendingText({
                              x: run.x,
                              y: run.y,
                              w: Math.max(run.w, 0.14),
                              value: run.text,
                              kind: 'text',
                              fontFamily: run.fontFamily,
                              fontSizePt: run.fontSizePt,
                              bold: run.bold,
                              italic: run.italic,
                              color: normalizedColor,
                              coverW: run.w,
                              coverH: run.h,
                              align: 'left',
                              letterSpacingPt: run.letterSpacingPt,
                              lineHeightRatio: run.lineHeightRatio,
                              inlineSource: {
                                originalText: run.text,
                                originXPt: run.originXPt,
                                originYPt: run.originYPt,
                                widthPt: run.widthPt,
                                heightPt: run.heightPt,
                                fontSizePt: run.fontSizePt,
                                rawFontName: run.rawFontName,
                                normalizedFontName: run.normalizedFontName,
                                isSubsetted: run.isSubsetted,
                                colorHex: normalizedColor,
                                ascentRatio: run.ascentRatio,
                                opOccurrence: run.opOccurrence,
                                letterSpacingPt: run.letterSpacingPt,
                                lineHeightRatio: run.lineHeightRatio,
                              },
                              inlineOrigX: run.x,
                              inlineOrigY: run.y,
                              previewBgHex,
                            });
                          }}
                          title={`Inline Text Edit · ${run.normalizedFontName}${run.isSubsetted ? ` (subset of ${run.rawFontName})` : ''} · ${run.fontSizePt}pt · ${run.colorHex}`}
                        />
                      ))}
                    </div>
                  )}

                  {/* Live Drag / Nudge Coordinate HUD */}
                  {liveHud && (
                    <div className="absolute top-2 right-2 z-40 px-2 py-0.5 rounded-md bg-slate-900/90 text-white text-[10px] font-mono shadow-md pointer-events-none">
                      {liveHud}
                    </div>
                  )}

                  {/* Selection Bounding Frames + Interactive Endpoint / Corner Resize Handles + Floating Context Bar */}
                  {currentAnnotations
                    .filter((a) => selectedIds.includes(a.id))
                    .map((a) => {
                      const r = getAnnotationNormRect(a);
                      const isLinear =
                        a.kind === 'shape' &&
                        (a.shape === 'arrow' || a.shape === 'line' || a.shape === 'strikethrough');
                      const isSingle = selectedIds.length === 1;
                      return (
                        <React.Fragment key={`sel-${a.id}`}>
                          {!isLinear && (
                            <div
                              style={{
                                left: `${r.x * 100}%`,
                                top: `${r.y * 100}%`,
                                width: `${r.w * 100}%`,
                                height: `${r.h * 100}%`,
                              }}
                              className="absolute border-2 border-dashed border-sky-500 pointer-events-none z-10 rounded-xs"
                            />
                          )}

                          {/* Endpoint Drag Handles for Arrows / Lines / Strikethrough */}
                          {isSingle && isLinear && a.kind === 'shape' && (
                            <>
                              <button
                                type="button"
                                aria-label="Drag start endpoint"
                                title="Drag start (hold Shift for 15° snap)"
                                onPointerDown={(e) => startHandleDrag(e, a, 'start')}
                                style={{ left: `${a.x1 * 100}%`, top: `${a.y1 * 100}%` }}
                                className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white border-2 border-sky-600 shadow-md z-30 cursor-grab active:cursor-grabbing hover:scale-125 transition-transform"
                              />
                              <button
                                type="button"
                                aria-label="Drag end endpoint"
                                title="Drag end (hold Shift for 15° snap)"
                                onPointerDown={(e) => startHandleDrag(e, a, 'end')}
                                style={{ left: `${a.x2 * 100}%`, top: `${a.y2 * 100}%` }}
                                className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-600 border-2 border-white shadow-md z-30 cursor-grab active:cursor-grabbing hover:scale-125 transition-transform"
                              />
                            </>
                          )}

                          {/* Corner Resize Handles for Rect / Ellipse / Whiteout / Redact / Signature / Link */}
                          {isSingle && !isLinear && (a.kind === 'shape' || a.kind === 'signature' || a.kind === 'link') && (
                            <>
                              {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                                <button
                                  key={corner}
                                  type="button"
                                  aria-label={`Resize ${corner}`}
                                  onPointerDown={(e) => startHandleDrag(e, a, corner)}
                                  style={{
                                    left: `${(corner.includes('e') ? r.x + r.w : r.x) * 100}%`,
                                    top: `${(corner.includes('s') ? r.y + r.h : r.y) * 100}%`,
                                  }}
                                  className="absolute w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-white border-2 border-sky-600 shadow-sm z-30 cursor-nwse-resize hover:scale-125 transition-transform"
                                />
                              ))}
                            </>
                          )}

                          {/* Floating Contextual Action Bar */}
                          {isSingle && !originalReadOnly && (
                            <div
                              style={{
                                left: `${Math.max(0.02, Math.min(0.76, r.x)) * 100}%`,
                                top: `${Math.max(0.005, r.y - 0.055) * 100}%`,
                              }}
                              onPointerDown={(e) => e.stopPropagation()}
                              className="absolute z-30 flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-slate-900 text-white shadow-lg border border-white/10 text-[10px]"
                            >
                              {(a.kind === 'text' || a.kind === 'sticky') && (
                                <button
                                  type="button"
                                  title="Edit text inline"
                                  onClick={() => {
                                    inlineOpenedAtRef.current = Date.now();
                                    inlineCancelledRef.current = false;
                                    inlineCommittingRef.current = false;
                                    setPendingText({
                                      id: a.id,
                                      x: a.x,
                                      y: a.y,
                                      w: a.coverW ? Math.max(a.coverW, 0.14) : undefined,
                                      value: a.text,
                                      kind: a.kind === 'sticky' ? 'sticky' : 'text',
                                      fontFamily: a.fontFamily || textFontFamily,
                                      fontSizePt: a.fontSize,
                                      bold: a.bold,
                                      italic: a.italic,
                                      color: normalizeHexColor(a.color, '#111827'),
                                      bgColor: a.bgColor,
                                      coverW: a.coverW,
                                      coverH: a.coverH,
                                      align: a.align,
                                      letterSpacingPt: a.letterSpacingPt ?? a.inlineSource?.letterSpacingPt,
                                      lineHeightRatio: a.lineHeightRatio ?? a.inlineSource?.lineHeightRatio,
                                      inlineSource: a.inlineSource,
                                      inlineOrigX: a.inlineOrigX,
                                      inlineOrigY: a.inlineOrigY,
                                      previewBgHex: a.previewBgHex,
                                    });
                                    setSelectedIds([]);
                                  }}
                                  className="px-1.5 py-0.5 rounded hover:bg-white/15 font-medium"
                                >
                                  Edit
                                </button>
                              )}
                              {('color' in a) && a.kind !== 'stamp' && (
                                <div className="flex items-center gap-0.5 px-1 border-r border-white/15">
                                  {PALETTE.slice(0, 5).map((sw) => (
                                    <button
                                      key={sw}
                                      type="button"
                                      onClick={() => {
                                        setAnnotationsByKey((prev) => ({
                                          ...prev,
                                          [activeKey]: (prev[activeKey] || []).map((it) =>
                                            it.id === a.id && 'color' in it ? { ...it, color: sw } : it
                                          ),
                                        }));
                                        setDirty(true);
                                      }}
                                      style={{ backgroundColor: sw }}
                                      className="w-3 h-3 rounded-full border border-white/40 hover:scale-125 transition-transform"
                                      title="Change color"
                                    />
                                  ))}
                                </div>
                              )}
                              <button type="button" onClick={handleDuplicateSelected} title="Duplicate (Ctrl+D)" className="p-1 rounded hover:bg-white/15">
                                <Copy className="w-3 h-3" />
                              </button>
                              <button type="button" onClick={() => handleZOrderSelected('up')} title="Bring forward" className="p-1 rounded hover:bg-white/15">
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button type="button" onClick={() => handleZOrderSelected('down')} title="Send backward" className="p-1 rounded hover:bg-white/15">
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button type="button" onClick={handleDeleteSelected} title="Delete" className="p-1 rounded hover:bg-red-500/80 text-red-300 hover:text-white">
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}

                  <svg
                    viewBox={`0 0 1000 ${svgViewH}`}
                    className="w-full h-full pointer-events-none"
                  >
                    {currentAnnotations.map(renderAnnoSvg)}
                    {draftAnno && renderAnnoSvg(draftAnno)}
                  </svg>

                  {/* Text, Sticky, Stamp, Signature overlays */}
                  {currentAnnotations.map((a) => {
                    if (a.kind === 'text') {
                      if (pendingText?.id === a.id) return null; // hidden while being edited directly inline
                      return (
                        <div
                          key={a.id}
                          onDoubleClick={(e) => {
                            if (originalReadOnly || !canUsePdfTool(permissionRole, 'text')) return;
                            e.stopPropagation();
                            inlineOpenedAtRef.current = Date.now();
                            inlineCancelledRef.current = false;
                            inlineCommittingRef.current = false;
                            setPendingText({
                              id: a.id,
                              x: a.x,
                              y: a.y,
                              w: a.coverW ? Math.max(a.coverW, 0.14) : undefined,
                              value: a.text,
                              kind: 'text',
                              fontFamily: a.fontFamily || textFontFamily,
                              fontSizePt: a.fontSize,
                              bold: a.bold,
                              italic: a.italic,
                              color: normalizeHexColor(a.color, '#111827'),
                              bgColor: a.bgColor,
                              coverW: a.coverW,
                              coverH: a.coverH,
                              align: a.align,
                              letterSpacingPt: a.letterSpacingPt ?? a.inlineSource?.letterSpacingPt,
                              lineHeightRatio: a.lineHeightRatio ?? a.inlineSource?.lineHeightRatio,
                              inlineSource: a.inlineSource,
                              inlineOrigX: a.inlineOrigX,
                              inlineOrigY: a.inlineOrigY,
                              previewBgHex: a.previewBgHex,
                            });
                            setSelectedIds([]);
                          }}
                          style={{
                            left: `${a.x * 100}%`,
                            top: `${a.y * 100}%`,
                            minWidth: (a.bgColor || a.inlineSource) && a.coverW ? `${a.coverW * 100}%` : undefined,
                            minHeight: (a.bgColor || a.inlineSource) && a.coverH ? `${a.coverH * 100}%` : undefined,
                            color: normalizeHexColor(a.color, '#111827'),
                            fontSize: `${a.inlineSource ? a.fontSize * ptToPxScale : Math.max(9, a.fontSize * pageZoomScaleRef)}px`,
                            fontFamily:
                              a.fontFamily === 'TimesRoman'
                                ? '"Times New Roman", Georgia, serif'
                                : a.fontFamily === 'Courier'
                                  ? '"Courier New", monospace'
                                  : 'Helvetica, Arial, sans-serif',
                            fontWeight: a.bold ? 700 : 400,
                            fontStyle: a.italic ? 'italic' : 'normal',
                            textAlign: a.align || 'left',
                            letterSpacing:
                              a.inlineSource && (a.letterSpacingPt ?? a.inlineSource.letterSpacingPt)
                                ? `${(a.letterSpacingPt ?? a.inlineSource.letterSpacingPt ?? 0) * ptToPxScale}px`
                                : undefined,
                            backgroundColor: a.inlineSource
                              ? a.previewBgHex || '#FFFFFF'
                              : a.bgColor || 'transparent',
                            padding: a.inlineSource ? 0 : a.bgColor ? '0 3px' : 0,
                            lineHeight: a.inlineSource
                              ? a.text.includes('\n') && (a.lineHeightRatio ?? a.inlineSource.lineHeightRatio)
                                ? (a.lineHeightRatio ?? a.inlineSource.lineHeightRatio)
                                : 1.05
                              : 1.24,
                          }}
                          className={`absolute whitespace-pre ${tool === 'select' ? 'pointer-events-auto cursor-move' : 'pointer-events-none'}`}
                          title={
                            a.inlineSource
                              ? `Inline Text Edit (removes original stream text on export) · Double-click to edit`
                              : 'Double-click to edit inline'
                          }
                        >
                          {a.text}
                        </div>
                      );
                    }
                    if (a.kind === 'link') {
                      return (
                        <div
                          key={a.id}
                          title={`Link → ${a.url}`}
                          style={{
                            left: `${a.x * 100}%`,
                            top: `${a.y * 100}%`,
                            width: `${a.w * 100}%`,
                            height: `${a.h * 100}%`,
                          }}
                          className="absolute px-1 flex items-center text-[11px] font-medium text-blue-700 underline decoration-blue-600/70 bg-blue-500/10 border border-blue-500/30 rounded-xs pointer-events-none truncate"
                        >
                          {a.label}
                        </div>
                      );
                    }
                    if (a.kind === 'sticky') {
                      if (pendingText?.id === a.id) return null;
                      return (
                        <div
                          key={a.id}
                          onDoubleClick={(e) => {
                            if (originalReadOnly || !canUsePdfTool(permissionRole, 'sticky')) return;
                            e.stopPropagation();
                            setPendingText({
                              id: a.id,
                              x: a.x,
                              y: a.y,
                              value: a.text,
                              kind: 'sticky',
                            });
                            setSelectedIds([]);
                          }}
                          style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%` }}
                          className={`absolute max-w-[200px] p-2 rounded-md bg-amber-100 border border-amber-500 text-amber-950 text-[11px] leading-snug shadow-md whitespace-pre-wrap ${tool === 'select' ? 'pointer-events-auto cursor-move' : 'pointer-events-none'}`}
                          title="Double-click to edit note inline"
                        >
                          {a.text}
                        </div>
                      );
                    }
                    if (a.kind === 'stamp') {
                      return (
                        <div
                          key={a.id}
                          style={{
                            left: `${a.x * 100}%`,
                            top: `${a.y * 100}%`,
                            color: a.color,
                            borderColor: a.color,
                          }}
                          className="absolute px-2.5 py-0.5 border-2 font-extrabold tracking-widest text-sm -rotate-6 pointer-events-none rounded-xs"
                        >
                          {a.text}
                        </div>
                      );
                    }
                    if (a.kind === 'signature') {
                      return (
                        <img
                          key={a.id}
                          src={a.dataUrl}
                          alt="Signature"
                          style={{
                            left: `${a.x * 100}%`,
                            top: `${a.y * 100}%`,
                            width: `${a.w * 100}%`,
                            height: `${a.h * 100}%`,
                          }}
                          className="absolute object-contain pointer-events-none"
                        />
                      );
                    }
                    return null;
                  })}

                  {/* Placed Form Field Previews */}
                  {formFields
                    .filter((f) => f.pageIndex === activePdfIdx)
                    .map((ff) => (
                      <div
                        key={`ffp-${ff.id}`}
                        style={{ left: `${ff.x * 100}%`, top: `${ff.y * 100}%`, width: `${ff.w * 100}%`, height: `${ff.h * 100}%` }}
                        className="absolute border border-sky-600/70 bg-sky-500/10 text-[10px] text-sky-900 px-1 flex items-center pointer-events-none font-mono truncate"
                      >
                        {ff.fieldType === 'checkbox' ? (ff.defaultValue === 'true' ? '☑' : '☐') : ff.defaultValue || `[${ff.name}]`}
                      </div>
                    ))}

                  {/* Inline Pending Hyperlink Input */}
                  {pendingLink && (
                    <div
                      style={{ left: `${pendingLink.x * 100}%`, top: `${pendingLink.y * 100}%` }}
                      className="absolute z-20 flex flex-col gap-1.5 p-2 rounded-lg bg-white border border-slate-300 shadow-xl w-60"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <input
                        autoFocus
                        type="text"
                        value={pendingLink.label}
                        onChange={(e) => setPendingLink({ ...pendingLink, label: e.target.value })}
                        placeholder="Link label"
                        className="text-xs px-2 py-1 text-slate-900 bg-slate-50 rounded border border-slate-200 outline-none"
                      />
                      <input
                        type="text"
                        value={pendingLink.url}
                        onChange={(e) => setPendingLink({ ...pendingLink, url: e.target.value })}
                        placeholder="https://... or #page:2"
                        className="text-xs px-2 py-1 text-slate-900 bg-slate-50 rounded border border-slate-200 outline-none"
                      />
                      {linkError && <div className="text-[10px] text-red-600">{linkError}</div>}
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => setPendingLink(null)} className="px-2 py-0.5 text-[10px] text-slate-500 hover:bg-slate-100 rounded">Cancel</button>
                        <button
                          type="button"
                          onClick={() => {
                            const check = sanitizePdfHyperlink(pendingLink.url, pdfPages.length);
                            if (!check.ok) {
                              setLinkError(check.error);
                              return;
                            }
                            pushAnnotation({
                              id: uid('ann'),
                              kind: 'link',
                              url: check.target,
                              label: pendingLink.label.trim() || check.target,
                              x: pendingLink.x,
                              y: pendingLink.y,
                              w: Math.max(0.14, (pendingLink.label.length || 6) * 0.011),
                              h: 0.036,
                            });
                            setPendingLink(null);
                          }}
                          className="px-2 py-0.5 text-[10px] font-semibold bg-sky-700 text-white rounded"
                        >
                          Add Link
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Direct In-Place Inline Text Editor (Zero Dialog) */}
                  {pendingText && (() => {
                    const effFont = pendingText.fontFamily || textFontFamily;
                    const effSize = pendingText.kind === 'sticky' ? 14 : (pendingText.fontSizePt ?? textSizePt);
                    const effBold = pendingText.bold ?? textBold;
                    const effItalic = pendingText.italic ?? textItalic;
                    const effColor = normalizeHexColor(pendingText.color || color, '#111827');
                    const effAlign = pendingText.align || 'left';
                    const effLetterSpacingPt = pendingText.letterSpacingPt ?? pendingText.inlineSource?.letterSpacingPt ?? 0;
                    const effLineHeightRatio = pendingText.lineHeightRatio ?? pendingText.inlineSource?.lineHeightRatio;
                    const lineCount = Math.max(1, pendingText.value.split('\n').length);
                    const isNativeInline = Boolean(pendingText.inlineSource);
                    const placeToolbarBelow = pendingText.y < 0.09;
                    const alignToolbarRight = pendingText.x > 0.65;
                    const editorSurfaceBg =
                      pendingText.kind === 'sticky'
                        ? '#FEF3C7'
                        : isNativeInline
                          ? pickReadableEditorBgHex(effColor, pendingText.previewBgHex || '#FFFFFF')
                          : pendingText.bgColor
                            ? pickReadableEditorBgHex(effColor, pendingText.bgColor)
                            : pickReadableEditorBgHex(effColor, '#FFFFFF');
                    const needsFallbackNotice =
                      Boolean(pendingText.inlineSource?.isSubsetted) ||
                      hasUnsupportedWinAnsiGlyphs(pendingText.value);
                    const longestLineChars = Math.max(12, ...pendingText.value.split('\n').map((l) => l.length)) + 2;
                    return (
                      <div
                        style={{
                          left: `${pendingText.x * 100}%`,
                          top: `${pendingText.y * 100}%`,
                          minWidth: pendingText.w ? `${pendingText.w * 100}%` : '140px',
                        }}
                        className="absolute z-30"
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        {/* Slim Floating Context Bar (auto-flips near top/right edges) */}
                        <div
                          onMouseDown={() => {
                            inlineToolbarFocusRef.current = true;
                          }}
                          onMouseUp={(e) => {
                            const tag = (e.target as HTMLElement | null)?.tagName;
                            if (tag === 'SELECT' || tag === 'OPTION' || tag === 'INPUT') return;
                            inlineToolbarFocusRef.current = false;
                            inlineTextRef.current?.focus();
                          }}
                          className={`absolute ${placeToolbarBelow ? 'top-full mt-1.5' : 'bottom-full mb-1.5'} ${alignToolbarRight ? 'right-0' : 'left-0'} flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-slate-900 text-white shadow-xl border border-white/10 text-[10px] whitespace-nowrap`}
                        >
                          <select
                            value={effFont}
                            onChange={(e) => {
                              const next = e.target.value as TextFontFamily;
                              setTextFontFamily(next);
                              setPendingText({ ...pendingText, fontFamily: next });
                            }}
                            onBlur={() => {
                              inlineToolbarFocusRef.current = false;
                            }}
                            className="bg-slate-800 text-white text-[10px] px-1 py-0.5 rounded outline-none"
                            aria-label={needsFallbackNotice ? 'Fallback font family' : 'Font family'}
                            title={
                              needsFallbackNotice
                                ? `Fallback font selector (original: ${pendingText.inlineSource?.rawFontName || 'embedded font'})`
                                : 'Font family'
                            }
                          >
                            {FALLBACK_FONT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          {needsFallbackNotice && (
                            <span
                              className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 text-[9px] font-medium"
                              title={
                                pendingText.inlineSource?.isSubsetted
                                  ? `Original font "${pendingText.inlineSource.rawFontName}" is subsetted — choose a closest fallback font.`
                                  : 'Some characters are outside standard PDF encoding and will map cleanly via fallback font.'
                              }
                            >
                              Fallback
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const n = Math.max(8, Math.round(effSize - 1));
                              setTextSizePt(n);
                              setPendingText({ ...pendingText, fontSizePt: n });
                            }}
                            className="p-0.5 rounded hover:bg-white/15"
                            title="Decrease size"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center font-mono">{Math.round(effSize)}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const n = Math.min(72, Math.round(effSize + 1));
                              setTextSizePt(n);
                              setPendingText({ ...pendingText, fontSizePt: n });
                            }}
                            className="p-0.5 rounded hover:bg-white/15"
                            title="Increase size"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTextBold(!effBold);
                              setPendingText({ ...pendingText, bold: !effBold });
                            }}
                            className={`p-1 rounded ${effBold ? 'bg-sky-500 text-white' : 'hover:bg-white/15'}`}
                            title="Bold"
                          >
                            <Bold className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTextItalic(!effItalic);
                              setPendingText({ ...pendingText, italic: !effItalic });
                            }}
                            className={`p-1 rounded ${effItalic ? 'bg-sky-500 text-white' : 'hover:bg-white/15'}`}
                            title="Italic"
                          >
                            <Italic className="w-3 h-3" />
                          </button>
                          <div className="flex items-center gap-0.5 px-0.5 border-l border-white/15">
                            <button
                              type="button"
                              onClick={() => setPendingText({ ...pendingText, align: 'left' })}
                              className={`p-1 rounded ${effAlign === 'left' ? 'bg-sky-500 text-white' : 'hover:bg-white/15'}`}
                              title="Align left"
                            >
                              <AlignLeft className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingText({ ...pendingText, align: 'center' })}
                              className={`p-1 rounded ${effAlign === 'center' ? 'bg-sky-500 text-white' : 'hover:bg-white/15'}`}
                              title="Align center"
                            >
                              <AlignCenterHorizontal className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingText({ ...pendingText, align: 'right' })}
                              className={`p-1 rounded ${effAlign === 'right' ? 'bg-sky-500 text-white' : 'hover:bg-white/15'}`}
                              title="Align right"
                            >
                              <AlignRight className="w-3 h-3" />
                            </button>
                          </div>
                          {pendingText.kind === 'text' && !isNativeInline && (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingText({
                                  ...pendingText,
                                  bgColor: pendingText.bgColor ? undefined : '#FFFFFF',
                                })
                              }
                              className={`px-1 py-0.5 rounded text-[9px] font-semibold ${
                                pendingText.bgColor ? 'bg-white text-slate-900' : 'hover:bg-white/15 text-slate-300'
                              }`}
                              title="Toggle manual white background behind new text box"
                            >
                              BG
                            </button>
                          )}
                          <div className="flex items-center gap-0.5 px-1 border-l border-white/15">
                            {PALETTE.slice(0, 5).map((sw) => (
                              <button
                                key={sw}
                                type="button"
                                onClick={() => {
                                  const next = normalizeHexColor(sw, '#111827');
                                  setColor(next);
                                  setPendingText({ ...pendingText, color: next });
                                }}
                                style={{ backgroundColor: sw }}
                                className={`w-3 h-3 rounded-full border ${
                                  effColor.toLowerCase() === sw.toLowerCase() ? 'border-white scale-125' : 'border-white/30'
                                }`}
                                title="Text color"
                              />
                            ))}
                            <input
                              type="color"
                              value={normalizeHexColor(effColor, '#111827')}
                              onChange={(e) => {
                                const next = normalizeHexColor(e.target.value, '#111827');
                                setColor(next);
                                setPendingText({ ...pendingText, color: next });
                              }}
                              onBlur={() => {
                                inlineToolbarFocusRef.current = false;
                              }}
                              aria-label="Custom text color"
                              title={`Text color (${effColor})`}
                              className="w-4 h-4 rounded border border-white/30 bg-transparent cursor-pointer p-0"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={commitPendingText}
                            className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white ml-0.5"
                            title="Apply Inline Text Edit (Enter)"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              inlineCancelledRef.current = true;
                              setPendingText(null);
                            }}
                            className="p-1 rounded hover:bg-white/15 text-slate-300"
                            title="Cancel (Esc)"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Live On-Page Textarea */}
                        <textarea
                          ref={inlineTextRef}
                          rows={lineCount}
                          value={pendingText.value}
                          onChange={(e) => setPendingText({ ...pendingText, value: e.target.value })}
                          onBlur={() => {
                            if (inlineToolbarFocusRef.current || inlineCancelledRef.current) return;
                            // Ignore synthetic blur triggered by pointerup completing the click that opened the box
                            if (Date.now() - inlineOpenedAtRef.current < 260) {
                              requestAnimationFrame(() => inlineTextRef.current?.focus());
                              return;
                            }
                            commitPendingText();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              commitPendingText();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              inlineCancelledRef.current = true;
                              setPendingText(null);
                            }
                          }}
                          placeholder={
                            pendingText.kind === 'sticky'
                              ? 'Type note…'
                              : 'Type directly on page…'
                          }
                          style={{
                            color: pendingText.kind === 'sticky' ? '#451A03' : effColor,
                            caretColor: pendingText.kind === 'sticky' ? '#451A03' : effColor,
                            fontSize: `${isNativeInline ? effSize * ptToPxScale : Math.max(9, effSize * pageZoomScaleRef)}px`,
                            fontFamily:
                              effFont === 'TimesRoman'
                                ? '"Times New Roman", Georgia, serif'
                                : effFont === 'Courier'
                                  ? '"Courier New", monospace'
                                  : 'Helvetica, Arial, sans-serif',
                            fontWeight: effBold ? 700 : 400,
                            fontStyle: effItalic ? 'italic' : 'normal',
                            textAlign: effAlign,
                            letterSpacing:
                              isNativeInline && effLetterSpacingPt
                                ? `${effLetterSpacingPt * ptToPxScale}px`
                                : undefined,
                            backgroundColor: editorSurfaceBg,
                            lineHeight: isNativeInline
                              ? lineCount > 1 && effLineHeightRatio
                                ? effLineHeightRatio
                                : 1.05
                              : 1.24,
                            padding: isNativeInline ? '0 2px' : undefined,
                            minWidth: pendingText.w ? '100%' : '120px',
                            width: `${longestLineChars}ch`,
                          }}
                          className={`max-w-[560px] ${isNativeInline ? 'py-0' : 'px-1 py-0'} border border-sky-500 ring-2 ring-sky-500/40 rounded-xs outline-none resize-none overflow-hidden shadow-sm`}
                        />
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </main>

          {/* Right Panel: ZiinK AI Deep Document & Vision Reader */}
          {aiOpen && (
            <aside className="absolute inset-y-0 right-0 z-30 lg:static lg:z-auto w-[min(320px,92vw)] lg:w-80 shrink-0 border-l zk-border zk-sidebar flex flex-col overflow-hidden shadow-2xl lg:shadow-none">
              <div className="px-3.5 py-2.5 border-b zk-border-soft flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 zk-accent-text shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">ZiinK AI Deep Reader</div>
                    <div className="text-[10px] zk-muted truncate">Vision OCR · Formulas · Tables · Diagrams</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAiOpen(false)}
                  aria-label="Collapse AI Reader panel"
                  title="Collapse AI Reader panel"
                  className="p-1 rounded-md zk-muted zk-hover hover:text-current shrink-0"
                >
                  <PanelRightClose className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 border-b zk-border-soft space-y-2">
                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-medium">
                  {(
                    [
                      { id: 'full_ocr', label: 'Full OCR' },
                      { id: 'tables', label: 'Extract Tables' },
                      { id: 'formulas', label: 'Read Formulas' },
                      { id: 'diagram', label: 'Explain Diagram' },
                      { id: 'summary', label: 'Summarize Page' },
                      { id: 'qa', label: 'Quiz Q&A' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={aiBusy || !hasContent}
                      onClick={() => handleRunAiReader(m.id)}
                      className={`px-2 py-1.5 rounded-lg border text-left transition-colors disabled:opacity-45 ${
                        aiMode === m.id && aiResult
                          ? 'zk-accent-soft zk-accent-text border-transparent'
                          : 'zk-card zk-border zk-hover'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && aiPrompt.trim() && hasContent) {
                        handleRunAiReader('custom');
                      }
                    }}
                    placeholder="Ask anything about this page…"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border zk-border zk-card outline-none"
                  />
                  <button
                    type="button"
                    disabled={aiBusy || !hasContent || !aiPrompt.trim()}
                    onClick={() => handleRunAiReader('custom')}
                    className="px-2.5 py-1.5 rounded-lg zk-accent-btn disabled:opacity-45"
                    title="Ask ZiinK AI"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto thin-scroll p-3 space-y-3">
                {aiBusy && (
                  <div className="flex items-center gap-2 text-xs zk-muted py-6 justify-center">
                    <Loader2 className="w-4 h-4 animate-spin zk-accent-text" />
                    <span>Reading pixels & structure with ZiinK AI…</span>
                  </div>
                )}

                {!aiBusy && !aiResult && (
                  <div className="text-[11.5px] zk-muted leading-relaxed p-3 rounded-xl border zk-border-soft zk-paper">
                    Select a reading mode above to inspect the active PDF page or image using multimodal vision — ideal for scanned sheets, handwritten equations, dense tables, charts, and diagrams.
                  </div>
                )}

                {!aiBusy && aiResult && (
                  <>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onInsertAiResultToNotes(
                            `${docTitle}${mode === 'pdf' ? ` (p.${activePdfIdx + 1})` : ''} — AI Read`,
                            aiResult.markdown,
                            aiResult.equations
                          );
                          notify('Sent AI reading to Notes');
                        }}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold zk-accent-btn"
                      >
                        <BookOpen className="w-3 h-3" /> Send to Notes
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onInsertAiResultToCanvas(
                            `${docTitle} AI`,
                            aiResult.keyPoints.length > 0
                              ? aiResult.keyPoints.map((k) => `• ${k}`).join('\n')
                              : aiResult.markdown.slice(0, 600)
                          );
                          notify('Pinned AI summary to Canvas');
                        }}
                        className="px-2 py-1.5 rounded-lg text-[11px] font-medium border zk-border zk-hover"
                        title="Pin to Canvas"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(aiResult.markdown);
                          setCopiedAi(true);
                          window.setTimeout(() => setCopiedAi(false), 1800);
                        }}
                        className="px-2 py-1.5 rounded-lg text-[11px] font-medium border zk-border zk-hover"
                        title="Copy markdown"
                      >
                        {copiedAi ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {aiResult.equations.length > 0 && (
                      <div className="p-2.5 rounded-xl border zk-border-soft zk-paper space-y-1">
                        <div className="text-[10.5px] font-semibold zk-muted">Detected Equations</div>
                        {aiResult.equations.map((eq, i) => (
                          <div key={i} className="font-mono text-[11px] px-2 py-1 rounded bg-black/[0.04] dark:bg-white/[0.05] break-all">
                            {eq}
                          </div>
                        ))}
                      </div>
                    )}

                    {aiResult.keyPoints.length > 0 && (
                      <div className="p-2.5 rounded-xl border zk-border-soft zk-paper space-y-1">
                        <div className="text-[10.5px] font-semibold zk-muted">Key Takeaways</div>
                        <ul className="space-y-1 text-[11.5px] list-disc pl-4">
                          {aiResult.keyPoints.map((kp, i) => (
                            <li key={i}>{kp}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="p-2.5 rounded-xl border zk-border-soft zk-card text-[11.5px] leading-relaxed whitespace-pre-wrap break-words">
                      {aiResult.markdown}
                    </div>
                  </>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* Signature Modal (Draw / Type / Upload or Camera) */}
      {sigOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl zk-card border zk-border shadow-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">Add Your Signature</div>
              <button type="button" onClick={() => setSigOpen(false)} className="p-1 rounded zk-hover">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-1 p-0.5 rounded-lg border zk-border-soft zk-paper text-xs">
              {(['draw', 'type', 'upload'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSigTab(st)}
                  className={`flex-1 py-1 rounded-md font-medium capitalize ${
                    sigTab === st ? 'zk-card shadow-xs font-semibold' : 'zk-muted'
                  }`}
                >
                  {st === 'upload' ? 'Upload / Camera' : st}
                </button>
              ))}
            </div>
            {sigTab === 'draw' && (
              <canvas
                ref={sigCanvasRef}
                width={480}
                height={170}
                onPointerDown={startSigDraw}
                onPointerMove={moveSigDraw}
                onPointerUp={endSigDraw}
                onPointerLeave={endSigDraw}
                className="w-full h-40 bg-white border border-slate-300 rounded-xl cursor-crosshair touch-none"
              />
            )}
            {sigTab === 'type' && (
              <div className="space-y-2">
                <input
                  type="text"
                  autoFocus
                  value={typedSig}
                  onChange={(e) => setTypedSig(e.target.value)}
                  placeholder="Type your full name…"
                  className="w-full px-3 py-2 rounded-lg border zk-border zk-paper text-sm outline-none"
                />
                <div className="h-24 rounded-xl bg-white border border-slate-300 flex items-center justify-center text-3xl italic font-serif text-slate-900">
                  {typedSig || 'Your Signature'}
                </div>
              </div>
            )}
            {sigTab === 'upload' && (
              <div className="space-y-2 text-center py-4 border-2 border-dashed zk-border rounded-xl">
                <input
                  ref={sigUploadRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const dataUrl = await fileToDataUrl(f);
                    setSavedSignature(dataUrl);
                    setSigOpen(false);
                    setTool('signature');
                    notify('Signature image ready — click page to place');
                  }}
                />
                <button
                  type="button"
                  onClick={() => sigUploadRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold zk-accent-btn"
                >
                  <Camera className="w-4 h-4" />
                  Upload Image or Snap Photo
                </button>
              </div>
            )}
            <div className="flex items-center justify-between">
              {sigTab === 'draw' ? (
                <button
                  type="button"
                  onClick={() => {
                    const c = sigCanvasRef.current;
                    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border zk-border zk-hover"
                >
                  Clear
                </button>
              ) : (
                <span />
              )}
              {sigTab !== 'upload' && (
                <button
                  type="button"
                  onClick={saveSigAndApply}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg zk-accent-btn"
                >
                  Use Signature
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      <PdfSuitePanel
        open={suiteOpen}
        onClose={() => setSuiteOpen(false)}
        pdfBytes={pdfBytes}
        docTitle={docTitle}
        allPageTexts={allPageTexts}
        detectedFonts={detectedFonts.map((f) => f.cleanFamily)}
        onApplyBytesToEditor={async (bytes, label) => {
          const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
          const file = new File([ab], `${docTitle || 'document'}.pdf`, { type: 'application/pdf' });
          await handleLoadPdf(file);
          setDirty(true);
          notify(label);
        }}
        onNotify={notify}
        onError={reportError}
        onJumpToEditTool={(nextTool) => {
          setTool(nextTool);
          if (nextTool === 'signature' && !savedSignature) setSigOpen(true);
        }}
        onOpenLegacyDrawer={(tab) => {
          setToolsTab(tab);
          setToolsOpen(true);
        }}
        onRemovePageIndices={(indices) => {
          const drop = new Set(indices);
          setPdfPages((prev) => prev.filter((_, idx) => !drop.has(idx)));
          setActivePdfIdx(0);
          setDirty(true);
        }}
      />
      {showCapMatrix && (() => {
        const sum = summarizePdfCapabilityMatrix();
        return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-3xl max-h-[82vh] flex flex-col rounded-2xl border zk-border zk-card shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b zk-border zk-chrome">
                <div>
                  <div className="text-sm font-display font-semibold">PDF Capability Reality Matrix ({sum.total} groups)</div>
                  <div className="text-[11px] zk-muted">
                    Native Client: {sum.counts.native_client} · Native Server: {sum.counts.native_server} · Approx: {sum.counts.client_approximation} · External Worker: {sum.counts.external_worker_required} · Hooks: {sum.counts.stub_hook}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCapMatrix(false)}
                  aria-label="Close capabilities matrix"
                  className="p-1.5 rounded-lg zk-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto thin-scroll p-4">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b zk-border text-neutral-500">
                      <th className="py-1.5 pr-2">Category</th>
                      <th className="py-1.5 pr-2">Capability</th>
                      <th className="py-1.5 pr-2">Execution Tier</th>
                      <th className="py-1.5">Reality Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PDF_CAPABILITY_MATRIX.map((row) => (
                      <tr key={row.id} className="border-b zk-border-soft align-top">
                        <td className="py-2 pr-2 font-medium whitespace-nowrap">{row.category}</td>
                        <td className="py-2 pr-2">{row.name}</td>
                        <td className="py-2 pr-2 font-mono text-[10px] whitespace-nowrap">
                          {row.tier === 'external_worker_required' ? (
                            <span
                              title="External worker required — not live yet (ZK-PRO-LOCK-23)."
                              className="inline-flex items-center px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                            >
                              Locked · Soon (ZK-PRO-LOCK-23)
                            </span>
                          ) : (
                            PDF_EXECUTION_TIER_LABELS[row.tier]
                          )}
                        </td>
                        <td className="py-2 zk-muted">{row.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

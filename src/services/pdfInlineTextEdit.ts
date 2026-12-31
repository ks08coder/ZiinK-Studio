import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFPage,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
  rgb,
  type PDFFont,
} from 'pdf-lib';

export type InlineTextFontFamily = 'Helvetica' | 'TimesRoman' | 'Courier';

export interface FallbackFontOption {
  value: InlineTextFontFamily;
  label: string;
  cssFamily: string;
}

export const FALLBACK_FONT_OPTIONS: readonly FallbackFontOption[] = [
  { value: 'Helvetica', label: 'Sans (Helvetica)', cssFamily: 'Helvetica, Arial, sans-serif' },
  { value: 'TimesRoman', label: 'Serif (Times)', cssFamily: '"Times New Roman", Georgia, serif' },
  { value: 'Courier', label: 'Mono (Courier)', cssFamily: '"Courier New", monospace' },
];

export interface InlineTextSpan {
  id: string;
  text: string;
  /** Normalized 0..1 bounding box relative to displayed viewport */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Exact PDF user-space baseline origin in points */
  originXPt: number;
  originYPt: number;
  widthPt: number;
  heightPt: number;
  fontSizePt: number;
  fontFamily: InlineTextFontFamily;
  bold: boolean;
  italic: boolean;
  rawFontName: string;
  normalizedFontName: string;
  isSubsetted: boolean;
  colorHex: string;
  /** Font ascent ratio relative to em size (from pdfjs styles, e.g. 0.718 for Helvetica) */
  ascentRatio: number;
  /** Extracted character spacing (PDF `Tc`) in points */
  letterSpacingPt: number;
  /** Extracted line-height ratio (PDF `TL / fontSizePt`, default 1.2) */
  lineHeightRatio: number;
  /** 0-based occurrence index of the matching text run on the page */
  opOccurrence: number;
}

export interface InlineTextEditSource {
  originalText: string;
  originXPt: number;
  originYPt: number;
  widthPt: number;
  heightPt: number;
  fontSizePt: number;
  rawFontName: string;
  normalizedFontName: string;
  isSubsetted: boolean;
  colorHex: string;
  ascentRatio: number;
  letterSpacingPt?: number;
  lineHeightRatio?: number;
  opOccurrence: number;
}

export interface InlineTextEditPayload {
  source: InlineTextEditSource;
  newText: string;
  fontFamily: InlineTextFontFamily;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  colorHex: string;
  align?: 'left' | 'center' | 'right';
  letterSpacingPt?: number;
  lineHeightRatio?: number;
  /** Optional moved baseline origin when the user drags the edited line */
  originXPt?: number;
  originYPt?: number;
}

export interface StreamRemovalResult {
  removed: boolean;
  matchedBy?: 'exact_operator' | 'substring_operator' | 'multi_operator' | 'origin_fallback';
  reason?: string;
}

export interface ApplyInlineEditsSummary {
  applied: number;
  removedCount: number;
  unremovedCount: number;
  results: Array<{ originalText: string; newText: string } & StreamRemovalResult>;
}

export interface PdfJsOperatorListLike {
  fnArray: number[];
  argsArray: unknown[];
}

export interface PdfJsOpsMap {
  save?: number;
  restore?: number;
  transform?: number;
  beginText?: number;
  endText?: number;
  setCharSpacing?: number;
  setWordSpacing?: number;
  setLeading?: number;
  setFont?: number;
  moveText?: number;
  setLeadingMoveText?: number;
  setTextMatrix?: number;
  showText?: number;
  showSpacedText?: number;
  nextLineShowText?: number;
  nextLineSetSpacingShowText?: number;
  setFillGray?: number;
  setFillRGBColor?: number;
  setFillCMYKColor?: number;
  setFillColor?: number;
  setFillColorN?: number;
}

/** Default operator numbers matching pdfjs-dist v6. */
const DEFAULT_OPS: Required<PdfJsOpsMap> = {
  save: 10,
  restore: 11,
  transform: 12,
  beginText: 31,
  endText: 32,
  setCharSpacing: 33,
  setWordSpacing: 34,
  setLeading: 36,
  setFont: 37,
  moveText: 40,
  setLeadingMoveText: 41,
  setTextMatrix: 42,
  showText: 44,
  showSpacedText: 45,
  nextLineShowText: 46,
  nextLineSetSpacingShowText: 47,
  setFillColor: 54,
  setFillColorN: 55,
  setFillGray: 57,
  setFillRGBColor: 59,
  setFillCMYKColor: 61,
};

export interface PdfJsFontHint {
  name?: string;
  bold?: boolean;
  italic?: boolean;
  isSerifFont?: boolean;
  isMonospace?: boolean;
}

export interface RawPdfJsTextItemLike {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  fontName?: string;
}

// ── Font & glyph helpers ────────────────────────────────────────────────────

export function isSubsettedFontName(rawName: string): boolean {
  const clean = String(rawName || '').trim().replace(/^\//, '');
  if (!clean) return false;
  return /^[A-Z]{6}\+/.test(clean) || /\bsubset\b/i.test(clean);
}

export function stripSubsetPrefix(rawName: string): string {
  return String(rawName || '')
    .trim()
    .replace(/^\//, '')
    .replace(/^[A-Z]{6}\+/, '');
}

export function normalizeFontName(rawName: string): string {
  return stripSubsetPrefix(rawName)
    .replace(/[,_]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/(PSMT|MT)$/i, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .trim();
}

export function classifyClosestFallbackFont(
  rawName: string,
  hint?: PdfJsFontHint & { styleFamily?: string }
): {
  family: InlineTextFontFamily;
  bold: boolean;
  italic: boolean;
  isSubsetted: boolean;
  displayName: string;
  normalizedName: string;
} {
  const effectiveRaw = hint?.name || rawName;
  const subsetted = isSubsettedFontName(rawName) || isSubsettedFontName(effectiveRaw);
  const cleaned = stripSubsetPrefix(effectiveRaw);
  const normalizedName = normalizeFontName(effectiveRaw) || normalizeFontName(rawName) || 'Helvetica';
  const normalizedStyle = String(hint?.styleFamily || '').toLowerCase();
  const cleanedLower = cleaned.toLowerCase();
  const combined = `${cleanedLower} ${normalizedStyle}`;
  const isSansStyle = /sans-serif|sans\b/.test(normalizedStyle);
  const family: InlineTextFontFamily =
    hint?.isMonospace || /courier|mono|consolas|menlo|fira.?code|source.?code|inconsolata|jetbrains/.test(combined)
      ? 'Courier'
      : hint?.isSerifFont ||
          /times|georgia|garamond|palatino|cambria|merriweather|baskerville|book|century|minion/.test(cleanedLower) ||
          (!isSansStyle && /\bserif\b/.test(combined))
        ? 'TimesRoman'
        : 'Helvetica';
  const bold = Boolean(hint?.bold) || /bold|black|heavy|semibold|demi|\bbd\b|w[6-9]00/.test(combined);
  const italic = Boolean(hint?.italic) || /italic|oblique|\bit\b|slant/.test(combined);
  return {
    family,
    bold,
    italic,
    isSubsetted: subsetted,
    displayName: cleaned || family,
    normalizedName,
  };
}

const WIN_ANSI_EXTRAS = new Set<number>([
  0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e,
  0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203a, 0x20ac,
  0x2122, 0x0152, 0x0153, 0x0160, 0x0161, 0x0178, 0x017d, 0x017e,
  0x0192, 0x02c6, 0x02dc,
]);

export function hasUnsupportedWinAnsiGlyphs(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x0a || code === 0x0d || code === 0x09) continue;
    if (code >= 0x20 && code <= 0x7e) continue;
    if (code >= 0xa0 && code <= 0xff) continue;
    if (WIN_ANSI_EXTRAS.has(code)) continue;
    return true;
  }
  return false;
}

export function sanitizeTextForStandardFont(text: string): string {
  const map: Record<string, string> = {
    '→': '->',
    '←': '<-',
    '↔': '<->',
    '⇒': '=>',
    '≤': '<=',
    '≥': '>=',
    '≠': '!=',
    '×': 'x',
    '÷': '/',
    '✓': '[x]',
    '✔': '[x]',
    '✗': '[ ]',
    '✘': '[ ]',
    '−': '-',
    '‐': '-',
    '‑': '-',
  };
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (map[ch]) {
      out += map[ch];
      continue;
    }
    const code = text.charCodeAt(i);
    if (
      code === 0x0a ||
      code === 0x0d ||
      code === 0x09 ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WIN_ANSI_EXTRAS.has(code)
    ) {
      out += ch;
    } else {
      out += '?';
    }
  }
  return out;
}

export function rgb01ToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255)));
  const hex = (n: number) => clamp(n).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function normalizeHexColor(input: string, fallback = '#111827'): string {
  const raw = String(input || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    const h = raw.slice(1);
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toLowerCase();
  }
  const rgbMatch = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if ([r, g, b].every(Number.isFinite)) {
      const is255 = r > 1 || g > 1 || b > 1;
      return rgb01ToHex(is255 ? r / 255 : r, is255 ? g / 255 : g, is255 ? b / 255 : b);
    }
  }
  return fallback;
}

export function hexToRgb01(hex: string): ReturnType<typeof rgb> {
  const normalized = normalizeHexColor(hex, '#111827').slice(1);
  const num = parseInt(normalized, 16);
  if (Number.isNaN(num)) return rgb(0.067, 0.094, 0.153);
  return rgb(((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255);
}

function relativeLuminance(hex: string): number {
  const norm = normalizeHexColor(hex, '#111827').slice(1);
  const n = parseInt(norm, 16);
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear((n >> 16) & 255);
  const g = toLinear((n >> 8) & 255);
  const b = toLinear(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Ensures the active inline editor input always has crisp readable contrast while typing,
 * without altering the exported PDF background (which remains completely transparent / mask-free).
 */
export function pickReadableEditorBgHex(textHex: string, sampledBgHex: string): string {
  const normBg = normalizeHexColor(sampledBgHex, '#ffffff');
  if (getContrastRatio(textHex, normBg) >= 3.0) return normBg;
  return relativeLuminance(textHex) > 0.5 ? '#0f172a' : '#ffffff';
}

export function parseColorArgToHex(kind: 'gray' | 'rgb' | 'cmyk', args: unknown): string | null {
  if (!args) return null;
  let tuple: unknown[] = [];
  if (Array.isArray(args)) {
    if (args.length === 1 && (Array.isArray(args[0]) || ArrayBuffer.isView(args[0]))) {
      tuple = Array.from(args[0] as ArrayLike<number>);
    } else {
      tuple = args;
    }
  } else if (ArrayBuffer.isView(args)) {
    tuple = Array.from(args as unknown as ArrayLike<number>);
  }
  if (tuple.length === 0) return null;

  if (kind === 'gray') {
    const g = Number(tuple[0]);
    if (Number.isFinite(g)) {
      const norm = g > 1 ? g / 255 : g;
      return rgb01ToHex(norm, norm, norm);
    }
    return null;
  }
  if (kind === 'cmyk') {
    if (tuple.length < 4) return null;
    const c = Number(tuple[0]);
    const m = Number(tuple[1]);
    const y = Number(tuple[2]);
    const k = Number(tuple[3]);
    if (![c, m, y, k].every(Number.isFinite)) return null;
    const is100 = c > 1 || m > 1 || y > 1 || k > 1;
    const cn = Math.max(0, Math.min(1, is100 ? c / 100 : c));
    const mn = Math.max(0, Math.min(1, is100 ? m / 100 : m));
    const yn = Math.max(0, Math.min(1, is100 ? y / 100 : y));
    const kn = Math.max(0, Math.min(1, is100 ? k / 100 : k));
    return rgb01ToHex((1 - cn) * (1 - kn), (1 - mn) * (1 - kn), (1 - yn) * (1 - kn));
  }
  const first = tuple[0];
  if (typeof first === 'string') {
    const parsed = normalizeHexColor(first, '');
    if (parsed) return parsed;
  }
  if (tuple.length >= 3) {
    const r = Number(tuple[0]);
    const g = Number(tuple[1]);
    const b = Number(tuple[2]);
    if ([r, g, b].every(Number.isFinite)) {
      const is255 = r > 1 || g > 1 || b > 1;
      return rgb01ToHex(is255 ? r / 255 : r, is255 ? g / 255 : g, is255 ? b / 255 : b);
    }
  }
  return null;
}

// ── 2D affine matrix helpers (PDF [a,b,c,d,e,f]) ───────────────────────────

type Mat6 = [number, number, number, number, number, number];
const IDENTITY: Mat6 = [1, 0, 0, 1, 0, 0];

function mulMat(m1: Mat6, m2: Mat6): Mat6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function readMat6(v: unknown): Mat6 | null {
  if (!v || typeof v !== 'object') return null;
  const arr = v as Record<number, number>;
  const nums = [arr[0], arr[1], arr[2], arr[3], arr[4], arr[5]];
  if (nums.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return nums as Mat6;
  }
  return null;
}

// ── Color- & origin-aware text span extraction ──────────────────────────────

interface OpTextColorEvent {
  xPt: number;
  yPt: number;
  colorHex: string;
  fontKey: string;
  fontSizePt: number;
  charSpacingPt: number;
  leadingPt: number;
  text: string;
}

function extractTextFromPdfJsGlyphArg(arg: unknown): string {
  if (!Array.isArray(arg)) return '';
  let out = '';
  for (const ch of arg) {
    if (typeof ch === 'object' && ch !== null && 'unicode' in ch) {
      const u = (ch as { unicode?: string }).unicode;
      if (typeof u === 'string') out += u;
    }
  }
  return out;
}

function buildColorEventsFromOperatorList(
  ol: PdfJsOperatorListLike | undefined,
  opsMap?: PdfJsOpsMap
): OpTextColorEvent[] {
  if (!ol || !Array.isArray(ol.fnArray) || !Array.isArray(ol.argsArray)) return [];
  const ops: Required<PdfJsOpsMap> = { ...DEFAULT_OPS, ...(opsMap || {}) };
  const events: OpTextColorEvent[] = [];

  const stack: Array<{
    ctm: Mat6;
    fillHex: string;
    leading: number;
    charSpacing: number;
    wordSpacing: number;
    fontKey: string;
    fontSizePt: number;
  }> = [];
  let ctm: Mat6 = [...IDENTITY];
  let tm: Mat6 = [...IDENTITY];
  let tlm: Mat6 = [...IDENTITY];
  let fillHex = '#000000';
  let leading = 0;
  let charSpacing = 0;
  let wordSpacing = 0;
  let fontKey = '';
  let fontSizePt = 0;

  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i];
    const args = ol.argsArray[i];
    if (fn === ops.save) {
      stack.push({ ctm: [...ctm], fillHex, leading, charSpacing, wordSpacing, fontKey, fontSizePt });
    } else if (fn === ops.restore) {
      const prev = stack.pop();
      if (prev) {
        ctm = prev.ctm;
        fillHex = prev.fillHex;
        leading = prev.leading;
        charSpacing = prev.charSpacing;
        wordSpacing = prev.wordSpacing;
        fontKey = prev.fontKey;
        fontSizePt = prev.fontSizePt;
      }
    } else if (fn === ops.transform && Array.isArray(args) && args.length >= 6) {
      const m = readMat6(args);
      if (m) ctm = mulMat(ctm, m);
    } else if (fn === ops.beginText) {
      tm = [...IDENTITY];
      tlm = [...IDENTITY];
    } else if (fn === ops.setCharSpacing && Array.isArray(args) && Number.isFinite(Number(args[0]))) {
      charSpacing = Number(args[0]);
    } else if (fn === ops.setWordSpacing && Array.isArray(args) && Number.isFinite(Number(args[0]))) {
      wordSpacing = Number(args[0]);
    } else if (fn === ops.setLeading && Array.isArray(args) && Number.isFinite(Number(args[0]))) {
      leading = Number(args[0]);
    } else if (fn === ops.setFont && Array.isArray(args) && args.length >= 2) {
      fontKey = String(args[0] || '');
      const fs = Number(args[1]);
      if (Number.isFinite(fs) && fs > 0) fontSizePt = fs;
    } else if (fn === ops.setTextMatrix && Array.isArray(args) && args.length >= 1) {
      const m = readMat6(args[0]) || readMat6(args);
      if (m) {
        tm = [...m];
        tlm = [...m];
      }
    } else if (fn === ops.moveText && Array.isArray(args) && args.length >= 2) {
      const tx = Number(args[0]);
      const ty = Number(args[1]);
      if (Number.isFinite(tx) && Number.isFinite(ty)) {
        tlm = mulMat(tlm, [1, 0, 0, 1, tx, ty]);
        tm = [...tlm];
      }
    } else if (fn === ops.setLeadingMoveText && Array.isArray(args) && args.length >= 2) {
      const tx = Number(args[0]);
      const ty = Number(args[1]);
      if (Number.isFinite(tx) && Number.isFinite(ty)) {
        leading = -ty;
        tlm = mulMat(tlm, [1, 0, 0, 1, tx, ty]);
        tm = [...tlm];
      }
    } else if (fn === ops.setFillGray) {
      const hex = parseColorArgToHex('gray', args);
      if (hex) fillHex = hex;
    } else if (fn === ops.setFillRGBColor) {
      const hex = parseColorArgToHex('rgb', args);
      if (hex) fillHex = hex;
    } else if (fn === ops.setFillCMYKColor) {
      const hex = parseColorArgToHex('cmyk', args);
      if (hex) fillHex = hex;
    } else if (fn === ops.setFillColor || fn === ops.setFillColorN) {
      const tuple = Array.isArray(args) ? args : [];
      const hex =
        (tuple.length === 1 ? parseColorArgToHex('gray', tuple) : null) ||
        (tuple.length === 3 ? parseColorArgToHex('rgb', tuple) : null) ||
        (tuple.length === 4 ? parseColorArgToHex('cmyk', tuple) : null) ||
        (tuple.length >= 1 && typeof tuple[0] === 'string' ? parseColorArgToHex('rgb', tuple) : null);
      if (hex) fillHex = hex;
    } else if (
      fn === ops.showText ||
      fn === ops.showSpacedText ||
      fn === ops.nextLineShowText ||
      fn === ops.nextLineSetSpacingShowText
    ) {
      if (fn === ops.nextLineShowText || fn === ops.nextLineSetSpacingShowText) {
        if (fn === ops.nextLineSetSpacingShowText && Array.isArray(args) && args.length >= 2) {
          if (Number.isFinite(Number(args[0]))) wordSpacing = Number(args[0]);
          if (Number.isFinite(Number(args[1]))) charSpacing = Number(args[1]);
        }
        tlm = mulMat(tlm, [1, 0, 0, 1, 0, -leading]);
        tm = [...tlm];
      }
      const pos = mulMat(ctm, tm);
      const scale = Math.hypot(pos[0], pos[1]) || 1;
      const effectiveFs = fontSizePt > 0 ? fontSizePt * scale : 0;
      const glyphArg =
        fn === ops.nextLineSetSpacingShowText && Array.isArray(args) ? args[2] : Array.isArray(args) ? args[0] : null;
      const text = extractTextFromPdfJsGlyphArg(glyphArg);
      events.push({
        xPt: pos[4],
        yPt: pos[5],
        colorHex: fillHex,
        fontKey,
        fontSizePt: effectiveFs,
        charSpacingPt: Number((charSpacing * scale).toFixed(3)),
        leadingPt: Number((Math.abs(leading) * scale).toFixed(2)),
        text,
      });
    }
  }
  return events;
}

/**
 * Inspects a pdf-lib page's `/Resources/Font` dictionary to extract the actual embedded BaseFont names
 * (including 6-letter subset prefixes such as `ABCDEF+Inter-Bold`).
 */
export async function extractPdfPageFontNames(
  pdfBytes: Uint8Array | null,
  sourcePageIndex: number
): Promise<string[]> {
  if (!pdfBytes || sourcePageIndex < 0) return [];
  try {
    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const page = doc.getPage(sourcePageIndex);
    if (!page) return [];
    const res = page.node.Resources();
    if (!res) return [];
    const fontsDict = res.lookup(PDFName.of('Font')) as unknown as
      | { entries?: () => Iterable<[unknown, unknown]> }
      | undefined;
    if (!fontsDict || typeof fontsDict.entries !== 'function') return [];
    const names: string[] = [];
    for (const [, refOrDict] of fontsDict.entries()) {
      const fDict = doc.context.lookup(refOrDict as PDFRef) as
        | { lookup?: (k: unknown) => { toString?: () => string } | undefined }
        | undefined;
      if (!fDict || typeof fDict.lookup !== 'function') continue;
      const base = fDict.lookup(PDFName.of('BaseFont'));
      if (base && typeof base.toString === 'function') {
        const clean = base.toString().replace(/^\//, '').trim();
        if (clean && !names.includes(clean)) names.push(clean);
      }
    }
    return names;
  } catch {
    return [];
  }
}

export function extractColorAwareTextSpans(
  items: RawPdfJsTextItemLike[],
  styles: Record<string, { fontFamily?: string; ascent?: number; descent?: number }> | undefined,
  pageWidthPt: number,
  pageHeightPt: number,
  options?: {
    operatorList?: PdfJsOperatorListLike;
    opsMap?: PdfJsOpsMap;
    embeddedFontNames?: string[];
    fontHints?: Record<string, PdfJsFontHint>;
    convertPoint?: (xPt: number, yPt: number) => [number, number];
  }
): InlineTextSpan[] {
  const safeW = Math.max(1, pageWidthPt);
  const safeH = Math.max(1, pageHeightPt);
  const opEvents = buildColorEventsFromOperatorList(options?.operatorList, options?.opsMap);
  const embeddedNames = options?.embeddedFontNames || [];
  const fontHints = options?.fontHints || {};

  const findNearestEvent = (xPt: number, yPt: number, str: string): OpTextColorEvent | null => {
    let best: OpTextColorEvent | null = null;
    let bestScore = Infinity;
    const trimmed = str.trim();
    for (const ev of opEvents) {
      const dy = Math.abs(ev.yPt - yPt);
      const dx = Math.abs(ev.xPt - xPt);
      // Weight vertical baseline mismatch heavily so closely stacked colored lines never steal each other's color
      if (dy > 14 || dx > 48) continue;
      const weightedDist = Math.hypot(dx, dy * 3.5);
      const textBonus = trimmed && ev.text && (ev.text.includes(trimmed) || trimmed.includes(ev.text.trim())) ? -24 : 0;
      const score = weightedDist + textBonus;
      if (score < bestScore) {
        bestScore = score;
        best = ev;
      }
    }
    return best;
  };

  interface Atom {
    str: string;
    originXPt: number;
    originYPt: number;
    xPt: number;
    yTopPt: number;
    wPt: number;
    hPt: number;
    fontSizePt: number;
    fontFamily: InlineTextFontFamily;
    bold: boolean;
    italic: boolean;
    rawFontName: string;
    normalizedFontName: string;
    isSubsetted: boolean;
    colorHex: string;
    ascentRatio: number;
    letterSpacingPt: number;
    lineHeightRatio: number;
  }

  const atoms: Atom[] = [];
  for (const it of items) {
    const str = String(it.str || '');
    if (!str.trim() || !Array.isArray(it.transform) || it.transform.length < 6) continue;
    const tr = it.transform;
    const originXPt = tr[4];
    const originYPt = tr[5];
    const nearestEv = findNearestEvent(originXPt, originYPt, str);
    const matrixFs = Math.hypot(tr[0], tr[1]) || Math.hypot(tr[2], tr[3]);
    const rawFs = matrixFs > 0 ? matrixFs : nearestEv?.fontSizePt || it.height || 12;
    const fontSizePt = Math.max(4, Math.min(200, rawFs));

    const styleObj = styles?.[it.fontName || ''];
    const styleFamily = styleObj?.fontFamily || '';
    const defaultAscent = /mono/i.test(styleFamily) ? 0.63 : /serif/i.test(styleFamily) ? 0.683 : 0.718;
    const ascentRatio =
      typeof styleObj?.ascent === 'number' && styleObj.ascent > 0.3 && styleObj.ascent < 1.2
        ? styleObj.ascent
        : defaultAscent;
    const descentRatio =
      typeof styleObj?.descent === 'number' && styleObj.descent < 0 && styleObj.descent > -0.6
        ? Math.abs(styleObj.descent)
        : 0.21;

    const rawW = Math.max(fontSizePt * 0.25, Number(it.width || 0));
    const rawH = Math.max(fontSizePt * (ascentRatio + descentRatio), Number(it.height || 0));
    let xPt = originXPt;
    let yTopPt = safeH - originYPt - fontSizePt * ascentRatio;
    let wPt = rawW;
    let hPt = rawH;
    if (options?.convertPoint) {
      const [vx1, vy1] = options.convertPoint(originXPt, originYPt - fontSizePt * descentRatio);
      const [vx2, vy2] = options.convertPoint(originXPt + rawW, originYPt + fontSizePt * ascentRatio);
      xPt = Math.min(vx1, vx2);
      yTopPt = Math.min(vy1, vy2);
      wPt = Math.max(fontSizePt * 0.25, Math.abs(vx2 - vx1));
      hPt = Math.max(fontSizePt * (ascentRatio + descentRatio), Math.abs(vy2 - vy1));
    }

    const fontKey = it.fontName || nearestEv?.fontKey || '';
    const hint = fontHints[fontKey];
    const styleLower = styleFamily.toLowerCase();
    const isOpaqueKey = !fontKey || /^g_d\d+_f\d+$/i.test(fontKey);

    let candidateName = !isOpaqueKey ? fontKey : hint?.name || '';
    if (!candidateName) {
      // Match embedded BaseFont name by family + weight/style hints when available
      const matched = embeddedNames.find((n) => {
        const lower = stripSubsetPrefix(n).toLowerCase();
        const famOk =
          hint?.isMonospace || /mono/.test(styleLower)
            ? /mono|courier|consolas|menlo|code/.test(lower)
            : hint?.isSerifFont || (/serif/.test(styleLower) && !/sans/.test(styleLower))
              ? /serif|times|georgia|garamond|palatino|cambria|minion/.test(lower)
              : !/mono|courier|times|serif|georgia/.test(lower);
        const boldOk = hint?.bold === undefined ? true : Boolean(/bold|black|heavy|semibold|\bbd\b/.test(lower)) === Boolean(hint.bold);
        const italicOk = hint?.italic === undefined ? true : Boolean(/italic|oblique|\bit\b/.test(lower)) === Boolean(hint.italic);
        return famOk && boldOk && italicOk;
      });
      candidateName =
        matched ||
        (/mono/.test(styleLower)
          ? 'Courier'
          : /serif/.test(styleLower) && !/sans/.test(styleLower)
            ? 'TimesRoman'
            : 'Helvetica');
    }

    const classified = classifyClosestFallbackFont(candidateName, {
      ...hint,
      styleFamily,
    });
    const colorHex = normalizeHexColor(nearestEv?.colorHex || '#111827', '#111827');
    const letterSpacingPt = nearestEv && Number.isFinite(nearestEv.charSpacingPt) ? nearestEv.charSpacingPt : 0;
    const rawLineHeightRatio =
      nearestEv && nearestEv.leadingPt > 0 && fontSizePt > 0
        ? Math.max(0.95, Math.min(2.6, nearestEv.leadingPt / fontSizePt))
        : 1.2;

    atoms.push({
      str,
      originXPt,
      originYPt,
      xPt,
      yTopPt,
      wPt,
      hPt,
      fontSizePt,
      fontFamily: classified.family,
      bold: classified.bold,
      italic: classified.italic,
      rawFontName: candidateName,
      normalizedFontName: classified.normalizedName,
      isSubsetted: classified.isSubsetted,
      colorHex,
      ascentRatio,
      letterSpacingPt,
      lineHeightRatio: Number(rawLineHeightRatio.toFixed(2)),
    });
  }

  atoms.sort((a, b) => {
    const dy = a.yTopPt - b.yTopPt;
    return Math.abs(dy) > 3.5 ? dy : a.xPt - b.xPt;
  });

  const spans: InlineTextSpan[] = [];
  const textOccurrence = new Map<string, number>();

  let cur: {
    text: string;
    originXPt: number;
    originYPt: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    fontSizePt: number;
    fontFamily: InlineTextFontFamily;
    bold: boolean;
    italic: boolean;
    rawFontName: string;
    normalizedFontName: string;
    isSubsetted: boolean;
    colorHex: string;
    ascentRatio: number;
    letterSpacingPt: number;
    lineHeightRatio: number;
  } | null = null;

  const flush = () => {
    if (!cur) return;
    const text = cur.text.replace(/\s+/g, ' ').trim();
    if (text) {
      const occ = textOccurrence.get(text) ?? 0;
      textOccurrence.set(text, occ + 1);
      spans.push({
        id: `it_${spans.length}`,
        text,
        x: Math.max(0, Math.min(0.98, cur.x1 / safeW)),
        y: Math.max(0, Math.min(0.98, cur.y1 / safeH)),
        w: Math.max(0.02, Math.min(1, (cur.x2 - cur.x1) / safeW)),
        h: Math.max(0.012, Math.min(0.35, (cur.y2 - cur.y1) / safeH)),
        originXPt: Number(cur.originXPt.toFixed(2)),
        originYPt: Number(cur.originYPt.toFixed(2)),
        widthPt: Number(Math.max(1, cur.x2 - cur.x1).toFixed(2)),
        heightPt: Number(Math.max(1, cur.y2 - cur.y1).toFixed(2)),
        fontSizePt: Math.round(cur.fontSizePt * 100) / 100,
        fontFamily: cur.fontFamily,
        bold: cur.bold,
        italic: cur.italic,
        rawFontName: cur.rawFontName,
        normalizedFontName: cur.normalizedFontName,
        isSubsetted: cur.isSubsetted,
        colorHex: cur.colorHex,
        ascentRatio: Number(cur.ascentRatio.toFixed(3)),
        letterSpacingPt: Number(cur.letterSpacingPt.toFixed(3)),
        lineHeightRatio: cur.lineHeightRatio,
        opOccurrence: occ,
      });
    }
    cur = null;
  };

  for (const a of atoms) {
    if (!cur) {
      cur = {
        text: a.str,
        originXPt: a.originXPt,
        originYPt: a.originYPt,
        x1: a.xPt,
        y1: a.yTopPt,
        x2: a.xPt + a.wPt,
        y2: a.yTopPt + a.hPt,
        fontSizePt: a.fontSizePt,
        fontFamily: a.fontFamily,
        bold: a.bold,
        italic: a.italic,
        rawFontName: a.rawFontName,
        normalizedFontName: a.normalizedFontName,
        isSubsetted: a.isSubsetted,
        colorHex: a.colorHex,
        ascentRatio: a.ascentRatio,
        letterSpacingPt: a.letterSpacingPt,
        lineHeightRatio: a.lineHeightRatio,
      };
      continue;
    }
    const sameBaseline = Math.abs(a.originYPt - cur.originYPt) <= Math.max(3, cur.fontSizePt * 0.35);
    const gap = a.xPt - cur.x2;
    const closeHoriz = gap >= -4 && gap <= Math.max(14, cur.fontSizePt * 1.1);
    const sameSize = Math.abs(a.fontSizePt - cur.fontSizePt) <= 2.5;
    if (sameBaseline && closeHoriz && sameSize) {
      cur.text += gap > cur.fontSizePt * 0.2 && !cur.text.endsWith(' ') && !a.str.startsWith(' ') ? ` ${a.str}` : a.str;
      cur.x2 = Math.max(cur.x2, a.xPt + a.wPt);
      cur.y1 = Math.min(cur.y1, a.yTopPt);
      cur.y2 = Math.max(cur.y2, a.yTopPt + a.hPt);
    } else {
      flush();
      cur = {
        text: a.str,
        originXPt: a.originXPt,
        originYPt: a.originYPt,
        x1: a.xPt,
        y1: a.yTopPt,
        x2: a.xPt + a.wPt,
        y2: a.yTopPt + a.hPt,
        fontSizePt: a.fontSizePt,
        fontFamily: a.fontFamily,
        bold: a.bold,
        italic: a.italic,
        rawFontName: a.rawFontName,
        normalizedFontName: a.normalizedFontName,
        isSubsetted: a.isSubsetted,
        colorHex: a.colorHex,
        ascentRatio: a.ascentRatio,
        letterSpacingPt: a.letterSpacingPt,
        lineHeightRatio: a.lineHeightRatio,
      };
    }
  }
  flush();

  return spans;
}

// ── PDF content-stream tokenizer & surgical operator remover ────────────────

interface Token {
  kind: 'str' | 'hex' | 'num' | 'name' | 'kw' | 'arr_start' | 'arr_end' | 'dict_start' | 'dict_end';
  raw: string;
  start: number;
  end: number;
}

function isDelimiter(code: number): boolean {
  return (
    code === 0x28 || // (
    code === 0x29 || // )
    code === 0x3c || // <
    code === 0x3e || // >
    code === 0x5b || // [
    code === 0x5d || // ]
    code === 0x7b || // {
    code === 0x7d || // }
    code === 0x2f || // /
    code === 0x25    // %
  );
}

function isWhitespace(code: number): boolean {
  return code === 0x00 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d || code === 0x20;
}

function tokenizePdfStream(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src.charCodeAt(i);
    if (isWhitespace(ch)) {
      i++;
      continue;
    }
    if (ch === 0x25) {
      // PDF comment until EOL
      while (i < n && src.charCodeAt(i) !== 0x0a && src.charCodeAt(i) !== 0x0d) i++;
      continue;
    }
    if (ch === 0x28) {
      // Literal string (...) with nested parens and escapes
      const start = i++;
      let depth = 1;
      while (i < n && depth > 0) {
        const c = src.charCodeAt(i);
        if (c === 0x5c) {
          i += 2;
          continue;
        }
        if (c === 0x28) depth++;
        else if (c === 0x29) depth--;
        i++;
      }
      tokens.push({ kind: 'str', raw: src.slice(start, i), start, end: i });
      continue;
    }
    if (ch === 0x3c) {
      if (src.charCodeAt(i + 1) === 0x3c) {
        tokens.push({ kind: 'dict_start', raw: '<<', start: i, end: i + 2 });
        i += 2;
        continue;
      }
      const start = i++;
      while (i < n && src.charCodeAt(i) !== 0x3e) i++;
      if (i < n) i++;
      tokens.push({ kind: 'hex', raw: src.slice(start, i), start, end: i });
      continue;
    }
    if (ch === 0x3e && src.charCodeAt(i + 1) === 0x3e) {
      tokens.push({ kind: 'dict_end', raw: '>>', start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if (ch === 0x5b) {
      tokens.push({ kind: 'arr_start', raw: '[', start: i, end: i + 1 });
      i++;
      continue;
    }
    if (ch === 0x5d) {
      tokens.push({ kind: 'arr_end', raw: ']', start: i, end: i + 1 });
      i++;
      continue;
    }
    if (ch === 0x2f) {
      const start = i++;
      while (i < n && !isWhitespace(src.charCodeAt(i)) && !isDelimiter(src.charCodeAt(i))) i++;
      tokens.push({ kind: 'name', raw: src.slice(start, i), start, end: i });
      continue;
    }
    const start = i;
    while (i < n && !isWhitespace(src.charCodeAt(i)) && !isDelimiter(src.charCodeAt(i))) i++;
    const raw = src.slice(start, i);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(raw)) {
      tokens.push({ kind: 'num', raw, start, end: i });
    } else if (raw) {
      tokens.push({ kind: 'kw', raw, start, end: i });
    }
  }
  return tokens;
}

function decodePdfLiteralString(raw: string): string {
  const inner = raw.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = inner[++i];
    if (next === undefined) break;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '\n') {
      // line continuation
    } else if (next === '\r') {
      if (inner[i + 1] === '\n') i++;
    } else if (next >= '0' && next <= '7') {
      let oct = next;
      if (inner[i + 1] >= '0' && inner[i + 1] <= '7') oct += inner[++i];
      if (inner[i + 1] >= '0' && inner[i + 1] <= '7') oct += inner[++i];
      out += String.fromCharCode(parseInt(oct, 8) & 0xff);
    } else {
      out += next;
    }
  }
  return out;
}

function decodePdfHexString(raw: string): string {
  const hex = raw.slice(1, -1).replace(/\s+/g, '');
  if (!hex) return '';
  const padded = hex.length % 2 === 1 ? `${hex}0` : hex;
  const bytes: number[] = [];
  for (let i = 0; i < padded.length; i += 2) {
    const v = parseInt(padded.slice(i, i + 2), 16);
    if (!Number.isNaN(v)) bytes.push(v);
  }
  // UTF-16BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  // Heuristic for 2-byte Identity-H ASCII pairs (0x00 0x41 ...)
  if (bytes.length >= 4 && bytes.length % 2 === 0 && bytes.every((b, idx) => (idx % 2 === 0 ? b === 0 : b >= 0x20 && b <= 0x7e))) {
    let out = '';
    for (let i = 1; i < bytes.length; i += 2) out += String.fromCharCode(bytes[i]);
    return out;
  }
  return bytes.map((b) => String.fromCharCode(b)).join('');
}

function decodeTokenString(tok: Token): string {
  if (tok.kind === 'str') return decodePdfLiteralString(tok.raw);
  if (tok.kind === 'hex') return decodePdfHexString(tok.raw);
  return '';
}

function escapePdfLiteralString(text: string): string {
  return `(${text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;
}

function normalizeForMatch(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function bytesToLatin1String(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const step = 0x4000;
  for (let i = 0; i < bytes.length; i += step) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + step)));
  }
  return chunks.join('');
}

function latin1StringToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

interface TextOpEntry {
  streamIdx: number;
  op: 'Tj' | 'TJ' | "'" | '"';
  replaceStart: number;
  replaceEnd: number;
  xPt: number;
  yPt: number;
  decoded: string;
  stringTokens: Array<{ tok: Token; decoded: string }>;
  awRaw?: string;
  acRaw?: string;
  arrInnerStart?: number;
  arrInnerEnd?: number;
}

interface StreamPatch {
  start: number;
  end: number;
  replacement: string;
}

function applyPatches(src: string, patches: StreamPatch[]): string {
  if (!patches.length) return src;
  const sorted = [...patches].sort((a, b) => b.start - a.start);
  let out = src;
  for (const p of sorted) {
    out = out.slice(0, p.start) + p.replacement + out.slice(p.end);
  }
  return out;
}

function parseStreamTextOps(
  src: string,
  streamIdx: number,
  state: { ctm: Mat6; tm: Mat6; tlm: Mat6; leading: number; stack: Array<{ ctm: Mat6; leading: number }> }
): TextOpEntry[] {
  const tokens = tokenizePdfStream(src);
  const ops: TextOpEntry[] = [];
  let operands: Token[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'arr_start') {
      // Collect tokens until matching arr_end
      const startTok = t;
      const inner: Token[] = [];
      let depth = 1;
      let j = i + 1;
      while (j < tokens.length && depth > 0) {
        if (tokens[j].kind === 'arr_start') depth++;
        else if (tokens[j].kind === 'arr_end') depth--;
        if (depth > 0) inner.push(tokens[j]);
        j++;
      }
      const endTok = tokens[j - 1] || startTok;
      // Check if followed by TJ
      if (tokens[j]?.kind === 'kw' && tokens[j].raw === 'TJ') {
        const strTokens = inner
          .filter((it) => it.kind === 'str' || it.kind === 'hex')
          .map((it) => ({ tok: it, decoded: decodeTokenString(it) }));
        const pos = mulMat(state.ctm, state.tm);
        ops.push({
          streamIdx,
          op: 'TJ',
          replaceStart: startTok.start,
          replaceEnd: tokens[j].end,
          xPt: pos[4],
          yPt: pos[5],
          decoded: strTokens.map((s) => s.decoded).join(''),
          stringTokens: strTokens,
          arrInnerStart: startTok.end,
          arrInnerEnd: endTok.start,
        });
        operands = [];
        i = j;
        continue;
      }
      i = j - 1;
      continue;
    }

    if (t.kind !== 'kw') {
      operands.push(t);
      continue;
    }

    const kw = t.raw;
    if (kw === 'q') {
      state.stack.push({ ctm: [...state.ctm], leading: state.leading });
    } else if (kw === 'Q') {
      const prev = state.stack.pop();
      if (prev) {
        state.ctm = prev.ctm;
        state.leading = prev.leading;
      }
    } else if (kw === 'cm' && operands.length >= 6) {
      const m = operands.slice(-6).map((x) => Number(x.raw));
      if (m.every(Number.isFinite)) state.ctm = mulMat(state.ctm, m as Mat6);
    } else if (kw === 'BT') {
      state.tm = [...IDENTITY];
      state.tlm = [...IDENTITY];
    } else if (kw === 'TL' && operands.length >= 1) {
      const l = Number(operands[operands.length - 1].raw);
      if (Number.isFinite(l)) state.leading = l;
    } else if (kw === 'Tm' && operands.length >= 6) {
      const m = operands.slice(-6).map((x) => Number(x.raw));
      if (m.every(Number.isFinite)) {
        state.tm = [...(m as Mat6)];
        state.tlm = [...(m as Mat6)];
      }
    } else if (kw === 'Td' && operands.length >= 2) {
      const tx = Number(operands[operands.length - 2].raw);
      const ty = Number(operands[operands.length - 1].raw);
      if (Number.isFinite(tx) && Number.isFinite(ty)) {
        state.tlm = mulMat(state.tlm, [1, 0, 0, 1, tx, ty]);
        state.tm = [...state.tlm];
      }
    } else if (kw === 'TD' && operands.length >= 2) {
      const tx = Number(operands[operands.length - 2].raw);
      const ty = Number(operands[operands.length - 1].raw);
      if (Number.isFinite(tx) && Number.isFinite(ty)) {
        state.leading = -ty;
        state.tlm = mulMat(state.tlm, [1, 0, 0, 1, tx, ty]);
        state.tm = [...state.tlm];
      }
    } else if (kw === 'T*') {
      state.tlm = mulMat(state.tlm, [1, 0, 0, 1, 0, -state.leading]);
      state.tm = [...state.tlm];
    } else if (kw === 'Tj' && operands.length >= 1) {
      const strTok = operands[operands.length - 1];
      if (strTok.kind === 'str' || strTok.kind === 'hex') {
        const pos = mulMat(state.ctm, state.tm);
        ops.push({
          streamIdx,
          op: 'Tj',
          replaceStart: strTok.start,
          replaceEnd: t.end,
          xPt: pos[4],
          yPt: pos[5],
          decoded: decodeTokenString(strTok),
          stringTokens: [{ tok: strTok, decoded: decodeTokenString(strTok) }],
        });
      }
    } else if (kw === "'" && operands.length >= 1) {
      state.tlm = mulMat(state.tlm, [1, 0, 0, 1, 0, -state.leading]);
      state.tm = [...state.tlm];
      const strTok = operands[operands.length - 1];
      if (strTok.kind === 'str' || strTok.kind === 'hex') {
        const pos = mulMat(state.ctm, state.tm);
        ops.push({
          streamIdx,
          op: "'",
          replaceStart: strTok.start,
          replaceEnd: t.end,
          xPt: pos[4],
          yPt: pos[5],
          decoded: decodeTokenString(strTok),
          stringTokens: [{ tok: strTok, decoded: decodeTokenString(strTok) }],
        });
      }
    } else if (kw === '"' && operands.length >= 3) {
      state.tlm = mulMat(state.tlm, [1, 0, 0, 1, 0, -state.leading]);
      state.tm = [...state.tlm];
      const aw = operands[operands.length - 3];
      const ac = operands[operands.length - 2];
      const strTok = operands[operands.length - 1];
      if (strTok.kind === 'str' || strTok.kind === 'hex') {
        const pos = mulMat(state.ctm, state.tm);
        ops.push({
          streamIdx,
          op: '"',
          replaceStart: aw.start,
          replaceEnd: t.end,
          xPt: pos[4],
          yPt: pos[5],
          decoded: decodeTokenString(strTok),
          stringTokens: [{ tok: strTok, decoded: decodeTokenString(strTok) }],
          awRaw: aw.raw,
          acRaw: ac.raw,
        });
      }
    }
    operands = [];
  }

  return ops;
}

function buildClearPatchForOp(op: TextOpEntry): StreamPatch {
  if (op.op === "'") {
    return { start: op.replaceStart, end: op.replaceEnd, replacement: 'T*' };
  }
  if (op.op === '"') {
    return {
      start: op.replaceStart,
      end: op.replaceEnd,
      replacement: `${op.awRaw ?? 0} Tw ${op.acRaw ?? 0} Tc T*`,
    };
  }
  if (op.op === 'TJ') {
    return { start: op.replaceStart, end: op.replaceEnd, replacement: '[] TJ' };
  }
  return { start: op.replaceStart, end: op.replaceEnd, replacement: '() Tj' };
}

function buildSubstringPatchForOp(op: TextOpEntry, targetNorm: string): StreamPatch[] | null {
  if (op.op === 'TJ' && op.stringTokens.length > 0) {
    // Find exact token slice matching targetNorm
    const joined = op.stringTokens.map((s) => s.decoded).join('');
    const idx = joined.indexOf(targetNorm);
    if (idx === -1) return null;
    const endIdx = idx + targetNorm.length;
    const patches: StreamPatch[] = [];
    let cursor = 0;
    for (const s of op.stringTokens) {
      const sStart = cursor;
      const sEnd = cursor + s.decoded.length;
      cursor = sEnd;
      if (sEnd <= idx || sStart >= endIdx) continue;
      if (sStart >= idx && sEnd <= endIdx) {
        patches.push({ start: s.tok.start, end: s.tok.end, replacement: '()' });
      } else {
        const keepBefore = sStart < idx ? s.decoded.slice(0, idx - sStart) : '';
        const keepAfter = sEnd > endIdx ? s.decoded.slice(endIdx - sStart) : '';
        patches.push({ start: s.tok.start, end: s.tok.end, replacement: escapePdfLiteralString(keepBefore + keepAfter) });
      }
    }
    return patches.length ? patches : null;
  }

  if (op.stringTokens.length === 1) {
    const s = op.stringTokens[0];
    const idx = s.decoded.indexOf(targetNorm);
    if (idx === -1) return null;
    const next = s.decoded.slice(0, idx) + s.decoded.slice(idx + targetNorm.length);
    if (op.op === "'") {
      return [{ start: op.replaceStart, end: op.replaceEnd, replacement: `${escapePdfLiteralString(next)} '` }];
    }
    if (op.op === '"') {
      return [
        {
          start: op.replaceStart,
          end: op.replaceEnd,
          replacement: `${op.awRaw ?? 0} ${op.acRaw ?? 0} ${escapePdfLiteralString(next)} "`,
        },
      ];
    }
    return [{ start: op.replaceStart, end: op.replaceEnd, replacement: `${escapePdfLiteralString(next)} Tj` }];
  }

  return null;
}

interface PageStreamSlot {
  ref: PDFRef | null;
  isDirect: boolean;
  indexInArray: number;
  text: string;
  dirty: boolean;
}

function readPageContentStreams(pdfDoc: PDFDocument, page: PDFPage): PageStreamSlot[] {
  const contents = page.node.Contents();
  if (!contents) return [];
  const slots: PageStreamSlot[] = [];

  const pushStream = (obj: unknown, ref: PDFRef | null, isDirect: boolean, indexInArray: number) => {
    const resolved = obj instanceof PDFRef ? pdfDoc.context.lookup(obj) : obj;
    if (resolved instanceof PDFRawStream) {
      try {
        const decodedBytes = decodePDFRawStream(resolved).decode();
        slots.push({
          ref: obj instanceof PDFRef ? obj : ref,
          isDirect,
          indexInArray,
          text: bytesToLatin1String(decodedBytes),
          dirty: false,
        });
      } catch {
        // Skip unreadable encrypted or exotic filter stream
      }
    } else if (resolved instanceof PDFStream) {
      try {
        const bytes = resolved.getContents();
        slots.push({
          ref: obj instanceof PDFRef ? obj : ref,
          isDirect,
          indexInArray,
          text: bytesToLatin1String(bytes),
          dirty: false,
        });
      } catch {
        // Skip
      }
    }
  };

  if (contents instanceof PDFArray) {
    for (let i = 0; i < contents.size(); i++) {
      pushStream(contents.get(i), null, false, i);
    }
  } else {
    pushStream(contents, null, true, -1);
  }
  return slots;
}

function writePageContentStreams(pdfDoc: PDFDocument, page: PDFPage, slots: PageStreamSlot[]): void {
  const contents = page.node.Contents();
  if (!contents) return;
  for (const slot of slots) {
    if (!slot.dirty) continue;
    const encoded = pdfDoc.context.flateStream(latin1StringToBytes(slot.text));
    const newRef = pdfDoc.context.register(encoded);
    if (slot.isDirect) {
      page.node.set(PDFName.of('Contents'), newRef);
    } else if (contents instanceof PDFArray && slot.indexInArray >= 0) {
      contents.set(slot.indexInArray, newRef);
    }
  }
}

/**
 * Removes the target text run directly from the PDF page's content stream(s)
 * WITHOUT drawing a white rectangle over it. Preserves positioning operators (`Tm`, `Td`, `T*`)
 * so neighboring text on the page never shifts.
 */
export function removeTextRunFromPageContentStream(
  pdfDoc: PDFDocument,
  page: PDFPage,
  source: InlineTextEditSource
): StreamRemovalResult {
  const targetNorm = normalizeForMatch(source.originalText);
  if (!targetNorm) return { removed: false, reason: 'Original text span is empty.' };

  const slots = readPageContentStreams(pdfDoc, page);
  if (!slots.length) {
    return { removed: false, reason: 'No decodable content stream found on this page.' };
  }

  const state = {
    ctm: [...IDENTITY] as Mat6,
    tm: [...IDENTITY] as Mat6,
    tlm: [...IDENTITY] as Mat6,
    leading: 0,
    stack: [] as Array<{ ctm: Mat6; leading: number }>,
  };

  const allOps: TextOpEntry[] = [];
  for (let si = 0; si < slots.length; si++) {
    allOps.push(...parseStreamTextOps(slots[si].text, si, state));
  }
  if (!allOps.length) {
    return { removed: false, reason: 'No text-showing operators found in page content stream.' };
  }

  const distToOrigin = (op: TextOpEntry) =>
    Math.hypot(op.xPt - source.originXPt, op.yPt - source.originYPt);

  // Strategy 1: Exact operator decoded text match (ranked by origin distance)
  const exactMatches = allOps.filter((op) => normalizeForMatch(op.decoded) === targetNorm);
  if (exactMatches.length > 0) {
    exactMatches.sort((a, b) => distToOrigin(a) - distToOrigin(b));
    const chosen =
      exactMatches.length > 1 && distToOrigin(exactMatches[0]) > 24 && exactMatches[source.opOccurrence]
        ? exactMatches[source.opOccurrence]
        : exactMatches[0];
    slots[chosen.streamIdx].text = applyPatches(slots[chosen.streamIdx].text, [buildClearPatchForOp(chosen)]);
    slots[chosen.streamIdx].dirty = true;
    writePageContentStreams(pdfDoc, page, slots);
    return { removed: true, matchedBy: 'exact_operator' };
  }

  // Strategy 2: Substring match inside a single Tj / TJ operator (leaves adjacent text intact)
  const subMatches = allOps
    .filter((op) => op.decoded.includes(targetNorm))
    .sort((a, b) => distToOrigin(a) - distToOrigin(b));
  for (const op of subMatches) {
    const patches = buildSubstringPatchForOp(op, targetNorm);
    if (patches && patches.length > 0) {
      slots[op.streamIdx].text = applyPatches(slots[op.streamIdx].text, patches);
      slots[op.streamIdx].dirty = true;
      writePageContentStreams(pdfDoc, page, slots);
      return { removed: true, matchedBy: 'substring_operator' };
    }
  }

  // Strategy 3: Multi-operator contiguous run on the same baseline
  const tolY = Math.max(4, source.fontSizePt * 0.45);
  const baselineOps = allOps.filter((op) => Math.abs(op.yPt - source.originYPt) <= tolY);
  if (baselineOps.length >= 2) {
    for (let start = 0; start < baselineOps.length; start++) {
      let acc = '';
      for (let end = start; end < baselineOps.length; end++) {
        const piece = baselineOps[end].decoded;
        acc = acc ? `${acc}${acc.endsWith(' ') || piece.startsWith(' ') ? '' : ' '}${piece}` : piece;
        const normAcc = normalizeForMatch(acc);
        if (normAcc === targetNorm) {
          const slice = baselineOps.slice(start, end + 1);
          const patchesByStream = new Map<number, StreamPatch[]>();
          for (const op of slice) {
            const list = patchesByStream.get(op.streamIdx) || [];
            list.push(buildClearPatchForOp(op));
            patchesByStream.set(op.streamIdx, list);
          }
          for (const [si, patches] of patchesByStream.entries()) {
            slots[si].text = applyPatches(slots[si].text, patches);
            slots[si].dirty = true;
          }
          writePageContentStreams(pdfDoc, page, slots);
          return { removed: true, matchedBy: 'multi_operator' };
        }
        if (normAcc.length > targetNorm.length + 12) break;
      }
    }
  }

  // Strategy 4: Strict single-operator origin fallback (for custom subset CID fonts without ASCII encoding)
  const originHits = allOps.filter(
    (op) => Math.abs(op.yPt - source.originYPt) <= 3.5 && Math.abs(op.xPt - source.originXPt) <= 6
  );
  if (originHits.length === 1) {
    const chosen = originHits[0];
    slots[chosen.streamIdx].text = applyPatches(slots[chosen.streamIdx].text, [buildClearPatchForOp(chosen)]);
    slots[chosen.streamIdx].dirty = true;
    writePageContentStreams(pdfDoc, page, slots);
    return { removed: true, matchedBy: 'origin_fallback' };
  }

  return {
    removed: false,
    reason: 'Original font uses a custom glyph encoding that cannot be uniquely matched in the content stream.',
  };
}

/**
 * Applies native inline text edits onto a pdf-lib page:
 * 1. Removes every original text run cleanly from the page content stream (no whiteout boxes).
 * 2. Places the replacement text at the exact extracted baseline origin, size, color, and fallback/matching font.
 */
export function applyNativeInlineTextEdits(
  pdfDoc: PDFDocument,
  page: PDFPage,
  edits: InlineTextEditPayload[],
  pickFont: (family: InlineTextFontFamily, bold: boolean, italic: boolean) => PDFFont
): ApplyInlineEditsSummary {
  const results: ApplyInlineEditsSummary['results'] = [];
  let removedCount = 0;
  let unremovedCount = 0;

  // Phase 1: Remove all targeted original text operators first
  for (const edit of edits) {
    const removal = removeTextRunFromPageContentStream(pdfDoc, page, edit.source);
    if (removal.removed) removedCount++;
    else unremovedCount++;
    results.push({
      originalText: edit.source.originalText,
      newText: edit.newText,
      ...removal,
    });
  }

  // Phase 2: Draw replacement text directly at exact baseline origin/style (zero background rect!)
  for (const edit of edits) {
    const cleanText = sanitizeTextForStandardFont(edit.newText);
    if (!cleanText.trim()) continue;
    const fnt = pickFont(edit.fontFamily, edit.bold, edit.italic);
    const fs = Math.max(4, Math.min(200, edit.fontSizePt || edit.source.fontSizePt || 12));
    const letterSpacingPt = Number.isFinite(edit.letterSpacingPt)
      ? Number(edit.letterSpacingPt)
      : Number(edit.source.letterSpacingPt || 0);
    const lineHeightRatio = Math.max(
      0.95,
      Math.min(2.6, Number(edit.lineHeightRatio ?? edit.source.lineHeightRatio ?? 1.2))
    );
    const measureLineWidth = (line: string): number => {
      if (!line) return 0;
      const base = fnt.widthOfTextAtSize(line, fs);
      return letterSpacingPt !== 0 && line.length > 1 ? base + letterSpacingPt * (line.length - 1) : base;
    };
    const lines = cleanText.split('\n');
    const lineH = fs * lineHeightRatio;
    const maxW = Math.max(edit.source.widthPt || 0, ...lines.map((l) => measureLineWidth(l || ' ')));
    const baseX = edit.originXPt ?? edit.source.originXPt;
    const baseY = edit.originYPt ?? edit.source.originYPt;
    const color = hexToRgb01(edit.colorHex || edit.source.colorHex || '#111827');

    lines.forEach((line, idx) => {
      if (!line) return;
      const lw = measureLineWidth(line);
      const lx =
        edit.align === 'center'
          ? baseX + (maxW - lw) / 2
          : edit.align === 'right'
            ? baseX + (maxW - lw)
            : baseX;
      const ly = baseY - idx * lineH;
      if (Math.abs(letterSpacingPt) > 0.01) {
        let cx = lx;
        for (let ci = 0; ci < line.length; ci++) {
          const ch = line[ci];
          page.drawText(ch, { x: cx, y: ly, size: fs, font: fnt, color });
          cx += fnt.widthOfTextAtSize(ch, fs) + letterSpacingPt;
        }
      } else {
        page.drawText(line, { x: lx, y: ly, size: fs, font: fnt, color });
      }
    });
  }

  return {
    applied: edits.length,
    removedCount,
    unremovedCount,
    results,
  };
}

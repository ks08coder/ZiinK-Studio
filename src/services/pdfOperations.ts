/**
 * ZiinK Studio — Real Client-Side PDF Operations, Smooth Ink, Precision Eraser,
 * Hyperlink Safety, Form Helpers & Developer HTML-to-PDF Spec Builder
 * ----------------------------------------------------------------------------
 * Uses pdf-lib for real PDF bytes where supported in the browser, and honestly
 * separates local execution from external-worker specifications.
 */

import { PDFDocument, degrees } from 'pdf-lib';

export interface InkPt {
  x: number;
  y: number;
}

// ── Smooth Pen & Precision Segment Eraser ──────────────────────────────────

/**
 * Generates a silky quadratic Bezier SVG path through normalized points
 * using midpoint interpolation (eliminates jagged polyline corners).
 */
export function smoothStrokeSvgPath(points: InkPt[], scale = 1000): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${(p.x * scale).toFixed(2)} ${(p.y * scale).toFixed(2)} l 0.1 0.1`;
  }
  const start = points[0];
  let d = `M ${(start.x * scale).toFixed(2)} ${(start.y * scale).toFixed(2)}`;
  if (points.length === 2) {
    const p1 = points[1];
    return `${d} L ${(p1.x * scale).toFixed(2)} ${(p1.y * scale).toFixed(2)}`;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const cur = points[i];
    const next = points[i + 1];
    const midX = ((cur.x + next.x) / 2) * scale;
    const midY = ((cur.y + next.y) / 2) * scale;
    d += ` Q ${(cur.x * scale).toFixed(2)} ${(cur.y * scale).toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${(last.x * scale).toFixed(2)} ${(last.y * scale).toFixed(2)}`;
  return d;
}

export function distPointToSegment(p: InkPt, a: InkPt, b: InkPt): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = p.x - a.x;
  const wy = p.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

export function strokeIntersectsBrush(points: InkPt[], center: InkPt, radius: number): boolean {
  if (points.length === 0) return false;
  if (points.length === 1) return Math.hypot(points[0].x - center.x, points[0].y - center.y) <= radius;
  for (let i = 1; i < points.length; i++) {
    if (distPointToSegment(center, points[i - 1], points[i]) <= radius) return true;
  }
  return false;
}

/**
 * Precision segment eraser: splits a stroke into surviving sub-strokes by
 * removing only points within `radius` of the brush center. Interpolates
 * dense segments first so fast diagonal strokes cut cleanly right under the cursor.
 */
export function eraseStrokeSegments(points: InkPt[], center: InkPt, radius: number): InkPt[][] {
  if (points.length === 0) return [];
  // Subdivide long segments so erasing cuts smoothly even on fast strokes
  const dense: InkPt[] = [points[0]];
  const maxStep = Math.max(0.004, radius * 0.45);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.min(24, Math.max(1, Math.ceil(d / maxStep)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      dense.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }

  const out: InkPt[][] = [];
  let bucket: InkPt[] = [];
  for (const pt of dense) {
    if (Math.hypot(pt.x - center.x, pt.y - center.y) <= radius) {
      if (bucket.length >= 2) out.push(bucket);
      bucket = [];
    } else {
      bucket.push(pt);
    }
  }
  if (bucket.length >= 2) out.push(bucket);
  return out;
}

// ── Hyperlink Validation (No javascript:/data:/vbscript:) ──────────────────

export type ValidatedLink =
  | { ok: true; kind: 'external'; target: string }
  | { ok: true; kind: 'page'; pageNumber: number; target: string }
  | { ok: false; error: string };

export function sanitizePdfHyperlink(raw: string, maxPages = 9999): ValidatedLink {
  const s = String(raw || '').trim();
  if (!s) return { ok: false, error: 'Enter a URL (https://...) or page jump (#page:2).' };
  const pageMatch = /^#?page[:=\s]*(\d+)$/i.exec(s);
  if (pageMatch) {
    const n = Number(pageMatch[1]);
    if (n >= 1 && n <= maxPages) {
      return { ok: true, kind: 'page', pageNumber: n, target: `#page:${n}` };
    }
    return { ok: false, error: `Page must be between 1 and ${maxPages}.` };
  }
  const withProto = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withProto);
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') {
      return { ok: true, kind: 'external', target: u.toString() };
    }
    return { ok: false, error: `Unsupported link protocol "${u.protocol}". Use https://, http://, mailto:, or #page:N.` };
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }
}

// ── Find & Replace / Form Field Detection / Tab Order ──────────────────────

export interface PdfTextMatchSummary {
  pageIndex: number;
  count: number;
  snippet: string;
}

export function findTextMatchesAcrossPages(
  pageTexts: string[],
  query: string,
  caseSensitive = false
): { total: number; matches: PdfTextMatchSummary[] } {
  const q = query.trim();
  if (!q) return { total: 0, matches: [] };
  const needle = caseSensitive ? q : q.toLowerCase();
  const matches: PdfTextMatchSummary[] = [];
  let total = 0;

  pageTexts.forEach((raw, pageIndex) => {
    const hay = caseSensitive ? raw : raw.toLowerCase();
    let idx = hay.indexOf(needle);
    let count = 0;
    let firstPos = -1;
    while (idx !== -1) {
      if (firstPos === -1) firstPos = idx;
      count += 1;
      idx = hay.indexOf(needle, idx + Math.max(1, needle.length));
    }
    if (count > 0) {
      total += count;
      const s = Math.max(0, firstPos - 24);
      const e = Math.min(raw.length, firstPos + q.length + 32);
      matches.push({ pageIndex, count, snippet: raw.slice(s, e).trim() });
    }
  });
  return { total, matches };
}

export type PdfFormFieldKind = 'text' | 'multiline' | 'dropdown' | 'checkbox' | 'radio' | 'signature';
export type PdfTabOrderMode = 'original' | 'rows' | 'columns' | 'custom';

export interface FormFieldHint {
  name: string;
  fieldType: PdfFormFieldKind;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function autoDetectFormFieldHints(pageText: string): FormFieldHint[] {
  const hints: FormFieldHint[] = [];
  const text = String(pageText || '');
  const patterns: Array<{ re: RegExp; fieldType: PdfFormFieldKind; w: number; h: number }> = [
    { re: /\b(full\s*name|first\s*name|last\s*name|name)\s*:/gi, fieldType: 'text', w: 0.28, h: 0.036 },
    { re: /\b(email|e-mail|phone|tel|address|city|zip|date)\s*:/gi, fieldType: 'text', w: 0.24, h: 0.036 },
    { re: /\b(comments?|notes?|description|summary)\s*:/gi, fieldType: 'multiline', w: 0.36, h: 0.09 },
    { re: /\b(signature|signed\s*by)\s*:/gi, fieldType: 'signature', w: 0.26, h: 0.07 },
    { re: /(\[\s?\]|☐)\s*([A-Za-z][A-Za-z0-9 ]{1,20})/g, fieldType: 'checkbox', w: 0.032, h: 0.032 },
  ];
  let row = 0;
  const seen = new Set<string>();
  for (const p of patterns) {
    let m: RegExpExecArray | null;
    while ((m = p.re.exec(text)) !== null && hints.length < 12) {
      const label = (m[2] || m[1] || 'field').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      if (!label || seen.has(label)) continue;
      seen.add(label);
      hints.push({
        name: label,
        fieldType: p.fieldType,
        x: 0.14 + (row % 2) * 0.42,
        y: Math.min(0.84, 0.18 + Math.floor(row / 2) * 0.11),
        w: p.w,
        h: p.h,
      });
      row += 1;
    }
  }
  return hints;
}

export function sortFormFieldsByTabOrder<T extends { id: string; x: number; y: number }>(
  fields: T[],
  mode: PdfTabOrderMode
): T[] {
  if (mode === 'original' || mode === 'custom') return [...fields];
  return [...fields].sort((a, b) => {
    if (mode === 'rows') {
      const dy = Math.round(a.y * 20) - Math.round(b.y * 20);
      return dy !== 0 ? dy : a.x - b.x;
    }
    const dx = Math.round(a.x * 20) - Math.round(b.x * 20);
    return dx !== 0 ? dx : a.y - b.y;
  });
}

// ── Page Range Parsing & Auto-Rename ───────────────────────────────────────

export function parseSplitGroups(expr: string, pageCount: number): number[][] {
  const clean = expr.trim().toLowerCase();
  if (!clean || clean === 'every' || clean === 'all') {
    return Array.from({ length: pageCount }, (_, i) => [i]);
  }
  const groups: number[][] = [];
  for (const part of clean.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (m) {
      let a = Math.max(1, Number(m[1]));
      let b = Math.min(pageCount, Number(m[2]));
      if (a > b) [a, b] = [b, a];
      const g: number[] = [];
      for (let i = a; i <= b; i++) g.push(i - 1);
      if (g.length) groups.push(g);
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= pageCount) groups.push([n - 1]);
    }
  }
  return groups;
}

export function suggestPdfFilenameFromText(pageText: string, fallback = 'document'): string {
  const firstLine = String(pageText || '')
    .split(/\r?\n|\.\s+/)
    .map((s) => s.trim())
    .find((s) => s.length >= 4);
  if (!firstLine) return fallback;
  const slug = firstLine
    .slice(0, 48)
    .replace(/[^a-zA-Z0-9 _-]+/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return slug.length >= 3 ? slug : fallback;
}

export function buildCsvFromPdfPages(pageTexts: string[]): string {
  const rows: string[] = [];
  pageTexts.forEach((txt, pIdx) => {
    const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const cols = line.split(/\t|\s{2,}/).map((c) => c.trim()).filter(Boolean);
      const escaped = (cols.length > 0 ? cols : [line]).map((c) => `"${c.replace(/"/g, '""')}"`);
      rows.push(`"${pIdx + 1}",${escaped.join(',')}`);
    }
  });
  return ['"Page","Col1","Col2","Col3","Col4"', ...rows].join('\n');
}

// ── Real pdf-lib Document Operations ───────────────────────────────────────

export async function mergePdfByteArrays(inputs: Uint8Array[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const bytes of inputs) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const copied = await out.copyPages(src, src.getPageIndices());
    for (const p of copied) out.addPage(p);
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function alternateMixPdfPages(
  bytesA: Uint8Array,
  bytesB: Uint8Array,
  reverseB = false
): Promise<Uint8Array> {
  const docA = await PDFDocument.load(bytesA, { ignoreEncryption: true });
  const docB = await PDFDocument.load(bytesB, { ignoreEncryption: true });
  const idxA = docA.getPageIndices();
  const idxB = reverseB ? [...docB.getPageIndices()].reverse() : docB.getPageIndices();
  const out = await PDFDocument.create();
  const maxLen = Math.max(idxA.length, idxB.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < idxA.length) {
      const [p] = await out.copyPages(docA, [idxA[i]]);
      out.addPage(p);
    }
    if (i < idxB.length) {
      const [p] = await out.copyPages(docB, [idxB[i]]);
      out.addPage(p);
    }
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function splitPdfInHalf(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const indices = src.getPageIndices();
  for (const idx of indices) {
    const srcPage = src.getPage(idx);
    const { width, height } = srcPage.getSize();
    const half = width / 2;
    const [left] = await out.copyPages(src, [idx]);
    left.setCropBox(0, 0, half, height);
    left.setMediaBox(0, 0, half, height);
    out.addPage(left);
    const [right] = await out.copyPages(src, [idx]);
    right.setCropBox(half, 0, half, height);
    right.setMediaBox(half, 0, half, height);
    out.addPage(right);
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function buildNUpPdf(
  bytes: Uint8Array,
  perSheet: 2 | 4 = 2
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const indices = src.getPageIndices();
  const cols = perSheet === 2 ? 2 : 2;
  const rows = perSheet === 2 ? 1 : 2;
  const sheetW = perSheet === 2 ? 792 : 612;
  const sheetH = perSheet === 2 ? 612 : 792;
  const pad = 18;
  const cellW = (sheetW - pad * (cols + 1)) / cols;
  const cellH = (sheetH - pad * (rows + 1)) / rows;

  for (let i = 0; i < indices.length; i += perSheet) {
    const sheet = out.addPage([sheetW, sheetH]);
    for (let j = 0; j < perSheet && i + j < indices.length; j++) {
      const srcPage = src.getPage(indices[i + j]);
      if (!srcPage.node.Contents()) {
        // pdf-lib throws "Can't embed page with missing Contents" on blank pages;
        // preserve the empty cell slot gracefully.
        continue;
      }
      const embedded = await out.embedPage(srcPage);
      const scale = Math.min(cellW / embedded.width, cellH / embedded.height);
      const dw = embedded.width * scale;
      const dh = embedded.height * scale;
      const c = j % cols;
      const r = Math.floor(j / cols);
      const x = pad + c * (cellW + pad) + (cellW - dw) / 2;
      const y = sheetH - pad - (r + 1) * cellH - r * pad + (cellH - dh) / 2;
      sheet.drawPage(embedded, { x, y, width: dw, height: dh });
    }
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function extractPagesAsPdf(
  bytes: Uint8Array,
  pageIndices: number[],
  extraRotation = 0
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const max = src.getPageCount();
  const valid = pageIndices.filter((i) => i >= 0 && i < max);
  const copied = await out.copyPages(src, valid);
  for (const p of copied) {
    if (extraRotation) p.setRotation(degrees((p.getRotation().angle + extraRotation) % 360));
    out.addPage(p);
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function repairPdfBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, src.getPageIndices());
  for (const p of copied) out.addPage(p);
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

export async function buildPdfFromImages(
  images: Array<{ bytes: Uint8Array; mime: string }>
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const img of images) {
    const embedded = img.mime.includes('png') ? await out.embedPng(img.bytes) : await out.embedJpg(img.bytes);
    const { width, height } = embedded.scale(1);
    const page = out.addPage([Math.max(100, width), Math.max(100, height)]);
    page.drawImage(embedded, { x: 0, y: 0, width, height });
  }
  return new Uint8Array(await out.save({ useObjectStreams: true }));
}

// ── Developer HTML-to-PDF Spec Builder (Never embeds secrets in URLs) ──────

export type HtmlPdfPageSize =
  | 'one_long_page'
  | 'a0' | 'a1' | 'a2' | 'a3' | 'a4' | 'a5' | 'a6'
  | 'letter' | 'legal' | 'tabloid' | 'ledger'
  | string;

export interface HtmlToPdfDevSpec {
  url?: string;
  htmlCode?: string;
  pageSize: HtmlPdfPageSize;
  pageOrientation: 'auto' | 'portrait' | 'landscape';
  viewportWidth: number;
  pageMargin: number;
  pageMarginUnits: 'px' | 'cm' | 'mm' | 'in';
  delay: number; // 0..5 seconds
  scrollPage: boolean;
  hideNotices: boolean;
  usePrintMedia: boolean;
  shims: string[];
  waitForSelector?: string;
  timezone?: string;
  lang?: string;
  hasBasicAuth?: boolean; // Never embed raw authPassword inside exported JSON/URLs!
}

export function buildDeveloperHtmlToPdfSpec(input: Partial<HtmlToPdfDevSpec>): {
  spec: HtmlToPdfDevSpec;
  saveLink: string | null;
  cliCommand: string;
  warnings: string[];
} {
  const warnings: string[] = [];
  const rawUrl = (input.url || '').trim();
  const safeUrl = rawUrl ? sanitizePdfHyperlink(rawUrl) : null;
  if (rawUrl && safeUrl && !safeUrl.ok) {
    warnings.push(safeUrl.error);
  }
  const delay = Math.max(0, Math.min(5, Math.round(Number(input.delay ?? 0))));
  const viewportWidth = Math.max(320, Math.min(3840, Math.round(Number(input.viewportWidth ?? 1440))));
  const pageMargin = Math.max(0, Math.min(200, Number(input.pageMargin ?? 12)));
  const spec: HtmlToPdfDevSpec = {
    ...(safeUrl?.ok && safeUrl.kind === 'external' ? { url: safeUrl.target } : {}),
    ...(input.htmlCode?.trim() ? { htmlCode: input.htmlCode.trim() } : {}),
    pageSize: input.pageSize || 'letter',
    pageOrientation: input.pageOrientation || 'auto',
    viewportWidth,
    pageMargin,
    pageMarginUnits: input.pageMarginUnits || 'mm',
    delay,
    scrollPage: Boolean(input.scrollPage),
    hideNotices: Boolean(input.hideNotices),
    usePrintMedia: Boolean(input.usePrintMedia),
    shims: Array.isArray(input.shims) ? input.shims : ['css-viewport-percent-units'],
    ...(input.waitForSelector?.trim() ? { waitForSelector: input.waitForSelector.trim() } : {}),
    ...(input.timezone?.trim() ? { timezone: input.timezone.trim() } : {}),
    ...(input.lang?.trim() ? { lang: input.lang.trim() } : {}),
    ...(input.hasBasicAuth ? { hasBasicAuth: true } : {}),
  };
  if (spec.hasBasicAuth) {
    warnings.push('Pass HTTP basic auth credentials via server-side environment/headers only — never in URLs or client code.');
  }
  const saveLink =
    spec.url ? `#/pdf-html-spec?url=${encodeURIComponent(spec.url)}&pageSize=${encodeURIComponent(spec.pageSize)}` : null;
  const cliCommand = [
    'zink-pdf html2pdf',
    spec.url ? `--url "${spec.url}"` : '--stdin-html',
    `--page-size ${spec.pageSize}`,
    `--orientation ${spec.pageOrientation}`,
    `--viewport-width ${spec.viewportWidth}`,
    `--margin ${spec.pageMargin}${spec.pageMarginUnits}`,
    spec.delay > 0 ? `--delay ${spec.delay}` : '',
    spec.scrollPage ? '--scroll-page' : '',
    spec.hideNotices ? '--hide-notices' : '',
    spec.usePrintMedia ? '--print-media' : '',
    spec.waitForSelector ? `--wait-for "${spec.waitForSelector}"` : '',
    spec.timezone ? `--timezone "${spec.timezone}"` : '',
    spec.lang ? `--lang "${spec.lang}"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return { spec, saveLink, cliCommand, warnings };
}

// ── Aspect-True Ink, Arrow Geometry, Angle Snap & Direct PDF Text Runs ────

/**
 * Same quadratic Bezier midpoint smoothing as smoothStrokeSvgPath, scaled to
 * independent X/Y dimensions so strokes never distort on portrait/landscape pages.
 */
export function smoothStrokeSvgPathXY(points: InkPt[], scaleX = 1000, scaleY = 1000): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${(p.x * scaleX).toFixed(2)} ${(p.y * scaleY).toFixed(2)} l 0.1 0.1`;
  }
  const start = points[0];
  let d = `M ${(start.x * scaleX).toFixed(2)} ${(start.y * scaleY).toFixed(2)}`;
  if (points.length === 2) {
    const p1 = points[1];
    return `${d} L ${(p1.x * scaleX).toFixed(2)} ${(p1.y * scaleY).toFixed(2)}`;
  }
  for (let i = 1; i < points.length - 1; i++) {
    const cur = points[i];
    const next = points[i + 1];
    const midX = ((cur.x + next.x) / 2) * scaleX;
    const midY = ((cur.y + next.y) / 2) * scaleY;
    d += ` Q ${(cur.x * scaleX).toFixed(2)} ${(cur.y * scaleY).toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${(last.x * scaleX).toFixed(2)} ${(last.y * scaleY).toFixed(2)}`;
  return d;
}

export interface ArrowGeometry {
  length: number;
  angleRad: number;
  angleDeg: number;
  shaftEnd: InkPt;
  tip: InkPt;
  left: InkPt;
  right: InkPt;
}

/**
 * Computes undistorted arrowhead geometry in uniform pixel/point space.
 * The shaft stops cleanly at the base of the arrowhead so thick strokes never poke through the tip.
 */
export function computeArrowGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headLen = 14,
  halfWidth = 5.5
): ArrowGeometry {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const angleRad = Math.atan2(dy, dx);
  const ux = length > 1e-6 ? dx / length : 1;
  const uy = length > 1e-6 ? dy / length : 0;
  const effHead = Math.min(headLen, Math.max(4, length * 0.45));
  const effHalf = effHead * (halfWidth / Math.max(1, headLen));
  const baseX = x2 - ux * effHead;
  const baseY = y2 - uy * effHead;
  const perpX = -uy;
  const perpY = ux;
  return {
    length,
    angleRad,
    angleDeg: (angleRad * 180) / Math.PI,
    shaftEnd: { x: baseX, y: baseY },
    tip: { x: x2, y: y2 },
    left: { x: baseX + perpX * effHalf, y: baseY + perpY * effHalf },
    right: { x: baseX - perpX * effHalf, y: baseY - perpY * effHalf },
  };
}

/**
 * Snaps a line or arrow endpoint to the nearest multiple of `stepDeg` (e.g. 15° or 45°)
 * while preserving the drawn length.
 */
export function snapLineAngle(start: InkPt, end: InkPt, stepDeg = 15, aspectY = 1): InkPt {
  const dx = end.x - start.x;
  const dy = (end.y - start.y) * aspectY;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return end;
  const stepRad = (stepDeg * Math.PI) / 180;
  const snappedAngle = Math.round(Math.atan2(dy, dx) / stepRad) * stepRad;
  return {
    x: Math.max(0, Math.min(1, start.x + Math.cos(snappedAngle) * len)),
    y: Math.max(0, Math.min(1, start.y + (Math.sin(snappedAngle) * len) / Math.max(1e-6, aspectY))),
  };
}

export interface EditablePdfTextRun {
  id: string;
  text: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1 (top-left origin)
  w: number; // normalized 0..1
  h: number; // normalized 0..1
  fontSizePt: number;
  fontFamily: 'Helvetica' | 'TimesRoman' | 'Courier';
  bold: boolean;
  italic: boolean;
}

interface RawPdfJsTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  fontName?: string;
}

/**
 * Converts pdfjs-dist `getTextContent()` items into grouped, clickable line runs
 * for direct click-to-edit Inline Text Edit on existing PDF text.
 */
export function extractEditableTextRuns(
  items: RawPdfJsTextItem[],
  styles: Record<string, { fontFamily?: string }> | undefined,
  pageWidthPt: number,
  pageHeightPt: number,
  convertPoint?: (xPt: number, yPt: number) => [number, number]
): EditablePdfTextRun[] {
  const safeW = Math.max(1, pageWidthPt);
  const safeH = Math.max(1, pageHeightPt);

  const classifyFont = (rawName: string): { family: 'Helvetica' | 'TimesRoman' | 'Courier'; bold: boolean; italic: boolean } => {
    const lower = rawName.toLowerCase();
    const family: 'Helvetica' | 'TimesRoman' | 'Courier' = /courier|mono|consolas|menlo/.test(lower)
      ? 'Courier'
      : /times|serif|georgia|garamond|palatino|cambria/.test(lower)
        ? 'TimesRoman'
        : 'Helvetica';
    return {
      family,
      bold: /bold|black|heavy|\bbd\b/.test(lower),
      italic: /italic|oblique|\bit\b/.test(lower),
    };
  };

  interface Atom {
    str: string;
    xPt: number;
    yTopPt: number;
    wPt: number;
    hPt: number;
    fontSizePt: number;
    family: 'Helvetica' | 'TimesRoman' | 'Courier';
    bold: boolean;
    italic: boolean;
  }

  const atoms: Atom[] = [];
  for (const it of items) {
    const str = String(it.str || '');
    if (!str.trim() || !Array.isArray(it.transform) || it.transform.length < 6) continue;
    const tr = it.transform;
    const fontSizePt = Math.max(6, Math.min(72, Math.hypot(tr[0], tr[1]) || Math.hypot(tr[2], tr[3]) || it.height || 12));
    const rawW = Math.max(fontSizePt * 0.35, Number(it.width || 0));
    const rawH = Math.max(fontSizePt * 1.12, Number(it.height || 0));
    let xPt = tr[4];
    let yTopPt = safeH - tr[5] - fontSizePt * 0.92;
    let wPt = rawW;
    let hPt = rawH;
    if (convertPoint) {
      const [vx1, vy1] = convertPoint(tr[4], tr[5]);
      const [vx2, vy2] = convertPoint(tr[4] + rawW, tr[5] + fontSizePt * 0.92);
      xPt = Math.min(vx1, vx2);
      yTopPt = Math.min(vy1, vy2);
      wPt = Math.max(fontSizePt * 0.35, Math.abs(vx2 - vx1));
      hPt = Math.max(fontSizePt * 1.05, Math.abs(vy2 - vy1));
    }
    const styleName = `${it.fontName || ''} ${styles?.[it.fontName || '']?.fontFamily || ''}`;
    const fc = classifyFont(styleName);
    atoms.push({ str, xPt, yTopPt, wPt, hPt, fontSizePt, ...fc });
  }

  // Group atoms sitting on roughly the same baseline and within horizontal reading proximity
  atoms.sort((a, b) => {
    const dy = a.yTopPt - b.yTopPt;
    return Math.abs(dy) > 3.5 ? dy : a.xPt - b.xPt;
  });

  const runs: EditablePdfTextRun[] = [];
  let cur: {
    text: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    fontSizePt: number;
    family: 'Helvetica' | 'TimesRoman' | 'Courier';
    bold: boolean;
    italic: boolean;
  } | null = null;

  const flush = () => {
    if (!cur) return;
    const text = cur.text.replace(/\s+/g, ' ').trim();
    if (text) {
      runs.push({
        id: `tr_${runs.length}`,
        text,
        x: Math.max(0, Math.min(0.98, cur.x1 / safeW)),
        y: Math.max(0, Math.min(0.98, cur.y1 / safeH)),
        w: Math.max(0.02, Math.min(1, (cur.x2 - cur.x1) / safeW)),
        h: Math.max(0.014, Math.min(0.25, (cur.y2 - cur.y1) / safeH)),
        fontSizePt: Math.round(cur.fontSizePt),
        fontFamily: cur.family,
        bold: cur.bold,
        italic: cur.italic,
      });
    }
    cur = null;
  };

  for (const a of atoms) {
    if (!cur) {
      cur = {
        text: a.str,
        x1: a.xPt,
        y1: a.yTopPt,
        x2: a.xPt + a.wPt,
        y2: a.yTopPt + a.hPt,
        fontSizePt: a.fontSizePt,
        family: a.family,
        bold: a.bold,
        italic: a.italic,
      };
      continue;
    }
    const sameBaseline = Math.abs(a.yTopPt - cur.y1) <= Math.max(3.5, cur.fontSizePt * 0.45);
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
        x1: a.xPt,
        y1: a.yTopPt,
        x2: a.xPt + a.wPt,
        y2: a.yTopPt + a.hPt,
        fontSizePt: a.fontSizePt,
        family: a.family,
        bold: a.bold,
        italic: a.italic,
      };
    }
  }
  flush();
  return runs.slice(0, 260);
}


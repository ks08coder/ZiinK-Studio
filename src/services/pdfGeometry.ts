/**
 * ZiinK Studio — PDF Coordinate Math, Snapping, Font Matching & Permission Engine
 * -------------------------------------------------------------------------------
 * Pure TypeScript layer shared between MediaPdfEditorModal.tsx and automated tests.
 * Uses a SINGLE canonical conversion between:
 *   - PDF user space: points (1/72 in), bottom-left origin (x right, y up)
 *   - Viewport/canvas space: CSS pixels (96 dpi), top-left origin (x right, y down)
 * accounting for zoom, scroll offset, and page rotation (0 | 90 | 180 | 270).
 */

export type PdfRotation = 0 | 90 | 180 | 270;
export type PdfUnit = 'pt' | 'px' | 'mm' | 'cm' | 'in';
export type PdfPermissionRole = 'view' | 'comment' | 'edit' | 'sign' | 'redact';

export interface PdfPoint {
  x: number;
  y: number;
}

export interface PdfRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfViewportTransform {
  pageWidthPt: number;
  pageHeightPt: number;
  /** Scale factor converting 1 PDF point to rendered pixels (typically 96/72 * zoom = 1.3333 * zoom). */
  zoom: number;
  rotation: PdfRotation;
  scrollX?: number;
  scrollY?: number;
}

export const CSS_PX_PER_PT = 96 / 72; // 1.333333...

export function normalizeRotation(deg: number): PdfRotation {
  const n = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  return (n === 90 || n === 180 || n === 270 ? n : 0) as PdfRotation;
}

export function getRotatedPageSizePt(
  pageWidthPt: number,
  pageHeightPt: number,
  rotation: PdfRotation
): { widthPt: number; heightPt: number } {
  if (rotation === 90 || rotation === 270) {
    return { widthPt: pageHeightPt, heightPt: pageWidthPt };
  }
  return { widthPt: pageWidthPt, heightPt: pageHeightPt };
}

/**
 * Converts a PDF user-space point (pt, bottom-left origin) into viewport
 * pixel coordinates (px, top-left origin) respecting zoom, rotation & scroll.
 */
export function pdfPointToViewport(pt: PdfPoint, t: PdfViewportTransform): PdfPoint {
  const rot = normalizeRotation(t.rotation);
  const scale = CSS_PX_PER_PT * Math.max(0.1, t.zoom);
  const sx = t.scrollX || 0;
  const sy = t.scrollY || 0;
  const pw = t.pageWidthPt;
  const ph = t.pageHeightPt;

  // Map unrotated bottom-left (x, y) to rotated top-left normalized coordinates
  let rx = pt.x;
  let ry = ph - pt.y;
  if (rot === 90) {
    rx = ph - pt.y;
    ry = pt.x;
  } else if (rot === 180) {
    rx = pw - pt.x;
    ry = pt.y;
  } else if (rot === 270) {
    rx = pt.y;
    ry = pw - pt.x;
  }
  return {
    x: Number((rx * scale - sx).toFixed(3)),
    y: Number((ry * scale - sy).toFixed(3)),
  };
}

/**
 * Exact inverse of pdfPointToViewport: maps a viewport pixel coordinate
 * (px, top-left origin) back to PDF user-space points (pt, bottom-left origin).
 */
export function viewportPointToPdf(vp: PdfPoint, t: PdfViewportTransform): PdfPoint {
  const rot = normalizeRotation(t.rotation);
  const scale = CSS_PX_PER_PT * Math.max(0.1, t.zoom);
  const rx = (vp.x + (t.scrollX || 0)) / scale;
  const ry = (vp.y + (t.scrollY || 0)) / scale;
  const pw = t.pageWidthPt;
  const ph = t.pageHeightPt;

  let x = rx;
  let y = ph - ry;
  if (rot === 90) {
    x = ry;
    y = ph - rx;
  } else if (rot === 180) {
    x = pw - rx;
    y = ry;
  } else if (rot === 270) {
    x = pw - ry;
    y = rx;
  }
  return {
    x: Number(x.toFixed(3)),
    y: Number(y.toFixed(3)),
  };
}

export function pdfRectToViewportRect(rect: PdfRect, t: PdfViewportTransform): PdfRect {
  const p1 = pdfPointToViewport({ x: rect.x, y: rect.y }, t);
  const p2 = pdfPointToViewport({ x: rect.x + rect.w, y: rect.y + rect.h }, t);
  const minX = Math.min(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  return {
    x: Number(minX.toFixed(3)),
    y: Number(minY.toFixed(3)),
    w: Number(Math.abs(p2.x - p1.x).toFixed(3)),
    h: Number(Math.abs(p2.y - p1.y).toFixed(3)),
  };
}

export function viewportRectToPdfRect(rect: PdfRect, t: PdfViewportTransform): PdfRect {
  const p1 = viewportPointToPdf({ x: rect.x, y: rect.y }, t);
  const p2 = viewportPointToPdf({ x: rect.x + rect.w, y: rect.y + rect.h }, t);
  const minX = Math.min(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  return {
    x: Number(minX.toFixed(3)),
    y: Number(minY.toFixed(3)),
    w: Number(Math.abs(p2.x - p1.x).toFixed(3)),
    h: Number(Math.abs(p2.y - p1.y).toFixed(3)),
  };
}

// ── Unit conversion (pt baseline) ──
const PT_PER_UNIT: Record<PdfUnit, number> = {
  pt: 1,
  px: 72 / 96, // 0.75 pt
  in: 72,
  cm: 72 / 2.54,
  mm: 72 / 25.4,
};

export function convertPdfUnit(value: number, from: PdfUnit, to: PdfUnit): number {
  const ptVal = value * PT_PER_UNIT[from];
  return Number((ptVal / PT_PER_UNIT[to]).toFixed(3));
}

export function formatPdfUnit(valuePt: number, unit: PdfUnit): string {
  const v = convertPdfUnit(valuePt, 'pt', unit);
  return `${unit === 'pt' || unit === 'px' ? v.toFixed(1) : v.toFixed(2)} ${unit}`;
}

// ── Hit-Testing, Overlapping Cycle & Marquee Selection ──
export interface HitBoxItem {
  id: string;
  rect: PdfRect; // normalized 0..1 OR PDF pt space — caller supplies consistent space
  zIndex?: number;
}

export function hitTestItems(items: HitBoxItem[], pt: PdfPoint, tolerance = 0.008): HitBoxItem[] {
  const hits = items.filter((it) => {
    const minX = it.rect.x - tolerance;
    const maxX = it.rect.x + it.rect.w + tolerance;
    const minY = it.rect.y - tolerance;
    const maxY = it.rect.y + it.rect.h + tolerance;
    return pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY;
  });
  // Return front-to-back (highest zIndex first, then later array order first)
  return hits
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const dz = (b.item.zIndex ?? 0) - (a.item.zIndex ?? 0);
      return dz !== 0 ? dz : b.idx - a.idx;
    })
    .map((x) => x.item);
}

export function cycleOverlappingHit(hits: HitBoxItem[], currentSelectedId: string | null): HitBoxItem | null {
  if (hits.length === 0) return null;
  if (!currentSelectedId || hits.length === 1) return hits[0];
  const idx = hits.findIndex((h) => h.id === currentSelectedId);
  if (idx === -1) return hits[0];
  return hits[(idx + 1) % hits.length];
}

export function rectsIntersect(a: PdfRect, b: PdfRect): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
}

export function getItemsInMarquee(items: HitBoxItem[], marquee: PdfRect): HitBoxItem[] {
  return items.filter((it) => rectsIntersect(it.rect, marquee));
}

// ── Smart Snapping & Visual Alignment Guides ──
export interface SnapGuide {
  axis: 'x' | 'y';
  position: number;
  kind: 'margin' | 'center' | 'edge' | 'grid';
}

export function computeSnapAndGuides(
  moving: PdfRect,
  siblings: PdfRect[],
  bounds: { width: number; height: number; margin?: number; gridStep?: number; threshold?: number }
): { snapped: PdfRect; guides: SnapGuide[] } {
  const margin = bounds.margin ?? 36;
  const threshold = bounds.threshold ?? 6;
  const xTargets: Array<{ pos: number; kind: SnapGuide['kind'] }> = [
    { pos: margin, kind: 'margin' },
    { pos: bounds.width - margin, kind: 'margin' },
    { pos: bounds.width / 2, kind: 'center' },
  ];
  const yTargets: Array<{ pos: number; kind: SnapGuide['kind'] }> = [
    { pos: margin, kind: 'margin' },
    { pos: bounds.height - margin, kind: 'margin' },
    { pos: bounds.height / 2, kind: 'center' },
  ];

  for (const s of siblings) {
    xTargets.push(
      { pos: s.x, kind: 'edge' },
      { pos: s.x + s.w / 2, kind: 'edge' },
      { pos: s.x + s.w, kind: 'edge' }
    );
    yTargets.push(
      { pos: s.y, kind: 'edge' },
      { pos: s.y + s.h / 2, kind: 'edge' },
      { pos: s.y + s.h, kind: 'edge' }
    );
  }

  let nextX = moving.x;
  let nextY = moving.y;
  const guides: SnapGuide[] = [];

  const snapAxis = (
    edges: Array<{ offset: number; value: number }>,
    targets: Array<{ pos: number; kind: SnapGuide['kind'] }>,
    axis: 'x' | 'y'
  ): number | null => {
    let bestDelta = threshold + 1;
    let bestTarget: { pos: number; kind: SnapGuide['kind'] } | null = null;
    let bestEdgeOffset = 0;
    for (const e of edges) {
      for (const tg of targets) {
        const d = Math.abs(e.value - tg.pos);
        if (d <= threshold && d < bestDelta) {
          bestDelta = d;
          bestTarget = tg;
          bestEdgeOffset = e.offset;
        }
      }
    }
    if (bestTarget) {
      guides.push({ axis, position: bestTarget.pos, kind: bestTarget.kind });
      return bestTarget.pos - bestEdgeOffset;
    }
    return null;
  };

  const sx = snapAxis(
    [
      { offset: 0, value: moving.x },
      { offset: moving.w / 2, value: moving.x + moving.w / 2 },
      { offset: moving.w, value: moving.x + moving.w },
    ],
    xTargets,
    'x'
  );
  if (sx !== null) {
    nextX = sx;
  } else if (bounds.gridStep && bounds.gridStep > 0) {
    const gx = Math.round(moving.x / bounds.gridStep) * bounds.gridStep;
    if (Math.abs(gx - moving.x) <= threshold / 2) {
      nextX = gx;
      guides.push({ axis: 'x', position: gx, kind: 'grid' });
    }
  }

  const sy = snapAxis(
    [
      { offset: 0, value: moving.y },
      { offset: moving.h / 2, value: moving.y + moving.h / 2 },
      { offset: moving.h, value: moving.y + moving.h },
    ],
    yTargets,
    'y'
  );
  if (sy !== null) {
    nextY = sy;
  } else if (bounds.gridStep && bounds.gridStep > 0) {
    const gy = Math.round(moving.y / bounds.gridStep) * bounds.gridStep;
    if (Math.abs(gy - moving.y) <= threshold / 2) {
      nextY = gy;
      guides.push({ axis: 'y', position: gy, kind: 'grid' });
    }
  }

  return {
    snapped: { ...moving, x: Number(nextX.toFixed(3)), y: Number(nextY.toFixed(3)) },
    guides,
  };
}

export function alignBoxes(
  items: HitBoxItem[],
  alignment: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom'
): HitBoxItem[] {
  if (items.length < 2) return items;
  const minX = Math.min(...items.map((i) => i.rect.x));
  const maxX = Math.max(...items.map((i) => i.rect.x + i.rect.w));
  const minY = Math.min(...items.map((i) => i.rect.y));
  const maxY = Math.max(...items.map((i) => i.rect.y + i.rect.h));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return items.map((it) => {
    const r = { ...it.rect };
    if (alignment === 'left') r.x = minX;
    else if (alignment === 'centerX') r.x = cx - r.w / 2;
    else if (alignment === 'right') r.x = maxX - r.w;
    else if (alignment === 'top') r.y = minY;
    else if (alignment === 'centerY') r.y = cy - r.h / 2;
    else if (alignment === 'bottom') r.y = maxY - r.h;
    return { ...it, rect: r };
  });
}

export function distributeBoxes(items: HitBoxItem[], axis: 'x' | 'y'): HitBoxItem[] {
  if (items.length < 3) return items;
  const sorted = [...items].sort((a, b) => (axis === 'x' ? a.rect.x - b.rect.x : a.rect.y - b.rect.y));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const start = axis === 'x' ? first.rect.x : first.rect.y;
  const end = axis === 'x' ? last.rect.x + last.rect.w : last.rect.y + last.rect.h;
  const totalSize = sorted.reduce((acc, it) => acc + (axis === 'x' ? it.rect.w : it.rect.h), 0);
  const gap = (end - start - totalSize) / (sorted.length - 1);

  let cursor = start;
  const out = new Map<string, PdfRect>();
  for (const it of sorted) {
    const r = { ...it.rect };
    if (axis === 'x') {
      r.x = Number(cursor.toFixed(3));
      cursor += r.w + gap;
    } else {
      r.y = Number(cursor.toFixed(3));
      cursor += r.h + gap;
    }
    out.set(it.id, r);
  }
  return items.map((it) => ({ ...it, rect: out.get(it.id) || it.rect }));
}

// ── Font Subset Prefix Stripping, Metric Matching & Controlled Reflow ──
export interface ResolvedFontInfo {
  raw: string;
  subsetPrefix: string | null;
  isSubsetted: boolean;
  cleanFamily: string;
  bold: boolean;
  italic: boolean;
  cssFamily: string;
  standardFallback: 'Helvetica' | 'HelveticaBold' | 'HelveticaOblique' | 'TimesRoman' | 'TimesRomanBold' | 'TimesRomanItalic' | 'Courier' | 'CourierBold';
  ascenderRatio: number;
  descenderRatio: number;
  xHeightRatio: number;
}

export function stripFontSubsetPrefix(rawName: string): {
  raw: string;
  subsetPrefix: string | null;
  isSubsetted: boolean;
  cleanFamily: string;
} {
  const raw = String(rawName || '').trim();
  const m = /^([A-Z]{6})\+(.+)$/.exec(raw);
  if (m) {
    return { raw, subsetPrefix: m[1], isSubsetted: true, cleanFamily: m[2].trim() };
  }
  return { raw, subsetPrefix: null, isSubsetted: false, cleanFamily: raw };
}

export function resolveFontMetadata(rawName: string): ResolvedFontInfo {
  const stripped = stripFontSubsetPrefix(rawName);
  const low = stripped.cleanFamily.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi/.test(low);
  const italic = /italic|oblique/.test(low);

  if (/courier|mono|consolas|menlo|fira\s*code/.test(low)) {
    return {
      ...stripped,
      bold,
      italic,
      cssFamily: '"Courier New", ui-monospace, monospace',
      standardFallback: bold ? 'CourierBold' : 'Courier',
      ascenderRatio: 0.75,
      descenderRatio: -0.25,
      xHeightRatio: 0.44,
    };
  }
  if (/times|serif|georgia|garamond|cambria|palatino|minion/.test(low)) {
    return {
      ...stripped,
      bold,
      italic,
      cssFamily: '"Times New Roman", Georgia, serif',
      standardFallback: bold ? 'TimesRomanBold' : italic ? 'TimesRomanItalic' : 'TimesRoman',
      ascenderRatio: 0.89,
      descenderRatio: -0.22,
      xHeightRatio: 0.45,
    };
  }
  return {
    ...stripped,
    bold,
    italic,
    cssFamily: 'Helvetica, Arial, ui-sans-serif, system-ui, sans-serif',
    standardFallback: bold ? 'HelveticaBold' : italic ? 'HelveticaOblique' : 'Helvetica',
    ascenderRatio: 0.9,
    descenderRatio: -0.21,
    xHeightRatio: 0.52,
  };
}

export function computeBaselineY(topY: number, fontSizePt: number, font: ResolvedFontInfo): number {
  return Number((topY + fontSizePt * font.ascenderRatio).toFixed(3));
}

export function wrapTextForReflow(
  text: string,
  maxWidthPt: number,
  fontSizePt: number,
  trackingPt = 0
): string[] {
  const safeMax = Math.max(fontSizePt * 2, maxWidthPt);
  const avgCharPt = fontSizePt * 0.53 + trackingPt;
  const maxChars = Math.max(4, Math.floor(safeMax / Math.max(1, avgCharPt)));
  const out: string[] = [];
  for (const para of String(text || '').split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      if (line.length + 1 + words[i].length <= maxChars) {
        line += ` ${words[i]}`;
      } else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
  }
  return out;
}

// ── True Permanent Redaction Helpers ──
export function getRedactionPixelBoxes(
  shapes: Array<{ x1: number; y1: number; x2: number; y2: number; shape?: string }>,
  canvasWidthPx: number,
  canvasHeightPx: number,
  safetyPadPx = 3
): Array<{ x: number; y: number; w: number; h: number }> {
  return shapes
    .filter((s) => s.shape === 'redact')
    .map((s) => {
      const x1 = Math.min(s.x1, s.x2) * canvasWidthPx - safetyPadPx;
      const y1 = Math.min(s.y1, s.y2) * canvasHeightPx - safetyPadPx;
      const x2 = Math.max(s.x1, s.x2) * canvasWidthPx + safetyPadPx;
      const y2 = Math.max(s.y1, s.y2) * canvasHeightPx + safetyPadPx;
      const clampedX = Math.max(0, Math.floor(x1));
      const clampedY = Math.max(0, Math.floor(y1));
      return {
        x: clampedX,
        y: clampedY,
        w: Math.max(0, Math.min(canvasWidthPx - clampedX, Math.ceil(x2 - clampedX))),
        h: Math.max(0, Math.min(canvasHeightPx - clampedY, Math.ceil(y2 - clampedY))),
      };
    });
}

// ── Host App Role / Permission Gate ──
export function canUsePdfTool(role: PdfPermissionRole, tool: string): boolean {
  if (role === 'view') return tool === 'select';
  if (role === 'comment') {
    return ['select', 'sticky', 'highlighter', 'strikethrough', 'pen', 'rect', 'ellipse', 'line', 'arrow', 'eraser'].includes(tool);
  }
  if (role === 'edit') {
    return !['redact', 'signature'].includes(tool);
  }
  if (role === 'sign') {
    return tool !== 'redact';
  }
  return true; // 'redact' = full permissions
}

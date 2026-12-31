import type {
  CanvasItem,
  CanvasStrokeItem,
  NoteBlock,
  Page,
  StrokePoint,
} from '../types/domain';

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function getItemBounds(item: CanvasItem): Bounds {
  if (item.kind === 'stroke') {
    if (item.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of item.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(8, item.size);
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }
  if (item.kind === 'arrow') {
    const x1 = item.x;
    const y1 = item.y;
    const x2 = item.x + item.w;
    const y2 = item.y + item.h;
    const minX = Math.min(x1, x2) - 10;
    const minY = Math.min(y1, y2) - 10;
    return { x: minX, y: minY, w: Math.abs(x2 - x1) + 20, h: Math.abs(y2 - y1) + 20 };
  }
  return { x: item.x, y: item.y, w: item.w, h: item.h };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
}

export function combineBounds(list: Bounds[]): Bounds | null {
  if (list.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of list) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function strokeToSvgPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${(points[0].x + 0.1).toFixed(1)} ${points[0].y.toFixed(1)}`;
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

/**
 * Geometric recognizer for the drawn ⌘ (Command / Looped Square) symbol:
 * Detects a compact figure drawn with 4+ corner/loop direction changes or a self-crossing
 * path length ratio >= 2.8, or falls back to a star gesture.
 */
export function detectCommandSymbolGesture(points: StrokePoint[]): boolean {
  if (points.length < 18) return false;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let pathLen = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    if (i > 0) pathLen += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);
  if (diag < 36 || diag > 360) return false;
  const aspect = Math.max(w, h) / Math.max(1, Math.min(w, h));
  if (aspect > 2.1) return false;

  // Compute total absolute turning angle — a ⌘ symbol has 4 corner loops (~4–6 full rotations / ~14+ rad)
  let totalTurn = 0;
  let crossings = 0;
  const stride = Math.max(1, Math.floor(points.length / 40));
  const segs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  for (let i = stride; i < points.length - stride; i += stride) {
    const a1 = Math.atan2(points[i].y - points[i - stride].y, points[i].x - points[i - stride].x);
    const a2 = Math.atan2(points[i + stride].y - points[i].y, points[i + stride].x - points[i].x);
    let diff = a2 - a1;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    totalTurn += Math.abs(diff);
    segs.push({ x1: points[i - stride].x, y1: points[i - stride].y, x2: points[i].x, y2: points[i].y });
  }

  // Count non-adjacent self-intersections (classic signature of ⌘ looped square!)
  const ccw = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 3; j < segs.length; j++) {
      const s1 = segs[i];
      const s2 = segs[j];
      if (
        ccw(s1.x1, s1.y1, s2.x1, s2.y1, s2.x2, s2.y2) !== ccw(s1.x2, s1.y2, s2.x1, s2.y1, s2.x2, s2.y2) &&
        ccw(s1.x1, s1.y1, s1.x2, s1.y2, s2.x1, s2.y1) !== ccw(s1.x1, s1.y1, s1.x2, s1.y2, s2.x2, s2.y2)
      ) {
        crossings++;
      }
    }
  }

  const ratio = pathLen / diag;
  return (crossings >= 2 && totalTurn >= 10 && ratio >= 2.8) || (totalTurn >= 16 && ratio >= 3.6);
}

/**
 * Geometric recognizer for drawn AI trigger symbol:
 * Detects either a drawn ⌘ (command looped square) or quick 5-point star.
 */
export function detectAiStarGesture(points: StrokePoint[]): boolean {
  if (detectCommandSymbolGesture(points)) return true;
  if (points.length < 16) return false;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let pathLen = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    if (i > 0) {
      pathLen += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);
  if (diag < 38 || diag > 280) return false;
  const start = points[0];
  const end = points[points.length - 1];
  const closeDist = Math.hypot(end.x - start.x, end.y - start.y);
  if (closeDist > diag * 0.55) return false;

  const step = Math.max(1, Math.floor(points.length / 24));
  let sharpTurns = 0;
  for (let i = step; i < points.length - step; i += step) {
    const v1x = points[i].x - points[i - step].x;
    const v1y = points[i].y - points[i - step].y;
    const v2x = points[i + step].x - points[i].x;
    const v2y = points[i + step].y - points[i].y;
    const m1 = Math.hypot(v1x, v1y);
    const m2 = Math.hypot(v2x, v2y);
    if (m1 < 4 || m2 < 4) continue;
    const dot = (v1x * v2x + v1y * v2y) / (m1 * m2);
    if (dot < 0.2) sharpTurns++;
  }

  return sharpTurns >= 4 && pathLen / diag >= 3.2;
}

export function extractCanvasTextContext(items: CanvasItem[]): string {
  return items
    .map((item) => {
      if (item.kind === 'text' || item.kind === 'sticky') return item.text.trim();
      if (item.kind === 'rect' || item.kind === 'ellipse' || item.kind === 'diamond') {
        return item.label?.trim() || '';
      }
      if (item.kind === 'stroke' && item.recognizedText) return item.recognizedText.trim();
      if (item.kind === 'image' && item.title) return `[Image/PDF: ${item.title}]`;
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

export function blocksToMarkdown(blocks: NoteBlock[]): string {
  let numIdx = 1;
  return blocks
    .map((b) => {
      if (b.type !== 'numbered') numIdx = 1;
      switch (b.type) {
        case 'h1':
          return `# ${b.content}`;
        case 'h2':
          return `## ${b.content}`;
        case 'h3':
          return `### ${b.content}`;
        case 'bullet':
          return `- ${b.content}`;
        case 'numbered':
          return `${numIdx++}. ${b.content}`;
        case 'todo':
          return `- [${b.checked ? 'x' : ' '}] ${b.content}`;
        case 'callout':
          return `> **Note:** ${b.content}`;
        case 'quote':
          return `> ${b.content}`;
        case 'code':
          return `\`\`\`\n${b.content}\n\`\`\``;
        case 'divider':
          return '---';
        case 'table':
          if (!b.rows || b.rows.length === 0) return '';
          const header = `| ${b.rows[0].join(' | ')} |`;
          const sep = `| ${b.rows[0].map(() => '---').join(' | ')} |`;
          const body = b.rows.slice(1).map((r) => `| ${r.join(' | ')} |`).join('\n');
          return [header, sep, body].filter(Boolean).join('\n');
        case 'equation':
          return `$$\n${b.content}\n$$`;
        case 'toggle':
          return `<details>\n<summary>${b.content}</summary>\n\n${b.meta?.toggleBody || ''}\n</details>`;
        case 'bookmark':
          return `[${b.content || b.meta?.url || 'Link'}](${b.meta?.url || '#'})`;
        case 'progress':
          return `**${b.content}:** ${b.meta?.progress ?? 0}%`;
        case 'kpi':
          return (b.meta?.kpis || [])
            .map((k) => `- **${k.label}:** ${k.value}${k.note ? ` (${k.note})` : ''}`)
            .join('\n');
        case 'columns':
          return `${b.meta?.leftCol || ''}\n\n---\n\n${b.meta?.rightCol || ''}`;
        case 'database': {
          const rows = b.meta?.dbRows || [];
          if (rows.length === 0) return '';
          const header = '| Title | Status | Priority | Tag | Due |';
          const sep = '| --- | --- | --- | --- | --- |';
          const body = rows
            .map((r) => `| ${r.title} | ${r.status} | ${r.priority} | ${r.tag} | ${r.due} |`)
            .join('\n');
          return [header, sep, body].join('\n');
        }
        default:
          return b.content;
      }
    })
    .join('\n\n');
}

// ---------------------------------------------------------------------------
// Smart Ink Geometric Helpers (Resampling, RDP Simplification, Angles, PCA)
// ---------------------------------------------------------------------------

function pathLengthOf(pts: StrokePoint[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

function resamplePoints(pts: StrokePoint[], targetCount = 48): StrokePoint[] {
  if (pts.length <= 2) return pts.slice();
  const totalLen = pathLengthOf(pts);
  if (totalLen < 1) return [pts[0]];
  const step = totalLen / (targetCount - 1);
  const out: StrokePoint[] = [{ ...pts[0] }];
  let acc = 0;
  let i = 1;
  let prev = { ...pts[0] };

  while (i < pts.length && out.length < targetCount - 1) {
    const cur = pts[i];
    const seg = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    if (acc + seg >= step && seg > 1e-6) {
      const t = (step - acc) / seg;
      const nx = prev.x + t * (cur.x - prev.x);
      const ny = prev.y + t * (cur.y - prev.y);
      const np: StrokePoint = { x: nx, y: ny };
      out.push(np);
      prev = np;
      acc = 0;
    } else {
      acc += seg;
      prev = cur;
      i++;
    }
  }
  out.push({ ...pts[pts.length - 1] });
  return out;
}

function pointToSegmentDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function rdpSimplify(pts: StrokePoint[], epsilon: number): StrokePoint[] {
  if (pts.length <= 2) return pts.slice();
  const first = pts[0];
  const last = pts[pts.length - 1];
  let maxDist = 0;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointToSegmentDist(pts[i].x, pts[i].y, first.x, first.y, last.x, last.y);
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpSimplify(pts.slice(0, idx + 1), epsilon);
    const right = rdpSimplify(pts.slice(idx), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function turningAngleDeg(a: StrokePoint, b: StrokePoint, c: StrokePoint): number {
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-4 || m2 < 1e-4) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function polygonEdgeFitError(pts: StrokePoint[], vertices: StrokePoint[]): number {
  if (vertices.length < 3 || pts.length === 0) return Infinity;
  let sumSq = 0;
  for (const p of pts) {
    let best = Infinity;
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i];
      const b = vertices[(i + 1) % vertices.length];
      const d = pointToSegmentDist(p.x, p.y, a.x, a.y, b.x, b.y);
      if (d < best) best = d;
    }
    sumSq += best * best;
  }
  return Math.sqrt(sumSq / pts.length);
}

/**
 * Smart Ink Scribble-to-Erase detector (multi-axis PCA + strict handwriting guard):
 * Recognizes deliberate dense back-and-forth scratching horizontally, vertically, or diagonally.
 * Strongly rejects cursive letters ('m', 'w', 'e', 's', 'z'), sine waves, underscores, and signatures.
 */
export function detectScribbleErase(points: StrokePoint[]): Bounds | null {
  if (points.length < 22) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);
  if (diag < 32 || diag > 650) return null;

  const rawLen = pathLengthOf(points);
  // Require truly dense over-scribbling — cursive writing & waves sit around 2.0–3.8
  if (rawLen / diag < 4.5) return null;

  const res = resamplePoints(points, 64);

  // Find principal axis via 2D covariance so vertical/diagonal scribbles work equally well
  let mx = 0, my = 0;
  for (const p of res) { mx += p.x; my += p.y; }
  mx /= res.length;
  my /= res.length;
  let cxx = 0, cxy = 0, cyy = 0;
  for (const p of res) {
    const dx = p.x - mx;
    const dy = p.y - my;
    cxx += dx * dx;
    cxy += dx * dy;
    cyy += dy * dy;
  }
  const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const ux = Math.cos(theta), uy = Math.sin(theta);
  const vx = -uy, vy = ux;

  // Project onto dominant (u) and perpendicular (v) axes
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  const uVals: number[] = [];
  const vVals: number[] = [];
  for (const p of res) {
    const u = (p.x - mx) * ux + (p.y - my) * uy;
    const v = (p.x - mx) * vx + (p.y - my) * vy;
    uVals.push(u); vVals.push(v);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const spanU = Math.max(1, maxU - minU);
  const spanV = Math.max(1, maxV - minV);

  // Count significant direction reversals on BOTH axes
  const countReversals = (arr: number[], minAmp: number) => {
    let rev = 0;
    let dir = 0;
    let anchor = arr[0];
    for (let i = 1; i < arr.length; i++) {
      const diff = arr[i] - anchor;
      if (Math.abs(diff) >= minAmp) {
        const nd = diff > 0 ? 1 : -1;
        if (dir !== 0 && nd !== dir) rev++;
        dir = nd;
        anchor = arr[i];
      }
    }
    return rev;
  };

  const revU = countReversals(uVals, Math.max(7, spanU * 0.22));
  const revV = countReversals(vVals, Math.max(7, spanV * 0.22));
  const totalReversals = revU + revV;

  // Measure self-crossing density — real scratching crosses over itself repeatedly; cursive "mmm" does NOT!
  let crossings = 0;
  const ccw = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
  const stride = 2;
  for (let i = 0; i < res.length - stride - 4; i += stride) {
    const a = res[i], b = res[i + stride];
    for (let j = i + stride * 3; j < res.length - stride; j += stride) {
      const c = res[j], d = res[j + stride];
      if (ccw(a.x, a.y, c.x, c.y, d.x, d.y) !== ccw(b.x, b.y, c.x, c.y, d.x, d.y) &&
          ccw(a.x, a.y, b.x, b.y, c.x, c.y) !== ccw(a.x, a.y, b.x, b.y, d.x, d.y)) {
        crossings++;
        if (crossings >= 8) break;
      }
    }
    if (crossings >= 8) break;
  }

  // Must have rapid back-and-forth reversals AND actual overlapping ink (crossings >= 3),
  // OR a dense tight parallel zig-zag scratch (>= 7 reversals along one axis with high path density)
  const denseParallelScratch = Math.max(revU, revV) >= 7 && rawLen / diag >= 5.2;
  if (((revU >= 5 || revV >= 5) && totalReversals >= 7 && crossings >= 3) || denseParallelScratch) {
    return { x: minX, y: minY, w, h };
  }
  return null;
}

export type QuickShapeResult =
  | {
      kind: 'rect' | 'ellipse' | 'diamond' | 'triangle';
      x: number;
      y: number;
      w: number;
      h: number;
      confidence?: number;
      alternatives?: string[];
      vertices?: StrokePoint[];
      snappedPoints?: StrokePoint[];
      svgPath?: string;
    }
  | {
      kind: 'arrow' | 'line';
      x: number;
      y: number;
      w: number;
      h: number;
      confidence?: number;
      alternatives?: string[];
      angleDeg?: number;
      snappedPoints?: StrokePoint[];
      svgPath?: string;
    };

export type SmartInkShapeKind =
  | 'line'
  | 'arrow'
  | 'rect'
  | 'rounded_rect'
  | 'diamond'
  | 'triangle'
  | 'pentagon'
  | 'hexagon'
  | 'star'
  | 'ellipse'
  | 'arc'
  | 'semicircle'
  | 'wave'
  | 'parabola'
  | 'bracket'
  | 'checkmark'
  | 'cross'
  | 'polyline';

export interface SmartInkAnalysis {
  kind: SmartInkShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number;
  alternatives: Array<{ kind: SmartInkShapeKind; confidence: number }>;
  angleDeg?: number;
  doubleBarb?: boolean;
  vertices?: StrokePoint[];
  snappedPoints?: StrokePoint[];
  svgPath?: string;
  label: string;
}

export interface CompositeDiagramMatch {
  kind: 'axes_xy' | 'venn_2' | 'venn_3' | 'flowchart_chain';
  bounds: Bounds;
  itemIds: string[];
  confidence: number;
  summary: string;
}

export interface StrokeLineCluster {
  lineIndex: number;
  baselineY: number;
  bounds: Bounds;
  strokeIds: string[];
  words: Array<{ bounds: Bounds; strokeIds: string[] }>;
}

/**
 * Velocity & curvature-adaptive smoothing for raw stylus/touch strokes.
 * Preserves sharp corners (high curvature) while removing micro-jitter on fast sweeps.
 */
export function smoothStrokeAdaptive(points: StrokePoint[], strength: 0 | 1 | 2 = 1): StrokePoint[] {
  if (points.length <= 2 || strength === 0) return points.slice();
  const baseAlpha = strength === 2 ? 0.34 : 0.56;
  const out: StrokePoint[] = [{ ...points[0] }];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const cur = points[i];
    const next = points[i + 1];
    const turn = turningAngleDeg(prev, cur, next);
    // Keep sharp corners crisp by increasing alpha toward 1 when turning angle is high
    const cornerBoost = Math.min(0.45, Math.max(0, (turn - 25) / 140));
    const speed = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const speedDamp = speed > 18 ? 0.08 : 0;
    const alpha = Math.max(0.28, Math.min(0.95, baseAlpha + cornerBoost + speedDamp));
    out.push({
      x: prev.x + (cur.x - prev.x) * alpha,
      y: prev.y + (cur.y - prev.y) * alpha,
      p: cur.p,
      t: cur.t,
    });
  }
  out.push({ ...points[points.length - 1] });
  return out;
}

/**
 * Catmull-Rom to cubic Bézier SVG path conversion for buttery-smooth vector ink rendering.
 */
export function strokeToCubicSvgPath(points: StrokePoint[], tension = 0.5): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${(points[0].x + 0.1).toFixed(1)} ${points[0].y.toFixed(1)}`;
  }
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }
  const s = tension / 3;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) * s;
    const c1y = p1.y + (p2.y - p0.y) * s;
    const c2x = p2.x - (p3.x - p1.x) * s;
    const c2y = p2.y - (p3.y - p1.y) * s;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export const SMART_INK_SNAP_ANGLES = [
  0, 15, 30, 45, 60, 90, 120, 135, 150, 180,
  -15, -30, -45, -60, -90, -120, -135, -150, -180,
];

function snapAngleDeg(angleDeg: number, targets = SMART_INK_SNAP_ANGLES, tol = 5.5): number {
  let best = angleDeg;
  let bestDiff = tol + 0.001;
  for (const t of targets) {
    const d = Math.abs(angleDeg - t);
    if (d < bestDiff) {
      bestDiff = d;
      best = t;
    }
  }
  return best;
}

function countSignChanges(arr: number[], minAmp = 1): number {
  let changes = 0;
  let lastSign = 0;
  for (const v of arr) {
    if (Math.abs(v) < minAmp) continue;
    const s = v > 0 ? 1 : -1;
    if (lastSign !== 0 && s !== lastSign) changes++;
    lastSign = s;
  }
  return changes;
}

/**
 * Supercharged Smart Ink Analyzer (v2):
 * Recognizes 18 geometric/diagrammatic forms (line w/ angle snap, arrow single/double barb,
 * rect, rounded_rect, diamond, triangle, pentagon, hexagon, star, ellipse/circle, arc,
 * semicircle, sine/cosine wave, parabola, bracket, checkmark, cross, polyline)
 * while strictly refusing to misconvert cursive letters, signatures, or handwriting!
 */
export function analyzeSmartInkStroke(points: StrokePoint[]): SmartInkAnalysis | null {
  if (points.length < 8) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);
  if (diag < 38) return null;

  const rawLen = pathLengthOf(points);
  const start = points[0];
  const end = points[points.length - 1];
  const openDist = Math.hypot(end.x - start.x, end.y - start.y);
  const res = resamplePoints(points, 60);

  // Guard: ignore tiny noisy loops or extreme scribbles (handled by detectScribbleErase)
  if (rawLen / diag > 6.5) return null;

  // ------------------------------------------------------------------
  // 1. STRAIGHT LINE (with 0°/45°/90° snap)
  // ------------------------------------------------------------------
  if (openDist >= 46 && rawLen / openDist <= 1.08) {
    let maxDev = 0;
    let sumSq = 0;
    for (const p of res) {
      const d = pointToSegmentDist(p.x, p.y, start.x, start.y, end.x, end.y);
      if (d > maxDev) maxDev = d;
      sumSq += d * d;
    }
    const rmsRatio = Math.sqrt(sumSq / res.length) / openDist;
    const maxRatio = maxDev / openDist;
    if (rmsRatio <= 0.036 && maxRatio <= 0.075) {
      const rawDeg = (Math.atan2(end.y - start.y, end.x - start.x) * 180) / Math.PI;
      const snappedDeg = snapAngleDeg(rawDeg);
      const rad = (snappedDeg * Math.PI) / 180;
      const sx = start.x;
      const sy = start.y;
      const ex = snappedDeg !== rawDeg ? sx + Math.cos(rad) * openDist : end.x;
      const ey = snappedDeg !== rawDeg ? sy + Math.sin(rad) * openDist : end.y;
      const conf = Math.max(0.75, Math.min(0.99, 1 - rmsRatio * 7));
      return {
        kind: 'line',
        x: sx,
        y: sy,
        w: ex - sx,
        h: ey - sy,
        angleDeg: Math.round(snappedDeg),
        confidence: Number(conf.toFixed(2)),
        alternatives: [],
        snappedPoints: [{ x: sx, y: sy }, { x: ex, y: ey }],
        svgPath: `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`,
        label: snappedDeg !== rawDeg ? `line (${Math.round(snappedDeg)}°)` : 'line',
      };
    }
  }

  // ------------------------------------------------------------------
  // 2. SINGLE-STROKE ARROW (straight shaft + 1 or 2 sharp barbs at tip)
  // ------------------------------------------------------------------
  if (openDist >= 56 && points.length >= 12) {
    const r48 = resamplePoints(points, 48);
    let maxD = 0;
    for (let i = 1; i < r48.length; i++) {
      const d = Math.hypot(r48[i].x - start.x, r48[i].y - start.y);
      if (d > maxD) maxD = d;
    }
    let tipIdx = 0;
    for (let i = 1; i < r48.length; i++) {
      const d = Math.hypot(r48[i].x - start.x, r48[i].y - start.y);
      if (d >= maxD * 0.95) { tipIdx = i; break; }
    }
    while (
      tipIdx + 1 < r48.length &&
      Math.hypot(r48[tipIdx + 1].x - start.x, r48[tipIdx + 1].y - start.y) >=
        Math.hypot(r48[tipIdx].x - start.x, r48[tipIdx].y - start.y)
    ) {
      tipIdx++;
    }
    if (tipIdx >= 12 && tipIdx <= r48.length - 3 && maxD >= 52) {
      const tip = r48[tipIdx];
      const barbPts = r48.slice(tipIdx);
      const barbLen = pathLengthOf(barbPts);
      const shaftRatio = pathLengthOf(r48.slice(0, tipIdx + 1)) / maxD;
      const barbRatio = barbLen / maxD;
      let maxBarbDistFromTip = 0;
      for (const bp of barbPts) {
        maxBarbDistFromTip = Math.max(maxBarbDistFromTip, Math.hypot(bp.x - tip.x, bp.y - tip.y));
      }
      if (shaftRatio <= 1.12 && barbRatio >= 0.11 && barbRatio <= 0.78 && maxBarbDistFromTip <= maxD * 0.36) {
        let maxShaftDev = 0;
        for (let i = 0; i <= tipIdx; i++) {
          maxShaftDev = Math.max(maxShaftDev, pointToSegmentDist(r48[i].x, r48[i].y, start.x, start.y, tip.x, tip.y));
        }
        const sharpHook = turningAngleDeg(r48[Math.max(0, tipIdx - 3)], tip, r48[Math.min(r48.length - 1, tipIdx + 2)]);
        // Detect double barb (tip -> barb1 -> near tip -> barb2)
        let doubleBarb = false;
        if (barbPts.length >= 8) {
          let sawFar = false;
          for (let b = 2; b < barbPts.length - 2; b++) {
            const dTip = Math.hypot(barbPts[b].x - tip.x, barbPts[b].y - tip.y);
            if (dTip > maxBarbDistFromTip * 0.65) sawFar = true;
            if (sawFar && dTip < maxBarbDistFromTip * 0.38) {
              doubleBarb = true;
              break;
            }
          }
        }
        if (maxShaftDev / maxD <= 0.06 && sharpHook >= 100) {
          const ang = Math.round((Math.atan2(tip.y - start.y, tip.x - start.x) * 180) / Math.PI);
          const conf = Math.max(0.76, Math.min(0.98, 1 - (maxShaftDev / maxD) * 5));
          return {
            kind: 'arrow',
            x: start.x,
            y: start.y,
            w: tip.x - start.x,
            h: tip.y - start.y,
            angleDeg: ang,
            doubleBarb,
            confidence: Number(conf.toFixed(2)),
            alternatives: [{ kind: 'line', confidence: Number((conf * 0.45).toFixed(2)) }],
            snappedPoints: [{ x: start.x, y: start.y }, { x: tip.x, y: tip.y }],
            label: doubleBarb ? 'double arrow' : 'arrow',
          };
        }
      }
    }
  }

  // ------------------------------------------------------------------
  // 3. OPEN-STROKE GEOMETRIC SHAPES (strictly guarding against cursive!)
  // ------------------------------------------------------------------
  const isClosed = openDist <= Math.min(52, Math.max(22, diag * 0.24)) && w >= 28 && h >= 28;
  if (!isClosed) {
    // 3a. CHECKMARK (2 straight segments, short down-right stroke then longer up-right stroke)
    if (diag >= 38 && diag <= 260 && w >= 20 && h >= 18) {
      let lowestIdx = 0;
      for (let i = 1; i < res.length; i++) {
        if (res[i].y > res[lowestIdx].y) lowestIdx = i;
      }
      if (lowestIdx >= res.length * 0.16 && lowestIdx <= res.length * 0.56) {
        const apex = res[lowestIdx];
        const leftPts = res.slice(0, lowestIdx + 1);
        const rightPts = res.slice(lowestIdx);
        const leftLen = Math.hypot(apex.x - start.x, apex.y - start.y);
        const rightLen = Math.hypot(end.x - apex.x, end.y - apex.y);
        const leftRatio = pathLengthOf(leftPts) / Math.max(1, leftLen);
        const rightRatio = pathLengthOf(rightPts) / Math.max(1, rightLen);
        const goesDownRight = apex.x > start.x && apex.y > start.y + h * 0.25;
        const goesUpRight = end.x > apex.x + w * 0.3 && end.y < apex.y - h * 0.55;
        const bend = turningAngleDeg(start, apex, end);
        if (goesDownRight && goesUpRight && rightLen >= leftLen * 1.25 && leftRatio <= 1.15 && rightRatio <= 1.15 && bend >= 65 && bend <= 135) {
          return {
            kind: 'checkmark',
            x: minX,
            y: minY,
            w,
            h,
            confidence: 0.87,
            alternatives: [],
            snappedPoints: [start, apex, end],
            svgPath: `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${apex.x.toFixed(1)} ${apex.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
            label: 'checkmark',
          };
        }
      }
    }

    // 3b. SINE / COSINE WAVE (monotonic X progression, >= 3 zero crossings, consistent amplitude)
    if (w >= 90 && h >= 20 && w > h * 1.4) {
      const dxTotal = end.x - start.x;
      const monoX = res.every((p, i) => i === 0 || (dxTotal > 0 ? p.x >= res[i - 1].x - 3 : p.x <= res[i - 1].x + 3));
      if (monoX && Math.abs(dxTotal) >= w * 0.85) {
        const midY = (minY + maxY) / 2;
        const ys = res.map((p) => p.y - midY);
        const zc = countSignChanges(ys, h * 0.14);
        if (zc >= 3 && zc <= 10) {
          // Verify energy sits near a sinusoidal wave rather than jagged zig-zag or cursive loops
          const absMean = ys.reduce((s, v) => s + Math.abs(v), 0) / ys.length;
          const amp = h / 2;
          const fillRatio = absMean / Math.max(1, amp); // Ideal sine = 2/π ≈ 0.637
          if (fillRatio >= 0.48 && fillRatio <= 0.82 && rawLen / w >= 1.18 && rawLen / w <= 3.6) {
            return {
              kind: 'wave',
              x: minX,
              y: minY,
              w,
              h,
              confidence: 0.84,
              alternatives: [],
              svgPath: strokeToCubicSvgPath(res),
              label: 'sine wave',
            };
          }
        }
      }
    }

    // 3c. PARABOLA (U or ∩ shape with symmetric monotonic X, smooth single extremum)
    if (w >= 64 && h >= 44 && openDist >= w * 0.62) {
      const dxTotal = end.x - start.x;
      const monoX = res.every((p, i) => i === 0 || (dxTotal > 0 ? p.x >= res[i - 1].x - 3 : p.x <= res[i - 1].x + 3));
      const endpointsAlignedY = Math.abs(start.y - end.y) <= h * 0.32;
      if (monoX && endpointsAlignedY && Math.abs(dxTotal) >= w * 0.8) {
        let extIdx = 0;
        const isUp = start.y < (minY + maxY) / 2;
        for (let i = 1; i < res.length; i++) {
          if (isUp ? res[i].y > res[extIdx].y : res[i].y < res[extIdx].y) extIdx = i;
        }
        const centered = extIdx >= res.length * 0.32 && extIdx <= res.length * 0.68;
        if (centered) {
          const vx = res[extIdx].x;
          const vy = res[extIdx].y;
          const a = ((start.y + end.y) / 2 - vy) / Math.max(1, Math.pow(w / 2, 2));
          let errSq = 0;
          for (const p of res) {
            const predY = vy + a * Math.pow(p.x - vx, 2);
            errSq += Math.pow(p.y - predY, 2);
          }
          const rmsRatio = Math.sqrt(errSq / res.length) / Math.max(1, h);
          if (rmsRatio <= 0.14) {
            return {
              kind: 'parabola',
              x: minX,
              y: minY,
              w,
              h,
              confidence: Number(Math.max(0.75, Math.min(0.95, 1 - rmsRatio * 2)).toFixed(2)),
              alternatives: [{ kind: 'arc', confidence: 0.55 }],
              svgPath: strokeToCubicSvgPath(res),
              label: isUp ? 'parabola (U)' : 'parabola (∩)',
            };
          }
        }
      }
    }

    // 3d. SEMICIRCLE / ARC (single smooth circular arc ~110°–260° sweep)
    if (w >= 48 && h >= 28 && openDist >= diag * 0.32) {
      const cx = minX + w / 2;
      const cy = minY + h / 2;
      let signedSweep = 0;
      let absSweep = 0;
      for (let i = 1; i < res.length; i++) {
        const a0 = Math.atan2(res[i - 1].y - cy, res[i - 1].x - cx);
        const a1 = Math.atan2(res[i].y - cy, res[i].x - cx);
        let d = a1 - a0;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        signedSweep += d;
        absSweep += Math.abs(d);
      }
      const sweepDeg = (Math.abs(signedSweep) * 180) / Math.PI;
      const smoothRatio = Math.abs(signedSweep) / Math.max(1e-3, absSweep);
      if (sweepDeg >= 135 && sweepDeg <= 265 && smoothRatio >= 0.88) {
        const r = Math.min(w, h) / 2;
        const meanR = res.reduce((s, p) => s + Math.hypot(p.x - cx, p.y - cy), 0) / res.length;
        const rmsR = Math.sqrt(res.reduce((s, p) => s + Math.pow(Math.hypot(p.x - cx, p.y - cy) - meanR, 2), 0) / res.length) / Math.max(1, r);
        if (rmsR <= 0.14) {
          const isSemi = sweepDeg >= 165 && sweepDeg <= 210 && (Math.abs(start.y - end.y) <= h * 0.25 || Math.abs(start.x - end.x) <= w * 0.25);
          return {
            kind: isSemi ? 'semicircle' : 'arc',
            x: minX,
            y: minY,
            w,
            h,
            confidence: Number(Math.max(0.74, Math.min(0.93, 1 - rmsR * 1.8)).toFixed(2)),
            alternatives: [],
            svgPath: strokeToCubicSvgPath(res),
            label: isSemi ? 'semicircle' : 'arc',
          };
        }
      }
    }

    // 3e. BRACKET ('[' / ']' / '{' / '}') — tall & narrow, ends stacked vertically
    if (h >= 72 && w >= 14 && w <= h * 0.45 && Math.abs(start.x - end.x) <= w * 0.45 && Math.abs(start.y - end.y) >= h * 0.82) {
      const midX = (minX + maxX) / 2;
      const isLeft = start.x > midX && end.x > midX;
      const isRight = start.x < midX && end.x < midX;
      if (isLeft || isRight) {
        const sVerts = rdpSimplify(res, Math.max(6, w * 0.3));
        if (sVerts.length >= 4 && sVerts.length <= 7) {
          return {
            kind: 'bracket',
            x: minX,
            y: minY,
            w,
            h,
            confidence: 0.79,
            alternatives: [],
            snappedPoints: sVerts,
            label: isLeft ? 'left bracket' : 'right bracket',
          };
        }
      }
    }

    return null;
  }

  // ------------------------------------------------------------------
  // 4. CLOSED-SHAPE VERIFICATION (reject multi-loops, cursive, signatures)
  // ------------------------------------------------------------------
  if (rawLen / diag > 4.6 || rawLen / diag < 1.85) return null;

  const cx = minX + w / 2;
  const cy = minY + h / 2;
  const rx = w / 2;
  const ry = h / 2;

  let centX = 0, centY = 0;
  for (const p of res) { centX += p.x; centY += p.y; }
  centX /= res.length;
  centY /= res.length;

  let totalSignedSweep = 0;
  let totalAbsSweep = 0;
  const quadrants = new Set<number>();
  for (let i = 0; i < res.length; i++) {
    const dx = res[i].x - centX;
    const dy = res[i].y - centY;
    quadrants.add((dx >= 0 ? 1 : 0) + (dy >= 0 ? 2 : 0));
    if (i > 0) {
      const a0 = Math.atan2(res[i - 1].y - centY, res[i - 1].x - centX);
      const a1 = Math.atan2(dy, dx);
      let dA = a1 - a0;
      while (dA > Math.PI) dA -= Math.PI * 2;
      while (dA < -Math.PI) dA += Math.PI * 2;
      totalSignedSweep += dA;
      totalAbsSweep += Math.abs(dA);
    }
  }
  const absSignedDeg = (Math.abs(totalSignedSweep) * 180) / Math.PI;
  const absTotalDeg = (totalAbsSweep * 180) / Math.PI;
  if (quadrants.size < 4 || absSignedDeg < 270 || absSignedDeg > 455) return null;
  if (absSignedDeg / Math.max(1, absTotalDeg) < 0.72) return null;

  const closedLoop = [...res.slice(0, -1), res[0]];
  const eps = Math.max(6.5, diag * 0.064);
  const simplified = rdpSimplify(closedLoop, eps);
  const rawVerts = simplified.length > 1 ? simplified.slice(0, -1) : simplified;
  const verts: StrokePoint[] = [];
  for (let i = 0; i < rawVerts.length; i++) {
    const prev = rawVerts[(i - 1 + rawVerts.length) % rawVerts.length];
    const cur = rawVerts[i];
    const next = rawVerts[(i + 1) % rawVerts.length];
    if (turningAngleDeg(prev, cur, next) >= 26 && Math.hypot(cur.x - prev.x, cur.y - prev.y) >= diag * 0.085) {
      verts.push(cur);
    }
  }

  // Ellipse fit error (best of axis-aligned and PCA-rotated)
  const calcEllipseError = (pts: StrokePoint[], ocx: number, ocy: number, ux: number, uy: number) => {
    const vx = -uy, vy = ux;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    const us: number[] = [];
    const vs: number[] = [];
    for (const p of pts) {
      const u = (p.x - ocx) * ux + (p.y - ocy) * uy;
      const v = (p.x - ocx) * vx + (p.y - ocy) * vy;
      us.push(u); vs.push(v);
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const cU = (minU + maxU) / 2, cV = (minV + maxV) / 2;
    const rU = Math.max(1, (maxU - minU) / 2), rV = Math.max(1, (maxV - minV) / 2);
    const rads = us.map((u, i) => Math.hypot((u - cU) / rU, (vs[i] - cV) / rV));
    const mR = rads.reduce((s, v) => s + v, 0) / rads.length;
    const rms = Math.sqrt(rads.reduce((s, v) => s + (v - 1) * (v - 1), 0) / rads.length);
    const cv = Math.sqrt(rads.reduce((s, v) => s + (v - mR) * (v - mR), 0) / rads.length) / Math.max(0.01, mR);
    return { rms, cv };
  };

  let pCxx = 0, pCxy = 0, pCyy = 0;
  for (const p of res) {
    const dx = p.x - centX, dy = p.y - centY;
    pCxx += dx * dx; pCxy += dx * dy; pCyy += dy * dy;
  }
  const pTheta = 0.5 * Math.atan2(2 * pCxy, pCxx - pCyy);
  const aaEll = calcEllipseError(res, cx, cy, 1, 0);
  const pcaEll = calcEllipseError(res, centX, centY, Math.cos(pTheta), Math.sin(pTheta));
  const ellipseRms = Math.min(aaEll.rms, pcaEll.rms);
  const ellipseCv = pcaEll.rms < aaEll.rms ? pcaEll.cv : aaEll.cv;

  let rectSumSq = 0;
  for (const p of res) {
    const d = Math.min(Math.abs(p.x - minX), Math.abs(p.x - maxX), Math.abs(p.y - minY), Math.abs(p.y - maxY));
    rectSumSq += d * d;
  }
  const rectRms = Math.sqrt(rectSumSq / res.length) / Math.max(rx, ry);

  const diamondVerts: StrokePoint[] = [
    { x: cx, y: minY },
    { x: maxX, y: cy },
    { x: cx, y: maxY },
    { x: minX, y: cy },
  ];
  const diamondRms = polygonEdgeFitError(res, diamondVerts) / Math.max(rx, ry);

  // Star check (alternating radial peaks/valleys around centroid, >= 5 tips)
  const rads = res.map((p) => Math.hypot(p.x - centX, p.y - centY));
  const rMean = rads.reduce((s, v) => s + v, 0) / rads.length;
  const rChanges = countSignChanges(rads.map((r) => r - rMean), rMean * 0.14);
  if (rChanges >= 8 && rChanges <= 14 && ellipseCv >= 0.2) {
    return {
      kind: 'star',
      x: minX,
      y: minY,
      w,
      h,
      confidence: 0.85,
      alternatives: [],
      vertices: verts,
      label: rChanges >= 11 ? '6-pt star' : '5-pt star',
    };
  }

  // Triangle (3 corners)
  if (verts.length === 3) {
    const triRms = polygonEdgeFitError(res, verts) / Math.max(rx, ry);
    const angles = [0, 1, 2].map((i) => turningAngleDeg(verts[(i + 2) % 3], verts[i], verts[(i + 1) % 3]));
    if (angles.every((a) => a >= 42 && a <= 165) && (triRms <= 0.09 || (triRms <= 0.14 && triRms < ellipseRms * 0.95))) {
      return {
        kind: 'triangle',
        x: minX,
        y: minY,
        w,
        h,
        confidence: Number(Math.max(0.78, Math.min(0.98, 1 - triRms * 2.2)).toFixed(2)),
        alternatives: [],
        vertices: verts,
        label: 'triangle',
      };
    }
  }

  // Rectangle / Rounded Rectangle / Diamond (4 corners)
  if (verts.length === 4) {
    const angles = [0, 1, 2, 3].map((i) => turningAngleDeg(verts[(i + 3) % 4], verts[i], verts[(i + 1) % 4]));
    const avgTurnErr = angles.reduce((s, a) => s + Math.abs(a - 90), 0) / 4;
    if (avgTurnErr <= 28) {
      if (diamondRms <= 0.12 && diamondRms < rectRms * 0.72 && diamondRms < ellipseRms * 0.85) {
        return {
          kind: 'diamond',
          x: minX,
          y: minY,
          w,
          h,
          confidence: Number(Math.max(0.78, Math.min(0.97, 1 - diamondRms * 2.2)).toFixed(2)),
          alternatives: [{ kind: 'rect', confidence: 0.4 }],
          vertices: diamondVerts,
          label: 'diamond',
        };
      }
      if (rectRms <= 0.13 && rectRms < ellipseRms * 0.88) {
        // Distinguish rounded rectangle (corners pulled slightly inward from bbox corners)
        let minCornerDist = Infinity;
        for (const corner of [
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ]) {
          let best = Infinity;
          for (const p of res) best = Math.min(best, Math.hypot(p.x - corner.x, p.y - corner.y));
          minCornerDist = Math.min(minCornerDist, best);
        }
        const isRounded = minCornerDist >= diag * 0.045 && rectRms >= 0.045;
        return {
          kind: isRounded ? 'rounded_rect' : 'rect',
          x: minX,
          y: minY,
          w,
          h,
          confidence: Number(Math.max(0.78, Math.min(0.98, 1 - rectRms * 2.2)).toFixed(2)),
          alternatives: isRounded ? [{ kind: 'rect', confidence: 0.72 }] : [],
          vertices: verts,
          label: isRounded ? 'rounded rect' : 'rectangle',
        };
      }
    }
  }

  // Pentagon (5 corners) & Hexagon (6 corners)
  if ((verts.length === 5 || verts.length === 6) && ellipseRms > 0.055) {
    const polyRms = polygonEdgeFitError(res, verts) / Math.max(rx, ry);
    if (polyRms <= 0.095 && polyRms < ellipseRms * 0.88 && polyRms < rectRms * 0.85) {
      return {
        kind: verts.length === 5 ? 'pentagon' : 'hexagon',
        x: minX,
        y: minY,
        w,
        h,
        confidence: Number(Math.max(0.76, Math.min(0.95, 1 - polyRms * 2.5)).toFixed(2)),
        alternatives: [{ kind: 'ellipse', confidence: 0.42 }],
        vertices: verts,
        label: verts.length === 5 ? 'pentagon' : 'hexagon',
      };
    }
  }

  // Fallback rectangle & diamond when seam splits a corner
  if (rectRms <= 0.105 && rectRms < ellipseRms * 0.72 && verts.length >= 4 && verts.length <= 6) {
    return {
      kind: 'rect',
      x: minX,
      y: minY,
      w,
      h,
      confidence: Number(Math.max(0.76, Math.min(0.95, 1 - rectRms * 2.4)).toFixed(2)),
      alternatives: [],
      label: 'rectangle',
    };
  }
  if (diamondRms <= 0.095 && diamondRms < ellipseRms * 0.68 && diamondRms < rectRms * 0.72) {
    return {
      kind: 'diamond',
      x: minX,
      y: minY,
      w,
      h,
      confidence: Number(Math.max(0.76, Math.min(0.95, 1 - diamondRms * 2.4)).toFixed(2)),
      alternatives: [],
      label: 'diamond',
    };
  }

  // Ellipse / Circle
  if (ellipseRms <= 0.135 && ellipseCv <= 0.125) {
    if (rectRms < ellipseRms * 0.92 || diamondRms < ellipseRms * 0.88) return null;
    const isCircle = Math.abs(w - h) / Math.max(w, h) <= 0.18;
    return {
      kind: 'ellipse',
      x: minX,
      y: minY,
      w,
      h,
      confidence: Number(Math.max(0.78, Math.min(0.98, 1 - ellipseRms * 2.2)).toFixed(2)),
      alternatives: [],
      label: isCircle ? 'circle' : 'ellipse',
    };
  }

  return null;
}

/**
 * Backward-compatible QuickShape wrapper returning core vector shape primitives.
 * Existing callers (InfiniteCanvas, FacultyWhiteboardModal) receive optional confidence & alternatives metadata.
 */
export function detectQuickShape(points: StrokePoint[]): QuickShapeResult | null {
  const analysis = analyzeSmartInkStroke(points);
  if (!analysis) return null;
  if (analysis.kind === 'line' || analysis.kind === 'arrow') {
    return {
      kind: analysis.kind,
      x: analysis.x,
      y: analysis.y,
      w: analysis.w,
      h: analysis.h,
      confidence: analysis.confidence,
      alternatives: analysis.alternatives.map((a) => a.kind),
      angleDeg: analysis.angleDeg,
      snappedPoints: analysis.snappedPoints,
      svgPath: analysis.svgPath,
    };
  }
  if (analysis.kind === 'rect' || analysis.kind === 'rounded_rect') {
    return {
      kind: 'rect',
      x: analysis.x,
      y: analysis.y,
      w: analysis.w,
      h: analysis.h,
      confidence: analysis.confidence,
      alternatives: analysis.alternatives.map((a) => a.kind),
      vertices: analysis.vertices,
      svgPath: analysis.svgPath,
    };
  }
  if (analysis.kind === 'ellipse' || analysis.kind === 'diamond' || analysis.kind === 'triangle') {
    return {
      kind: analysis.kind,
      x: analysis.x,
      y: analysis.y,
      w: analysis.w,
      h: analysis.h,
      confidence: analysis.confidence,
      alternatives: analysis.alternatives.map((a) => a.kind),
      vertices: analysis.vertices,
      svgPath: analysis.svgPath,
    };
  }
  // Polygon shapes (pentagon, hexagon, star) stay mapped cleanly via analyzeSmartInkStroke for richer UI
  return null;
}

/**
 * Multi-stroke Composite Diagram detector:
 * Identifies X-Y coordinate axes, 2/3-circle Venn diagrams, and connected node+arrow flowchains.
 */
export function detectCompositeDiagram(items: CanvasItem[]): CompositeDiagramMatch[] {
  const matches: CompositeDiagramMatch[] = [];

  // 1. Overlapping ellipses -> 2-set or 3-set Venn diagram
  const ellipses = items.filter((it) => it.kind === 'ellipse');
  const vennGroups: CanvasItem[][] = [];
  const usedEll = new Set<string>();
  for (let i = 0; i < ellipses.length; i++) {
    if (usedEll.has(ellipses[i].id)) continue;
    const group = [ellipses[i]];
    usedEll.add(ellipses[i].id);
    for (let j = i + 1; j < ellipses.length; j++) {
      if (usedEll.has(ellipses[j].id)) continue;
      if (boundsIntersect(getItemBounds(ellipses[i]), getItemBounds(ellipses[j]))) {
        group.push(ellipses[j]);
        usedEll.add(ellipses[j].id);
      }
    }
    if (group.length >= 2) vennGroups.push(group);
  }
  for (const g of vennGroups) {
    const b = combineBounds(g.map(getItemBounds));
    if (!b) continue;
    const is3 = g.length >= 3;
    matches.push({
      kind: is3 ? 'venn_3' : 'venn_2',
      bounds: b,
      itemIds: g.map((it) => it.id),
      confidence: is3 ? 0.88 : 0.86,
      summary: `${g.length}-circle Venn diagram`,
    });
  }

  // 2. Perpendicular line/arrow pair -> X-Y coordinate axes
  const lineLike = items.filter((it) => it.kind === 'arrow');
  for (let i = 0; i < lineLike.length; i++) {
    const a = lineLike[i];
    if (a.kind !== 'arrow') continue;
    const aHoriz = Math.abs(a.h) <= Math.max(12, Math.abs(a.w) * 0.14) && Math.abs(a.w) >= 70;
    const aVert = Math.abs(a.w) <= Math.max(12, Math.abs(a.h) * 0.14) && Math.abs(a.h) >= 70;
    if (!aHoriz && !aVert) continue;
    for (let j = i + 1; j < lineLike.length; j++) {
      const b = lineLike[j];
      if (b.kind !== 'arrow') continue;
      const bHoriz = Math.abs(b.h) <= Math.max(12, Math.abs(b.w) * 0.14) && Math.abs(b.w) >= 70;
      const bVert = Math.abs(b.w) <= Math.max(12, Math.abs(b.h) * 0.14) && Math.abs(b.h) >= 70;
      if ((aHoriz && bVert) || (aVert && bHoriz)) {
        const ba = getItemBounds(a);
        const bb = getItemBounds(b);
        if (boundsIntersect(ba, bb)) {
          const cb = combineBounds([ba, bb]);
          if (cb) {
            matches.push({
              kind: 'axes_xy',
              bounds: cb,
              itemIds: [a.id, b.id],
              confidence: 0.9,
              summary: 'X-Y coordinate axes',
            });
          }
        }
      }
    }
  }

  // 3. Flowchart chain (2+ box/diamond nodes connected by arrows)
  const nodes = items.filter((it) => it.kind === 'rect' || it.kind === 'diamond');
  if (nodes.length >= 2 && lineLike.length >= 1) {
    const connectedIds = new Set<string>();
    for (const arr of lineLike) {
      if (arr.kind !== 'arrow') continue;
      const arrB = getItemBounds(arr);
      const padB = { x: arrB.x - 24, y: arrB.y - 24, w: arrB.w + 48, h: arrB.h + 48 };
      const touched = nodes.filter((n) => boundsIntersect(getItemBounds(n), padB));
      if (touched.length >= 2) {
        connectedIds.add(arr.id);
        touched.forEach((n) => connectedIds.add(n.id));
      }
    }
    if (connectedIds.size >= 3) {
      const chainItems = items.filter((it) => connectedIds.has(it.id));
      const cb = combineBounds(chainItems.map(getItemBounds));
      if (cb) {
        matches.push({
          kind: 'flowchart_chain',
          bounds: cb,
          itemIds: Array.from(connectedIds),
          confidence: 0.84,
          summary: `Flow diagram (${nodes.filter((n) => connectedIds.has(n.id)).length} nodes)`,
        });
      }
    }
  }

  return matches;
}

/**
 * Clusters raw handwriting strokes into baseline lines and words for cleaner OCR & indexing.
 */
export interface InkVertex {
  x: number;
  y: number;
  cornerAngleDeg: number;
  snapped: boolean;
}

export interface InkSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  angleDeg: number;
  snappedAngleDeg: number;
}

export interface InkGeometryRelation {
  kind: 'parallel' | 'perpendicular' | 'collinear_merge' | 'endpoint_snap';
  segAId: string;
  segBId: string;
  angleDiffDeg: number;
  intersection?: { x: number; y: number };
  rightAngleMarker?: Array<{ x: number; y: number }>;
  confidence: number;
}

export interface InkGeometryReport {
  vertices: InkVertex[];
  segments: InkSegment[];
  relations: InkGeometryRelation[];
  mergedEdgeCount: number;
}

function normalizeAcuteAngleDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % 180;
  if (d > 90) d = 180 - d;
  return d;
}

function lineIntersection(
  a: InkSegment,
  b: InkSegment
): { x: number; y: number; tA: number; tB: number } | null {
  const dx1 = a.x2 - a.x1;
  const dy1 = a.y2 - a.y1;
  const dx2 = b.x2 - b.x1;
  const dy2 = b.y2 - b.y1;
  const denom = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denom) < 1e-6) return null;
  const tA = ((b.x1 - a.x1) * dy2 - (b.y1 - a.y1) * dx2) / denom;
  const tB = ((b.x1 - a.x1) * dy1 - (b.y1 - a.y1) * dx1) / denom;
  return {
    x: a.x1 + tA * dx1,
    y: a.y1 + tA * dy1,
    tA,
    tB,
  };
}

/**
 * Extracts explicit geometric primitives from a raw stroke:
 * - Corner / cusp vertices via RDP simplification + turning-angle measurement
 * - Collinear edge merging & straight-line angle snapping (0/15/30/45/60/90°)
 * - Parallel, perpendicular (with right-angle square markers), and endpoint snap relations
 */
export function extractGeometryPrimitives(
  points: StrokePoint[],
  options: { epsilon?: number; collinearTolDeg?: number; idPrefix?: string; snapEndpoints?: boolean } = {}
): InkGeometryReport {
  if (points.length < 2) {
    return { vertices: [], segments: [], relations: [], mergedEdgeCount: 0 };
  }
  const eps = options.epsilon ?? 6;
  const collinearTol = options.collinearTolDeg ?? 8;
  const idPrefix = options.idPrefix ?? 'seg';

  const simplified = rdpSimplify(points, eps);
  if (simplified.length < 2) {
    return { vertices: [], segments: [], relations: [], mergedEdgeCount: 0 };
  }

  // Merge collinear adjacent edges
  const merged: StrokePoint[] = [simplified[0]];
  let mergedEdgeCount = 0;
  for (let i = 1; i < simplified.length - 1; i++) {
    const prev = merged[merged.length - 1];
    const cur = simplified[i];
    const next = simplified[i + 1];
    const ang1 = (Math.atan2(cur.y - prev.y, cur.x - prev.x) * 180) / Math.PI;
    const ang2 = (Math.atan2(next.y - cur.y, next.x - cur.x) * 180) / Math.PI;
    let diff = Math.abs(ang1 - ang2);
    if (diff > 180) diff = 360 - diff;
    if (diff <= collinearTol) {
      mergedEdgeCount += 1;
      continue;
    }
    merged.push(cur);
  }
  merged.push(simplified[simplified.length - 1]);

  // Snap endpoints if close (closed contour vertex snap)
  let closedSnap = false;
  if (options.snapEndpoints !== false && merged.length >= 3) {
    const first = merged[0];
    const last = merged[merged.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) <= 22) {
      merged[merged.length - 1] = { ...first };
      closedSnap = true;
    }
  }

  const vertices: InkVertex[] = merged.map((pt, i) => {
    const cornerAngleDeg =
      i > 0 && i < merged.length - 1
        ? Number(turningAngleDeg(merged[i - 1], pt, merged[i + 1]).toFixed(1))
        : 180;
    return {
      x: pt.x,
      y: pt.y,
      cornerAngleDeg,
      snapped: closedSnap && (i === 0 || i === merged.length - 1),
    };
  });

  const segments: InkSegment[] = [];
  for (let i = 0; i < merged.length - 1; i++) {
    const a = merged[i];
    const b = merged[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 4) continue;
    const rawDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    const snappedDeg = snapAngleDeg(rawDeg);
    segments.push({
      id: `${idPrefix}_${i}`,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      length: Number(len.toFixed(2)),
      angleDeg: Number(rawDeg.toFixed(2)),
      snappedAngleDeg: Math.round(snappedDeg),
    });
  }

  const relations = detectSegmentRelations(segments);
  return { vertices, segments, relations, mergedEdgeCount };
}

/**
 * Detects parallel, perpendicular (emitting right-angle square marker coordinates),
 * and near-touching endpoint-snap relations across any set of segments.
 */
export function detectSegmentRelations(
  segments: InkSegment[],
  angleTolDeg = 6,
  snapDistPx = 18
): InkGeometryRelation[] {
  const relations: InkGeometryRelation[] = [];
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const a = segments[i];
      const b = segments[j];
      const acute = normalizeAcuteAngleDiff(a.angleDeg, b.angleDeg);

      // Parallel detection
      if (acute <= angleTolDeg) {
        relations.push({
          kind: 'parallel',
          segAId: a.id,
          segBId: b.id,
          angleDiffDeg: Number(acute.toFixed(2)),
          confidence: Number(Math.max(0.7, 1 - acute / (angleTolDeg * 2.5)).toFixed(2)),
        });
      }

      // Perpendicular (near 90°) detection with exact right-angle square marker
      const perpErr = Math.abs(90 - acute);
      if (perpErr <= angleTolDeg) {
        const hit = lineIntersection(a, b);
        if (hit && hit.tA >= -0.2 && hit.tA <= 1.2 && hit.tB >= -0.2 && hit.tB <= 1.2) {
          const size = Math.max(8, Math.min(18, Math.min(a.length, b.length) * 0.2));
          const uAx = (a.x2 - a.x1) / Math.max(1e-6, a.length) * (hit.tA > 0.5 ? -1 : 1);
          const uAy = (a.y2 - a.y1) / Math.max(1e-6, a.length) * (hit.tA > 0.5 ? -1 : 1);
          const uBx = (b.x2 - b.x1) / Math.max(1e-6, b.length) * (hit.tB > 0.5 ? -1 : 1);
          const uBy = (b.y2 - b.y1) / Math.max(1e-6, b.length) * (hit.tB > 0.5 ? -1 : 1);
          const m1 = { x: Number((hit.x + uAx * size).toFixed(1)), y: Number((hit.y + uAy * size).toFixed(1)) };
          const m2 = { x: Number((hit.x + uAx * size + uBx * size).toFixed(1)), y: Number((hit.y + uAy * size + uBy * size).toFixed(1)) };
          const m3 = { x: Number((hit.x + uBx * size).toFixed(1)), y: Number((hit.y + uBy * size).toFixed(1)) };
          relations.push({
            kind: 'perpendicular',
            segAId: a.id,
            segBId: b.id,
            angleDiffDeg: Number(perpErr.toFixed(2)),
            intersection: { x: Number(hit.x.toFixed(1)), y: Number(hit.y.toFixed(1)) },
            rightAngleMarker: [m1, m2, m3],
            confidence: Number(Math.max(0.75, 1 - perpErr / (angleTolDeg * 2.5)).toFixed(2)),
          });
        }
      }

      // Endpoint snap hint
      const endsA = [{ x: a.x1, y: a.y1 }, { x: a.x2, y: a.y2 }];
      const endsB = [{ x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 }];
      let minEnd = Infinity;
      let snapPt: { x: number; y: number } | undefined;
      for (const ea of endsA) {
        for (const eb of endsB) {
          const d = Math.hypot(ea.x - eb.x, ea.y - eb.y);
          if (d < minEnd) {
            minEnd = d;
            snapPt = { x: Number(((ea.x + eb.x) / 2).toFixed(1)), y: Number(((ea.y + eb.y) / 2).toFixed(1)) };
          }
        }
      }
      if (minEnd > 0.5 && minEnd <= snapDistPx && snapPt) {
        relations.push({
          kind: 'endpoint_snap',
          segAId: a.id,
          segBId: b.id,
          angleDiffDeg: Number(acute.toFixed(2)),
          intersection: snapPt,
          confidence: Number(Math.max(0.68, 1 - minEnd / (snapDistPx * 1.6)).toFixed(2)),
        });
      }
    }
  }
  return relations;
}

export interface CubicBezierSegment {
  p0: { x: number; y: number };
  c1: { x: number; y: number };
  c2: { x: number; y: number };
  p3: { x: number; y: number };
}

export interface InkCurveAnalysis {
  rawPointCount: number;
  bezierSegments: CubicBezierSegment[];
  fitRmsErrorPx: number;
  curveKind: 'straight_edge' | 'arc_or_circle' | 'ellipse' | 'wave' | 'parabola' | 'freeform_curve';
  endpointTangentGapDeg: number;
  smoothContinuity: boolean;
  svgPath: string;
}

/**
 * Fits smooth Catmull-Rom-derived cubic Bézier segments to raw stroke points
 * while keeping raw pointer coordinates untouched for non-destructive Undo.
 */
export function fitCubicBezierSegments(points: Array<{ x: number; y: number }>, tension = 0.5): CubicBezierSegment[] {
  if (points.length < 2) return [];
  if (points.length === 2) {
    const [p0, p3] = points;
    return [
      {
        p0,
        c1: { x: p0.x + (p3.x - p0.x) / 3, y: p0.y + (p3.y - p0.y) / 3 },
        c2: { x: p0.x + ((p3.x - p0.x) * 2) / 3, y: p0.y + ((p3.y - p0.y) * 2) / 3 },
        p3,
      },
    ];
  }
  const segs: CubicBezierSegment[] = [];
  const scale = tension / 3;
  for (let i = 0; i < points.length - 1; i++) {
    const pm = points[Math.max(0, i - 1)];
    const p0 = points[i];
    const p3 = points[i + 1];
    const pp = points[Math.min(points.length - 1, i + 2)];
    segs.push({
      p0,
      c1: { x: Number((p0.x + (p3.x - pm.x) * scale).toFixed(2)), y: Number((p0.y + (p3.y - pm.y) * scale).toFixed(2)) },
      c2: { x: Number((p3.x - (pp.x - p0.x) * scale).toFixed(2)), y: Number((p3.y - (pp.y - p0.y) * scale).toFixed(2)) },
      p3,
    });
  }
  return segs;
}

/**
 * Measures angle discontinuity (degrees) where two curve segments meet (G1 continuity).
 * Values <= 15° indicate visually smooth tangent continuity.
 */
export function computeEndpointTangentContinuity(prev: CubicBezierSegment, next: CubicBezierSegment): number {
  const vx1 = prev.p3.x - prev.c2.x;
  const vy1 = prev.p3.y - prev.c2.y;
  const vx2 = next.c1.x - next.p0.x;
  const vy2 = next.c1.y - next.p0.y;
  const m1 = Math.hypot(vx1, vy1);
  const m2 = Math.hypot(vx2, vy2);
  if (m1 < 1e-4 || m2 < 1e-4) return 0;
  const cos = Math.max(-1, Math.min(1, (vx1 * vx2 + vy1 * vy2) / (m1 * m2)));
  return Number(((Math.acos(cos) * 180) / Math.PI).toFixed(2));
}

export function analyzeInkCurvesAndEdges(points: Array<{ x: number; y: number }>): InkCurveAnalysis {
  if (points.length < 2) {
    return {
      rawPointCount: points.length,
      bezierSegments: [],
      fitRmsErrorPx: 0,
      curveKind: 'straight_edge',
      endpointTangentGapDeg: 0,
      smoothContinuity: true,
      svgPath: '',
    };
  }
  // Subsample evenly for bounded cubic fitting while preserving endpoints
  const stride = Math.max(1, Math.floor(points.length / 24));
  const controlPts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < points.length; i += stride) controlPts.push(points[i]);
  if (controlPts[controlPts.length - 1] !== points[points.length - 1]) controlPts.push(points[points.length - 1]);

  const bezierSegments = fitCubicBezierSegments(controlPts, 0.5);
  let maxGap = 0;
  for (let i = 0; i < bezierSegments.length - 1; i++) {
    maxGap = Math.max(maxGap, computeEndpointTangentContinuity(bezierSegments[i], bezierSegments[i + 1]));
  }

  // Compute approximate RMS distance from sampled points to chord line for straight vs curve classification
  const a = points[0];
  const b = points[points.length - 1];
  const abLen = Math.hypot(b.x - a.x, b.y - a.y);
  let sqErr = 0;
  for (const p of points) {
    const d = abLen > 1e-4 ? Math.abs((b.y - a.y) * p.x - (b.x - a.x) * p.y + b.x * a.y - b.y * a.x) / abLen : Math.hypot(p.x - a.x, p.y - a.y);
    sqErr += d * d;
  }
  const fitRmsErrorPx = Number(Math.sqrt(sqErr / points.length).toFixed(2));

  // Bounding box & closed-loop test
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const closed = Math.hypot(b.x - a.x, b.y - a.y) <= Math.max(22, Math.min(w, h) * 0.25);

  // Detect wave/parabola sign flips in centered Y
  const midY = (minY + maxY) / 2;
  let crossings = 0;
  for (let i = 1; i < controlPts.length; i++) {
    if ((controlPts[i - 1].y - midY) * (controlPts[i].y - midY) < 0) crossings += 1;
  }

  let curveKind: InkCurveAnalysis['curveKind'] = 'freeform_curve';
  if (closed) {
    const ratio = w / h;
    curveKind = ratio >= 0.78 && ratio <= 1.28 ? 'arc_or_circle' : 'ellipse';
  } else if (fitRmsErrorPx <= Math.max(3, abLen * 0.04)) {
    curveKind = 'straight_edge';
  } else if (crossings >= 2) {
    curveKind = 'wave';
  } else if (crossings === 1 && w > h * 0.7) {
    curveKind = 'parabola';
  }

  const svgPath = bezierSegments.length
    ? `M ${bezierSegments[0].p0.x.toFixed(1)} ${bezierSegments[0].p0.y.toFixed(1)} ` +
      bezierSegments
        .map((s) => `C ${s.c1.x.toFixed(1)} ${s.c1.y.toFixed(1)}, ${s.c2.x.toFixed(1)} ${s.c2.y.toFixed(1)}, ${s.p3.x.toFixed(1)} ${s.p3.y.toFixed(1)}`)
        .join(' ')
    : '';

  return {
    rawPointCount: points.length,
    bezierSegments,
    fitRmsErrorPx,
    curveKind,
    endpointTangentGapDeg: maxGap,
    smoothContinuity: maxGap <= 15,
    svgPath,
  };
}

export function segmentStrokeGroups(strokes: CanvasStrokeItem[]): StrokeLineCluster[] {
  if (strokes.length === 0) return [];
  const entries = strokes
    .map((s) => ({ s, b: getItemBounds(s), cy: 0 }))
    .map((e) => ({ ...e, cy: e.b.y + e.b.h / 2 }))
    .sort((a, b) => a.cy - b.cy);

  const avgH = Math.max(
    18,
    entries.reduce((sum, e) => sum + e.b.h, 0) / entries.length
  );
  const lineThresh = avgH * 0.72;

  const lines: Array<typeof entries> = [];
  for (const entry of entries) {
    const lastLine = lines[lines.length - 1];
    if (!lastLine) {
      lines.push([entry]);
      continue;
    }
    const lastBase = lastLine.reduce((s, e) => s + e.cy, 0) / lastLine.length;
    if (Math.abs(entry.cy - lastBase) <= lineThresh) {
      lastLine.push(entry);
    } else {
      lines.push([entry]);
    }
  }

  return lines.map((lineEntries, lineIndex) => {
    const sortedX = [...lineEntries].sort((a, b) => a.b.x - b.b.x);
    const wordGap = Math.max(18, avgH * 0.85);
    const wordBuckets: Array<typeof sortedX> = [];
    for (const e of sortedX) {
      const bucket = wordBuckets[wordBuckets.length - 1];
      if (!bucket) {
        wordBuckets.push([e]);
        continue;
      }
      const prevMaxX = Math.max(...bucket.map((x) => x.b.x + x.b.w));
      if (e.b.x - prevMaxX <= wordGap) {
        bucket.push(e);
      } else {
        wordBuckets.push([e]);
      }
    }
    const lineBounds = combineBounds(sortedX.map((e) => e.b)) || { x: 0, y: 0, w: 0, h: 0 };
    const baselineY = sortedX.reduce((s, e) => s + e.b.y + e.b.h, 0) / sortedX.length;
    return {
      lineIndex,
      baselineY: Math.round(baselineY),
      bounds: lineBounds,
      strokeIds: sortedX.map((e) => e.s.id),
      words: wordBuckets.map((wb) => ({
        bounds: combineBounds(wb.map((e) => e.b)) || { x: 0, y: 0, w: 0, h: 0 },
        strokeIds: wb.map((e) => e.s.id),
      })),
    };
  });
}

export async function renderCanvasSnapshotDataUrl(
  items: CanvasItem[],
  region: Bounds,
  darkMode: boolean,
  padding = 24
): Promise<string> {
  const w = Math.min(1400, Math.max(200, Math.ceil(region.w + padding * 2)));
  const h = Math.min(1200, Math.max(160, Math.ceil(region.h + padding * 2)));
  const scale = Math.min(1.5, 1100 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = darkMode ? '#161B22' : '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.scale(scale, scale);
  ctx.translate(-region.x + padding, -region.y + padding);

  const sorted = [...items].sort((a, b) => a.zIndex - b.zIndex);
  for (const item of sorted) {
    const b = getItemBounds(item);
    if (!boundsIntersect(b, { x: region.x - padding, y: region.y - padding, w: region.w + padding * 2, h: region.h + padding * 2 })) {
      continue;
    }
    if (item.kind === 'stroke') {
      drawStrokeToCtx(ctx, item);
    } else if (item.kind === 'rect' || item.kind === 'ellipse' || item.kind === 'diamond' || item.kind === 'arrow') {
      ctx.save();
      ctx.strokeStyle = item.strokeColor;
      ctx.fillStyle = item.fillColor || 'transparent';
      ctx.lineWidth = item.strokeWidth || 2;
      if (item.kind === 'rect') {
        ctx.fillRect(item.x, item.y, item.w, item.h);
        ctx.strokeRect(item.x, item.y, item.w, item.h);
      } else if (item.kind === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(item.x + item.w / 2, item.y + item.h / 2, Math.abs(item.w) / 2, Math.abs(item.h) / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (item.kind === 'diamond') {
        const cx = item.x + item.w / 2;
        const cy = item.y + item.h / 2;
        ctx.beginPath();
        ctx.moveTo(cx, item.y);
        ctx.lineTo(item.x + item.w, cy);
        ctx.lineTo(cx, item.y + item.h);
        ctx.lineTo(item.x, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (item.kind === 'arrow') {
        ctx.beginPath();
        ctx.moveTo(item.x, item.y);
        ctx.lineTo(item.x + item.w, item.y + item.h);
        ctx.stroke();
      }
      if (item.label) {
        ctx.fillStyle = darkMode ? '#F3F4F6' : '#111827';
        ctx.font = '14px DM Sans, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lines = item.label.split('\n');
        lines.forEach((line, idx) => {
          ctx.fillText(line, item.x + item.w / 2, item.y + item.h / 2 + (idx - (lines.length - 1) / 2) * 18);
        });
      }
      ctx.restore();
    } else if (item.kind === 'text' || item.kind === 'sticky') {
      ctx.save();
      if (item.kind === 'sticky' || (item.bgColor && item.bgColor !== 'transparent')) {
        ctx.fillStyle = item.bgColor;
        ctx.fillRect(item.x, item.y, item.w, item.h);
      }
      ctx.fillStyle = item.color;
      const fontMap: Record<string, string> = {
        caveat: 'Caveat, cursive',
        kalam: 'Kalam, cursive',
        architects: '"Architects Daughter", cursive',
        patrick: '"Patrick Hand", cursive',
        indie: '"Indie Flower", cursive',
        shadows: '"Shadows Into Light", cursive',
      };
      const family = item.isHandwritten ? fontMap[item.handwritingFont || 'kalam'] || 'Kalam, cursive' : 'DM Sans, sans-serif';
      ctx.font = `${item.fontSize}px ${family}`;
      const words = item.text.split(' ');
      let line = '';
      let yy = item.y + item.fontSize + 10;
      const maxW = Math.max(40, item.w - 20);
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, item.x + 10, yy);
          line = word;
          yy += item.fontSize * 1.35;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, item.x + 10, yy);
      ctx.restore();
    } else if (item.kind === 'image' && item.dataUrl) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, item.x, item.y, item.w, item.h);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = item.dataUrl;
      });
    } else if (item.kind === 'tape' && !item.revealed) {
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.roundRect(item.x, item.y, item.w, item.h, 4);
      ctx.fill();
      ctx.restore();
    }
  }

  return canvas.toDataURL('image/png');
}

export function drawStrokeToCtx(ctx: CanvasRenderingContext2D, item: CanvasStrokeItem) {
  if (item.points.length === 0) return;
  ctx.save();
  ctx.strokeStyle = item.color;
  ctx.lineWidth = item.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = item.opacity;
  ctx.beginPath();
  ctx.moveTo(item.points[0].x, item.points[0].y);
  for (let i = 1; i < item.points.length - 1; i++) {
    const mx = (item.points[i].x + item.points[i + 1].x) / 2;
    const my = (item.points[i].y + item.points[i + 1].y) / 2;
    ctx.quadraticCurveTo(item.points[i].x, item.points[i].y, mx, my);
  }
  const last = item.points[item.points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

export function exportPageToSvg(page: Page, darkMode: boolean): string {
  const items = page.canvas.items;
  const bounds = combineBounds(items.map(getItemBounds)) || { x: 0, y: 0, w: 800, h: 600 };
  const pad = 40;
  const vx = bounds.x - pad;
  const vy = bounds.y - pad;
  const vw = Math.max(400, bounds.w + pad * 2);
  const vh = Math.max(300, bounds.h + pad * 2);
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const body = [...items]
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((item) => {
      if (item.kind === 'stroke') {
        return `<path d="${strokeToSvgPath(item.points)}" fill="none" stroke="${esc(item.color)}" stroke-width="${item.size}" stroke-opacity="${item.opacity}" stroke-linecap="round" stroke-linejoin="round" />`;
      }
      if (item.kind === 'rect') {
        return `<rect x="${item.x}" y="${item.y}" width="${item.w}" height="${item.h}" rx="8" fill="${esc(item.fillColor || 'none')}" stroke="${esc(item.strokeColor)}" stroke-width="${item.strokeWidth}" />${
          item.label ? `<text x="${item.x + item.w / 2}" y="${item.y + item.h / 2}" text-anchor="middle" dominant-baseline="middle" fill="${darkMode ? '#F3F4F6' : '#111827'}" font-family="DM Sans, sans-serif" font-size="14">${esc(item.label)}</text>` : ''
        }`;
      }
      if (item.kind === 'ellipse') {
        return `<ellipse cx="${item.x + item.w / 2}" cy="${item.y + item.h / 2}" rx="${Math.abs(item.w) / 2}" ry="${Math.abs(item.h) / 2}" fill="${esc(item.fillColor || 'none')}" stroke="${esc(item.strokeColor)}" stroke-width="${item.strokeWidth}" />`;
      }
      if (item.kind === 'diamond') {
        const pts = `${item.x + item.w / 2},${item.y} ${item.x + item.w},${item.y + item.h / 2} ${item.x + item.w / 2},${item.y + item.h} ${item.x},${item.y + item.h / 2}`;
        return `<polygon points="${pts}" fill="${esc(item.fillColor || 'none')}" stroke="${esc(item.strokeColor)}" stroke-width="${item.strokeWidth}" />`;
      }
      if (item.kind === 'arrow') {
        return `<line x1="${item.x}" y1="${item.y}" x2="${item.x + item.w}" y2="${item.y + item.h}" stroke="${esc(item.strokeColor)}" stroke-width="${item.strokeWidth}" marker-end="url(#arrow)" />`;
      }
      if (item.kind === 'text' || item.kind === 'sticky') {
        return `${
          item.bgColor && item.bgColor !== 'transparent'
            ? `<rect x="${item.x}" y="${item.y}" width="${item.w}" height="${item.h}" rx="8" fill="${esc(item.bgColor)}" />`
            : ''
        }<text x="${item.x + 12}" y="${item.y + item.fontSize + 12}" fill="${esc(item.color)}" font-family="DM Sans, sans-serif" font-size="${item.fontSize}">${esc(item.text)}</text>`;
      }
      if (item.kind === 'image' && item.dataUrl) {
        return `<image href="${item.dataUrl}" x="${item.x}" y="${item.y}" width="${item.w}" height="${item.h}" />`;
      }
      if (item.kind === 'tape' && !item.revealed) {
        return `<rect x="${item.x}" y="${item.y}" width="${item.w}" height="${item.h}" rx="4" fill="${esc(item.color)}" fill-opacity="0.92" />`;
      }
      return '';
    })
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">
  <defs>
    <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
      <path d="M0,0 L0,6 L9,3 z" fill="#64748B" />
    </marker>
  </defs>
  <rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${darkMode ? '#161B22' : '#FFFFFF'}" />
  ${body}
</svg>`;
}

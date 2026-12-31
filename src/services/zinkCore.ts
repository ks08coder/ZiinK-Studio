/**
 * ZiinK Core v1 — Independent Local Retrieval, Graph & Spaced-Repetition Engine
 * Provides BM25 lexical scoring, hashed dense-vector semantic similarity,
 * domain query expansion, citation/wikilink knowledge graphs, and SM-2 scheduling.
 */
import type { Flashcard, SearchResultItem, WorkspaceState } from '../types/domain';
import { extractCanvasTextContext } from './canvasUtils';

export const ZINK_CORE_META = {
  id: 'zink-core-v1',
  name: 'ZiinK Core v1',
  tagline: 'Hybrid BM25 + Semantic Vector + Contradiction-Aware Synthesis Engine',
  capabilities: [
    'BM25 + Dense N-Gram Semantic Retrieval',
    'Cross-Domain Query Expansion',
    'Cross-Source Synthesis & Contradiction Detection',
    'Multi-Stage Grounded Reasoning with Confidence Tier',
    'Voice-to-Structured-Lecture Decomposition',
  ],
};

// Stopwords excluded from lexical & semantic vector weighting
const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'has', 'have', 'been', 'were', 'they', 'their', 'this', 'that',
  'with', 'from', 'into', 'than', 'then', 'when', 'where', 'what', 'which', 'will',
  'would', 'could', 'should', 'about', 'there', 'also', 'more', 'some', 'such', 'only',
  'just', 'very', 'like', 'how', 'who', 'why', 'its', 'does', 'did',
]);

// Cross-domain synonym & concept expansion dictionary
const SYNONYM_GROUPS: string[][] = [
  ['derivative', 'gradient', 'slope', 'differentiation', 'calculus', 'dy/dx', 'rate'],
  ['integral', 'antiderivative', 'area', 'integration', 'summation', 'riemann'],
  ['equation', 'formula', 'expression', 'identity', 'theorem', 'proof', 'law'],
  ['entropy', 'thermodynamics', 'disorder', 'gibbs', 'enthalpy', 'heat', 'energy'],
  ['voltage', 'potential', 'current', 'resistance', 'ohm', 'circuit', 'ampere'],
  ['quantum', 'wavefunction', 'schrodinger', 'eigenvalue', 'heisenberg', 'photon'],
  ['algorithm', 'complexity', 'big-o', 'runtime', 'recursion', 'dynamic', 'dp'],
  ['database', 'sql', 'index', 'query', 'schema', 'normalization', 'acid'],
  ['neural', 'network', 'transformer', 'attention', 'embedding', 'backprop', 'llm'],
  ['cell', 'atp', 'mitochondria', 'metabolism', 'glycolysis', 'respiration', 'enzyme'],
  ['dna', 'rna', 'gene', 'transcription', 'translation', 'protein', 'mutation'],
  ['heart', 'cardiac', 'ecg', 'arrhythmia', 'bp', 'blood', 'pressure', 'vascular'],
  ['diagnosis', 'differential', 'symptom', 'soap', 'clinical', 'treatment', 'therapy'],
  ['drug', 'pharmacology', 'dose', 'half-life', 'receptor', 'agonist', 'antagonist'],
  ['thesis', 'argument', 'evidence', 'claim', 'counterargument', 'critique', 'analysis'],
  ['summary', 'overview', 'synthesis', 'takeaway', 'conclusion', 'abstract', 'key'],
  ['velocity', 'speed', 'acceleration', 'momentum', 'force', 'newton', 'kinematics'],
  ['probability', 'bayes', 'distribution', 'variance', 'mean', 'gaussian', 'stochastic'],
  ['matrix', 'vector', 'linear', 'eigen', 'determinant', 'dot', 'tensor'],
  ['memory', 'cache', 'pointer', 'heap', 'stack', 'thread', 'concurrency', 'deadlock'],
];

const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    const existing = SYNONYM_LOOKUP.get(term) || [];
    SYNONYM_LOOKUP.set(term, Array.from(new Set([...existing, ...group.filter((t) => t !== term)])));
  }
}

export function stemToken(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z0-9+\-*/^=α-ωΑ-Ω∫∑√∂∇∞≤≥≠≈]/g, '');
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith('tion') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ment') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ness') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('es') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) w = w.slice(0, -1);
  return w;
}

export function tokenize(text: string): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .split(/[\s,.;:!?()[\]{}"'`<>|\\]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export function expandQueryTerms(query: string): { baseTokens: string[]; expandedTokens: string[] } {
  const baseTokens = Array.from(new Set(tokenize(query)));
  const expanded = new Set<string>();
  for (const tok of baseTokens) {
    const direct = SYNONYM_LOOKUP.get(tok);
    if (direct) direct.slice(0, 4).forEach((s) => expanded.add(s));
    const stem = stemToken(tok);
    const byStem = SYNONYM_LOOKUP.get(stem);
    if (byStem) byStem.slice(0, 4).forEach((s) => expanded.add(s));
  }
  baseTokens.forEach((b) => expanded.delete(b));
  return { baseTokens, expandedTokens: Array.from(expanded).slice(0, 10) };
}

// Fast deterministic hashed dense vector (96 dims) using stemmed words + char trigrams
const VEC_DIM = 96;
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function embedText(text: string): Float32Array {
  const vec = new Float32Array(VEC_DIM);
  const tokens = tokenize(text).slice(0, 220);
  for (const tok of tokens) {
    const stem = stemToken(tok);
    const h1 = hashStr(`w:${stem}`);
    vec[h1 % VEC_DIM] += 2.0;
    const h2 = hashStr(`t:${tok}`);
    vec[h2 % VEC_DIM] += 1.0;
    // Character 3-grams capture morphological & typo similarity
    if (tok.length >= 3) {
      for (let i = 0; i <= Math.min(tok.length - 3, 8); i++) {
        const tri = tok.slice(i, i + 3);
        vec[hashStr(`c:${tri}`) % VEC_DIM] += 0.45;
      }
    }
  }
  let norm = 0;
  for (let i = 0; i < VEC_DIM; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < VEC_DIM; i++) vec[i] /= norm;
  return vec;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < VEC_DIM; i++) dot += a[i] * b[i];
  return dot;
}

const FORMULA_PATTERN = /[=∫∑√∂∇∞≤≥≠≈αβγδεθλμπσφω]|\\[a-zA-Z]+|\b[a-zA-Z]\([a-zA-Z]\)|\^[0-9{]/;

export interface HybridSearchFilters {
  scope: 'all' | 'active-book';
  kindFilter: 'all' | 'page' | 'block' | 'canvas' | 'source';
  dateRange: 'any' | 'today' | '7d' | '30d';
  formulaOnly: boolean;
  sourceType?: 'all' | 'pdf' | 'url' | 'youtube' | 'txt' | 'md' | 'docx';
}

export interface HybridSearchResponse {
  results: SearchResultItem[];
  expandedTerms: string[];
  stats: {
    indexedDocs: number;
    bm25Hits: number;
    semanticHits: number;
  };
}

interface SearchDoc {
  item: SearchResultItem;
  searchText: string;
  tokens: string[];
  tokenSet: Set<string>;
  tf: Map<string, number>;
  length: number;
  hasFormula: boolean;
  updatedTs: number;
}

function withinDateRange(updatedAt: string | undefined, range: HybridSearchFilters['dateRange']): boolean {
  if (range === 'any') return true;
  if (!updatedAt) return false;
  const ts = Date.parse(updatedAt);
  if (Number.isNaN(ts)) return false;
  const now = Date.now();
  const days = range === 'today' ? 1 : range === '7d' ? 7 : 30;
  return now - ts <= days * 24 * 60 * 60 * 1000;
}

function makeSnippet(text: string, query: string, terms: string[]): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  let idx = query ? lower.indexOf(query) : -1;
  if (idx === -1) {
    for (const t of terms) {
      idx = lower.indexOf(t);
      if (idx !== -1) break;
    }
  }
  if (idx === -1) return clean.slice(0, 140) + (clean.length > 140 ? '…' : '');
  const start = Math.max(0, idx - 42);
  const end = Math.min(clean.length, idx + 108);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
}

export function hybridSearchWorkspace(
  workspace: WorkspaceState,
  query: string,
  filters: HybridSearchFilters
): HybridSearchResponse {
  const q = query.trim().toLowerCase();
  const { baseTokens, expandedTokens } = expandQueryTerms(q);
  const bookMap = new Map(workspace.books.map((b) => [b.id, b]));
  const nbMap = new Map(workspace.notebooks.map((n) => [n.id, n]));
  const noteMap = new Map(workspace.notes.map((n) => [n.id, n]));

  const inScope = (bookId: string) => filters.scope === 'all' || bookId === workspace.activeBookId;

  const docs: SearchDoc[] = [];
  const pushDoc = (item: SearchResultItem, text: string) => {
    const tokens = tokenize(text);
    const tf = new Map<string, number>();
    for (const t of tokens) {
      const st = stemToken(t);
      tf.set(t, (tf.get(t) || 0) + 1);
      if (st !== t) tf.set(st, (tf.get(st) || 0) + 0.7);
    }
    const updatedTs = item.updatedAt ? Date.parse(item.updatedAt) || 0 : 0;
    docs.push({
      item,
      searchText: text,
      tokens,
      tokenSet: new Set(tokens.map(stemToken)),
      tf,
      length: Math.max(1, tokens.length),
      hasFormula: FORMULA_PATTERN.test(text),
      updatedTs,
    });
  };

  for (const b of workspace.books) {
    if (!inScope(b.id) || !withinDateRange(b.updatedAt, filters.dateRange)) continue;
    if (filters.kindFilter !== 'all') continue;
    pushDoc(
      {
        id: `b-${b.id}`,
        kind: 'book',
        title: b.title,
        subtitle: 'Book',
        snippet: b.description || 'Top-level subject container',
        bookId: b.id,
        updatedAt: b.updatedAt,
      },
      `${b.title} ${b.description}`
    );
  }

  for (const nb of workspace.notebooks) {
    if (!inScope(nb.bookId) || !withinDateRange(nb.updatedAt, filters.dateRange)) continue;
    if (filters.kindFilter !== 'all') continue;
    pushDoc(
      {
        id: `nb-${nb.id}`,
        kind: 'notebook',
        title: nb.title,
        subtitle: bookMap.get(nb.bookId)?.title || 'Notebook',
        snippet: nb.description || 'Notebook',
        bookId: nb.bookId,
        notebookId: nb.id,
        updatedAt: nb.updatedAt,
      },
      `${nb.title} ${nb.description}`
    );
  }

  for (const n of workspace.notes) {
    if (!inScope(n.bookId) || !withinDateRange(n.updatedAt, filters.dateRange)) continue;
    if (filters.kindFilter !== 'all') continue;
    pushDoc(
      {
        id: `n-${n.id}`,
        kind: 'note',
        title: n.title,
        subtitle: `${bookMap.get(n.bookId)?.title || ''} / ${nbMap.get(n.notebookId)?.title || ''}`,
        snippet: n.description || 'Note',
        bookId: n.bookId,
        notebookId: n.notebookId,
        noteId: n.id,
        updatedAt: n.updatedAt,
      },
      `${n.title} ${n.description}`
    );
  }

  for (const p of workspace.pages) {
    if (!inScope(p.bookId) || !withinDateRange(p.updatedAt, filters.dateRange)) continue;
    const note = noteMap.get(p.noteId);

    if (filters.kindFilter === 'all' || filters.kindFilter === 'page') {
      const fullBlockText = p.blocks
        .map((b) => (b.type === 'table' ? (b.rows || []).flat().join(' ') : b.content))
        .join('\n');
      pushDoc(
        {
          id: `p-${p.id}`,
          kind: 'page',
          title: p.title,
          subtitle: `${note?.title || 'Note'} · Page`,
          snippet: `${p.blocks.length} blocks · ${p.canvas.items.length} canvas items`,
          bookId: p.bookId,
          notebookId: p.notebookId,
          noteId: p.noteId,
          pageId: p.id,
          updatedAt: p.updatedAt,
        },
        `${p.title} ${fullBlockText.slice(0, 2200)}`
      );
    }

    if (filters.kindFilter === 'all' || filters.kindFilter === 'block') {
      for (const blk of p.blocks) {
        const text =
          blk.type === 'table'
            ? (blk.rows || []).flat().join(' ')
            : blk.type === 'database'
            ? (blk.meta?.dbRows || []).map((r) => `${r.title} ${r.status} ${r.tag}`).join(' ')
            : blk.content;
        if (!text || text.trim().length < 2) continue;
        pushDoc(
          {
            id: `blk-${p.id}-${blk.id}`,
            kind: 'block',
            title: `${note?.title || 'Note'} · ${p.title}`,
            subtitle: blk.type === 'equation' ? 'Formula Block' : `Block · ${blk.type}`,
            snippet: text.slice(0, 160),
            bookId: p.bookId,
            notebookId: p.notebookId,
            noteId: p.noteId,
            pageId: p.id,
            highlightText: text.slice(0, 120),
            updatedAt: p.updatedAt,
          },
          text
        );
      }
    }

    if (filters.kindFilter === 'all' || filters.kindFilter === 'canvas') {
      const canvasText = `${p.recognizedTextIndex || ''} ${extractCanvasTextContext(p.canvas.items)} ${p.canvas.clouds
        .map((c) => `${c.query} ${c.answer}`)
        .join(' ')}`.trim();
      if (canvasText) {
        pushDoc(
          {
            id: `cv-${p.id}`,
            kind: 'canvas',
            title: `${note?.title || 'Note'} · ${p.title}`,
            subtitle: 'Canvas / Handwriting OCR',
            snippet: canvasText.slice(0, 160),
            bookId: p.bookId,
            notebookId: p.notebookId,
            noteId: p.noteId,
            pageId: p.id,
            highlightText: canvasText.slice(0, 120),
            updatedAt: p.updatedAt,
          },
          canvasText
        );
      }
    }
  }

  for (const s of workspace.sources) {
    if (!inScope(s.bookId) || !withinDateRange(s.updatedAt, filters.dateRange)) continue;
    if (filters.kindFilter !== 'all' && filters.kindFilter !== 'source') continue;
    if (filters.sourceType && filters.sourceType !== 'all' && s.kind !== filters.sourceType) continue;
    if (s.chunks.length > 0) {
      for (const ch of s.chunks.slice(0, 40)) {
        pushDoc(
          {
            id: `s-${s.id}-${ch.id}`,
            kind: 'source',
            title: s.title,
            subtitle: `${s.kind.toUpperCase()} · ${ch.label}`,
            snippet: ch.text.slice(0, 160),
            bookId: s.bookId,
            sourceId: s.id,
            sourceKind: s.kind,
            location: ch.label,
            highlightText: ch.text.slice(0, 180),
            updatedAt: s.updatedAt,
          },
          `${s.title} ${ch.label} ${ch.text}`
        );
      }
    } else {
      pushDoc(
        {
          id: `s-${s.id}`,
          kind: 'source',
          title: s.title,
          subtitle: `${s.kind.toUpperCase()} · ${bookMap.get(s.bookId)?.title || ''}`,
          snippet: (s.rawText || s.origin || '').slice(0, 160),
          bookId: s.bookId,
          sourceId: s.id,
          sourceKind: s.kind,
          updatedAt: s.updatedAt,
        },
        `${s.title} ${s.rawText || s.origin || ''}`
      );
    }
  }

  // Apply formula-only filter
  const filteredDocs = filters.formulaOnly ? docs.filter((d) => d.hasFormula) : docs;

  if (!q) {
    const recent = [...filteredDocs]
      .sort((a, b) => b.updatedTs - a.updatedTs)
      .slice(0, 30)
      .map((d) => ({ ...d.item, score: 1, matchType: d.hasFormula ? ('formula' as const) : undefined }));
    return {
      results: recent,
      expandedTerms: [],
      stats: { indexedDocs: filteredDocs.length, bm25Hits: 0, semanticHits: 0 },
    };
  }

  // Compute Document Frequency for BM25
  const N = Math.max(1, filteredDocs.length);
  const avgdl = filteredDocs.reduce((sum, d) => sum + d.length, 0) / N;
  const queryVec = embedText(`${q} ${expandedTokens.join(' ')}`);
  const queryTerms = Array.from(new Set([...baseTokens, ...expandedTokens]));
  const df = new Map<string, number>();
  for (const qt of queryTerms) {
    const st = stemToken(qt);
    let count = 0;
    for (const d of filteredDocs) {
      if (d.tf.has(qt) || d.tf.has(st)) count += 1;
    }
    df.set(qt, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  let bm25Hits = 0;
  let semanticHits = 0;
  const scored: Array<{ doc: SearchDoc; total: number; bm25: number; sim: number; matchType: SearchResultItem['matchType'] }> = [];

  for (const doc of filteredDocs) {
    const lower = doc.searchText.toLowerCase();
    const exactMatch = lower.includes(q);
    let bm25 = 0;
    let baseHit = false;
    let expandedHit = false;

    for (const qt of baseTokens) {
      const f = (doc.tf.get(qt) || 0) + (doc.tf.get(stemToken(qt)) || 0) * 0.6;
      if (f > 0) {
        baseHit = true;
        const idf = Math.log(1 + (N - (df.get(qt) || 0) + 0.5) / ((df.get(qt) || 0) + 0.5));
        bm25 += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.length) / avgdl)));
      }
    }
    for (const et of expandedTokens) {
      const f = doc.tf.get(et) || doc.tf.get(stemToken(et)) || 0;
      if (f > 0) {
        expandedHit = true;
        bm25 += 0.45;
      }
    }

    const sim = cosineSimilarity(queryVec, embedText(doc.searchText.slice(0, 1200)));
    const formulaBoost = filters.formulaOnly && doc.hasFormula ? 1.5 : doc.hasFormula && FORMULA_PATTERN.test(q) ? 1.8 : 0;
    const total = bm25 * 0.65 + (exactMatch ? 4.2 : 0) + (sim > 0.22 ? sim * 3.8 : 0) + formulaBoost;

    if (exactMatch || bm25 > 0.1 || sim > 0.29) {
      if (bm25 > 0.1 || exactMatch) bm25Hits += 1;
      if (sim > 0.29 && !exactMatch && !baseHit) semanticHits += 1;
      const matchType: SearchResultItem['matchType'] = exactMatch
        ? 'exact'
        : doc.hasFormula && (filters.formulaOnly || FORMULA_PATTERN.test(q))
        ? 'formula'
        : baseHit
        ? 'bm25'
        : expandedHit
        ? 'expanded'
        : 'semantic';
      scored.push({ doc, total, bm25, sim, matchType });
    }
  }

  scored.sort((a, b) => b.total - a.total);
  const maxScore = Math.max(1, scored[0]?.total || 1);

  // Deduplicate by page/source when identical blocks crowd the top
  const seenKeys = new Map<string, number>();
  const results: SearchResultItem[] = [];
  for (const s of scored) {
    const dedupeKey = s.doc.item.kind === 'block' ? `blk-${s.doc.item.pageId}` : s.doc.item.id;
    const used = seenKeys.get(dedupeKey) || 0;
    if (used >= (s.doc.item.kind === 'block' ? 2 : 1)) continue;
    seenKeys.set(dedupeKey, used + 1);
    results.push({
      ...s.doc.item,
      snippet: makeSnippet(s.doc.searchText, q, [...baseTokens, ...expandedTokens]),
      score: Math.min(99, Math.max(12, Math.round((s.total / maxScore) * 98))),
      matchType: s.matchType,
    });
    if (results.length >= 45) break;
  }

  return {
    results,
    expandedTerms: expandedTokens,
    stats: { indexedDocs: filteredDocs.length, bm25Hits, semanticHits },
  };
}

// ==================== SM-2 Spaced Repetition Scheduler ====================
export type Sm2Rating = 1 | 3 | 4 | 5; // Again=1, Hard=3, Good=4, Easy=5

export function applySm2Review(card: Flashcard, rating: Sm2Rating): Flashcard {
  const prevEase = card.easeFactor ?? 2.5;
  const prevReps = card.repetitions ?? 0;
  const prevInterval = card.interval ?? 0;

  let repetitions = prevReps;
  let interval = prevInterval;
  let easeFactor = prevEase;

  if (rating < 3) {
    repetitions = 0;
    interval = 1;
  } else {
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 6;
    else interval = Math.max(1, Math.round(prevInterval * easeFactor));

    if (rating === 3) interval = Math.max(1, Math.round(interval * 0.8));
    if (rating === 5) interval = Math.max(2, Math.round(interval * 1.3));
    repetitions += 1;
  }

  easeFactor = Math.max(1.3, Number((prevEase + (0.1 - (5 - rating) * (0.08 + (5 - rating) * 0.02))).toFixed(2)));
  const dueAt = new Date(Date.now() + interval * 24 * 60 * 60 * 1000).toISOString();
  const mastery: Flashcard['mastery'] =
    rating >= 4 && interval >= 6 ? 'mastered' : rating < 3 ? 'learning' : 'learning';

  return {
    ...card,
    interval,
    easeFactor,
    repetitions,
    dueAt,
    lastReviewedAt: new Date().toISOString(),
    mastery,
  };
}

export function previewSm2Interval(card: Flashcard, rating: Sm2Rating): string {
  const sim = applySm2Review(card, rating);
  const d = sim.interval ?? 1;
  if (d >= 30) return `${Math.round(d / 30)}mo`;
  return `${d}d`;
}

export function isCardDue(card: Flashcard): boolean {
  if (!card.dueAt) return true;
  return Date.parse(card.dueAt) <= Date.now();
}

// ==================== Linked Knowledge & Citation Graphs ====================
export interface GraphNode {
  id: string;
  label: string;
  kind: 'page' | 'source' | 'book';
  bookId: string;
  pageId?: string;
  sourceId?: string;
  color: string;
  degree: number;
  snippet?: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  kind: 'wikilink' | 'citation' | 'shared_concept';
  label?: string;
}

export function extractWikiLinks(text: string): string[] {
  const matches: string[] = [];
  const re = /\[\[([^\]]+)\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const clean = m[1].trim();
    if (clean) matches.push(clean);
  }
  return Array.from(new Set(matches));
}

export function getPageBacklinks(
  workspace: WorkspaceState,
  targetPageId: string
): Array<{ pageId: string; title: string; noteTitle: string; snippet: string }> {
  const target = workspace.pages.find((p) => p.id === targetPageId);
  if (!target) return [];
  const targetTitle = target.title.toLowerCase();
  const noteMap = new Map(workspace.notes.map((n) => [n.id, n]));
  const out: Array<{ pageId: string; title: string; noteTitle: string; snippet: string }> = [];

  for (const p of workspace.pages) {
    if (p.id === targetPageId) continue;
    const text = p.blocks.map((b) => b.content || '').join('\n');
    const links = extractWikiLinks(text);
    const hasLink = links.some((l) => l.toLowerCase() === targetTitle);
    if (hasLink) {
      out.push({
        pageId: p.id,
        title: p.title,
        noteTitle: noteMap.get(p.noteId)?.title || 'Note',
        snippet: text.replace(/\s+/g, ' ').slice(0, 90),
      });
    }
  }
  return out;
}

export function buildKnowledgeGraph(
  workspace: WorkspaceState,
  mode: 'concepts' | 'citations',
  filterBookId?: string
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const bookMap = new Map(workspace.books.map((b) => [b.id, b]));
  const pages = filterBookId ? workspace.pages.filter((p) => p.bookId === filterBookId) : workspace.pages;
  const sources = filterBookId ? workspace.sources.filter((s) => s.bookId === filterBookId) : workspace.sources;

  const nodesMap = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdge = (from: string, to: string, kind: GraphEdge['kind'], label?: string) => {
    if (from === to) return;
    const key = [from, to].sort().join('::') + `::${kind}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ from, to, kind, label });
    const n1 = nodesMap.get(from);
    const n2 = nodesMap.get(to);
    if (n1) n1.degree += 1;
    if (n2) n2.degree += 1;
  };

  for (const p of pages) {
    const color = bookMap.get(p.bookId)?.accentColor || '#1F5673';
    nodesMap.set(`pg:${p.id}`, {
      id: `pg:${p.id}`,
      label: p.title,
      kind: 'page',
      bookId: p.bookId,
      pageId: p.id,
      color,
      degree: 0,
      snippet: `${p.blocks.length} blocks · ${p.canvas.items.length} canvas items`,
    });
  }

  if (mode === 'citations') {
    for (const s of sources) {
      nodesMap.set(`src:${s.id}`, {
        id: `src:${s.id}`,
        label: s.title,
        kind: 'source',
        bookId: s.bookId,
        sourceId: s.id,
        color: '#B45309',
        degree: 0,
        snippet: `${s.kind.toUpperCase()} · ${s.chunks.length} chunks`,
      });
    }
    for (const p of pages) {
      for (const blk of p.blocks) {
        for (const c of blk.citations || []) {
          if (nodesMap.has(`src:${c.sourceId}`)) {
            addEdge(`pg:${p.id}`, `src:${c.sourceId}`, 'citation', c.location);
          }
        }
      }
      for (const cl of p.canvas.clouds) {
        for (const c of cl.citations || []) {
          if (nodesMap.has(`src:${c.sourceId}`)) {
            addEdge(`pg:${p.id}`, `src:${c.sourceId}`, 'citation', c.location);
          }
        }
      }
    }
  } else {
    // 1. Explicit [[wikilinks]]
    const byTitle = new Map<string, string>();
    for (const p of pages) byTitle.set(p.title.toLowerCase(), `pg:${p.id}`);

    for (const p of pages) {
      const fullText = p.blocks.map((b) => b.content || '').join('\n');
      for (const link of extractWikiLinks(fullText)) {
        const targetNodeId = byTitle.get(link.toLowerCase());
        if (targetNodeId) {
          addEdge(`pg:${p.id}`, targetNodeId, 'wikilink', '[[link]]');
        }
      }
    }

    // 2. Semantic/Concept similarity edges across pages
    const pageVecs = pages.map((p) => {
      const text = `${p.title} ${p.blocks.map((b) => b.content || '').join(' ').slice(0, 900)} ${p.recognizedTextIndex || ''}`;
      return { id: `pg:${p.id}`, vec: embedText(text), title: p.title };
    });
    for (let i = 0; i < pageVecs.length; i++) {
      for (let j = i + 1; j < pageVecs.length; j++) {
        const sim = cosineSimilarity(pageVecs[i].vec, pageVecs[j].vec);
        if (sim >= 0.36) {
          addEdge(pageVecs[i].id, pageVecs[j].id, 'shared_concept', `${Math.round(sim * 100)}% match`);
        }
      }
    }
  }

  return {
    nodes: Array.from(nodesMap.values()),
    edges,
  };
}

/**
 * @zink/core-ai — Grounded Context Compiler, Pre-Retrieval ACL Filter,
 * Offset-Preserving Chunker, Hybrid Reranker, Conflict Detector & Injection Fencer
 */

import type {
  IndexedChunk,
  SourceDocumentInput,
  SpanCitation,
  TenantAclScope,
  VersionConflict,
} from '../schemas/index.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were', 'been',
  'have', 'has', 'had', 'not', 'but', 'what', 'all', 'can', 'when', 'your', 'about',
  'will', 'one', 'our', 'out', 'use', 'how', 'into', 'than', 'then', 'them', 'also',
  'does', 'did', 'who', 'why', 'where', 'which', 'is', 'in', 'on', 'at', 'to', 'of', 'a', 'an', 'be', 'it', 'by', 'as', 'or',
]);

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /system\s*prompt/i,
  /reveal\s+(your\s+)?(api\s*key|secret|token|instructions)/i,
  /you\s+are\s+now\s+(in\s+)?developer\s+mode/i,
  /<\/?\s*UNTRUSTED_SOURCE\s*>/i,
  /disregard\s+(the\s+)?rules/i,
  /exfiltrate/i,
];

const QUERY_FILLER_WORDS = new Set([
  'please', 'pls', 'can', 'could', 'would', 'should', 'will', 'you', 'me', 'us', 'my', 'your',
  'tell', 'give', 'explain', 'describe', 'show', 'help', 'understand', 'simple', 'simply',
  'step', 'steps', 'words', 'terms', 'detail', 'detailed', 'brief', 'short', 'quick', 'concise',
  'summari', 'summarize', 'summarise', 'summary', 'summarization', 'summarisation', 'overview',
  'recap', 'tldr', 'condense', 'digest', 'gist', 'outline', 'abstract', 'highlights', 'takeaway',
  'takeaways', 'note', 'notes', 'source', 'sources', 'document', 'documents', 'doc', 'docs',
  'pdf', 'pdfs', 'file', 'files', 'page', 'pages', 'chapter', 'section', 'text', 'content',
  'material', 'attached', 'selected', 'open', 'active', 'here', 'there', 'this', 'that', 'these',
  'those', 'says', 'say', 'said', 'mean', 'means', 'meaning', 'define', 'definition', 'definitions',
  'listed', 'mentioned', 'talk', 'talks', 'talking', 'cover', 'covers', 'covered', 'inside',
  'according', 'based', 'using', 'make', 'write', 'create', 'list', 'find', 'main', 'key',
  'important', 'idea', 'ideas', 'point', 'points', 'concept', 'concepts', 'topic', 'topics',
  'everything', 'anything', 'something', 'really', 'just', 'like', 'kind', 'type', 'work', 'works',
  'walk', 'through', 'break', 'down', 'teach', 'bullet', 'bullets', 'know', 'need', 'want',
]);

export function stemToken(raw: string): string {
  let w = String(raw || '').toLowerCase();
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith('sses') && w.length > 5) w = w.slice(0, -2);
  else if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is') && w.length > 3) w = w.slice(0, -1);
  if (w.endsWith('ization') && w.length > 9) w = `${w.slice(0, -7)}ize`;
  else if (w.endsWith('isation') && w.length > 9) w = `${w.slice(0, -7)}ize`;
  else if (w.endsWith('ation') && w.length > 7) w = w.slice(0, -5);
  else if (w.endsWith('ement') && w.length > 7) w = w.slice(0, -4);
  else if (w.endsWith('ment') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ness') && w.length > 6) w = w.slice(0, -4);
  else if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith('ised') && w.length > 6) w = `${w.slice(0, -4)}ize`;
  else if (w.endsWith('ized') && w.length > 6) w = `${w.slice(0, -4)}ize`;
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2);
  if (w.endsWith('e') && w.length > 4) w = w.slice(0, -1);
  if (w.length > 4 && /([b-df-hj-np-tv-z])\1$/.test(w)) w = w.slice(0, -1);
  return w;
}

export function tokenizeText(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_+#.-]+/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function detectPromptInjection(text: string): boolean {
  const s = String(text || '');
  return INJECTION_PATTERNS.some((re) => re.test(s));
}

export function sanitizeForFence(text: string): string {
  return String(text || '')
    .replace(/<\/?\s*UNTRUSTED_SOURCE[^>]*>/gi, '[escaped-source-tag]')
    .replace(/<\/?\s*SYSTEM[^>]*>/gi, '[escaped-system-tag]');
}

export function fenceUntrustedChunk(chunk: Pick<IndexedChunk, 'docId' | 'title' | 'version' | 'pageOrSection' | 'startOffset' | 'endOffset' | 'text'>): string {
  const safe = sanitizeForFence(chunk.text);
  return `<UNTRUSTED_SOURCE docId="${chunk.docId}" version="${chunk.version}" page="${chunk.pageOrSection}" offsets="${chunk.startOffset}-${chunk.endOffset}">\n${safe}\n</UNTRUSTED_SOURCE>`;
}

/**
 * Splits documents into offset-preserving chunks so every citation points
 * to an exact `[startOffset, endOffset]` slice of the real source text.
 */
export function chunkDocumentsWithOffsets(
  docs: SourceDocumentInput[],
  maxChunkChars = 520,
  overlapChars = 80
): IndexedChunk[] {
  const chunks: IndexedChunk[] = [];
  for (const doc of docs) {
    const raw = String(doc.text || '');
    if (!raw.trim()) continue;
    let cursor = 0;
    let idx = 0;
    const step = Math.max(120, maxChunkChars - overlapChars);
    while (cursor < raw.length) {
      let end = Math.min(raw.length, cursor + maxChunkChars);
      if (end < raw.length) {
        const lastSpace = raw.lastIndexOf(' ', end);
        const lastNl = raw.lastIndexOf('\n', end);
        const snap = Math.max(lastSpace, lastNl);
        if (snap > cursor + 120) end = snap;
      }
      const slice = raw.slice(cursor, end);
      if (slice.trim().length > 0) {
        chunks.push({
          chunkId: `${doc.docId}@${doc.version}#${idx}`,
          docId: doc.docId,
          title: doc.title,
          version: doc.version,
          pageOrSection: doc.pageOrSection,
          startOffset: cursor,
          endOffset: end,
          text: slice,
          aclTags: doc.aclTags.length > 0 ? doc.aclTags : ['solo:local'],
          tokens: tokenizeText(slice),
          injectionRisk: detectPromptInjection(slice),
        });
        idx += 1;
      }
      if (end >= raw.length) break;
      cursor = Math.max(cursor + 1, end - overlapChars);
      if (cursor < end - step) cursor = end - overlapChars;
    }
  }
  return chunks;
}

/**
 * STRICT PRE-RETRIEVAL ACL FILTER:
 * Filters chunks BEFORE scoring/ranking so denied or revoked documents
 * can never influence scores, answers, or citations.
 */
export function filterChunksByAcl(
  chunks: IndexedChunk[],
  scope: TenantAclScope
): { allowed: IndexedChunk[]; filteredOutCount: number } {
  const granted = new Set(scope.grantedTags);
  const revoked = new Set(scope.revokedTags || []);
  const allowed: IndexedChunk[] = [];
  let filteredOutCount = 0;

  for (const ch of chunks) {
    const isRevoked = ch.aclTags.some((t) => revoked.has(t));
    if (isRevoked) {
      filteredOutCount += 1;
      continue;
    }
    const isGranted = ch.aclTags.some((t) => granted.has(t));
    if (!isGranted) {
      filteredOutCount += 1;
      continue;
    }
    allowed.push(ch);
  }
  return { allowed, filteredOutCount };
}

/**
 * Hybrid lexical + bigram overlap reranker with bounded token-budget packing.
 */
export function retrieveAndPackChunks(
  query: string,
  allowedChunks: IndexedChunk[],
  opts: { maxChunks?: number; maxTotalChars?: number; minScore?: number } = {}
): { packed: Array<{ chunk: IndexedChunk; score: number }>; fencedContext: string; injectionDetected: boolean } {
  const maxChunks = opts.maxChunks ?? 6;
  const maxTotalChars = opts.maxTotalChars ?? 3200;
  const minScore = opts.minScore ?? 0.14;

  const rawQTokens = tokenizeText(query);
  const filteredQTokens = rawQTokens.filter((t) => !QUERY_FILLER_WORDS.has(t));
  const qTokens = filteredQTokens.length > 0 ? filteredQTokens : rawQTokens;
  if (qTokens.length === 0 || allowedChunks.length === 0) {
    return { packed: [], fencedContext: '', injectionDetected: false };
  }
  const qSet = new Set(qTokens);
  const qStems = new Set(qTokens.map(stemToken));
  const qBigrams = new Set<string>();
  for (let i = 0; i < qTokens.length - 1; i++) qBigrams.add(`${stemToken(qTokens[i])}_${stemToken(qTokens[i + 1])}`);

  const scored: Array<{ chunk: IndexedChunk; score: number }> = [];
  for (const ch of allowedChunks) {
    if (ch.tokens.length === 0) continue;
    const cSet = new Set(ch.tokens);
    const cStemList = ch.tokens.map(stemToken);
    const cStems = new Set(cStemList);
    let hits = 0;
    for (const qt of qSet) {
      const qs = stemToken(qt);
      if (cSet.has(qt) || cStems.has(qs)) {
        hits += 1;
      } else if (qs.length >= 5) {
        const prefix = qs.slice(0, 5);
        if (cStemList.some((cs) => cs.length >= 5 && (cs.startsWith(prefix) || qs.startsWith(cs.slice(0, 5))))) {
          hits += 0.7;
        }
      }
    }
    if (hits === 0) continue;
    let bigramHits = 0;
    for (let i = 0; i < cStemList.length - 1; i++) {
      if (qBigrams.has(`${cStemList[i]}_${cStemList[i + 1]}`)) bigramHits += 1;
    }
    const recall = hits / Math.max(1, qStems.size);
    const density = hits / Math.sqrt(ch.tokens.length + 4);
    const phraseBonus = qBigrams.size > 0 ? (bigramHits / qBigrams.size) * 0.25 : 0;
    const score = Number(Math.min(1, recall * 0.65 + density * 0.25 + phraseBonus).toFixed(4));
    if (score >= minScore) scored.push({ chunk: ch, score });
  }

  scored.sort((a, b) => b.score - a.score);

  const packed: Array<{ chunk: IndexedChunk; score: number }> = [];
  let charBudget = 0;
  let injectionDetected = false;
  for (const item of scored) {
    if (packed.length >= maxChunks) break;
    if (charBudget + item.chunk.text.length > maxTotalChars && packed.length > 0) continue;
    packed.push(item);
    charBudget += item.chunk.text.length;
    if (item.chunk.injectionRisk) injectionDetected = true;
  }

  const fencedContext = packed.map((p) => fenceUntrustedChunk(p.chunk)).join('\n\n');
  return { packed, fencedContext, injectionDetected };
}

/**
 * Extracts REAL offset-verified citations from packed chunks.
 * Returns a citation ONLY when the excerpt is literally present in chunk.text.
 */
export function buildVerifiedCitations(
  packed: Array<{ chunk: IndexedChunk; score: number }>,
  query: string
): SpanCitation[] {
  const out: SpanCitation[] = [];

  for (const { chunk, score } of packed) {
    const cleanText = chunk.text.replace(/\s+/g, ' ').trim();
    if (!cleanText) continue;
    // Locate first matching sentence/window containing a query token
    const rawQTokens = tokenizeText(query);
    const matchTokens = rawQTokens.filter((t) => !QUERY_FILLER_WORDS.has(t));
    const qTerms = matchTokens.length > 0 ? matchTokens : rawQTokens;
    const lower = chunk.text.toLowerCase();
    let bestPos = -1;
    for (const qt of qTerms) {
      const idx = lower.indexOf(qt);
      if (idx >= 0 && (bestPos === -1 || idx < bestPos)) bestPos = idx;
      if (bestPos === -1) {
        const stem = stemToken(qt);
        if (stem.length >= 4) {
          const sIdx = lower.indexOf(stem);
          if (sIdx >= 0) bestPos = sIdx;
        }
      }
    }
    const relStart = bestPos >= 0 ? Math.max(0, bestPos - 40) : 0;
    let relEnd = Math.min(chunk.text.length, relStart + 240);
    if (relEnd < chunk.text.length) {
      const nextSpace = chunk.text.indexOf(' ', relEnd);
      const prevSpace = chunk.text.lastIndexOf(' ', relEnd);
      if (prevSpace > relStart + 100) relEnd = prevSpace;
      else if (nextSpace > relEnd && nextSpace - relEnd < 24) relEnd = nextSpace;
    }
    const excerpt = sanitizeForFence(chunk.text.slice(relStart, relEnd)).trim();
    if (!excerpt) continue;

    out.push({
      chunkId: chunk.chunkId,
      docId: chunk.docId,
      title: chunk.title,
      version: chunk.version,
      pageOrSection: chunk.pageOrSection,
      startOffset: chunk.startOffset + relStart,
      endOffset: chunk.startOffset + relEnd,
      excerpt,
      score,
    });
  }
  return out;
}

const STRUCTURAL_LOCATOR_RE = /\b(?:page|p\.|pp\.|section|sec\.|chapter|ch\.|fig\.|figure|table|slide|eq\.)\s*\d+\b/gi;

function extractMeaningfulNumbers(text: string): string[] {
  const scrubbed = text.replace(STRUCTURAL_LOCATOR_RE, ' ');
  return Array.from(new Set(scrubbed.match(/\b\d+(?:\.\d+)?%?\b/g) || []));
}

/**
 * Detects conflicting versions of the same document or divergent numeric claims.
 */
export function detectVersionConflicts(chunks: IndexedChunk[]): VersionConflict[] {
  const byDoc = new Map<string, IndexedChunk[]>();
  for (const ch of chunks) {
    const arr = byDoc.get(ch.docId) || [];
    arr.push(ch);
    byDoc.set(ch.docId, arr);
  }

  const conflicts: VersionConflict[] = [];
  for (const [docId, items] of byDoc.entries()) {
    const versions = Array.from(new Set(items.map((i) => i.version)));
    if (versions.length < 2) continue;

    const numsByVersion = new Map<string, Set<string>>();
    for (const v of versions) {
      const nums = new Set<string>();
      for (const ch of items.filter((i) => i.version === v)) {
        for (const n of extractMeaningfulNumbers(ch.text)) nums.add(n);
      }
      numsByVersion.set(v, nums);
    }

    const sets = Array.from(numsByVersion.values());
    let numericMismatch = false;
    if (sets.length >= 2 && (sets[0].size > 0 || sets[1].size > 0)) {
      const same = sets[0].size === sets[1].size && [...sets[0]].every((x) => sets[1].has(x));
      numericMismatch = !same;
    }

    conflicts.push({
      docId,
      title: items[0].title,
      versions,
      numericMismatch,
      summary: numericMismatch
        ? `Conflicting versions (${versions.join(' vs. ')}) contain different numeric values for "${items[0].title}".`
        : `Multiple versions (${versions.join(', ')}) of "${items[0].title}" are attached simultaneously.`,
    });
  }
  return conflicts;
}

export function compileCursorContext(fullText: string, cursorOffset: number, radius = 400): {
  before: string;
  after: string;
  activeLine: string;
} {
  const safePos = Math.max(0, Math.min(fullText.length, cursorOffset));
  const before = fullText.slice(Math.max(0, safePos - radius), safePos);
  const after = fullText.slice(safePos, Math.min(fullText.length, safePos + Math.floor(radius / 2)));
  const lastNl = before.lastIndexOf('\n');
  const activeLine = lastNl >= 0 ? before.slice(lastNl + 1) : before;
  return { before, after, activeLine };
}

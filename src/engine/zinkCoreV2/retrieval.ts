/**
 * ZiinK Core v2 — Module 2 & 3: 192-dim Hybrid Vector RAG, TextRank Summarizer,
 * Extractive QA, Citation Locking & Contradiction / Gap Auditor
 */

import { ConceptOntology, normalizeText, splitSentences, stemTokenV2, tokenizeV2 } from './ontology.ts';

export type SourceChunkKind = 'note' | 'pdf' | 'docx' | 'transcript' | 'ocr' | string;

export interface V2SourceChunk {
  sourceId: string;
  sourceTitle: string;
  location: string;
  text: string;
  kind?: SourceChunkKind;
  locator?: string;
  offsets?: { start: number; end: number };
  hash?: string;
}

export interface V2Citation {
  sourceId: string;
  sourceTitle: string;
  location: string;
  excerpt: string;
  score?: number;
  kind?: SourceChunkKind;
  offsets?: { start: number; end: number };
  hash?: string;
}

export interface V2CitationSpan {
  claim: string;
  citations: V2Citation[];
  startOffset?: number;
  endOffset?: number;
}

export interface V2AbstentionAction {
  id: 'search_web_escalate' | 'ask_general_unverified' | 'insert_todo';
  label: string;
}

export const EXACT_ABSTENTION_ACTIONS: V2AbstentionAction[] = [
  { id: 'search_web_escalate', label: '[Search Web / Escalate to Gemini]' },
  { id: 'ask_general_unverified', label: '[Ask General (Unverified)]' },
  { id: 'insert_todo', label: '[Insert TODO / Open Question]' },
];

export interface V2SearchHit {
  sourceId: string;
  sourceTitle: string;
  location: string;
  snippet: string;
  score: number;
  bm25Score: number;
  vectorScore: number;
  rrfScore?: number;
  hasFormula: boolean;
  matchedTerms: string[];
  kind?: SourceChunkKind;
  offsets?: { start: number; end: number };
  hash?: string;
}

export interface V2ContradictionReport {
  overview: string;
  confidence: 'high' | 'medium' | 'low';
  clusters: Array<{ topic: string; synthesis: string; refs: string[] }>;
  agreements: string[];
  contradictions: Array<{ issue: string; sources: string[]; severity: 'high' | 'medium' | 'low' }>;
  gaps: string[];
  followUpQueries: string[];
}

export const VECTOR_DIMS = 192;

function fnv1a(str: string, seed = 2166136261): number {
  let h = seed;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * 192-dim multi-hash semantic embedding combining word stems, bigrams,
 * character 3-grams, and ontology-expanded concept cues.
 */
export function embedText192(text: string, ontology?: ConceptOntology): Float32Array {
  const vec = new Float32Array(VECTOR_DIMS);
  const tokens = tokenizeV2(text, false);
  const stems = tokens.map(stemTokenV2);

  const addFeature = (feat: string, weight: number) => {
    const h1 = fnv1a(feat, 2166136261) % VECTOR_DIMS;
    const h2 = fnv1a(feat, 16777619) % VECTOR_DIMS;
    const sign = (fnv1a(feat, 0x9e3779b9) & 1) === 0 ? 1 : -1;
    vec[h1] += weight * sign;
    vec[h2] += weight * 0.5 * -sign;
  };

  for (let i = 0; i < stems.length; i++) {
    const s = stems[i];
    addFeature(`w:${s}`, 1.25);
    if (i < stems.length - 1) addFeature(`bg:${s}_${stems[i + 1]}`, 1.0);
    if (s.length >= 4) {
      for (let j = 0; j <= s.length - 3 && j < 8; j++) {
        addFeature(`c3:${s.slice(j, j + 3)}`, 0.25);
      }
    }
  }

  if (ontology && text.length < 400) {
    const { expandedTerms } = ontology.expandQuery(text);
    for (const term of expandedTerms.slice(0, 8)) {
      addFeature(`syn:${stemTokenV2(term)}`, 0.45);
    }
  }

  let norm = 0;
  for (let i = 0; i < VECTOR_DIMS; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < VECTOR_DIMS; i++) vec[i] /= norm;
  }
  return vec;
}

export function cosineSim(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return dot;
}

function detectFormula(text: string): boolean {
  return /[=∫∑∏√∂∇ΔλθασμΩ]|->|<-|\b[a-z]\([a-z]\)\s*=/i.test(text);
}

/**
 * Hybrid BM25 + 192-dim Cosine Vector retrieval with MMR diversity re-ranking.
 */
export function hybridRetrieve(
  query: string,
  chunks: V2SourceChunk[],
  ontology: ConceptOntology,
  opts: { topK?: number; bm25Weight?: number; mmrLambda?: number } = {}
): V2SearchHit[] {
  const topK = Math.min(Math.max(opts.topK ?? 8, 1), 30);
  const bm25Weight = opts.bm25Weight ?? 0.58;
  const vecWeight = 1 - bm25Weight;
  const mmrLambda = opts.mmrLambda ?? 0.78;

  if (!query.trim() || chunks.length === 0) return [];

  const { baseTokens, expandedTerms } = ontology.expandQuery(query);
  const qStems = Array.from(new Set(baseTokens.map(stemTokenV2).filter(Boolean)));
  const expStems = Array.from(new Set(expandedTerms.flatMap((t) => tokenizeV2(t, false).map(stemTokenV2))));
  const qVec = embedText192(`${query} ${expandedTerms.slice(0, 6).join(' ')}`, ontology);

  // Build corpus TF/DF stats for BM25
  const docTokens = chunks.map((c) => tokenizeV2(`${c.sourceTitle} ${c.text}`, false).map(stemTokenV2));
  const avgLen = docTokens.reduce((s, d) => s + d.length, 0) / Math.max(1, docTokens.length);
  const df = new Map<string, number>();
  for (const toks of docTokens) {
    const uniq = new Set(toks);
    for (const t of uniq) df.set(t, (df.get(t) || 0) + 1);
  }

  const N = chunks.length;
  const k1 = 1.5;
  const b = 0.75;

  const scored: Array<V2SearchHit & { vec: Float32Array }> = [];

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    const toks = docTokens[i];
    const dl = Math.max(1, toks.length);
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);

    let bm25 = 0;
    const matchedTerms: string[] = [];
    for (const term of qStems) {
      const f = tf.get(term) || 0;
      if (f === 0) continue;
      matchedTerms.push(term);
      const nqi = df.get(term) || 0;
      const idf = Math.log(1 + (N - nqi + 0.5) / (nqi + 0.5));
      bm25 += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (dl / Math.max(1, avgLen)))));
    }
    for (const term of expStems) {
      const f = tf.get(term) || 0;
      if (f === 0 || qStems.includes(term)) continue;
      bm25 += 0.28 * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (dl / Math.max(1, avgLen)))));
    }

    const dVec = embedText192(`${ch.sourceTitle} ${ch.text.slice(0, 1200)}`);
    const vecSim = Math.max(0, cosineSim(qVec, dVec));
    const formulaBoost = detectFormula(ch.text) && detectFormula(query) ? 0.25 : 0;

    // Normalize BM25 roughly to 0..1 range
    const bm25Norm = bm25 / (bm25 + 2.2);
    const finalScore = bm25Norm * bm25Weight + vecSim * vecWeight + formulaBoost;

    if (finalScore > 0.04 || matchedTerms.length > 0) {
      scored.push({
        sourceId: ch.sourceId,
        sourceTitle: ch.sourceTitle,
        location: ch.location,
        snippet: extractBestWindow(ch.text, qStems, 340),
        score: Number(Math.min(0.99, finalScore).toFixed(4)),
        bm25Score: Number(bm25Norm.toFixed(4)),
        vectorScore: Number(vecSim.toFixed(4)),
        hasFormula: detectFormula(ch.text),
        matchedTerms,
        vec: dVec,
      });
    }
  }

  // Reciprocal Rank Fusion (RRF, k=60) combining lexical BM25 rank + semantic vector rank
  const bm25Order = [...scored].sort((a, b) => b.bm25Score - a.bm25Score);
  const vecOrder = [...scored].sort((a, b) => b.vectorScore - a.vectorScore);
  const bm25Rank = new Map<typeof scored[number], number>();
  const vecRank = new Map<typeof scored[number], number>();
  for (let i = 0; i < bm25Order.length; i++) bm25Rank.set(bm25Order[i], i + 1);
  for (let i = 0; i < vecOrder.length; i++) vecRank.set(vecOrder[i], i + 1);
  const rrfK = 60;
  for (let i = 0; i < scored.length; i++) {
    const item = scored[i];
    const bIdx = bm25Rank.get(item) ?? scored.length;
    const vIdx = vecRank.get(item) ?? scored.length;
    const rrf = (1 / (rrfK + bIdx)) + (1 / (rrfK + vIdx));
    item.rrfScore = Number(rrf.toFixed(5));
    // Blend RRF lightly with normalized hybrid score so top-ranked exact matches stay dominant
    item.score = Number(Math.min(0.99, item.score * 0.8 + (rrf * rrfK * 0.5) * 0.2).toFixed(4));
  }

  scored.sort((a, b) => b.score - a.score);

  // Source-balanced MMR selection so one huge PDF cannot crowd out other sources
  const selected: Array<V2SearchHit & { vec: Float32Array }> = [];
  const sourceCounts = new Map<string, number>();
  const pool = scored.slice(0, Math.min(48, scored.length));
  const distinctSources = new Set(pool.map((p) => p.sourceId)).size;
  const maxPerSource = distinctSources >= 2 ? Math.max(2, Math.ceil(topK / distinctSources) + 1) : topK;

  while (selected.length < topK && pool.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      const already = sourceCounts.get(cand.sourceId) || 0;
      const sourceBalancePenalty = already >= maxPerSource ? 0.22 : already * 0.04;
      let maxSim = 0;
      for (const s of selected) {
        const sim = cosineSim(cand.vec, s.vec);
        if (sim > maxSim) maxSim = sim;
      }
      const mmr = mmrLambda * cand.score - (1 - mmrLambda) * maxSim - sourceBalancePenalty;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }
    const picked = pool.splice(bestIdx, 1)[0];
    sourceCounts.set(picked.sourceId, (sourceCounts.get(picked.sourceId) || 0) + 1);
    selected.push(picked);
  }

  // Anti-lost-in-the-middle packing: place #1 at start, #2 at end, #3..N alternating inside
  if (selected.length >= 4) {
    const packed: typeof selected = new Array(selected.length);
    let left = 0;
    let right = selected.length - 1;
    for (let i = 0; i < selected.length; i++) {
      if (i % 2 === 0) packed[left++] = selected[i];
      else packed[right--] = selected[i];
    }
    return packed.map(({ vec: _v, ...rest }) => rest);
  }

  return selected.map(({ vec: _v, ...rest }) => rest);
}

function extractBestWindow(text: string, qStems: string[], maxLen = 340): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sents = splitSentences(clean);
  if (sents.length <= 1) return `${clean.slice(0, maxLen)}…`;
  let best = sents[0];
  let bestScore = -1;
  for (const s of sents) {
    const stems = new Set(tokenizeV2(s, false).map(stemTokenV2));
    let hit = 0;
    for (const q of qStems) if (stems.has(q)) hit += 1;
    const score = hit + (s.length > 50 && s.length < 280 ? 0.2 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best.length > maxLen ? `${best.slice(0, maxLen)}…` : best;
}

/**
 * Graph-based TextRank extractive summarizer (runs 100% locally in milliseconds).
 */
export function textRankSummarize(
  text: string,
  opts: { maxSentences?: number; queryHint?: string } = {}
): { summary: string; keySentences: Array<{ text: string; score: number }>; keyTerms: string[] } {
  const sents = splitSentences(text).slice(0, 80);
  const maxS = Math.min(Math.max(opts.maxSentences ?? 4, 1), Math.max(1, sents.length));
  if (sents.length === 0) return { summary: '', keySentences: [], keyTerms: [] };
  if (sents.length <= maxS) {
    return {
      summary: sents.join(' '),
      keySentences: sents.map((t, i) => ({ text: t, score: Number((1 - i * 0.05).toFixed(3)) })),
      keyTerms: topKeywords(text, 8),
    };
  }

  const vecs = sents.map((s) => embedText192(s));
  const qVec = opts.queryHint ? embedText192(opts.queryHint) : null;
  const n = sents.length;
  const scores = new Float64Array(n).fill(1 / n);
  const next = new Float64Array(n);
  const sim = Array.from({ length: n }, () => new Float64Array(n));
  const rowSum = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const s = Math.max(0, cosineSim(vecs[i], vecs[j]));
      if (s > 0.08) {
        sim[i][j] = s;
        sim[j][i] = s;
        rowSum[i] += s;
        rowSum[j] += s;
      }
    }
  }

  // Power iteration (14 rounds)
  const damp = 0.85;
  for (let iter = 0; iter < 14; iter++) {
    next.fill((1 - damp) / n);
    for (let i = 0; i < n; i++) {
      if (rowSum[i] <= 0) continue;
      for (let j = 0; j < n; j++) {
        if (sim[i][j] > 0) next[j] += damp * scores[i] * (sim[i][j] / rowSum[i]);
      }
    }
    for (let i = 0; i < n; i++) scores[i] = next[i];
  }

  const ranked = sents.map((text, idx) => {
    const posBoost = idx === 0 ? 0.06 : idx === n - 1 ? 0.03 : 0;
    const qBoost = qVec ? Math.max(0, cosineSim(vecs[idx], qVec)) * 0.25 : 0;
    const lenPenalty = text.length < 30 ? -0.05 : 0;
    return { idx, text, score: scores[idx] + posBoost + qBoost + lenPenalty };
  });

  const top = [...ranked]
    .sort((a, b) => b.score - a.score)
    .slice(0, maxS)
    .sort((a, b) => a.idx - b.idx);

  return {
    summary: top.map((t) => t.text).join(' '),
    keySentences: top.map((t) => ({ text: t.text, score: Number(t.score.toFixed(3)) })),
    keyTerms: topKeywords(text, 8),
  };
}

const GENERIC_KEYWORD_STOP = new Set([
  'source', 'sources', 'note', 'notes', 'page', 'pages', 'section', 'sections', 'format',
  'table', 'column', 'columns', 'row', 'rows', 'text', 'content', 'item', 'items', 'block',
  'blocks', 'click', 'open', 'using', 'used', 'also', 'into', 'from', 'with', 'that', 'this',
  'your', 'more', 'most', 'only', 'than', 'then', 'when', 'where', 'what', 'which', 'their',
  'about', 'after', 'before', 'between', 'during', 'through', 'without', 'within', 'example',
  'feature', 'features', 'option', 'options', 'capability', 'value', 'values', 'label', 'labels',
  'http', 'https', 'www', 'com', 'org', 'net', 'true', 'false', 'null', 'none', 'data', 'list',
]);

export function topKeywords(text: string, limit = 8): string[] {
  const tokens = tokenizeV2(text, false).filter(
    (t) => !/^\d+$/.test(t) && t.length >= 4 && !GENERIC_KEYWORD_STOP.has(t)
  );
  const counts = new Map<string, number>();
  for (const t of tokens) counts.set(t, (counts.get(t) || 0) + 1);
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([w]) => w);
}

/**
 * Local extractive Q&A with exact citation locking and calibrated confidence (0..1).
 */
export function extractiveQa(
  question: string,
  chunks: V2SourceChunk[],
  noteContext: string | undefined,
  ontology: ConceptOntology,
  bm25Weight = 0.58,
  opts: { strictSourcesOnly?: boolean } = {}
): {
  answer: string;
  confidence: number;
  citations: V2Citation[];
  citationSpans: V2CitationSpan[];
  followUps: string[];
  matchedTerms: string[];
  missingEvidence: boolean;
  abstentionActions: V2AbstentionAction[];
  provenanceBadge: 'grounded_sources' | 'extractive_local' | 'abstained';
} {
  const combined: V2SourceChunk[] = [...chunks];
  const includeActiveNote = !(opts.strictSourcesOnly && chunks.length > 0);
  if (includeActiveNote && noteContext && noteContext.trim().length > 20) {
    combined.push({
      sourceId: 'active_note',
      sourceTitle: 'Active Open Note',
      location: 'Note Content',
      text: noteContext.slice(0, 6000),
      kind: 'note',
      locator: 'active_note',
    });
  }

  const hits = hybridRetrieve(question, combined, ontology, { topK: 5, bm25Weight });
  const { expandedTerms, matchedDomains } = ontology.expandQuery(question);

  if (hits.length === 0) {
    return {
      answer: opts.strictSourcesOnly
        ? 'Insufficient evidence in your selected sources (Strict Sources Only is ON). Choose one of the actions below:'
        : 'I could not find grounded evidence for that question in your selected sources or open note. Add relevant sources, broaden your terms, or choose one of the actions below:',
      confidence: 0.16,
      citations: [],
      citationSpans: [],
      followUps: [
        'Summarize my open note instead',
        'Enable Web Search to look this up online',
        'List topics covered in my sources',
      ],
      matchedTerms: [],
      missingEvidence: true,
      abstentionActions: EXACT_ABSTENTION_ACTIONS,
      provenanceBadge: 'abstained',
    };
  }

  // Score individual sentences across top retrieved hits
  const qStems = new Set(tokenizeV2(question, false).map(stemTokenV2));
  const qVec = embedText192(`${question} ${expandedTerms.slice(0, 5).join(' ')}`, ontology);
  const sentPool: Array<{ sent: string; score: number; hit: V2SearchHit; raw?: V2SourceChunk; startOffset: number; endOffset: number }> = [];

  for (const h of hits) {
    const rawChunk = combined.find((c) => c.sourceId === h.sourceId && c.location === h.location);
    const baseText = rawChunk?.text || h.snippet;
    const sents = splitSentences(baseText).slice(0, 20);
    let cursor = 0;
    for (const s of sents) {
      const idx = baseText.indexOf(s, cursor);
      const startOffset = idx >= 0 ? idx : cursor;
      const endOffset = startOffset + s.length;
      cursor = endOffset;
      const stems = new Set(tokenizeV2(s, false).map(stemTokenV2));
      let overlap = 0;
      for (const qs of qStems) if (stems.has(qs)) overlap += 1;
      const frac = qStems.size > 0 ? overlap / qStems.size : 0;
      const vSim = Math.max(0, cosineSim(qVec, embedText192(s)));
      const score = frac * 0.55 + vSim * 0.35 + h.score * 0.25 + (detectFormula(s) ? 0.08 : 0);
      sentPool.push({ sent: s, score, hit: h, raw: rawChunk, startOffset, endOffset });
    }
  }

  sentPool.sort((a, b) => b.score - a.score);

  const chosen: typeof sentPool = [];
  const seen = new Set<string>();
  for (const item of sentPool) {
    const sig = normalizeText(item.sent).slice(0, 60);
    if (seen.has(sig)) continue;
    seen.add(sig);
    chosen.push(item);
    if (chosen.length >= 4) break;
  }

  const citations: V2Citation[] = [];
  const citationSpans: V2CitationSpan[] = [];
  const citeIdx = new Map<string, number>();
  const bullets = chosen.map((c) => {
    const key = `${c.hit.sourceId}::${c.hit.location}`;
    let num = citeIdx.get(key);
    const citeObj: V2Citation = {
      sourceId: c.hit.sourceId,
      sourceTitle: c.hit.sourceTitle,
      location: c.hit.location,
      excerpt: c.sent.slice(0, 260),
      score: Number(c.score.toFixed(3)),
      kind: c.raw?.kind,
      offsets: { start: c.startOffset, end: c.endOffset },
      hash: c.raw?.hash,
    };
    if (!num) {
      citations.push(citeObj);
      num = citations.length;
      citeIdx.set(key, num);
    }
    citationSpans.push({
      claim: c.sent,
      citations: [citeObj],
      startOffset: c.startOffset,
      endOffset: c.endOffset,
    });
    return `${c.sent} [${num}]`;
  });

  const topScore = chosen[0]?.score || 0.2;
  const confidence = Math.max(0.22, Math.min(0.95, topScore * 1.12));
  const missingThreshold = opts.strictSourcesOnly ? 0.48 : 0.36;
  const missingEvidence = confidence < missingThreshold;
  const domainHint = matchedDomains[0] ? ` (${matchedDomains[0].replace('_', ' ')})` : '';
  const kw = topKeywords(chosen.map((c) => c.sent).join(' '), 3);

  const answer = missingEvidence && opts.strictSourcesOnly
    ? [
        'Insufficient direct evidence in your selected sources (Strict Sources Only is ON). Closest matches found:',
        '',
        ...bullets.slice(0, 2).map((b) => `- ${b}`),
      ].join('\n')
    : [
        `Based on your grounded workspace${domainHint}:`,
        '',
        ...bullets.map((b) => `- ${b}`),
      ].join('\n');

  const followUps = [
    kw[0] ? `Explain ${kw[0]} in simpler terms` : 'Explain this more simply',
    kw[1] ? `Create 5 flashcards on ${kw[1]}` : 'Generate flashcards from this',
    'Check my sources for contradictions',
  ];

  return {
    answer,
    confidence: Number(confidence.toFixed(3)),
    citations,
    citationSpans,
    followUps,
    matchedTerms: Array.from(new Set(hits.flatMap((h) => h.matchedTerms))).slice(0, 8),
    missingEvidence,
    abstentionActions: missingEvidence ? EXACT_ABSTENTION_ACTIONS : [],
    provenanceBadge: missingEvidence ? 'abstained' : citations.length > 0 ? 'grounded_sources' : 'extractive_local',
  };
}

/**
 * Local Cross-Source Synthesis, Numerical Mismatch & Contradiction Auditor.
 */
export function auditContradictions(
  query: string,
  chunks: V2SourceChunk[],
  ontology: ConceptOntology
): V2ContradictionReport {
  const hits = hybridRetrieve(query, chunks, ontology, { topK: 12 });
  if (hits.length === 0) {
    return {
      overview: 'No matching passages found to audit for agreements or contradictions.',
      confidence: 'low',
      clusters: [],
      agreements: [],
      contradictions: [],
      gaps: [`No passages matched "${query}". Add more sources or broaden search terms.`],
      followUpQueries: ['Summarize available sources', 'Broaden query terms'],
    };
  }

  // Group hits by dominant keyword topic
  const topicBuckets = new Map<string, V2SearchHit[]>();
  for (const h of hits) {
    const kws = topKeywords(h.snippet, 1);
    const topic = kws[0] ? kws[0].charAt(0).toUpperCase() + kws[0].slice(1) : 'Core Evidence';
    const arr = topicBuckets.get(topic) || [];
    arr.push(h);
    topicBuckets.set(topic, arr);
  }

  const clusters = Array.from(topicBuckets.entries())
    .slice(0, 4)
    .map(([topic, items]) => ({
      topic,
      synthesis: textRankSummarize(items.map((x) => x.snippet).join(' '), { maxSentences: 2 }).summary,
      refs: items.slice(0, 3).map((x) => `${x.sourceTitle} (${x.location})`),
    }));

  const negationRe = /\b(not|never|no longer|fails? to|cannot|does not|contrary|however|whereas|disagree|refute|false|incorrect)\b/i;

  const extractComparableNumbers = (text: string): string[] => {
    // Strip structural locator references so "Page 2: ATP yields 30" vs "Page 5: ATP yields 30" is NOT a contradiction
    const scrubbed = text
      .replace(/\b(?:page|pg|p|section|sec|chapter|ch|figure|fig|table|tbl|line|ln|slide|verse|step|item)\.?\s*#?\d+(?:\.\d+)?/gi, ' ')
      .replace(/\[\d+\]/g, ' ');
    const matches = scrubbed.match(/\b\d+(?:\.\d+)?(?:\s*(?:%|atp|kg|g|mg|ml|l|km|cm|mm|m|ms|s|min|hr|h|hz|khz|mhz|ghz|kb|mb|gb|tb|pa|kpa|bar|atm|psi|ev|j|kj|cal|kcal|w|kw|v|mv|a|ma|°c|°f|k|mol|usd|inr|rs))?\b/gi) || [];
    return matches.map((n) => n.trim().toLowerCase().replace(/\s+/g, ''));
  };

  const agreements: string[] = [];
  const contradictions: V2ContradictionReport['contradictions'] = [];

  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const a = hits[i];
      const b = hits[j];
      if (a.sourceId === b.sourceId) continue;

      const shared = a.matchedTerms.filter((t) => b.matchedTerms.includes(t));
      const aNeg = negationRe.test(a.snippet);
      const bNeg = negationRe.test(b.snippet);
      const aNums = extractComparableNumbers(a.snippet);
      const bNums = extractComparableNumbers(b.snippet);
      const hasSharedNumber = aNums.some((n) => bNums.includes(n));
      const firstMismatchA = aNums.find((n) => !bNums.includes(n));
      const firstMismatchB = bNums.find((n) => !aNums.includes(n));

      if (shared.length >= 1 && aNeg !== bNeg && contradictions.length < 4) {
        contradictions.push({
          issue: `Potential polarity disagreement regarding "${shared.join(', ')}" — one passage uses negating/contrasting framing while the other affirms.`,
          sources: [`${a.sourceTitle} (${a.location})`, `${b.sourceTitle} (${b.location})`],
          severity: 'medium',
        });
      } else if (
        shared.length >= 1 &&
        firstMismatchA &&
        firstMismatchB &&
        !hasSharedNumber &&
        contradictions.length < 4
      ) {
        contradictions.push({
          issue: `Numerical discrepancy around "${shared[0]}": ${firstMismatchA} vs ${firstMismatchB}. Verify units, timeframe, or assumptions.`,
          sources: [`${a.sourceTitle} (${a.location})`, `${b.sourceTitle} (${b.location})`],
          severity: 'high',
        });
      } else if (shared.length >= 2 && aNeg === bNeg && agreements.length < 4) {
        agreements.push(
          `${a.sourceTitle} and ${b.sourceTitle} align on "${shared.slice(0, 3).join(', ')}".`
        );
      }
    }
  }

  const { expandedTerms } = ontology.expandQuery(query);
  const allTextLower = hits.map((h) => h.snippet.toLowerCase()).join(' ');
  const uncovered = expandedTerms.filter((t) => !allTextLower.includes(t.toLowerCase())).slice(0, 3);
  const gaps = uncovered.length > 0
    ? [`Related concepts not yet covered in matched passages: ${uncovered.join(', ')}.`]
    : ['No major lexical concept gaps detected among the expanded terms.'];

  const uniqSources = new Set(hits.map((h) => h.sourceId)).size;
  const confidence: 'high' | 'medium' | 'low' =
    hits.length >= 4 && uniqSources >= 2 ? 'high' : hits.length >= 2 ? 'medium' : 'low';

  return {
    overview: `Audited ${hits.length} passage(s) across ${uniqSources} source(s) locally. Found ${agreements.length} alignment(s) and ${contradictions.length} potential tension(s).`,
    confidence,
    clusters,
    agreements,
    contradictions,
    gaps,
    followUpQueries: [
      uncovered[0] ? `Find evidence for ${uncovered[0]}` : 'Compare assumptions across sources',
      'Summarize only high-confidence findings',
      'Generate exam questions on the tensions',
    ],
  };
}

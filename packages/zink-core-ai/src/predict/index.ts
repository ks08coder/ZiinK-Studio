/**
 * @zink/core-ai — Anti-Repetition Prediction & Blending Engine
 * --------------------------------------------------------------
 * Kills echoing (headings, /ask, ??, citations, already-emitted spans),
 * applies no-repeat 3/4-gram blocking, presence/frequency decay,
 * repetition penalty (1.05–1.20), smoothed 4->3->2 n-gram backoff,
 * and distinct-2 / distinct-3 diversity checks.
 */

import type { IntentKind, PredictionTelemetry, WinnerSource } from '../schemas/index.ts';
import { computeNoteEchoRate } from '../verify/index.ts';

const BOILERPLATE_UNIT_RE =
  /verify\s+boundary\s+conditions|track\s+units|test\s+with\s+a\s+simple\s+numerical\s+example/i;

const COMMAND_OR_QUESTION_LINE_RE =
  /^\s*(?:\/ask|\/answer|\?\?|->\s*ai|::)\b|\?\s*["')\]}]*$/i;

const CITATION_TAG_RE = /\[\d+\]/g;
const HEADING_LINE_RE = /^\s*#{1,6}\s+(.+)$/;
const CHECKLIST_PREFIX_RE = /^\s*[-*+]\s*\[[ xX]\]\s*/;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'was',
  'were', 'have', 'has', 'had', 'not', 'but', 'can', 'will', 'all', 'its',
  'one', 'two', 'more', 'also', 'such', 'than', 'then', 'when', 'been',
]);

export interface SanitizedContext {
  /** Headings kept strictly as topic metadata — NEVER emitted as prediction candidates. */
  topicHeadings: string[];
  /** Clean declarative prose lines free of headings, /ask, ??, citations, and duplicates. */
  cleanSentences: string[];
  /** Tokens extracted strictly from clean declarative sentences. */
  cleanTokens: string[];
  /** Count of excluded noisy/command/heading/citation spans. */
  excludedLineCount: number;
}

export interface PredictionCandidate {
  text: string;
  source: Exclude<WinnerSource, 'blocked'>;
  rawScore: number;
  adjustedScore: number;
  distinct2: number;
  distinct3: number;
}

export interface PredictionOutput {
  completion: string;
  telemetry: PredictionTelemetry;
  topicHeadings: string[];
  rankedCandidates: PredictionCandidate[];
}

export function tokenizeSimple(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(CITATION_TAG_RE, ' ')
    .replace(/[^\p{L}\p{N}_'-]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function buildNgramSet(tokens: string[], n: number): Set<string> {
  const set = new Set<string>();
  if (tokens.length < n) return set;
  for (let i = 0; i <= tokens.length - n; i++) {
    set.add(tokens.slice(i, i + n).join(' '));
  }
  return set;
}

export function computeDistinctN(tokens: string[], n: number): number {
  if (tokens.length < n) return tokens.length > 0 ? 1 : 0;
  const total = tokens.length - n + 1;
  const uniq = new Set<string>();
  for (let i = 0; i < total; i++) {
    uniq.add(tokens.slice(i, i + n).join(' '));
  }
  return Number((uniq.size / total).toFixed(3));
}

export function hasConsecutiveDuplicateWord(text: string): boolean {
  const toks = tokenizeSimple(text);
  for (let i = 1; i < toks.length; i++) {
    if (toks[i].length >= 2 && toks[i] === toks[i - 1]) return true;
  }
  return false;
}

/**
 * Strips headings (kept as topic metadata only), /ask, ??, citations ([1]),
 * inline transform triggers, and duplicate lines from the prediction pool.
 */
export function sanitizePredictionContext(noteContext?: string, activeLine?: string): SanitizedContext {
  const topicHeadings: string[] = [];
  const cleanSentences: string[] = [];
  const seenLines = new Set<string>();
  const activeNorm = String(activeLine || '').trim().toLowerCase().replace(CITATION_TAG_RE, '').trim();
  let excludedLineCount = 0;

  if (!noteContext || !noteContext.trim()) {
    return { topicHeadings, cleanSentences, cleanTokens: [], excludedLineCount: 0 };
  }

  for (const rawLine of noteContext.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const headingMatch = HEADING_LINE_RE.exec(trimmed);
    if (headingMatch) {
      const cleanHeading = headingMatch[1].replace(CITATION_TAG_RE, '').trim();
      if (cleanHeading) topicHeadings.push(cleanHeading);
      excludedLineCount += 1;
      continue;
    }

    if (COMMAND_OR_QUESTION_LINE_RE.test(trimmed)) {
      excludedLineCount += 1;
      continue;
    }

    // Strip checklist prefix and citation markers like [1], [2]
    const cleanedLine = trimmed
      .replace(CHECKLIST_PREFIX_RE, '')
      .replace(CITATION_TAG_RE, '')
      .replace(/^>\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanedLine || cleanedLine.length < 18) {
      excludedLineCount += 1;
      continue;
    }

    // Split declarative lines into individual sentences and skip any ending in '?'
    const parts = cleanedLine.split(/(?<=[.!?])\s+/);
    for (const part of parts) {
      const s = part.trim();
      const sLow = s.toLowerCase();
      if (s.length < 16 || s.endsWith('?') || COMMAND_OR_QUESTION_LINE_RE.test(s) || BOILERPLATE_UNIT_RE.test(s)) {
        excludedLineCount += 1;
        continue;
      }
      if (activeNorm && (sLow === activeNorm || (sLow.length > 0 && activeNorm.length >= 16 && sLow.includes(activeNorm) && sLow.length - activeNorm.length < 14))) {
        excludedLineCount += 1;
        continue;
      }
      if (seenLines.has(sLow)) {
        excludedLineCount += 1;
        continue;
      }
      seenLines.add(sLow);
      cleanSentences.push(s);
    }
  }

  const cleanTokens = cleanSentences.flatMap((s) => tokenizeSimple(s));
  return { topicHeadings, cleanSentences, cleanTokens, excludedLineCount };
}

interface NgramBackoffIndex {
  four: Map<string, Map<string, number>>;
  tri: Map<string, Map<string, number>>;
  bi: Map<string, Map<string, number>>;
}

function addNgramCount(map: Map<string, Map<string, number>>, key: string, next: string): void {
  let inner = map.get(key);
  if (!inner) {
    inner = new Map<string, number>();
    map.set(key, inner);
  }
  inner.set(next, (inner.get(next) || 0) + 1);
}

function buildNgramBackoffIndex(sentences: string[]): NgramBackoffIndex {
  const idx: NgramBackoffIndex = {
    four: new Map(),
    tri: new Map(),
    bi: new Map(),
  };
  for (const s of sentences) {
    const toks = tokenizeSimple(s);
    for (let i = 0; i < toks.length - 1; i++) {
      addNgramCount(idx.bi, toks[i], toks[i + 1]);
      if (i >= 1) addNgramCount(idx.tri, `${toks[i - 1]} ${toks[i]}`, toks[i + 1]);
      if (i >= 2) addNgramCount(idx.four, `${toks[i - 2]} ${toks[i - 1]} ${toks[i]}`, toks[i + 1]);
    }
  }
  return idx;
}

/**
 * Generates a smoothed 4 -> 3 -> 2 n-gram backoff continuation (up to 7 words)
 * with no-repeat 3/4-gram blocking and presence/frequency decay on recent tokens.
 */
function decodeNgramBackoff(
  index: NgramBackoffIndex,
  prefixTokens: string[],
  blocked3: Set<string>,
  blocked4: Set<string>,
  recentFreq: Map<string, number>,
  repetitionPenalty: number
): { text: string; orderHit: number; repeatBlocked: number } | null {
  if (prefixTokens.length === 0) return null;
  const rolling = [...prefixTokens];
  const emitted: string[] = [];
  let maxOrderHit = 0;
  let repeatBlocked = 0;

  for (let step = 0; step < 7; step++) {
    const n = rolling.length;
    const candidates = new Map<string, { score: number; order: number }>();

    const applyLevel = (table: Map<string, Map<string, number>>, key: string, weight: number, order: number) => {
      const dist = table.get(key);
      if (!dist) return;
      for (const [tok, count] of dist.entries()) {
        const freq = recentFreq.get(tok) || 0;
        // Modest repetition penalty + presence decay keeps grammar natural while killing loops
        const penalty = freq > 0 ? Math.pow(repetitionPenalty, Math.min(4, freq)) : 1;
        const score = (count * weight) / penalty;
        const existing = candidates.get(tok);
        if (!existing || score > existing.score) {
          candidates.set(tok, { score, order });
        }
      }
    };

    if (n >= 3) applyLevel(index.four, `${rolling[n - 3]} ${rolling[n - 2]} ${rolling[n - 1]}`, 4.0, 4);
    if (n >= 2) applyLevel(index.tri, `${rolling[n - 2]} ${rolling[n - 1]}`, 2.2, 3);
    if (n >= 1) applyLevel(index.bi, rolling[n - 1], 1.0, 2);

    const ranked = Array.from(candidates.entries()).sort((a, b) => b[1].score - a[1].score);
    let chosen: { tok: string; order: number } | null = null;
    for (const [tok, meta] of ranked) {
      if (rolling[n - 1] === tok) {
        repeatBlocked += 1;
        continue;
      }
      const next3 = [...rolling.slice(-2), tok].join(' ');
      const next4 = [...rolling.slice(-3), tok].join(' ');
      if ((rolling.length >= 2 && blocked3.has(next3)) || (rolling.length >= 3 && blocked4.has(next4))) {
        repeatBlocked += 1;
        continue;
      }
      chosen = { tok, order: meta.order };
      break;
    }
    if (!chosen) break;

    if (rolling.length >= 2) blocked3.add([...rolling.slice(-2), chosen.tok].join(' '));
    if (rolling.length >= 3) blocked4.add([...rolling.slice(-3), chosen.tok].join(' '));
    recentFreq.set(chosen.tok, (recentFreq.get(chosen.tok) || 0) + 1);
    rolling.push(chosen.tok);
    emitted.push(chosen.tok);
    if (chosen.order > maxOrderHit) maxOrderHit = chosen.order;
  }

  if (emitted.length < 2) return null;
  return { text: `${emitted.join(' ')}.`, orderHit: maxOrderHit, repeatBlocked };
}

function buildDomainClauseCandidates(
  active: string,
  intent: IntentKind,
  topicHeadings: string[]
): Array<{ text: string; source: 'neural' | 'fallback'; rawScore: number }> {
  const lower = active.toLowerCase();
  const topicBlob = `${lower} ${topicHeadings.join(' ').toLowerCase()}`;
  const out: Array<{ text: string; source: 'neural' | 'fallback'; rawScore: number }> = [];

  if (intent === 'checklist') {
    if (lower.includes('test') || lower.includes('verify')) {
      out.push({ text: 'and record pass/fail evidence covering edge cases.', source: 'neural', rawScore: 0.92 });
    } else if (lower.includes('review') || lower.includes('read')) {
      out.push({ text: 'and capture open questions for the next review pass.', source: 'neural', rawScore: 0.9 });
    } else if (lower.includes('fix') || lower.includes('bug')) {
      out.push({ text: 'and add a regression check so the issue cannot return.', source: 'neural', rawScore: 0.92 });
    } else if (lower.includes('ship') || lower.includes('deploy')) {
      out.push({ text: 'and confirm rollback steps plus smoke checks.', source: 'neural', rawScore: 0.9 });
    }
    out.push({ text: 'and mark the expected outcome before moving on.', source: 'fallback', rawScore: 0.55 });
    return out;
  }

  if (intent === 'sql') {
    if (/\bselect\b/i.test(active) && !/\bfrom\b/i.test(active)) {
      out.push({ text: 'FROM table_name WHERE active = true LIMIT 50;', source: 'neural', rawScore: 0.96 });
    } else if (/\bfrom\b/i.test(active) && !/\bwhere\b/i.test(active)) {
      out.push({ text: 'WHERE created_at >= CURRENT_DATE ORDER BY id DESC LIMIT 50;', source: 'neural', rawScore: 0.95 });
    } else if (/\bwhere\b/i.test(active) && !/\bgroup by|\border by|\blimit\b/i.test(active)) {
      out.push({ text: 'ORDER BY id DESC LIMIT 50;', source: 'neural', rawScore: 0.94 });
    } else if (/\binsert\s+into\b/i.test(active) && !/\bvalues\b/i.test(active)) {
      out.push({ text: 'VALUES (?, ?);', source: 'neural', rawScore: 0.95 });
    } else if (/\bupdate\s+\w+\s+set\b/i.test(active) && !/\bwhere\b/i.test(active)) {
      out.push({ text: 'WHERE id = ?;', source: 'neural', rawScore: 0.95 });
    }
    out.push({ text: ';', source: 'fallback', rawScore: 0.4 });
    return out;
  }

  if (intent === 'code') {
    if (/^\s*def\s+\w+\(/.test(active) && !active.endsWith(':')) {
      out.push({ text: '):', source: 'neural', rawScore: 0.96 });
    } else if (/^\s*def\s+/.test(active)) {
      out.push({ text: '\n  """Implement logic and return validated output."""\n  raise NotImplementedError', source: 'neural', rawScore: 0.94 });
    } else if (/\basync\s+function\b|\bfunction\b/.test(active) && !active.includes('{')) {
      out.push({ text: ' {\n  return null;\n}', source: 'neural', rawScore: 0.94 });
    } else if (/\bconst\s+\w+\s*=\s*\(.*\)\s*=>\s*$/.test(active)) {
      out.push({ text: '{\n  return null;\n};', source: 'neural', rawScore: 0.94 });
    } else if (/\b(?:if|for)\s*\([^)]*\)\s*$/.test(active)) {
      out.push({ text: ' {\n  \n}', source: 'neural', rawScore: 0.93 });
    } else if (/\breturn\s*$/.test(active)) {
      out.push({ text: ' result;', source: 'neural', rawScore: 0.92 });
    }
    out.push({ text: '// validate inputs and handle edge cases', source: 'fallback', rawScore: 0.45 });
    return out;
  }

  if (intent === 'math_derivation') {
    if (/[=]$/.test(active)) return [{ text: ' ', source: 'neural', rawScore: 0.95 }];
    if (/\b(f\s*=\s*m\s*\*?\s*a|force)\b/i.test(lower)) {
      out.push({ text: '— keep force in newtons (N), mass in kg, and acceleration in m/s².', source: 'neural', rawScore: 0.92 });
    } else if (/\b(e\s*=\s*m\s*\*?\s*c\^?2)\b/i.test(lower)) {
      out.push({ text: '— track energy in joules (J) with c ≈ 3.00×10⁸ m/s.', source: 'neural', rawScore: 0.92 });
    }
    out.push({ text: '— keep units consistent and check boundary conditions after simplifying.', source: 'fallback', rawScore: 0.72 });
    return out;
  }

  // Dangling connectors
  if (/\b(because|since)\s*$/i.test(active)) {
    out.push({ text: 'the underlying driver shifts the observed outcome under those constraints.', source: 'neural', rawScore: 0.88 });
  } else if (/\b(therefore|thus|consequently)\s*$/i.test(active)) {
    out.push({ text: 'the next step follows directly from the evidence stated above.', source: 'neural', rawScore: 0.88 });
  } else if (/\b(however|although|while|whereas)\s*$/i.test(active)) {
    out.push({ text: 'the opposite trend emerges once the limiting assumptions are relaxed.', source: 'neural', rawScore: 0.87 });
  } else if (/\b(such as|for example|including|namely)\s*$/i.test(active)) {
    out.push({ text: 'measurable trade-offs, concrete mechanisms, and real-world cases.', source: 'neural', rawScore: 0.87 });
  } else if (/\b(is|are|refers to|means|represents)\s*$/i.test(active)) {
    out.push({ text: 'a structured property shaped by how system components interact over time.', source: 'neural', rawScore: 0.86 });
  } else if (/\b(of|to|in|for|with|by|from|on|at)\s*$/i.test(active)) {
    out.push({ text: 'the core mechanism described in this section.', source: 'neural', rawScore: 0.82 });
  }

  // Domain-matched neural/clause continuations (uses topicHeadings safely as metadata!)
  if (/\b(entropy|gibbs|enthalpy|thermodynamic|spontaneous|heat|carnot)\b/.test(topicBlob)) {
    out.push({
      text: 'reflecting how energy disperses across accessible microstates at constant temperature and pressure.',
      source: 'neural',
      rawScore: 0.89,
    });
  } else if (/\b(chemistry|reaction|acid|base|molecule|atom|bond|molar)\b/.test(topicBlob)) {
    out.push({
      text: 'driven by electron exchange, bond enthalpy, and shifts in molecular stability.',
      source: 'neural',
      rawScore: 0.86,
    });
  } else if (/\b(cell|dna|rna|protein|enzyme|gene|mitosis|photosynthesis)\b/.test(topicBlob)) {
    out.push({
      text: 'regulated through specialized cellular pathways that maintain internal balance.',
      source: 'neural',
      rawScore: 0.86,
    });
  } else if (/\b(algorithm|cache|latency|database|api|server|network|thread|queue)\b/.test(topicBlob)) {
    out.push({
      text: 'balancing throughput, predictability, and graceful recovery under load.',
      source: 'neural',
      rawScore: 0.86,
    });
  } else if (/\b(history|war|treaty|empire|revolution|century)\b/.test(topicBlob)) {
    out.push({
      text: 'shaped by shifting alliances, economic strain, and competing political goals.',
      source: 'neural',
      rawScore: 0.85,
    });
  }

  if (/[.!]\s*$/.test(active)) {
    out.push({
      text: 'In practice, the clearest check compares the predicted trend against a concrete observation.',
      source: 'fallback',
      rawScore: 0.58,
    });
  } else {
    out.push({
      text: 'building directly on the core relationship introduced earlier in this passage.',
      source: 'fallback',
      rawScore: 0.54,
    });
  }

  return out;
}

/**
 * Checks whether a candidate echoes the immediate prefix, heading metadata,
 * or repeats any 3/4-gram already present in the active window.
 */
function isEchoOrRepeat(
  candidate: string,
  activeLow: string,
  topicHeadings: string[],
  blocked3: Set<string>,
  blocked4: Set<string>,
  intent: IntentKind
): { echo: boolean; repeat: boolean } {
  const cClean = candidate.trim();
  const cLow = cClean.toLowerCase();
  if (!cClean) return { echo: false, repeat: false };

  // Never echo markdown headings, /ask, ??, or citation tags
  if (/^\s*#{1,6}\s|^\s*(\/ask|\?\?|\/answer)\b|\[\d+\]/i.test(cClean)) {
    return { echo: true, repeat: false };
  }
  for (const h of topicHeadings) {
    const hLow = h.toLowerCase();
    if (hLow.length >= 6 && cLow.includes(hLow)) {
      return { echo: true, repeat: false };
    }
  }
  // Echo of immediate prefix
  if (activeLow.length >= 10 && (cLow === activeLow || cLow.startsWith(activeLow) || (cLow.length >= 12 && activeLow.includes(cLow)))) {
    return { echo: true, repeat: false };
  }
  if (intent !== 'code' && intent !== 'sql' && intent !== 'math_derivation') {
    if (hasConsecutiveDuplicateWord(cClean)) {
      return { echo: false, repeat: true };
    }
    const cToks = tokenizeSimple(cClean);
    for (let i = 0; i <= cToks.length - 3; i++) {
      if (blocked3.has(cToks.slice(i, i + 3).join(' '))) {
        return { echo: false, repeat: true };
      }
    }
    for (let i = 0; i <= cToks.length - 4; i++) {
      if (blocked4.has(cToks.slice(i, i + 4).join(' '))) {
        return { echo: false, repeat: true };
      }
    }
  }
  return { echo: false, repeat: false };
}

export interface PredictOptions {
  activeLine: string;
  intent: IntentKind;
  noteContext?: string;
  repetitionPenalty?: number;
  minDistinct2?: number;
  minDistinct3?: number;
}

export function predictNextClause(opts: PredictOptions): PredictionOutput {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const repetitionPenalty = Math.max(1.05, Math.min(1.2, opts.repetitionPenalty ?? 1.12));
  const minDistinct2 = opts.minDistinct2 ?? 0.65;
  const minDistinct3 = opts.minDistinct3 ?? 0.65;

  if (opts.intent === 'question_qa') {
    return {
      completion: '',
      telemetry: {
        winnerSource: 'blocked',
        echoFilteredCount: 0,
        repeatBlockedCount: 0,
        distinct2: 0,
        distinct3: 0,
        repetitionPenalty,
        latencyMs: Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2)),
      },
      topicHeadings: [],
      rankedCandidates: [],
    };
  }

  const active = String(opts.activeLine || '').trim();
  const activeLow = active.toLowerCase();
  const sanitized = sanitizePredictionContext(opts.noteContext, active);
  let echoFilteredCount = sanitized.excludedLineCount;
  let repeatBlockedCount = 0;

  const prefixTokens = tokenizeSimple(active);
  const blocked3 = buildNgramSet(prefixTokens.slice(-40), 3);
  const blocked4 = buildNgramSet(prefixTokens.slice(-48), 4);
  const recentFreq = new Map<string, number>();
  for (const tok of prefixTokens.slice(-30)) {
    if (!STOP_WORDS.has(tok)) recentFreq.set(tok, (recentFreq.get(tok) || 0) + 1);
  }

  const pool: Array<{ text: string; source: Exclude<WinnerSource, 'blocked'>; rawScore: number }> = [];

  // Source 1: Clean workspace 2-gram / clause continuation (prose only)
  if (opts.intent === 'definition_prose' && prefixTokens.length >= 2) {
    const tail2 = prefixTokens.slice(-2).join(' ');
    const contentKeywords = prefixTokens.filter((t) => t.length >= 4 && !STOP_WORDS.has(t));

    if (tail2.length >= 5) {
      for (const s of sanitized.cleanSentences) {
        const idx = s.toLowerCase().indexOf(tail2);
        if (idx >= 0) {
          const after = s.slice(idx + tail2.length).trim().replace(/^[,;:\-–—]+/, '').trim();
          if (after.length >= 10 && after.length <= 150) {
            pool.push({ text: after, source: 'workspace', rawScore: 1.04 });
          }
        }
      }
    }

    if (contentKeywords.length > 0) {
      let bestScore = 0;
      let bestSentence = '';
      for (const s of sanitized.cleanSentences) {
        const ls = s.toLowerCase();
        let score = 0;
        for (const kw of contentKeywords) {
          if (ls.includes(kw)) score += kw.length >= 6 ? 2 : 1;
        }
        if (score > bestScore) {
          bestScore = score;
          bestSentence = s;
        }
      }
      if (bestScore >= 2 && bestSentence) {
        const clipped = bestSentence.length > 125 ? `${bestSentence.slice(0, 122).trim()}…` : bestSentence;
        pool.push({
          text: `— connecting to ${clipped.charAt(0).toLowerCase()}${clipped.slice(1)}`,
          source: 'workspace',
          rawScore: 0.88,
        });
      }
    }
  }

  // Source 2: Smoothed 4 -> 3 -> 2 n-gram backoff (prose only)
  if (opts.intent === 'definition_prose' && sanitized.cleanSentences.length > 0) {
    const index = buildNgramBackoffIndex(sanitized.cleanSentences);
    const ng = decodeNgramBackoff(
      index,
      prefixTokens,
      new Set(blocked3),
      new Set(blocked4),
      new Map(recentFreq),
      repetitionPenalty
    );
    if (ng) {
      repeatBlockedCount += ng.repeatBlocked;
      pool.push({
        text: ng.text,
        source: 'ngram',
        rawScore: ng.orderHit >= 4 ? 0.93 : ng.orderHit === 3 ? 0.9 : 0.84,
      });
    }
  }

  // Source 3: Neural / mode-aware structured clause & fallback candidates
  pool.push(...buildDomainClauseCandidates(active, opts.intent, sanitized.topicHeadings));

  // Filter echoes, repeats, and boilerplate; apply two-signal scoring + diversity floor
  const ranked: PredictionCandidate[] = [];
  let anyNoteBiasCapped = false;
  for (const cand of pool) {
    const text = cand.text.trim();
    if (!text) continue;
    if (opts.intent !== 'math_derivation' && BOILERPLATE_UNIT_RE.test(text)) {
      echoFilteredCount += 1;
      continue;
    }
    const check = isEchoOrRepeat(text, activeLow, sanitized.topicHeadings, blocked3, blocked4, opts.intent);
    if (check.echo) {
      echoFilteredCount += 1;
      continue;
    }
    if (check.repeat) {
      repeatBlockedCount += 1;
      continue;
    }
    const toks = tokenizeSimple(text);
    const d2 = computeDistinctN(toks, 2);
    const d3 = computeDistinctN(toks, 3);
    if (opts.intent === 'definition_prose' && toks.length >= 4 && (d2 < minDistinct2 || (toks.length >= 5 && d3 < minDistinct3))) {
      repeatBlockedCount += 1;
      continue;
    }
    // Apply modest repetition penalty for overlap with recent non-stop tokens
    let overlapCount = 0;
    for (const t of toks) {
      if (!STOP_WORDS.has(t) && (recentFreq.get(t) || 0) > 0) overlapCount += 1;
    }
    // Two-signal scoring (clean domain prior + CAPPED active-note bias to stop note-parrot collapse)
    const domainPrior =
      cand.source === 'neural' ? 0.62 : cand.source === 'ngram' ? 0.56 : cand.source === 'workspace' ? 0.52 : 0.42;
    const rawNoteBias = cand.source === 'workspace' ? Math.min(0.45, cand.rawScore * 0.45) : Math.min(0.32, cand.rawScore * 0.35);
    const cappedNoteBias = Math.min(0.38, rawNoteBias);
    const noteBiasCapped = rawNoteBias > 0.38;
    const blendedScore = Math.min(1, domainPrior + cappedNoteBias);
    const penaltyFactor = overlapCount > 0 ? Math.pow(repetitionPenalty, Math.min(3, overlapCount)) : 1;
    const adjustedScore = Number(((blendedScore + (cand.source === 'workspace' && cand.rawScore >= 1.0 ? 0.14 : 0)) / penaltyFactor).toFixed(4));
    ranked.push({
      text: cand.text,
      source: cand.source,
      rawScore: cand.rawScore,
      adjustedScore,
      distinct2: d2,
      distinct3: d3,
    });
    if (noteBiasCapped) anyNoteBiasCapped = true;
  }

  ranked.sort((a, b) => b.adjustedScore - a.adjustedScore);
  const winner = ranked[0];
  const noteEchoRate = winner ? computeNoteEchoRate(winner.text, opts.noteContext) : 0;
  const escalatedTier: 'local' | 'stronger' = !winner || winner.adjustedScore < 0.55 || noteEchoRate > 0 ? 'stronger' : 'local';
  const latencyMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2));

  return {
    completion: winner ? winner.text : '',
    telemetry: {
      winnerSource: winner ? winner.source : 'fallback',
      echoFilteredCount,
      repeatBlockedCount,
      distinct2: winner ? winner.distinct2 : 0,
      distinct3: winner ? winner.distinct3 : 0,
      repetitionPenalty,
      latencyMs,
      noteEchoRate,
      noteBiasCapped: anyNoteBiasCapped,
      escalatedTier,
    },
    topicHeadings: sanitized.topicHeadings,
    rankedCandidates: ranked.slice(0, 5),
  };
}

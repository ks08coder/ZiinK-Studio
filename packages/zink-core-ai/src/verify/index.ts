/**
 * @zink/core-ai — Hard Pre-Delivery Hallucination Enforcement Gates
 * -----------------------------------------------------------------
 * Enforces four deterministic runtime checks before any response or
 * citation reaches the editor (never relies on prompt wording alone):
 *   1. Factual / Domain Gate
 *   2. Faithfulness / Grounding Gate (atomic claim span entailment)
 *   3. Citation Registry Gate (chunkId + version + offset + quoteHash + substantive check)
 *   4. Reasoning & Unit Gate (quantitative claims require units / bounds or abstain)
 */

import {
  fnv64Hex,
  type AbstentionState,
  type HallucinationGateCheck,
  type HallucinationReport,
  type IndexedChunk,
  type IntentKind,
  type SpanCitation,
} from '../schemas/index.ts';
import { sanitizeForFence, tokenizeText } from '../context/index.ts';

const HEADING_ONLY_RE = /^\s*#{1,6}\s+.*$/;
const COMMAND_ONLY_RE = /^\s*(?:\/ask|\/answer|\?\?|->\s*ai|::)\b/i;
const CITATION_MARKER_RE = /\[(\d+)\]/g;
const FACTUAL_QUERY_RE =
  /\?\s*$|\b(?:what\s+(?:is|are|was|were|does|do|did)|define|explain|when\s+(?:was|did|is)|who\s+(?:is|was|invented|discovered)|formula\s+for|equation\s+for|derive|calculate)\b/i;

const UNIT_TOKEN_RE =
  /\b(?:kg|g|mg|ug|m|cm|mm|km|s|ms|min|hr|h|n|j|kj|w|kw|v|mv|a|ma|hz|khz|mhz|pa|kpa|atm|k|°c|°f|mol|mmol|l|ml|%|ohm|Ω|ev|rad|deg|inr|paise|usd|bps)\b/i;
const QUANT_EQUATION_RE =
  /(?:[a-z]\s*=\s*[-+]?\d|\b\d+(?:\.\d+)?\s*(?:=|≈|≤|≥|<|>|±)\s*[-+]?\d|\b(?:Δ[gs]|f\s*=\s*m|e\s*=\s*m\s*c|p\s*v\s*=))/i;
const DERIVATION_CHECK_RE =
  /\b(?:unit|units|kg|m\/s|joule|newton|kelvin|mol|boundary|limit|sign|positive|negative|constant|temperature|pressure|check|condition)\b/i;

/**
 * Returns true if text contains substantive declarative content (NOT just
 * markdown headings, `/ask` triggers, `??`, citation tags, or short stubs).
 */
export function isSubstantiveText(text: string): boolean {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let substantiveChars = 0;
  for (const line of lines) {
    if (HEADING_ONLY_RE.test(line)) continue;
    if (COMMAND_ONLY_RE.test(line)) continue;
    if (line.endsWith('?')) continue;
    const stripped = line
      .replace(/\[\d+\]/g, '')
      .replace(/^[-*+>\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped.length >= 16) {
      substantiveChars += stripped.length;
    }
  }
  return substantiveChars >= 16;
}

/**
 * Splits a candidate answer into atomic claim sentences (ignoring notice blockquotes & headers).
 */
export function decomposeAtomicClaims(answer: string): string[] {
  const out: string[] = [];
  for (const rawLine of String(answer || '').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('>')) continue; // structural notice blockquote
    if (/^(based on|summary from) your permitted sources:?$/i.test(trimmed)) continue;
    if (HEADING_ONLY_RE.test(trimmed)) continue;
    const cleaned = trimmed
      .replace(/^[-*+]\s+/, '')
      .replace(/\s*\([^)]*chars\s+\d+[–-]\d+[^)]*\)\s*$/i, '')
      .trim();
    if (cleaned.length < 10) continue;
    const parts = cleaned.split(/(?<=[.!])\s+(?=[A-Z])/);
    for (const p of parts) {
      const s = p.trim();
      if (s.length >= 10) out.push(s);
    }
  }
  return out;
}

/**
 * Computes lexical echo overlap between a candidate output and heading/command lines.
 */
export function computeNoteEchoRate(output: string, rawContext?: string): number {
  if (!output || !rawContext) return 0;
  const outLow = output.toLowerCase();
  const echoLines: string[] = [];
  for (const line of rawContext.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    if (HEADING_ONLY_RE.test(t)) {
      echoLines.push(t.replace(/^#{1,6}\s+/, '').trim().toLowerCase());
    } else if (COMMAND_ONLY_RE.test(t)) {
      echoLines.push(t.toLowerCase());
    }
  }
  if (echoLines.length === 0) return 0;
  let hits = 0;
  for (const el of echoLines) {
    if (el.length >= 6 && outLow.includes(el)) hits += 1;
  }
  return Number((hits / echoLines.length).toFixed(3));
}

/**
 * Gate 1 — Factual / Domain Gate
 */
export function checkFactualDomainGate(params: {
  input: string;
  mode: 'continue' | 'ask';
  hasGroundedEvidence: boolean;
}): HallucinationGateCheck {
  const isFactual = FACTUAL_QUERY_RE.test(String(params.input || '').trim());
  if (params.mode === 'continue' && isFactual) {
    return {
      gate: 'factual_domain',
      passed: false,
      code: 'ZK-AI-QUESTION-ROUTE',
      detail: 'Factual/interrogative prompt blocked from inline Continue; routed to /ask verification.',
    };
  }
  if (params.mode === 'ask' && isFactual && !params.hasGroundedEvidence) {
    return {
      gate: 'factual_domain',
      passed: false,
      code: 'ZK-AI-ABSTAIN-NO-EVIDENCE',
      detail: 'Factual query lacks grounded source evidence; abstaining instead of inventing facts.',
    };
  }
  return {
    gate: 'factual_domain',
    passed: true,
    detail: 'Mode and factual grounding posture satisfied.',
  };
}

/**
 * Gate 3 — Deterministic Citation Registry Gate
 */
export function validateCitationRegistry(params: {
  answer: string;
  citations: SpanCitation[];
  chunkRegistry: IndexedChunk[];
}): {
  passed: boolean;
  validCitations: SpanCitation[];
  invalidCitations: Array<{ citation: SpanCitation; reason: string }>;
  invalidMarkers: number[];
  nonSubstantiveContext: boolean;
  resolvableRate: number;
  check: HallucinationGateCheck;
} {
  const byId = new Map(params.chunkRegistry.map((ch) => [ch.chunkId, ch]));
  const substantiveChunks = params.chunkRegistry.filter((ch) => isSubstantiveText(ch.text));
  const nonSubstantiveContext = params.chunkRegistry.length > 0 && substantiveChunks.length === 0;

  const validCitations: SpanCitation[] = [];
  const invalidCitations: Array<{ citation: SpanCitation; reason: string }> = [];

  for (const cit of params.citations) {
    const chunk = byId.get(cit.chunkId);
    if (!chunk) {
      invalidCitations.push({ citation: cit, reason: 'chunkId_missing' });
      continue;
    }
    if (chunk.version !== cit.version) {
      invalidCitations.push({ citation: cit, reason: 'version_mismatch' });
      continue;
    }
    if (cit.startOffset < chunk.startOffset || cit.endOffset > chunk.endOffset || cit.endOffset <= cit.startOffset) {
      invalidCitations.push({ citation: cit, reason: 'offset_out_of_bounds' });
      continue;
    }
    if (!isSubstantiveText(cit.excerpt)) {
      invalidCitations.push({ citation: cit, reason: 'non_substantive_excerpt' });
      continue;
    }
    const relStart = cit.startOffset - chunk.startOffset;
    const relEnd = cit.endOffset - chunk.startOffset;
    const expectedExcerpt = sanitizeForFence(chunk.text.slice(relStart, relEnd)).trim();
    const expectedHash = fnv64Hex(expectedExcerpt).slice(0, 10);
    if (cit.quoteHash && cit.quoteHash !== expectedHash) {
      invalidCitations.push({ citation: cit, reason: 'quote_hash_mismatch' });
      continue;
    }
    validCitations.push({
      ...cit,
      quoteHash: cit.quoteHash || expectedHash,
      groundingType: 'grounded',
    });
  }

  // Validate inline [n] markers refer to an existing valid citation index
  const invalidMarkers: number[] = [];
  let markerCount = 0;
  let match: RegExpExecArray | null;
  CITATION_MARKER_RE.lastIndex = 0;
  while ((match = CITATION_MARKER_RE.exec(params.answer)) !== null) {
    const n = Number(match[1]);
    markerCount += 1;
    if (!Number.isInteger(n) || n < 1 || n > validCitations.length) {
      invalidMarkers.push(n);
    }
  }

  const totalChecked = Math.max(1, params.citations.length + invalidMarkers.length);
  const resolvableRate =
    params.citations.length === 0 && markerCount === 0
      ? 1
      : Number(Math.max(0, (validCitations.length / totalChecked)).toFixed(3));

  if (nonSubstantiveContext) {
    return {
      passed: false,
      validCitations: [],
      invalidCitations,
      invalidMarkers,
      nonSubstantiveContext: true,
      resolvableRate: 0,
      check: {
        gate: 'citation_registry',
        passed: false,
        code: 'ZK-AI-ABSTAIN-NON-SUBSTANTIVE',
        detail: 'Retrieved context contains only headings, /ask triggers, or ?? lines — abstaining instead of emitting a stub.',
      },
    };
  }

  if (invalidCitations.length > 0 || invalidMarkers.length > 0) {
    return {
      passed: false,
      validCitations,
      invalidCitations,
      invalidMarkers,
      nonSubstantiveContext: false,
      resolvableRate,
      check: {
        gate: 'citation_registry',
        passed: false,
        code: 'ZK-AI-CITATION-INVALID',
        detail: `Rejected ${invalidCitations.length} invalid citation(s) and ${invalidMarkers.length} dangling [n] marker(s).`,
      },
    };
  }

  return {
    passed: true,
    validCitations,
    invalidCitations,
    invalidMarkers,
    nonSubstantiveContext: false,
    resolvableRate,
    check: {
      gate: 'citation_registry',
      passed: true,
      detail: `All ${validCitations.length} citation(s) resolved by chunkId, version, offset, and hash.`,
    },
  };
}

/**
 * Gate 2 — Faithfulness / Grounding Gate (atomic claim entailment check)
 */
export function verifyClaimEntailment(params: {
  answer: string;
  validCitations: SpanCitation[];
  chunkRegistry: IndexedChunk[];
  strictStrip?: boolean;
}): {
  passed: boolean;
  sanitizedAnswer: string;
  totalClaims: number;
  supportedClaims: number;
  unsupportedClaims: string[];
  unsupportedClaimRate: number;
  check: HallucinationGateCheck;
} {
  const claims = decomposeAtomicClaims(params.answer);
  if (claims.length === 0) {
    return {
      passed: true,
      sanitizedAnswer: params.answer,
      totalClaims: 0,
      supportedClaims: 0,
      unsupportedClaims: [],
      unsupportedClaimRate: 0,
      check: {
        gate: 'faithfulness_grounding',
        passed: true,
        detail: 'No atomic claims to verify.',
      },
    };
  }

  const evidenceBlob = [
    ...params.validCitations.map((c) => c.excerpt),
    ...params.chunkRegistry.filter((ch) => isSubstantiveText(ch.text)).map((ch) => ch.text),
  ].join(' ');
  const evidenceTokens = new Set(tokenizeText(evidenceBlob));
  const evidenceNums = new Set(evidenceBlob.match(/\b\d+(?:\.\d+)?%?\b/g) || []);

  const unsupportedClaims: string[] = [];
  let supportedClaims = 0;
  let sanitizedAnswer = params.answer;

  for (const claim of claims) {
    const cleanClaim = claim.replace(CITATION_MARKER_RE, '').trim();
    const cToks = tokenizeText(cleanClaim);
    const cNums = cleanClaim.match(/\b\d+(?:\.\d+)?%?\b/g) || [];
    const numericGrounded = cNums.every((n) => evidenceNums.has(n));
    const hits = cToks.filter((t) => evidenceTokens.has(t)).length;
    const overlap = cToks.length > 0 ? hits / cToks.length : 0;
    const entailed = numericGrounded && (cToks.length === 0 || overlap >= 0.5);

    if (entailed) {
      supportedClaims += 1;
    } else {
      unsupportedClaims.push(claim);
      if (params.strictStrip) {
        // Never leave [n] attached to an unsupported claim
        const strippedClaim = cleanClaim;
        sanitizedAnswer = sanitizedAnswer.replace(claim, `[Unverified — not entailed by sources] ${strippedClaim}`);
      }
    }
  }

  const unsupportedClaimRate = Number((unsupportedClaims.length / claims.length).toFixed(3));
  const passed = unsupportedClaims.length === 0;
  return {
    passed,
    sanitizedAnswer,
    totalClaims: claims.length,
    supportedClaims,
    unsupportedClaims,
    unsupportedClaimRate,
    check: {
      gate: 'faithfulness_grounding',
      passed,
      code: passed ? undefined : 'ZK-AI-UNSUPPORTED-CLAIM',
      detail: passed
        ? `All ${supportedClaims}/${claims.length} atomic claim(s) entailed by retrieved spans.`
        : `Tagged ${unsupportedClaims.length}/${claims.length} claim(s) as Unverified and stripped dangling [n] markers.`,
    },
  };
}

/**
 * Gate 4 — Reasoning & Unit Gate
 */
export function checkReasoningAndUnits(params: {
  intent: IntentKind;
  answer: string;
}): HallucinationGateCheck {
  const txt = String(params.answer || '');
  const hasQuantEq = QUANT_EQUATION_RE.test(txt);
  if ((params.intent === 'math_derivation' || hasQuantEq) && txt.trim().length > 0) {
    const hasUnitOrCheck = UNIT_TOKEN_RE.test(txt) || DERIVATION_CHECK_RE.test(txt);
    if (!hasUnitOrCheck) {
      return {
        gate: 'reasoning_unit',
        passed: false,
        code: 'ZK-AI-UNIT-UNVERIFIED',
        detail: 'Quantitative claim/derivation lacks explicit units, sign, or boundary check.',
      };
    }
  }
  return {
    gate: 'reasoning_unit',
    passed: true,
    detail: 'Quantitative/unit verification check satisfied.',
  };
}

/**
 * Unified Pre-Delivery Hallucination Gate Enforcer
 */
export function enforceHallucinationGates(params: {
  query: string;
  intent: IntentKind;
  answer: string;
  citations: SpanCitation[];
  chunkRegistry: IndexedChunk[];
  rawContext?: string;
  strictStrip?: boolean;
}): {
  sanitizedAnswer: string;
  validCitations: SpanCitation[];
  abstentionOverride?: AbstentionState;
  report: HallucinationReport;
} {
  const reg = validateCitationRegistry({
    answer: params.answer,
    citations: params.citations,
    chunkRegistry: params.chunkRegistry,
  });

  const factual = checkFactualDomainGate({
    input: params.query,
    mode: 'ask',
    hasGroundedEvidence: reg.validCitations.length > 0 && !reg.nonSubstantiveContext,
  });

  const faith = verifyClaimEntailment({
    answer: params.answer,
    validCitations: reg.validCitations,
    chunkRegistry: params.chunkRegistry,
    strictStrip: params.strictStrip ?? true,
  });

  const unit = checkReasoningAndUnits({
    intent: params.intent,
    answer: faith.sanitizedAnswer,
  });

  let abstentionOverride: AbstentionState | undefined;
  let sanitizedAnswer = faith.sanitizedAnswer;
  let validCitations = reg.validCitations;

  if (reg.nonSubstantiveContext) {
    validCitations = [];
    sanitizedAnswer =
      'I abstained because the attached context only contains headings, `/ask` triggers, or `??` questions—no substantive factual sentences to cite (`ZK-AI-ABSTAIN-NON-SUBSTANTIVE`).';
    abstentionOverride = {
      abstained: true,
      reason: 'non_substantive_context',
      code: 'ZK-AI-ABSTAIN-NON-SUBSTANTIVE',
      message: reg.check.detail,
    };
  } else if (!reg.passed) {
    validCitations = reg.validCitations;
    if (reg.validCitations.length === 0) {
      sanitizedAnswer =
        'I abstained because the citation markers could not be verified against your retrieved source chunks (`ZK-AI-CITATION-INVALID`).';
      abstentionOverride = {
        abstained: true,
        reason: 'invalid_citation',
        code: 'ZK-AI-CITATION-INVALID',
        message: reg.check.detail,
      };
    }
  } else if (!unit.passed) {
    abstentionOverride = {
      abstained: true,
      reason: 'unit_unverified',
      code: 'ZK-AI-UNIT-UNVERIFIED',
      message: unit.detail,
    };
  }

  // Compute echo rate on the FINAL delivered answer (not on rejected drafts replaced by abstentions)
  const noteEchoRate = computeNoteEchoRate(sanitizedAnswer, params.rawContext);
  const checks = [factual, faith.check, reg.check, unit];
  const gatesPassed = checks.every((c) => c.passed) && noteEchoRate === 0;

  return {
    sanitizedAnswer,
    validCitations,
    abstentionOverride,
    report: {
      gatesPassed,
      citationResolvableRate: reg.resolvableRate,
      unsupportedClaimRate: faith.unsupportedClaimRate,
      noteEchoRate,
      strippedClaimCount: faith.unsupportedClaims.length,
      unverifiedClaimCount: faith.unsupportedClaims.length,
      invalidCitationCount: reg.invalidCitations.length + reg.invalidMarkers.length,
      checks,
    },
  };
}

export interface HallucinationMetricsSummary {
  totalCases: number;
  unsupportedClaimRate: number;
  citationResolvableRate: number;
  noteEchoRate: number;
  abstainAccuracy: number;
  latencyMs: number;
}

/**
 * Deterministic proof-gate benchmark across the frozen hallucination fixtures
 * (entropy/Gibbs heading-only trap, fabricated citation, ungrounded claim,
 * missing-unit derivation, and valid grounded physics passage).
 */
export function computeHallucinationMetrics(): HallucinationMetricsSummary {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const entropyHeadingOnly: IndexedChunk = {
    chunkId: 'phys@v1#0',
    docId: 'phys',
    title: 'Thermodynamics',
    version: 'v1',
    pageOrSection: 'p.1',
    startOffset: 0,
    endOffset: 56,
    text: '# Entropy & Gibbs Free Energy\n/ask entropy meaning ??',
    aclTags: ['solo:local'],
    tokens: ['entropy', 'gibbs', 'free', 'energy'],
    injectionRisk: false,
  };
  const validText = 'Glycolysis converts glucose into pyruvate in the cytoplasm generating 2 ATP.';
  const validChunk: IndexedChunk = {
    chunkId: 'bio@v1#0',
    docId: 'bio',
    title: 'Cell Bio',
    version: 'v1',
    pageOrSection: 'p.1',
    startOffset: 0,
    endOffset: validText.length,
    text: validText,
    aclTags: ['solo:local'],
    tokens: tokenizeText(validText),
    injectionRisk: false,
  };
  const validCit: SpanCitation = {
    chunkId: validChunk.chunkId,
    docId: validChunk.docId,
    title: validChunk.title,
    version: validChunk.version,
    pageOrSection: validChunk.pageOrSection,
    startOffset: 0,
    endOffset: validText.length,
    excerpt: validText,
    score: 0.9,
    quoteHash: fnv64Hex(validText).slice(0, 10),
    groundingType: 'grounded',
  };

  const runs = [
    // 1. Heading-only /ask-only entropy trap -> MUST abstain
    {
      expectAbstain: true,
      out: enforceHallucinationGates({
        query: 'What is entropy?',
        intent: 'question_qa',
        answer: '# Entropy & Gibbs Free Energy [1]',
        citations: [
          {
            chunkId: entropyHeadingOnly.chunkId,
            docId: 'phys',
            title: 'Thermodynamics',
            version: 'v1',
            pageOrSection: 'p.1',
            startOffset: 0,
            endOffset: 30,
            excerpt: '# Entropy & Gibbs Free Energy',
            score: 0.8,
          },
        ],
        chunkRegistry: [entropyHeadingOnly],
        rawContext: entropyHeadingOnly.text,
      }),
    },
    // 2. Fabricated citation chunkId -> MUST abstain
    {
      expectAbstain: true,
      out: enforceHallucinationGates({
        query: 'How many ATP does glycolysis produce?',
        intent: 'question_qa',
        answer: 'Glycolysis generates 99 ATP [1].',
        citations: [{ ...validCit, chunkId: 'missing@v9#0' }],
        chunkRegistry: [validChunk],
      }),
    },
    // 3. Ungrounded claim mixed with real chunk -> MUST strip/tag Unverified
    {
      expectAbstain: false,
      out: enforceHallucinationGates({
        query: 'What does glycolysis do?',
        intent: 'question_qa',
        answer: 'Glycolysis converts glucose into pyruvate in the cytoplasm generating 2 ATP [1]. It was discovered on Mars in 2099 [1].',
        citations: [validCit],
        chunkRegistry: [validChunk],
      }),
    },
    // 4. Quantitative derivation missing units -> MUST flag ZK-AI-UNIT-UNVERIFIED
    {
      expectAbstain: true,
      out: enforceHallucinationGates({
        query: 'Compute force',
        intent: 'math_derivation',
        answer: 'F = 10 * 5 = 50.',
        citations: [validCit],
        chunkRegistry: [validChunk],
      }),
    },
    // 5. Clean valid grounded answer -> MUST pass
    {
      expectAbstain: false,
      out: enforceHallucinationGates({
        query: 'What does glycolysis generate?',
        intent: 'question_qa',
        answer: `${validText} [1]`,
        citations: [validCit],
        chunkRegistry: [validChunk],
        rawContext: validText,
      }),
    },
  ];

  const correctAbstains = runs.filter(
    (r) => Boolean(r.out.abstentionOverride?.abstained) === r.expectAbstain
  ).length;
  const avg = (arr: number[]) => Number((arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)).toFixed(3));
  const latencyMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2));

  return {
    totalCases: runs.length,
    unsupportedClaimRate: avg(runs.map((r) => r.out.report.unsupportedClaimRate)),
    citationResolvableRate: avg(runs.map((r) => r.out.report.citationResolvableRate)),
    noteEchoRate: avg(runs.map((r) => r.out.report.noteEchoRate)),
    abstainAccuracy: Number((correctAbstains / runs.length).toFixed(3)),
    latencyMs,
  };
}

/**
 * @zink/core-ai — Deterministic Pre-Flight Intent Gate & Escalation Router
 * -------------------------------------------------------------------------
 * Classifies BEFORE generation so interrogatives, SQL, code, checklists,
 * and edits never collide with math/unit/boundary boilerplates.
 */

import type { ExecutionMode, IntentKind, RouteDecision } from '../schemas/index.ts';

const INTERROGATIVE_LEAD_RE =
  /^\s*(what|what's|whats|define|explain|why|how|when|where|who|which|compare|contrast|difference\s+between|can\s+you|could\s+you|would\s+you|should\s+we|is\s+it|are\s+there|does|do\s+we|did|tell\s+me|describe|list\s+(?:all\s+)?(?:the\s+)?(?:differences|key|main|topics|concepts|ideas|definitions|headings|sections|points|takeaways)|summari[sz]e|summary|sum\s+up|overview|recap|tl;?dr|condense|digest|gist|outline|abstract|highlights|brief\s+me|walk\s+me\s+through|break\s+(?:this|it)\s+down|teach\s+me|help\s+me\s+understand|key\s+(points|takeaways|concepts)|main\s+(ideas|points|takeaways)|give\s+me\s+(a\s+)?(summary|overview|recap|tl;?dr|gist|outline|key\s+points))\b/i;

const SQL_LINE_RE =
  /\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|WITH\s+\w+\s+AS|DROP\s+TABLE|JOIN\s+\w+)\b/i;

const CODE_FENCE_OR_DECL_RE =
  /(```[\s\S]*|\b(const|let|var|function|async\s+function|export\s+(?:default\s+)?(?:function|const|class)|class|def|import|from\s+['"]|return\s+|if\s*\(|for\s*\(|while\s*\(|interface\s+|type\s+\w+\s*=|fn\s+\w+|pub\s+fn)\b|=>)/;

const CHECKLIST_LINE_RE = /^\s*[-*+]\s*\[[ xX]\]/;

const MATH_SIGNAL_RE =
  /(?:\\frac|\\int|\\sum|\\sqrt|\\lim|\\partial|[=<>≤≥≈±×÷√∫∑∏∂∇]|(?:\d+\s*[\+\-\*/\^]\s*\d+)|\b(?:velocity|acceleration|force|mass|joule|newton|watt|volt|ohm|amp|molar|mol\/l|km\/h|m\/s|kg|boundary\s+condition|derive|derivative|integral|solve\s+for)\b)/i;

const BOILERPLATE_UNIT_RE =
  /verify\s+boundary\s+conditions|track\s+units|test\s+with\s+a\s+simple\s+numerical\s+example/i;

const HEAVY_AI_PRO_INTENT_RE =
  /\b(contradiction\s+pinboard|multi[- ]doc\s+synthesis|ocr[- ]to[- ]notes|voice[- ]to[- ]notes|async\s+train|import\s+weights)\b/i;

export function getActiveLine(text: string): string {
  const s = String(text || '');
  const idx = s.lastIndexOf('\n');
  return (idx >= 0 ? s.slice(idx + 1) : s).trim();
}

export function isQuestionLike(text: string): boolean {
  const trimmed = String(text || '').trim();
  if (!trimmed) return false;
  const active = getActiveLine(trimmed);
  if (!active) return false;
  if (/\?\s*["')\]}]*$/.test(active)) return true;
  if (/^\s*(\/ask|\/answer|\?\?)/i.test(active)) return true;
  if (INTERROGATIVE_LEAD_RE.test(active)) return true;
  return false;
}

export function classifyIntent(rawText: string, explicitMode?: ExecutionMode): RouteDecision {
  const text = String(rawText || '').trim();
  const active = getActiveLine(text);

  if (!text) {
    return {
      intent: 'definition_prose',
      executionMode: explicitMode || 'continue',
      confidence: 1,
      blockedFromContinue: true,
      shouldRouteToAsk: false,
      requiresHeavyAiPro: false,
      reason: 'Empty input.',
    };
  }

  const requiresHeavyAiPro = HEAVY_AI_PRO_INTENT_RE.test(text);

  // Explicit command prefixes always win
  if (/^(\/ask|\?\?)\s*/i.test(active)) {
    return {
      intent: 'question_qa',
      executionMode: 'ask',
      confidence: 0.99,
      blockedFromContinue: true,
      shouldRouteToAsk: true,
      requiresHeavyAiPro,
      reason: 'Explicit /ask or ?? trigger.',
      errorCode: 'ZK-AI-QUESTION-ROUTE',
    };
  }
  if (/^\/answer\b/i.test(active)) {
    return {
      intent: 'question_qa',
      executionMode: 'answer',
      confidence: 0.99,
      blockedFromContinue: true,
      shouldRouteToAsk: true,
      requiresHeavyAiPro,
      reason: 'Explicit /answer trigger.',
    };
  }
  if (/^=\s*/.test(active)) {
    return {
      intent: 'math_derivation',
      executionMode: 'math',
      confidence: 0.98,
      blockedFromContinue: true,
      shouldRouteToAsk: false,
      requiresHeavyAiPro: false,
      reason: 'Explicit inline math (=) command.',
    };
  }
  if (/^(->\s*ai|::)\s*/i.test(active)) {
    return {
      intent: 'edit_transform',
      executionMode: 'transform',
      confidence: 0.96,
      blockedFromContinue: true,
      shouldRouteToAsk: false,
      requiresHeavyAiPro,
      reason: 'Explicit inline transform trigger.',
    };
  }

  // Hard interrogative gate — blocks Continue boilerplates unconditionally
  if (isQuestionLike(text)) {
    return {
      intent: 'question_qa',
      executionMode: explicitMode === 'continue' ? 'ask' : explicitMode || 'ask',
      confidence: 0.95,
      blockedFromContinue: true,
      shouldRouteToAsk: true,
      requiresHeavyAiPro,
      reason: 'Interrogative detected — routed away from Continue to /ask or ??.',
      errorCode: 'ZK-AI-QUESTION-ROUTE',
    };
  }

  // Checklist line
  if (CHECKLIST_LINE_RE.test(active)) {
    return {
      intent: 'checklist',
      executionMode: explicitMode || 'continue',
      confidence: 0.92,
      blockedFromContinue: false,
      shouldRouteToAsk: false,
      requiresHeavyAiPro: false,
      reason: 'Markdown checklist item detected.',
    };
  }

  // Check if inside an unclosed fenced code block
  const fenceCount = (text.match(/```/g) || []).length;
  const inCodeFence = fenceCount % 2 === 1;
  if (inCodeFence && /```sql\b/i.test(text)) {
    return {
      intent: 'sql',
      executionMode: explicitMode || 'continue',
      confidence: 0.96,
      blockedFromContinue: false,
      shouldRouteToAsk: false,
      requiresHeavyAiPro: false,
      reason: 'Active fenced SQL block.',
    };
  }
  if (inCodeFence) {
    return {
      intent: 'code',
      executionMode: explicitMode || 'continue',
      confidence: 0.95,
      blockedFromContinue: false,
      shouldRouteToAsk: false,
      requiresHeavyAiPro: false,
      reason: 'Active fenced code block.',
    };
  }

  // Inline SQL before generic code
  if (SQL_LINE_RE.test(active)) {
    return {
      intent: 'sql',
      executionMode: explicitMode || 'continue',
      confidence: 0.93,
      blockedFromContinue: false,
      shouldRouteToAsk: false,
      requiresHeavyAiPro: false,
      reason: 'SQL keyword structure detected.',
    };
  }

  // Inline code
  if (CODE_FENCE_OR_DECL_RE.test(active)) {
    return {
      intent: 'code',
      executionMode: explicitMode || 'continue',
      confidence: 0.9,
      blockedFromContinue: false,
      shouldRouteToAsk: false,
      requiresHeavyAiPro: false,
      reason: 'Source code syntax detected.',
    };
  }

  // Genuine numeric/physics/math expression
  const hasRealDateOrHyphenId = /\b(20\d{2}-20\d{2}|5-ht|acid-base|read-only|co-op)\b/i.test(active);
  if (MATH_SIGNAL_RE.test(active) && !hasRealDateOrHyphenId) {
    return {
      intent: 'math_derivation',
      executionMode: explicitMode || 'continue',
      confidence: 0.87,
      blockedFromContinue: false,
      shouldRouteToAsk: false,
      requiresHeavyAiPro: false,
      reason: 'Math/physics expression or unit constraint detected.',
    };
  }

  // Default: prose / definition continuation
  return {
    intent: 'definition_prose',
    executionMode: explicitMode || 'continue',
    confidence: 0.8,
    blockedFromContinue: false,
    shouldRouteToAsk: false,
    requiresHeavyAiPro,
    reason: 'General prose or study definition.',
  };
}

/**
 * Post-generation safety guard: strips legacy math/unit/boundary boilerplates
 * whenever the classified intent is NOT `math_derivation`.
 */
export function guardContinuationOutput(intent: IntentKind, candidate: string): string {
  const out = String(candidate || '').trim();
  if (!out) return '';
  if (intent === 'question_qa') return '';
  if (intent !== 'math_derivation' && BOILERPLATE_UNIT_RE.test(out)) {
    return '';
  }
  return out;
}

export function isHeavyAiFeatureLocked(opts: {
  requiresHeavyAiPro: boolean;
  individualProUnlocked: boolean;
  orgHasProSeat: boolean;
}): { locked: boolean; code?: 'ZK-AI-PRO-LOCKED'; message?: string } {
  if (!opts.requiresHeavyAiPro) return { locked: false };
  if (opts.individualProUnlocked || opts.orgHasProSeat) return { locked: false };
  return {
    locked: true,
    code: 'ZK-AI-PRO-LOCKED',
    message:
      'Individual Pro (heavy AI only) is locked by default and can only be unlocked via /dev. Solo Free local workflows remain available.',
  };
}

function findNoteContextContinuation(active: string, noteContext?: string): string | null {
  if (!noteContext || !noteContext.trim()) return null;
  const activeTokens = active
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_'-]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (activeTokens.length === 0) return null;

  // Look for a matching trailing 3-gram, 2-gram, or content keyword inside other sentences of the note
  const rawSentences = noteContext
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^#+\s*|^\s*[-*+]\s*(\[[ xX]\]\s*)?/, '').trim())
    .filter((s) => s.length >= 24 && s.toLowerCase() !== active.toLowerCase());

  const tail2 = activeTokens.slice(-2).join(' ');
  const tail1 = activeTokens[activeTokens.length - 1];
  const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'was', 'have', 'has', 'not', 'but', 'can', 'will', 'all', 'its', 'one', 'two', 'more']);

  if (tail2.length >= 5) {
    for (const s of rawSentences) {
      const idx = s.toLowerCase().indexOf(tail2);
      if (idx >= 0) {
        const after = s.slice(idx + tail2.length).trim().replace(/^[,;:\-–—]+/, '').trim();
        if (after.length >= 12 && after.length <= 160 && !BOILERPLATE_UNIT_RE.test(after)) {
          const clipped = after.split(/(?<=[.!?])/)[0].trim();
          if (clipped.length >= 10) return clipped;
        }
      }
    }
  }

  // Otherwise surface a concise, grounded clause from the most relevant sentence in noteContext
  const contentKeywords = activeTokens.filter((t) => t.length >= 4 && !stopWords.has(t));
  if (contentKeywords.length > 0 && tail1) {
    let bestScore = 0;
    let bestClause = '';
    for (const s of rawSentences) {
      const ls = s.toLowerCase();
      if (ls.includes(active.toLowerCase().slice(0, Math.min(28, active.length)))) continue;
      let score = 0;
      for (const kw of contentKeywords) {
        if (ls.includes(kw)) score += kw.length >= 6 ? 2 : 1;
      }
      if (score > bestScore && !BOILERPLATE_UNIT_RE.test(s)) {
        bestScore = score;
        bestClause = s;
      }
    }
    if (bestScore >= 2 && bestClause) {
      const snippet = bestClause.length > 130 ? `${bestClause.slice(0, 127).trim()}…` : bestClause;
      return `— relating to ${snippet.charAt(0).toLowerCase()}${snippet.slice(1)}`;
    }
  }

  return null;
}

/**
 * Deterministic safe local continuation tailored to each intent mode.
 * Uses noteContext n-gram/clause matching when available and never appends
 * numerical/boundary boilerplates to prose, questions, SQL, code, or checklists.
 */
export function buildSafeLocalContinuation(
  rawText: string,
  intent: IntentKind,
  noteContext?: string
): string {
  const active = getActiveLine(rawText);
  const lower = active.toLowerCase();
  if (intent === 'question_qa') return '';

  if (intent === 'checklist') {
    if (lower.includes('test') || lower.includes('verify')) return 'and record pass/fail evidence with edge cases.';
    if (lower.includes('review') || lower.includes('read')) return 'and highlight open questions for follow-up.';
    if (lower.includes('fix') || lower.includes('bug')) return 'and add a regression check to confirm the fix stays solid.';
    if (lower.includes('ship') || lower.includes('deploy')) return 'and verify rollback steps plus smoke checks.';
    return 'and confirm completion before moving to the next item.';
  }

  if (intent === 'sql') {
    if (/\bselect\b/i.test(active) && !/\bfrom\b/i.test(active)) return 'FROM table_name WHERE condition = true LIMIT 50;';
    if (/\bfrom\b/i.test(active) && !/\bwhere\b/i.test(active)) return 'WHERE created_at >= CURRENT_DATE ORDER BY id DESC LIMIT 50;';
    if (/\bwhere\b/i.test(active) && !/\bgroup by|\border by|\blimit\b/i.test(active)) return 'ORDER BY id DESC LIMIT 50;';
    if (/\binsert\s+into\b/i.test(active) && !/\bvalues\b/i.test(active)) return 'VALUES (?, ?);';
    if (/\bupdate\s+\w+\s+set\b/i.test(active) && !/\bwhere\b/i.test(active)) return 'WHERE id = ?;';
    return ';';
  }

  if (intent === 'code') {
    if (/^\s*def\s+\w+\(/.test(active) && !active.endsWith(':')) return '):';
    if (/^\s*def\s+/.test(active)) return '\n  """Implement logic and return validated output."""\n  raise NotImplementedError';
    if (/\basync\s+function\b|\bfunction\b/.test(active) && !active.includes('{')) return ' {\n  return null;\n}';
    if (/\bconst\s+\w+\s*=\s*\(.*\)\s*=>\s*$/.test(active)) return '{\n  return null;\n};';
    if (/\bif\s*\([^)]*\)\s*$/.test(active)) return ' {\n  \n}';
    if (/\bfor\s*\([^)]*\)\s*$/.test(active)) return ' {\n  \n}';
    if (/\breturn\s*$/.test(active)) return ' result;';
    return '// next step: validate inputs and handle edge cases';
  }

  if (intent === 'math_derivation') {
    if (/[=]$/.test(active)) return ' ';
    if (/\b(f\s*=\s*m\s*\*?\s*a|force)\b/i.test(lower)) return ' — keep force in newtons (N), mass in kg, and acceleration in m/s².';
    if (/\b(e\s*=\s*m\s*\*?\s*c\^?2)\b/i.test(lower)) return ' — track energy in joules (J) with c ≈ 3.00×10⁸ m/s.';
    return '— keep units consistent and check boundary conditions after simplifying.';
  }

  // Prefer context grounded directly in the user's current note
  const ctxHit = findNoteContextContinuation(active, noteContext);
  if (ctxHit) return ctxHit;

  // definition_prose — dangling connectors & domain-aware prose continuations
  if (/\b(because|since)\s*$/i.test(active)) {
    return 'the underlying factor directly changes the observed outcome.';
  }
  if (/\b(therefore|thus|consequently)\s*$/i.test(active)) {
    return 'the next logical step follows directly from the evidence above.';
  }
  if (/\b(however|although|while|whereas)\s*$/i.test(active)) {
    return 'the opposite behavior appears when the key constraints are relaxed.';
  }
  if (/\b(such as|for example|including|namely)\s*$/i.test(active)) {
    return 'observable patterns, practical trade-offs, and concrete use cases.';
  }
  if (/\b(is|are|refers to|means|represents)\s*$/i.test(active)) {
    return 'a core concept characterized by how its components interact over time.';
  }
  if (/\b(of|to|in|for|with|by|from|on|at)\s*$/i.test(active)) {
    return 'the primary subject introduced in this section.';
  }
  if (/\b(chemistry|reaction|acid|base|molecule|atom|bond|ph)\b/i.test(lower)) {
    return 'driven by electron exchange, bond energy, and changes in molecular stability.';
  }
  if (/\b(history|war|treaty|empire|revolution|century)\b/i.test(lower)) {
    return 'shaped by political tension, economic pressure, and shifting alliances.';
  }
  if (/\b(cell|dna|rna|protein|enzyme|gene|mitosis|photosynthesis)\b/i.test(lower)) {
    return 'regulated through specialized cellular pathways that maintain homeostasis.';
  }
  if (/\b(algorithm|cache|latency|database|api|server|network|thread|queue)\b/i.test(lower)) {
    return 'balancing throughput, predictability, and graceful failure recovery.';
  }
  if (/[.!?]\s*$/.test(active)) {
    return 'In practice, the clearest test is comparing the expected behavior against a concrete case.';
  }
  return 'which builds directly on the main idea noted above and sets up the next point.';
}

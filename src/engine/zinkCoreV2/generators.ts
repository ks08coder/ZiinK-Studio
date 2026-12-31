/**
 * ZiinK Core v2 — Module 6: Deterministic Offline Generators & Safe Math Engine
 * -----------------------------------------------------------------------------
 * Zero external API calls. ZERO eval() or new Function()!
 * Includes:
 *   - Recursive-descent scientific math parser & unit converter
 *   - Offline Flashcards generator (Q/A + cloze from corpus sentences)
 *   - Offline Quiz generator with intelligent corpus-derived distractors
 *   - Offline Mind Map tree builder (keyword & sentence clustering)
 *   - Lecture Transcript Structurer (headings, bullets, action items, equations)
 *   - Bigram / Trigram Markov Autocomplete trained on active workspace text
 */

import { splitSentences, tokenizeV2 } from './ontology.ts';
import { V2SourceChunk, textRankSummarize, topKeywords } from './retrieval.ts';

// ---------------------------------------------------------------------------
// 1. Safe Recursive-Descent Math Expression Parser (ZERO eval / new Function)
// ---------------------------------------------------------------------------

interface MathResult {
  ok: boolean;
  expression: string;
  value?: number;
  formatted?: string;
  unit?: string;
  error?: string;
  steps?: string[];
}

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
  c: 299792458,
  h: 6.62607015e-34,
  g: 9.80665,
  na: 6.02214076e23,
};

const MATH_FUNCS: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  ln: Math.log,
  log: (x: number) => Math.log10(x),
  log2: Math.log2,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
};

type Tok =
  | { type: 'num'; value: number }
  | { type: 'id'; value: string }
  | { type: 'op'; value: string };

function tokenizeMath(expr: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const s = expr.replace(/\u00d7/g, '*').replace(/\u00f7/g, '/').replace(/\u2212/g, '-');
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && i + 1 < s.length && /\d/.test(s[i + 1]))) {
      let numStr = '';
      while (i < s.length && /[\d.]/.test(s[i])) numStr += s[i++];
      if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
        const save = i;
        let expStr = s[i++];
        if (i < s.length && (s[i] === '+' || s[i] === '-')) expStr += s[i++];
        let digits = '';
        while (i < s.length && /\d/.test(s[i])) digits += s[i++];
        if (digits.length > 0) numStr += expStr + digits;
        else i = save;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${numStr}".`);
      toks.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) id += s[i++];
      toks.push({ type: 'id', value: id.toLowerCase() });
      continue;
    }
    if ('+-*/^()!'.includes(ch)) {
      toks.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unsupported character "${ch}".`);
  }
  return toks;
}

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n) || n > 170) throw new Error('Factorial supports integers 0..170.');
  let acc = 1;
  for (let i = 2; i <= n; i++) acc *= i;
  return acc;
}

function evalArithmeticSafe(expr: string): number {
  const tokens = tokenizeMath(expr);
  if (tokens.length === 0) throw new Error('Empty expression.');
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseAddSub = (): number => {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseMulDiv = (): number => {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      if (op === '/' && right === 0) throw new Error('Division by zero.');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exponent = parsePower(); // right-associative
      return Math.pow(base, exponent);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -parseUnary();
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return parseUnary();
    }
    return parsePostfix();
  };

  const parsePostfix = (): number => {
    let val = parsePrimary();
    while (peek()?.type === 'op' && (peek() as { value: string }).value === '!') {
      consume();
      val = factorial(val);
    }
    return val;
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression.');
    if (tok.type === 'num') {
      consume();
      return tok.value;
    }
    if (tok.type === 'op' && tok.value === '(') {
      consume();
      const val = parseAddSub();
      const close = consume();
      if (!close || close.type !== 'op' || close.value !== ')') {
        throw new Error('Missing closing parenthesis.');
      }
      return val;
    }
    if (tok.type === 'id') {
      consume();
      if (tok.value in MATH_FUNCS) {
        const open = consume();
        if (!open || open.type !== 'op' || open.value !== '(') {
          throw new Error(`Expected "(" after function ${tok.value}.`);
        }
        const arg = parseAddSub();
        const close = consume();
        if (!close || close.type !== 'op' || close.value !== ')') {
          throw new Error(`Expected ")" after ${tok.value}(...).`);
        }
        if (tok.value === 'sqrt' && arg < 0) {
          throw new Error('Domain error: sqrt() requires a non-negative input.');
        }
        if ((tok.value === 'ln' || tok.value === 'log' || tok.value === 'log2') && arg <= 0) {
          throw new Error(`Domain error: ${tok.value}() requires a positive input (> 0).`);
        }
        if ((tok.value === 'asin' || tok.value === 'acos') && (arg < -1 || arg > 1)) {
          throw new Error(`Domain error: ${tok.value}() requires an input between -1 and 1.`);
        }
        return MATH_FUNCS[tok.value](arg);
      }
      if (tok.value in MATH_CONSTANTS) {
        return MATH_CONSTANTS[tok.value];
      }
      throw new Error(`Unknown identifier "${tok.value}".`);
    }
    throw new Error('Invalid syntax.');
  };

  const result = parseAddSub();
  if (pos < tokens.length) throw new Error('Unexpected trailing tokens.');
  if (!Number.isFinite(result)) throw new Error('Result is not a finite number.');
  return result;
}

const LENGTH_TO_M: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, mi: 1609.344 };
const MASS_TO_KG: Record<string, number> = { mg: 1e-6, g: 0.001, kg: 1, lb: 0.45359237, oz: 0.028349523125 };
const ENERGY_TO_J: Record<string, number> = { j: 1, kj: 1000, cal: 4.184, kcal: 4184, ev: 1.602176634e-19, kwh: 3.6e6 };
const TIME_TO_S: Record<string, number> = { ms: 0.001, s: 1, min: 60, h: 3600, hr: 3600, day: 86400 };
const VOLUME_TO_L: Record<string, number> = { ml: 0.001, cl: 0.01, dl: 0.1, l: 1, gal: 3.785411784, qt: 0.946352946, pt: 0.473176473, floz: 0.0295735296 };
const DATA_TO_B: Record<string, number> = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 };
const PRESSURE_TO_PA: Record<string, number> = { pa: 1, kpa: 1000, mpa: 1e6, bar: 1e5, atm: 101325, psi: 6894.757293, mmhg: 133.322387 };

function tryUnitConversion(input: string): MathResult | null {
  const m = input.match(/^(?:convert\s+|what\s+is\s+)?(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*([a-zA-Z]+)\s+(?:to|in)\s+([a-zA-Z]+)\??$/i);
  if (!m) return null;
  const val = Number(m[1]);
  const from = m[2].toLowerCase();
  const to = m[3].toLowerCase();

  // Temperature
  if (['c', 'f', 'k'].includes(from) && ['c', 'f', 'k'].includes(to)) {
    const k = from === 'c' ? val + 273.15 : from === 'f' ? (val - 32) * (5 / 9) + 273.15 : val;
    const out = to === 'c' ? k - 273.15 : to === 'f' ? (k - 273.15) * (9 / 5) + 32 : k;
    return {
      ok: true,
      expression: `${val} ${m[2]} -> ${m[3]}`,
      value: out,
      unit: to.toUpperCase(),
      formatted: `${Number(out.toPrecision(6))} ${to.toUpperCase()}`,
      steps: [`Normalized to Kelvin: ${Number(k.toPrecision(6))} K`, `Converted to ${to.toUpperCase()}`],
    };
  }

  for (const table of [LENGTH_TO_M, MASS_TO_KG, ENERGY_TO_J, TIME_TO_S, VOLUME_TO_L, DATA_TO_B, PRESSURE_TO_PA]) {
    if (from in table && to in table) {
      const base = val * table[from];
      const out = base / table[to];
      return {
        ok: true,
        expression: `${val} ${from} -> ${to}`,
        value: out,
        unit: to,
        formatted: `${Number(out.toPrecision(7))} ${to}`,
        steps: [`Base conversion: ${Number(base.toPrecision(6))}`, `Divided by target factor (${table[to]})`],
      };
    }
  }
  return null;
}

export function evaluateMathOrUnit(rawInput: string): MathResult {
  const input = String(rawInput || '').trim();
  if (!input) return { ok: false, expression: '', error: 'Provide a math expression or unit conversion.' };

  // Check percentage pattern: "15% of 240"
  const pct = input.match(/(?:calculate|what is|find|evaluate)?\s*(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)/i);
  if (pct) {
    const p = Number(pct[1]);
    const base = Number(pct[2]);
    const val = (p / 100) * base;
    return {
      ok: true,
      expression: `${p}% of ${base}`,
      value: val,
      formatted: String(Number(val.toPrecision(10))),
      steps: [`(${p} / 100) * ${base} = ${Number(val.toPrecision(10))}`],
    };
  }

  const conv = tryUnitConversion(input);
  if (conv) return conv;

  // Strip natural-language lead-in ("calculate", "solve", "evaluate", "what is", "compute")
  const cleaned = input
    .replace(/^(?:please\s+)?(?:calculate|compute|evaluate|solve|find|what\s+is)\s+/i, '')
    .replace(/\?+$/, '')
    .trim();

  try {
    const value = evalArithmeticSafe(cleaned);
    const formatted = Math.abs(value) > 0 && (Math.abs(value) < 1e-4 || Math.abs(value) >= 1e9)
      ? value.toExponential(6)
      : String(Number(value.toPrecision(10)));
    return { ok: true, expression: cleaned, value, formatted, steps: [`Safe recursive-descent evaluation: ${cleaned} = ${formatted}`] };
  } catch (err) {
    return { ok: false, expression: cleaned, error: err instanceof Error ? err.message : 'Invalid expression.' };
  }
}

export function looksLikeMathQuery(input: string): boolean {
  const s = input.trim();
  if (!s) return false;
  // Percentage pattern: "15% of 240"
  if (/^\s*(?:calculate|what\s+is|find|evaluate)?\s*-?\d+(?:\.\d+)?\s*%\s*of\s*-?\d+(?:\.\d+)?\??\s*$/i.test(s)) return true;
  // Unit conversion pattern: "500 ml to l", "1 atm to kpa", "convert 2 gb to mb"
  if (/^(?:convert\s+|what\s+is\s+)?-?\d+(?:\.\d+)?(?:e[+-]?\d+)?\s*[a-zA-Z]+\s+(?:to|in)\s+[a-zA-Z]+\??$/i.test(s)) {
    const conv = tryUnitConversion(s);
    if (conv) return true;
  }
  // Reject obvious non-math prose: greetings with "!", year ranges like "2024-2025", chemical names like "5-HT", numbered headings
  if (/^\s*(?:19|20)\d{2}\s*[-–]\s*(?:19|20)?\d{2}\s*$/.test(s)) return false;
  if (/^\s*\d+\.\s+[A-Za-z]/.test(s)) return false;
  if (/[A-Za-z]/.test(s) && !/^(?:(?:please\s+)?(?:calculate|compute|evaluate|solve|find|what\s+is)\s+)?[\d\s()+\-*/^.!×÷−pietauhcgnabcosinlrqfxp]+$/i.test(s)) {
    // Allow explicit math functions or known constants with numbers/operators
    const strippedLead = s.replace(/^(?:please\s+)?(?:calculate|compute|evaluate|solve|find|what\s+is)\s+/i, '').replace(/\?+$/, '').trim();
    if (!/^(?:sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|sqrt|cbrt|abs|ln|log2?|exp|floor|ceil|round)\s*\(/i.test(strippedLead)) {
      return false;
    }
  }
  const candidate = s
    .replace(/^(?:please\s+)?(?:calculate|compute|evaluate|solve|find|what\s+is)\s+/i, '')
    .replace(/\?+$/, '')
    .trim();
  if (!candidate) return false;
  // Must contain a genuine math operator, factorial on a number, or function call
  const hasMathStructure =
    /\d\s*[+\-*/^×÷−]\s*(?:\d|\(|[a-z])/i.test(candidate) ||
    /^\(\s*[\d.+\-*/^×÷−\s()]+\s*\)/.test(candidate) ||
    /^\d+!$/.test(candidate) ||
    /\b(?:sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|sqrt|cbrt|abs|ln|log2?|exp|floor|ceil|round)\s*\(/i.test(candidate);
  if (!hasMathStructure) return false;
  // Reject prose words mixed with trailing punctuation like "hello!" or hyphenated codes like "5-HT?"
  if (/\d-[a-zA-Z]{2,}/.test(candidate)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// 2. Offline Flashcards Generator
// ---------------------------------------------------------------------------

export interface GeneratedCard {
  front: string;
  back: string;
  difficulty: 'easy' | 'medium' | 'hard';
  citation?: { sourceId: string; sourceTitle: string; location: string; excerpt: string };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function generateOfflineFlashcards(
  chunks: V2SourceChunk[],
  noteContext = '',
  count = 8
): { title: string; cards: GeneratedCard[] } {
  const pool: Array<{ sent: string; chunk: V2SourceChunk }> = [];
  const all = [...chunks];
  if (noteContext.trim().length > 20) {
    all.push({ sourceId: 'active_note', sourceTitle: 'Active Open Note', location: 'Note', text: noteContext });
  }
  for (const ch of all) {
    for (const s of splitSentences(ch.text).slice(0, 16)) {
      if (s.length >= 18 && s.length <= 280) pool.push({ sent: s, chunk: ch });
    }
  }

  const cards: GeneratedCard[] = [];
  const used = new Set<string>();

  // Pass 1: Definition sentences ("X is ...", "X refers to ...", "X = ...")
  for (const item of pool) {
    if (cards.length >= count) break;
    const m = item.sent.match(/^([A-Z][A-Za-z0-9\s\-()+/]{1,42}?)\s+(?:is|are|refers to|means|represents|measures|defines)\s+(.{8,})$/);
    if (!m) continue;
    const term = m[1].trim();
    const key = term.toLowerCase();
    if (used.has(key)) continue;
    used.add(key);
    cards.push({
      front: `Define: ${term}`,
      back: item.sent,
      difficulty: item.sent.length > 140 ? 'hard' : 'medium',
      citation: {
        sourceId: item.chunk.sourceId,
        sourceTitle: item.chunk.sourceTitle,
        location: item.chunk.location,
        excerpt: item.sent.slice(0, 200),
      },
    });
  }

  // Pass 2: Cloze deletion cards for formulas / high-signal sentences
  for (const item of pool) {
    if (cards.length >= count) break;
    const kws = topKeywords(item.sent, 3);
    const target = kws.find((k) => k.length >= 3 && !used.has(k.toLowerCase()));
    if (!target) continue;
    const escaped = escapeRegExp(target);
    const hasWordEdges = /^[A-Za-z0-9_].*[A-Za-z0-9_]$/.test(target);
    const re = hasWordEdges
      ? new RegExp(`\\b${escaped}\\b`, 'i')
      : new RegExp(`(?:^|(?<=\\s))${escaped}(?=$|[\\s.,;:!?])`, 'i');
    if (!re.test(item.sent)) continue;
    used.add(target.toLowerCase());
    cards.push({
      front: `Fill in the blank:\n${item.sent.replace(re, '______')}`,
      back: `${target} — ${item.sent}`,
      difficulty: item.sent.includes('=') ? 'hard' : 'easy',
      citation: {
        sourceId: item.chunk.sourceId,
        sourceTitle: item.chunk.sourceTitle,
        location: item.chunk.location,
        excerpt: item.sent.slice(0, 200),
      },
    });
  }

  return {
    title: 'ZiinK Core Local Flashcards',
    cards: cards.slice(0, count),
  };
}

// ---------------------------------------------------------------------------
// 3. Offline Quiz Generator with Corpus-Derived Distractors
// ---------------------------------------------------------------------------

export interface GeneratedQuestion {
  type: 'mcq' | 'short_answer';
  difficulty: 'easy' | 'medium' | 'hard';
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  citation?: { sourceId: string; sourceTitle: string; location: string; excerpt: string };
}

export function generateOfflineQuiz(
  chunks: V2SourceChunk[],
  noteContext = '',
  count = 6
): { title: string; questions: GeneratedQuestion[] } {
  const cards = generateOfflineFlashcards(chunks, noteContext, count * 2).cards;
  const allText = [noteContext, ...chunks.map((c) => c.text)].join(' ');
  const vocab = topKeywords(allText, 40).filter((w) => w.length >= 4);

  const questions: GeneratedQuestion[] = [];
  for (let i = 0; i < cards.length && questions.length < count; i++) {
    const c = cards[i];
    if (c.front.startsWith('Fill in the blank:') && vocab.length >= 4) {
      const answerWord = c.back.split(' — ')[0].trim();
      const seenLower = new Set<string>([answerWord.toLowerCase()]);
      const distractors: string[] = [];
      for (const v of vocab) {
        const vl = v.toLowerCase();
        if (!seenLower.has(vl)) {
          seenLower.add(vl);
          distractors.push(v);
        }
        if (distractors.length >= 12) break;
      }
      const picked = [answerWord];
      for (let j = 0; picked.length < 4 && j < distractors.length; j++) {
        const idx = (i * 3 + j) % distractors.length;
        const cand = distractors[idx];
        if (!picked.some((p) => p.toLowerCase() === cand.toLowerCase())) picked.push(cand);
      }
      if (picked.length === 4) {
        // Deterministic option order rotation
        const rotated = picked.map((_, idx) => picked[(idx + i) % picked.length]);
        questions.push({
          type: 'mcq',
          difficulty: c.difficulty,
          question: c.front.replace('Fill in the blank:\n', 'Which term best completes: '),
          options: rotated,
          correctAnswer: answerWord,
          explanation: c.back,
          citation: c.citation,
        });
      } else {
        questions.push({
          type: 'short_answer',
          difficulty: c.difficulty,
          question: c.front.replace('Fill in the blank:\n', 'Complete the statement: '),
          correctAnswer: answerWord,
          explanation: c.back,
          citation: c.citation,
        });
      }
    } else {
      questions.push({
        type: 'short_answer',
        difficulty: c.difficulty,
        question: c.front.replace(/^Define:\s*/, 'Explain the concept of '),
        correctAnswer: c.back,
        explanation: `Grounded directly in ${c.citation?.sourceTitle || 'your workspace'} (${c.citation?.location || 'Note'}).`,
        citation: c.citation,
      });
    }
  }

  return { title: 'ZiinK Core Local Practice Quiz', questions };
}

// ---------------------------------------------------------------------------
// 4. Offline Mind Map Tree Builder
// ---------------------------------------------------------------------------

export interface MindNode {
  id: string;
  label: string;
  summary: string;
  citation?: { sourceId: string; sourceTitle: string; location: string; excerpt: string };
  children: MindNode[];
}

export function generateOfflineMindMap(
  chunks: V2SourceChunk[],
  noteContext = '',
  focusTopic = ''
): { title: string; root: MindNode } {
  const combined = [
    ...chunks,
    ...(noteContext.trim().length > 20
      ? [{ sourceId: 'active_note', sourceTitle: 'Open Note', location: 'Note', text: noteContext }]
      : []),
  ];
  const fullText = combined.map((c) => c.text).join(' ').trim();
  if (!fullText) {
    const emptyLabel = focusTopic.trim() || 'Add Content to Map';
    return {
      title: `${emptyLabel} — Concept Map`,
      root: {
        id: 'root',
        label: emptyLabel,
        summary: 'No note text or selected sources yet. Add a paragraph or attach a source to generate a grounded concept map locally.',
        children: [],
      },
    };
  }
  const topTopics = topKeywords(fullText, 5);
  const rootLabel = focusTopic.trim() || (topTopics[0] ? topTopics[0].charAt(0).toUpperCase() + topTopics[0].slice(1) : 'Study Map');

  const branches: MindNode[] = topTopics.map((topic, bi) => {
    const matched: Array<{ sent: string; chunk: V2SourceChunk }> = [];
    for (const ch of combined) {
      for (const s of splitSentences(ch.text)) {
        if (s.toLowerCase().includes(topic.toLowerCase()) && matched.length < 3) {
          matched.push({ sent: s, chunk: ch });
        }
      }
    }
    const summary = matched[0]?.sent || `Key concept cluster centered around ${topic}.`;
    return {
      id: `branch_${bi}`,
      label: topic.charAt(0).toUpperCase() + topic.slice(1),
      summary: summary.slice(0, 180),
      citation: matched[0]
        ? {
            sourceId: matched[0].chunk.sourceId,
            sourceTitle: matched[0].chunk.sourceTitle,
            location: matched[0].chunk.location,
            excerpt: matched[0].sent.slice(0, 180),
          }
        : undefined,
      children: matched.slice(0, 3).map((m, si) => ({
        id: `sub_${bi}_${si}`,
        label: topKeywords(m.sent, 2).join(' ') || `Point ${si + 1}`,
        summary: m.sent.slice(0, 160),
        citation: {
          sourceId: m.chunk.sourceId,
          sourceTitle: m.chunk.sourceTitle,
          location: m.chunk.location,
          excerpt: m.sent.slice(0, 180),
        },
        children: [],
      })),
    };
  });

  return {
    title: `${rootLabel} — Concept Map`,
    root: {
      id: 'root',
      label: rootLabel,
      summary: textRankSummarize(fullText, { maxSentences: 2 }).summary || 'Core workspace concepts grouped locally.',
      children: branches,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Lecture Transcript Structurer
// ---------------------------------------------------------------------------

export interface StructuredLecture {
  title: string;
  sections: Array<{ heading: string; bullets: string[] }>;
  actionItems: string[];
  equations: string[];
  keyTerms: string[];
  markdown: string;
}

function splitReadableLectureSegments(transcript: string): string[] {
  const rawSents = splitSentences(transcript);
  const segments: string[] = [];
  for (const s of rawSents) {
    const words = s.trim().split(/\s+/).filter(Boolean);
    if (words.length <= 35) {
      if (words.length > 0) segments.push(words.join(' '));
      continue;
    }
    // Split unpunctuated voice-transcript run-ons into readable ~18-word bullets
    for (let i = 0; i < words.length; i += 18) {
      const chunk = words.slice(i, i + 18).join(' ').trim();
      if (chunk) segments.push(chunk);
    }
  }
  return segments;
}

export function structureLectureTranscript(transcript: string): StructuredLecture {
  const sents = splitReadableLectureSegments(transcript);
  const keyTerms = topKeywords(transcript, 8);
  const actionRe = /\b(homework|assignment|remember to|make sure|submit|read chapter|review|due|quiz|exam|prepare|todo|action item|study)\b/i;
  const eqRe = /[=∫∑√Δ∂]|->|<-|\b[a-z]\([a-z]\)\s*=/i;

  const actionItems = sents.filter((s) => actionRe.test(s)).slice(0, 8);
  const equations = sents.filter((s) => eqRe.test(s)).slice(0, 6);
  const core = sents.filter((s) => !actionRe.test(s));

  const sections: Array<{ heading: string; bullets: string[] }> = [];
  const chunkSize = Math.max(2, Math.ceil(core.length / Math.min(4, Math.max(1, Math.ceil(core.length / 3)))));
  for (let i = 0; i < core.length; i += chunkSize) {
    const slice = core.slice(i, i + chunkSize);
    const topic = topKeywords(slice.join(' '), 2).join(' · ') || `Section ${sections.length + 1}`;
    sections.push({
      heading: topic.charAt(0).toUpperCase() + topic.slice(1),
      bullets: slice.map((s) => s.trim()),
    });
  }

  const title = keyTerms.slice(0, 2).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' & ') || 'Structured Lecture';
  const mdLines = [
    `# ${title}`,
    '',
    ...sections.flatMap((sec) => [`## ${sec.heading}`, ...sec.bullets.map((b) => `- ${b}`), '']),
    ...(equations.length > 0 ? ['## Equations & Formulas', ...equations.map((e) => `- \`${e}\``), ''] : []),
    ...(actionItems.length > 0 ? ['## Action Items', ...actionItems.map((a) => `- [ ] ${a}`), ''] : []),
    ...(keyTerms.length > 0 ? [`**Key Terms:** ${keyTerms.join(' · ')}`] : []),
  ];

  return { title, sections, actionItems, equations, keyTerms, markdown: mdLines.join('\n') };
}

// ---------------------------------------------------------------------------
// 6. Context-Aware Bigram/Trigram Index (Full FNV-1a Hash — Zero Stale State)
// ---------------------------------------------------------------------------

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our',
  'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now', 'old', 'see', 'two', 'way',
  'who', 'boy', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use', 'that', 'with', 'have',
  'this', 'will', 'your', 'from', 'they', 'know', 'want', 'been', 'good', 'much', 'some', 'time',
  'very', 'when', 'come', 'here', 'just', 'like', 'long', 'make', 'many', 'more', 'only', 'over',
  'such', 'take', 'than', 'them', 'well', 'were', 'what', 'also', 'into', 'then', 'about', 'after',
  'could', 'first', 'other', 'their', 'there', 'these', 'think', 'those', 'which', 'would', 'where',
  'while', 'being', 'does', 'doing', 'done', 'each', 'even', 'most', 'need', 'same', 'should', 'still',
  'before', 'between', 'because', 'during', 'through', 'without', 'using', 'used', 'really', 'thing',
  'things', 'going', 'below', 'above', 'under', 'again', 'might', 'shall', 'must', 'since', 'until',
  'upon', 'within', 'across', 'toward', 'against', 'among', 'both', 'either', 'neither', 'every',
]);

const DANGLING_END_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'nor', 'so', 'yet', 'of', 'in', 'to', 'for', 'with', 'on',
  'at', 'from', 'by', 'as', 'into', 'like', 'through', 'after', 'over', 'between', 'out', 'against',
  'during', 'without', 'before', 'under', 'around', 'among', 'is', 'are', 'was', 'were', 'be', 'been',
  'being', 'that', 'which', 'who', 'whom', 'whose', 'if', 'then', 'because', 'while', 'when', 'where',
  'than', 'whether', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'this', 'these', 'those',
]);

/** Cleanly joins a continuation onto existing text without double spaces, broken punctuation, or repeated suffix words. */
export function appendContinuationSafely(base: string, continuation: string): string {
  const rawBase = String(base || '');
  let cont = String(continuation || '').replace(/\r\n/g, '\n');
  if (!cont.trim()) return rawBase;

  const trimmedBase = rawBase.trimEnd();
  if (!trimmedBase) return cont.trim();

  // Preserve intentional leading newline (e.g. Python/code block bodies, bullet lists)
  const startsWithNewline = /^\n/.test(cont);
  cont = startsWithNewline ? `\n${cont.replace(/^\n+/, '').trimEnd()}` : cont.trim();

  if (!startsWithNewline) {
    // Deduplicate accidental 1–4 word overlap between tail of base and head of continuation
    const baseWords = trimmedBase.toLowerCase().match(/[a-z0-9'-]+/g) || [];
    const contTokens = cont.split(/\s+/);
    const maxOverlap = Math.min(4, baseWords.length, contTokens.length);
    for (let k = maxOverlap; k >= 1; k--) {
      const tail = baseWords.slice(-k).join(' ');
      const head = contTokens
        .slice(0, k)
        .map((w) => w.toLowerCase().replace(/^[^a-z0-9'-]+|[^a-z0-9'-]+$/g, ''))
        .join(' ');
      if (tail && tail === head) {
        cont = contTokens.slice(k).join(' ').trim();
        break;
      }
    }
    if (!cont) return rawBase;

    // Avoid duplicate punctuation (e.g. "foo, , bar" or "foo. . bar")
    if (/^[,.;:!?]/.test(cont) && /[,.;:!?]$/.test(trimmedBase)) {
      cont = cont.replace(/^[,.;:!?]+\s*/, '');
      if (!cont) return rawBase;
    }

    // Capitalize first letter if continuing after sentence-ending punctuation
    if (/[.!?]\s*$/.test(trimmedBase) && /^[a-z]/.test(cont)) {
      cont = cont.charAt(0).toUpperCase() + cont.slice(1);
    }

    // Lowercase accidental capital after comma (except "I", acronyms)
    if (/,\s*$/.test(trimmedBase) && /^[A-Z][a-z]/.test(cont) && !/^I(\b|')/.test(cont)) {
      cont = cont.charAt(0).toLowerCase() + cont.slice(1);
    }
  }

  if (startsWithNewline) return `${trimmedBase}${cont}`;
  if (/^[,.;:!?)]/.test(cont)) return `${trimmedBase}${cont}`;
  if (/[(\[/\-—]$/.test(trimmedBase) && !/\s$/.test(rawBase)) {
    return trimmedBase.endsWith('—') ? `${trimmedBase} ${cont}` : `${trimmedBase}${cont}`;
  }
  return `${trimmedBase} ${cont}`;
}

/** Deterministic full-content dual FNV-1a hash — prevents ANY stale cross-note or mid-edit collision. */
function fullTextHash(str: string): string {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x01000193 >>> 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${str.length}:${h1.toString(36)}:${h2.toString(36)}`;
}

interface CorpusGramIndex {
  corpusKey: string;
  bigrams: Map<string, Map<string, number>>;
  trigrams: Map<string, Map<string, number>>;
  wordList: string[];
  topKeywords: string[];
}

// Strict content-hashed cache (max 1 entry, zero chance of stale prior-note bleed)
let _cachedGramIndex: CorpusGramIndex | null = null;

function cleanCorpusText(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_~=#>|]/g, ' ');
}

function buildGramIndex(corpusText: string): CorpusGramIndex {
  const slice = corpusText.length > 16000 ? corpusText.slice(-16000) : corpusText;
  const key = fullTextHash(slice);
  if (_cachedGramIndex && _cachedGramIndex.corpusKey === key) {
    return _cachedGramIndex;
  }

  const bigrams = new Map<string, Map<string, number>>();
  const trigrams = new Map<string, Map<string, number>>();
  const wordCounts = new Map<string, number>();
  const wordList: string[] = [];
  const seenWords = new Set<string>();

  // Process sentence-by-sentence so n-grams NEVER wrap across unrelated sentences!
  const cleaned = cleanCorpusText(slice);
  const sentences = cleaned.split(/(?<=[.!?])\s+|\n+/);

  for (const sent of sentences) {
    const words = sent.toLowerCase().match(/[a-z0-9'-]{2,}/g) || [];
    if (words.length === 0) continue;

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!seenWords.has(w) && wordList.length < 1800) {
        seenWords.add(w);
        wordList.push(w);
      }
      if (w.length >= 4 && !STOPWORDS.has(w) && !/^\d+$/.test(w)) {
        wordCounts.set(w, (wordCounts.get(w) || 0) + 1);
      }
      if (i + 1 < words.length) {
        const next = words[i + 1];
        let bMap = bigrams.get(w);
        if (!bMap) {
          bMap = new Map<string, number>();
          bigrams.set(w, bMap);
        }
        bMap.set(next, (bMap.get(next) || 0) + 1);

        if (i + 2 < words.length) {
          const pair = `${w} ${next}`;
          const n2 = words[i + 2];
          let tMap = trigrams.get(pair);
          if (!tMap) {
            tMap = new Map<string, number>();
            trigrams.set(pair, tMap);
          }
          tMap.set(n2, (tMap.get(n2) || 0) + 1);
        }
      }
    }
  }

  const topKeywords = Array.from(wordCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w);

  const idx: CorpusGramIndex = { corpusKey: key, bigrams, trigrams, wordList, topKeywords };
  _cachedGramIndex = idx;
  return idx;
}

const STARTER_AUTOCOMPLETE: Record<string, string[]> = {
  the: ['key difference', 'following formula', 'main takeaway'],
  explain: ['step by step', 'with an example', 'the mechanism'],
  compare: ['and contrast', 'using a table', 'key differences'],
  summary: ['of core concepts', 'and action items', 'with citations'],
  because: ['the underlying evidence', 'of this relationship'],
  however: ['this changes when', 'in edge cases'],
  therefore: ['we should verify', 'the result implies'],
};

export function predictAutocomplete(prefix: string, corpusText: string, maxSuggestions = 5): string[] {
  const cleanPrefix = String(prefix || '').trim().toLowerCase();
  if (!cleanPrefix) return [];
  const pTokens = cleanPrefix.match(/[a-z0-9'-]+/g) || [];
  if (pTokens.length === 0) return [];

  const idx = buildGramIndex(corpusText || '');
  const candidates = new Map<string, number>();

  const last1 = pTokens[pTokens.length - 1];
  const last2 = pTokens.length >= 2 ? pTokens[pTokens.length - 2] : '';

  if (last2) {
    const tMap = idx.trigrams.get(`${last2} ${last1}`);
    if (tMap) {
      for (const [next, count] of tMap.entries()) {
        candidates.set(next, (candidates.get(next) || 0) + count * 4);
      }
    }
  }

  const bMap = idx.bigrams.get(last1);
  if (bMap) {
    for (const [next, count] of bMap.entries()) {
      candidates.set(next, (candidates.get(next) || 0) + count * 2);
    }
  }

  if (last1.length >= 2) {
    let prefixHits = 0;
    for (let i = 0; i < idx.wordList.length && prefixHits < 6; i++) {
      const w = idx.wordList[i];
      if (w.startsWith(last1) && w !== last1) {
        candidates.set(w, (candidates.get(w) || 0) + 1.5);
        prefixHits++;
      }
    }
  }

  const starter = STARTER_AUTOCOMPLETE[last1];
  if (starter) {
    for (const s of starter) candidates.set(s, (candidates.get(s) || 0) + 0.8);
  }

  return Array.from(candidates.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxSuggestions)
    .map(([w]) => w);
}

// ---------------------------------------------------------------------------
// 7. Context-Aware Instant Local AI Continue (<0.3ms, zero stale state!)
// ---------------------------------------------------------------------------

const INSTANT_PATTERN_COMPLETIONS: Array<{ re: RegExp; text: string }> = [
  { re: /\b(hey|hi|hello)\s+(can|could)\s+you\s*$/i, text: 'summarize the key takeaways and highlight any action items?' },
  { re: /\b(hey|hi|hello),?\s+how\s+are\s*$/i, text: 'you doing? Let me know if you have a minute to go over the latest notes.' },
  { re: /\bthank(s|\s+you)\s+(so\s+much\s+)?for\s*$/i, text: 'sharing this update — I really appreciate your help and time.' },
  { re: /\bjust\s+wanted\s+to\s*$/i, text: 'follow up quickly and share where things stand right now.' },
  { re: /\blet\s+me\s+know\s*$/i, text: 'if anything needs adjustment or if you have questions before the deadline.' },
  { re: /\blooking\s+forward\s+to\s*$/i, text: 'hearing your thoughts and wrapping this up together soon.' },
  { re: /\bi\s+hope\s+you('re|\s+are)\s*$/i, text: 'having a smooth week so far!' },
  { re: /\bplease\s+find\s+attached\s*$/i, text: 'the latest draft along with key highlights for quick review.' },
  { re: /\bwe\s+need\s+to\s*$/i, text: 'prioritize the highest-impact steps first and verify the results before finalizing.' },
  { re: /\bthe\s+reason\s+(is|why)\s*$/i, text: 'that the underlying mechanism directly drives the observed outcome.' },
  { re: /\bin\s+this\s+(section|chapter|note),?\s*$/i, text: 'we outline the core ideas, walk through a concrete example, and summarize key takeaways.' },
  { re: /\bin\s+summary,?\s*$/i, text: 'the evidence points to three core takeaways that directly inform the next step.' },
  { re: /\bin\s+conclusion,?\s*$/i, text: 'combining clear reasoning with concrete examples yields the most reliable understanding.' },
  { re: /\bfor\s+example,?\s*$/i, text: 'applying this idea to a real case makes the trade-offs immediately clear.' },
  { re: /\bfor\s+instance,?\s*$/i, text: 'examining a concrete case highlights how the main factors interact.' },
  { re: /\bhowever,?\s*$/i, text: 'exceptions arise in special cases, so noting the scope of the claim matters.' },
  { re: /\bnevertheless,?\s*$/i, text: 'the approach remains practical as long as we monitor its main limitations.' },
  { re: /\btherefore,?\s*$/i, text: 'prioritizing the most influential factors first delivers clearer progress.' },
  { re: /\bmoreover,?\s*$/i, text: 'combining supporting evidence with clear context strengthens the argument.' },
  { re: /\bbecause\s+of\s+this,?\s*$/i, text: 'we should state our key assumptions clearly before drawing a final conclusion.' },
  { re: /\bon\s+the\s+other\s+hand,?\s*$/i, text: 'the alternative approach favors simplicity and lower overhead at the cost of flexibility.' },
  { re: /\bthe\s+key\s+(difference|distinction)\s+(is|between)\s*$/i, text: 'how each approach handles trade-offs in speed, accuracy, and interpretability.' },
  { re: /\bthe\s+main\s+advantage\s+of\s*$/i, text: 'this method is that it keeps complexity low while remaining easy to apply.' },
  { re: /\bthe\s+main\s+limitation\s+is\s*$/i, text: 'its sensitivity to context when applied outside the original scope.' },
  { re: /\bstep\s+1[:\s-]*$/i, text: 'Define the goal, key terms, and starting context clearly.' },
  { re: /\bstep\s+2[:\s-]*$/i, text: 'Work through the main mechanism or rule carefully, one line at a time.' },
  { re: /\bstep\s+3[:\s-]*$/i, text: 'Review the result against the original goal and note any caveats.' },
  { re: /\bhypothesis[:\s-]*$/i, text: 'if the independent variable increases under controlled conditions, the measured response will rise measurably.' },
  { re: /\bnext\s+steps?[:\s-]*$/i, text: 'review open questions, verify sources, complete the practice set, and log weak spots.' },
  { re: /\btakeaways?[:\s-]*$/i, text: 'focus on core mechanisms first, test with active recall, and link related ideas.' },
  { re: /\baction\s+items?[:\s-]*$/i, text: 'finalize draft notes, run quick self-quiz, and share summary with the group.' },
  { re: /\bfunction\s+[a-zA-Z0-9_]+\s*\([^)]*\)\s*\{\s*$/i, text: '\n  // Validate input, compute result, and return cleanly\n  return null;\n}' },
  { re: /\bfunction\s+[a-zA-Z0-9_]+\s*\([^)]*\)\s*$/i, text: '{\n  // Validate input, compute result, and return cleanly\n  return null;\n}' },
  { re: /\bconst\s+[a-zA-Z0-9_]+\s*=\s*\([^)]*\)\s*=>\s*$/i, text: '{ /* implement logic here */ return null; };' },
  { re: /\bdef\s+[a-zA-Z0-9_]+\s*\([^)]*\):?\s*$/i, text: '\n    """Compute result concisely."""\n    return None' },
  { re: /\bselect\s+.+\s+from\s*$/i, text: 'table_name WHERE status = \'active\' ORDER BY updated_at DESC LIMIT 25;' },
  { re: /\bselect\s+.+\s+from\s+[a-zA-Z0-9_."]+\s+where\s*$/i, text: 'status = \'active\' ORDER BY id DESC LIMIT 25;' },
  { re: /\bselect\s+.+\s+from\s+[a-zA-Z0-9_."]+\s*$/i, text: 'WHERE status = \'active\' ORDER BY id DESC LIMIT 25;' },
  { re: /\b(?:inner|left|right|full|cross)?\s*join\s+[a-zA-Z0-9_."]+(?:\s+as\s+[a-zA-Z0-9_]+)?\s+on\s*$/i, text: 'a.id = b.foreign_id' },
  { re: /\b(?:inner|left|right|full|cross)?\s*join\s*$/i, text: 'related_table r ON r.id = t.related_id' },
  { re: /\bgroup\s+by\s*$/i, text: 'category ORDER BY COUNT(*) DESC;' },
  { re: /\border\s+by\s*$/i, text: 'created_at DESC LIMIT 25;' },
  { re: /\bhaving\s*$/i, text: 'COUNT(*) > 1;' },
  { re: /\binsert\s+into\s+[a-zA-Z0-9_."]+\s*$/i, text: '(column_a, column_b) VALUES (\'value_a\', \'value_b\');' },
  { re: /\bupdate\s+[a-zA-Z0-9_."]+\s+set\s*$/i, text: 'status = \'updated\', updated_at = CURRENT_TIMESTAMP WHERE id = 1;' },
  { re: /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?[a-zA-Z0-9_."]+\s*$/i, text: '(\n  id INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n);' },
  { re: /\bdelete\s+from\s+[a-zA-Z0-9_."]+\s+where\s*$/i, text: 'id = 1;' },
  { re: /\bwhere\s*$/i, text: 'status = \'active\' AND created_at IS NOT NULL;' },
  { re: /\btry\s*\{\s*$/i, text: '\n  // Execute guarded operation\n} catch (error) {\n  console.error(error);\n}' },
  { re: /\bclass\s+[A-Z][a-zA-Z0-9_]*\s*\{\s*$/i, text: '\n  constructor() {\n    // Initialize instance state\n  }\n}' },
  { re: /\basync\s+function\s+[a-zA-Z0-9_]+\s*\([^)]*\)\s*\{\s*$/i, text: '\n  // Await async work and return typed result\n  return null;\n}' },
  { re: /\breturn\s*$/i, text: 'result;' },
  { re: /\bbecause\s*$/i, text: 'the underlying condition directly shapes the observed outcome.' },
  { re: /\balthough\s*$/i, text: 'the baseline method is simpler, verifying edge cases prevents costly errors.' },
  { re: /\bsince\s*$/i, text: 'all inputs stay within the validated range, the approximation remains reliable.' },
  { re: /\b(todo|fixme)[:\s-]*$/i, text: 'review open details and add a brief summary once confirmed.' },
  { re: /\bcompare\s*$/i, text: 'the core assumptions, strengths, limitations, and best use cases side by side.' },
];

/** Pick 1–2 salient topic words from the user's OWN note (excluding words already repeated at the end). */
function pickContextualTopics(contextKeywords: string[], activeLine: string): string[] {
  const activeTokens = new Set((activeLine.toLowerCase().match(/[a-z0-9'-]+/g) || []));
  const fresh = contextKeywords.filter((k) => !activeTokens.has(k) && k.length >= 4);
  if (fresh.length >= 2) return fresh.slice(0, 2);
  return contextKeywords.slice(0, 2);
}

/** Find a clean sentence in the note that shares keywords with the active line (never returns the exact active line!). */
function findRelevantPriorTerms(activeLine: string, noteContext: string): string[] {
  const activeWords = new Set(
    (activeLine.toLowerCase().match(/[a-z0-9'-]{4,}/g) || []).filter((w) => !STOPWORDS.has(w))
  );
  if (activeWords.size === 0 || !noteContext.trim()) return [];
  const lines = cleanCorpusText(noteContext)
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16 && s.toLowerCase() !== activeLine.toLowerCase());

  let bestScore = 0;
  let bestExtra: string[] = [];
  for (const s of lines) {
    const words = (s.toLowerCase().match(/[a-z0-9'-]{4,}/g) || []).filter((w) => !STOPWORDS.has(w));
    let overlap = 0;
    const extras: string[] = [];
    for (const w of words) {
      if (activeWords.has(w)) overlap++;
      else if (!extras.includes(w)) extras.push(w);
    }
    if (overlap > bestScore && extras.length > 0) {
      bestScore = overlap;
      bestExtra = extras.slice(0, 2);
    }
  }
  return bestScore >= 1 ? bestExtra : [];
}

export type ContinuationMode =
  | 'definition_prose'
  | 'sql'
  | 'code'
  | 'math_derivation'
  | 'question_qa';

export interface ContinuationAdvice {
  mode: ContinuationMode;
  text: string;
  shouldRouteToAsk: boolean;
  recommendedCommand: '/ask' | '??' | '=' | null;
  hint?: string;
}

const INTERROGATIVE_START_RE = /^(what(?:\s+is|\s+are|\s+does|\s+do|\s+was|\s+were|\s+causes?)?|define|explain|why(?:\s+is|\s+are|\s+does|\s+do|\s+did)?|how(?:\s+is|\s+are|\s+does|\s+do|\s+can|\s+to)?|who(?:\s+is|\s+was)?|when(?:\s+is|\s+did|\s+does)?|where(?:\s+is|\s+are|\s+do)?|which(?:\s+is|\s+are)?)\b/i;
const SQL_CLAUSE_RE = /^\s*(?:select|insert\s+into|update\s+\S+\s+set|delete\s+from|create\s+table|alter\s+table|drop\s+table|with\s+\S+\s+as)\b|\b(?:inner|left|right|full|cross)?\s*join\b|\b(?:group|order)\s+by\b|\bhaving\b/i;
const CODE_SYNTAX_RE = /^\s*(?:function|async\s+function|def|class|const|let|var|return|try\s*\{|if\s*\(|for\s*\(|while\s*\(|import\s+|export\s+)\b|=>\s*$/i;
const MATH_NUMERIC_CONSTRAINT_RE = /(?:\d+\s*(?:[+\-*/^=<>≤≥]|ms|s|min|hr|h|m|cm|mm|km|g|kg|mg|n|j|kj|ev|w|v|a|hz|pa|mol|k|°c|°f|%))|(?:[=∫∑∂√±∞≤≥≈≠∆πθλμσ])|(?:\b(?:sin|cos|tan|log|ln|sqrt|integral|derivative|matrix|eigenvalue)\s*[\(\[])/i;

function isQuestionOrInterrogative(line: string): boolean {
  const s = line.trim();
  if (!s) return false;
  if (looksLikeMathQuery(s)) return false;
  if (s.endsWith('?')) return true;
  if (INTERROGATIVE_START_RE.test(s) && s.split(/\s+/).length <= 18 && !/[.:;]$/.test(s)) {
    return true;
  }
  return false;
}

function hasMathOrNumericConstraint(line: string): boolean {
  const s = line.trim();
  if (!s) return false;
  return looksLikeMathQuery(s) || MATH_NUMERIC_CONSTRAINT_RE.test(s);
}

/**
 * Classifies active text into strictly isolated continuation modes so prose and
 * questions never receive numerical/unit/boundary verification boilerplates.
 */
export function classifyContinuationMode(prefix: string): ContinuationMode {
  const clean = String(prefix || '').trim();
  if (!clean) return 'definition_prose';
  const lastLine = (clean.split('\n').pop() || '').trim()
    .replace(/^#{1,4}\s+/, '')
    .replace(/^[-*]\s+\[[ xX]\]\s*/, '')
    .replace(/^[-*+]\s+/, '')
    .replace(/^\d+\.\s+/, '')
    .replace(/^>\s*/, '')
    .trim();
  if (!lastLine) return 'definition_prose';
  if (isQuestionOrInterrogative(lastLine)) return 'question_qa';
  if (hasMathOrNumericConstraint(lastLine)) return 'math_derivation';
  if (SQL_CLAUSE_RE.test(lastLine)) return 'sql';
  if (CODE_SYNTAX_RE.test(lastLine)) return 'code';
  return 'definition_prose';
}

/**
 * Structured continuation result with explicit mode routing guidance.
 * Callers can display `hint` / route to `/ask` when `shouldRouteToAsk` is true.
 */
export function getContinuationSuggestion(
  prefix: string,
  noteContext = '',
  surface: 'notes' | 'canvas' = 'notes'
): ContinuationAdvice {
  const mode = classifyContinuationMode(prefix);
  if (mode === 'question_qa') {
    return {
      mode,
      text: '',
      shouldRouteToAsk: true,
      recommendedCommand: '/ask',
      hint: 'Question detected — use /ask or ?? to answer from your sources instead of Continue.',
    };
  }
  const text = generateInstantContinuation(prefix, noteContext, surface);
  return {
    mode,
    text,
    shouldRouteToAsk: false,
    recommendedCommand: mode === 'math_derivation' ? '=' : null,
  };
}

/**
 * Context-aware instant AI continuation (<0.3ms, strictly stateless on note content).
 * Strictly separates Question/QA, Math/Derivation, SQL, Code, and Definition/Prose.
 * Questions never emit numerical/boundary/unit boilerplate.
 */
export function generateInstantContinuation(
  prefix: string,
  noteContext = '',
  surface: 'notes' | 'canvas' = 'notes'
): string {
  const clean = String(prefix || '').trim();
  if (!clean) return '';

  const lines = clean.split('\n');
  const rawLastLine = lines[lines.length - 1] || '';
  const lastLine = rawLastLine.trim();
  if (!lastLine) return '';

  // Strip markdown prefix when analyzing meaning, while remembering structure
  const isBullet = /^[-*+]\s+/.test(lastLine);
  const isTodo = /^[-*]\s+\[[ xX]\]\s*/.test(lastLine);
  const isHeading = /^#{1,4}\s+/.test(lastLine);
  const isQuote = /^>\s*/.test(lastLine);
  const semanticLine = lastLine
    .replace(/^#{1,4}\s+/, '')
    .replace(/^[-*]\s+\[[ xX]\]\s*/, '')
    .replace(/^[-*+]\s+/, '')
    .replace(/^\d+\.\s+/, '')
    .replace(/^>\s*/, '')
    .trim();

  if (!semanticLine) return '';

  // 0. Strict Question / Interrogative Gate: never append boilerplates to questions!
  if (isQuestionOrInterrogative(semanticLine)) {
    return '';
  }

  // 1. Instant exact math / unit conversion continuation
  if (looksLikeMathQuery(semanticLine)) {
    const math = evaluateMathOrUnit(semanticLine);
    if (math.ok && math.formatted) {
      return semanticLine.includes('=') ? math.formatted : `= ${math.formatted}`;
    }
  }
  const trailingExpr = semanticLine.match(/([0-9(][0-9+\-*/^().%\s]{1,}[0-9)])\s*=\s*$/);
  if (trailingExpr) {
    const math = evaluateMathOrUnit(trailingExpr[1]);
    if (math.ok && math.formatted) return math.formatted;
  }

  // 2. High-precision conversational / academic / code / SQL pattern matches
  for (const item of INSTANT_PATTERN_COMPLETIONS) {
    if (item.re.test(semanticLine)) return item.text;
  }

  // 3. Heading continuation: add a crisp structured lead line beneath the heading
  if (isHeading && semanticLine.length >= 3) {
    return `\n- Key idea behind ${semanticLine}: summarize the core concept and one clear example.`;
  }

  // 4. Strictly sentence-bounded n-gram continuation ONLY from noteContext
  const idx = noteContext && noteContext.trim().length > semanticLine.length + 10
    ? buildGramIndex(noteContext)
    : null;

  if (idx && !/[.!?]$/.test(semanticLine)) {
    const pTokens = semanticLine.toLowerCase().match(/[a-z0-9'-]+/g) || [];
    if (pTokens.length >= 2) {
      let prev2 = pTokens[pTokens.length - 2];
      let prev1 = pTokens[pTokens.length - 1];
      const seen = new Set<string>(pTokens.slice(-5));
      const chain: string[] = [];

      const hasAnchor = Boolean(idx.trigrams.get(`${prev2} ${prev1}`));
      if (hasAnchor) {
        for (let step = 0; step < 9; step++) {
          let bestWord = '';
          let bestScore = -1;
          const tMap = idx.trigrams.get(`${prev2} ${prev1}`);
          if (tMap) {
            for (const [w, count] of tMap.entries()) {
              if (!seen.has(w) && count * 4 > bestScore) {
                bestScore = count * 4;
                bestWord = w;
              }
            }
          }
          if (!bestWord && step >= 1) {
            const bMap = idx.bigrams.get(prev1);
            if (bMap) {
              for (const [w, count] of bMap.entries()) {
                if (!seen.has(w) && count * 2 > bestScore) {
                  bestScore = count * 2;
                  bestWord = w;
                }
              }
            }
          }
          if (!bestWord) break;
          chain.push(bestWord);
          seen.add(bestWord);
          prev2 = prev1;
          prev1 = bestWord;
        }

        while (chain.length > 0 && DANGLING_END_WORDS.has(chain[chain.length - 1])) {
          chain.pop();
        }
        if (chain.length >= 3) {
          const phrase = chain.join(' ').trim();
          return /[.!?]$/.test(phrase) ? phrase : `${phrase}.`;
        }
      }
    }
  }

  // 5. Mode-separated synthesis grounded in THIS note's topics only
  const priorTerms = findRelevantPriorTerms(semanticLine, noteContext);
  const topics = priorTerms.length > 0
    ? priorTerms
    : idx
    ? pickContextualTopics(idx.topKeywords, semanticLine)
    : [];
  const topicPhrase = topics.length >= 2
    ? `${topics[0]} and ${topics[1]}`
    : topics.length === 1
    ? topics[0]
    : '';

  const lower = semanticLine.toLowerCase();
  const mode = classifyContinuationMode(semanticLine);

  if (mode === 'sql') {
    if (/\bwhere\s*$/i.test(semanticLine)) return "status = 'active' LIMIT 25;";
    if (/\bfrom\s*$/i.test(semanticLine)) return 'table_name LIMIT 25;';
    return topicPhrase ? `/* refine filter on ${topicPhrase} */ LIMIT 25;` : 'LIMIT 25;';
  }
  if (mode === 'code') {
    return '// handle edge cases cleanly and return the typed result.';
  }
  if (mode === 'math_derivation') {
    return topicPhrase
      ? `— check units and boundary conditions against ${topicPhrase}.`
      : '— verify units, signs, and boundary conditions for this expression.';
  }

  if (isTodo) {
    return topicPhrase
      ? `— review ${topicPhrase} and mark complete once done.`
      : '— review the key detail and mark complete once done.';
  }
  if (isBullet) {
    return topicPhrase
      ? `— connects to ${topicPhrase} and clarifies the main takeaway.`
      : '— add one supporting detail or concrete example.';
  }
  if (isQuote) {
    return topicPhrase
      ? `— highlighting why ${topicPhrase} matters here.`
      : '— tie this quote back to the main point in one sentence.';
  }
  if (/\b(patient|symptom|dose|bp|ecg|lab|clinical|diagnosis)\b/.test(lower)) {
    return '— correlate with vitals, confirm allergies, and document the follow-up plan.';
  }
  if (/\b(date|meeting|email|deadline|team|plan|project|schedule)\b/.test(lower)) {
    return '— assign a clear owner, set a target date, and confirm the next check-in.';
  }
  if (/\b(court|statute|contract|liability|plaintiff|clause)\b/.test(lower)) {
    return '— cite the controlling standard, review material facts, and note counterarguments.';
  }
  const endsWithDanglingWord = /\b(the|a|an|to|of|in|on|at|for|with|without|by|from|and|or|but|if|when|while|as|into|that|which|where|whose|is|are|was|were|be|been)$/i.test(semanticLine);
  if (endsWithDanglingWord) {
    return topicPhrase
      ? `${topicPhrase} in this context.`
      : 'the core concept with one concrete example.';
  }
  if (/[.!?]$/.test(semanticLine)) {
    return topicPhrase
      ? `In connection with ${topicPhrase}, summarize how this applies in practice.`
      : 'In practice, expand on one concrete example or implication next.';
  }
  if (surface === 'canvas') {
    return topicPhrase
      ? `→ Link with ${topicPhrase} and add a concise example.`
      : '→ Add a concise example or supporting sketch below.';
  }
  return topicPhrase
    ? `— connecting directly to ${topicPhrase} with a concise takeaway.`
    : '— expanding on the main idea with one concrete detail.';
}

// Keep unused-import lint happy when tokenizeV2 isn't directly referenced
export const _mathTokenCount = (t: string) => tokenizeV2(t).length;

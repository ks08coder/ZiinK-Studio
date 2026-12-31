import { DOMAIN_SYMBOLS, formatSciNumber, safeEvaluateMath } from './scientific';

export interface SmartSuggestion {
  label: string;
  detail?: string;
  insert: string;
  replacePattern?: 'slash_symbol' | 'macro' | 'replace_line' | 'word_suffix' | 'append';
  kind: 'calc' | 'unit' | 'symbol' | 'macro' | 'word' | 'phrase';
}

// Curated cross-domain terms & everyday conversational writing vocabulary
const DOMAIN_VOCAB: string[] = [
  // Everyday & Writing Connectors
  'however', 'therefore', 'furthermore', 'meanwhile', 'consequently', 'nevertheless',
  'specifically', 'additionally', 'overall', 'basically', 'essentially', 'definitely',
  'probably', 'actually', 'usually', 'especially', 'important', 'interesting', 'together',
  'understand', 'remember', 'tomorrow', 'yesterday', 'schedule', 'question', 'suggestion',
  'example', 'summary', 'feedback', 'progress', 'deadline', 'project', 'meeting', 'follow-up',
  'clarification', 'appreciate', 'absolutely', 'understandable', 'recommend', 'brainstorm',
  'prioritize', 'organize', 'collaborate', 'explain', 'compare', 'difference', 'improvement',
  // Maths & Stats
  'derivative', 'antiderivative', 'differentiable', 'integration', 'integral', 'summation',
  'eigenvalue', 'eigenvector', 'determinant', 'orthogonal', 'orthonormal', 'polynomial',
  'quadratic', 'logarithmic', 'exponential', 'asymptote', 'convergent', 'divergent',
  'probability', 'conditional', 'distribution', 'variance', 'covariance', 'correlation',
  'hypothesis', 'significance', 'confidence', 'regression', 'theorem', 'corollary', 'lemma',
  'contradiction', 'induction', 'isomorphism', 'homomorphism', 'continuity', 'differentiation',
  // Sciences
  'photosynthesis', 'mitochondria', 'ribosome', 'endoplasmic', 'transcription', 'translation',
  'equilibrium', 'thermodynamics', 'enthalpy', 'entropy', 'stoichiometry', 'molarity',
  'electronegativity', 'oxidation', 'reduction', 'catalysis', 'activation', 'wavelength',
  'frequency', 'amplitude', 'momentum', 'acceleration', 'velocity', 'electrostatic',
  'electromagnetic', 'refraction', 'diffraction', 'interference', 'superposition',
  'quantum', 'relativity', 'spectroscopy', 'chromatography', 'titration', 'precipitate',
  'experiment', 'independent', 'dependent', 'control', 'observation', 'conclusion',
  // Medicine & Nursing
  'diagnosis', 'differential', 'prognosis', 'etiology', 'pathophysiology', 'symptom',
  'hypertension', 'hypotension', 'tachycardia', 'bradycardia', 'dyspnea', 'cyanosis',
  'auscultation', 'palpation', 'percussion', 'inflammation', 'antibiotic', 'analgesic',
  'dosage', 'concentration', 'infusion', 'intravenous', 'subcutaneous', 'intramuscular',
  'electrolytes', 'creatinine', 'hemoglobin', 'hematocrit', 'leukocytes', 'platelets',
  'saturation', 'perfusion', 'metabolism', 'prescription', 'allergies', 'contraindication',
  // Programming & CS
  'algorithm', 'asymptotic', 'complexity', 'recursion', 'memoization', 'dynamic programming',
  'architecture', 'authentication', 'authorization', 'middleware', 'endpoint', 'payload',
  'database', 'normalization', 'transaction', 'concurrency', 'deadlock', 'throughput',
  'latency', 'scalability', 'distributed', 'consensus', 'encryption', 'polymorphism',
  'encapsulation', 'inheritance', 'abstraction', 'refactoring', 'observability', 'deployment',
  'embedding', 'transformer', 'attention', 'gradient', 'backpropagation', 'regularization',
  // Literature & Research
  'juxtaposition', 'foreshadowing', 'metaphor', 'alliteration', 'personification',
  'symbolism', 'protagonist', 'antagonist', 'narrative', 'perspective', 'rhetorical',
  'methodology', 'qualitative', 'quantitative', 'bibliography', 'literature', 'synthesis',
  'counterargument', 'implication', 'limitation', 'framework', 'phenomenology', 'citation',
];

// Fast zero-latency conversational & writing phrase continuations
const CONVO_CONTINUATIONS: Array<{ trigger: RegExp; options: Array<{ label: string; insert: string; detail: string }> }> = [
  {
    trigger: /\b(hey|hi|hello)\s+(can|could)\s+you$/i,
    options: [
      { label: 'summarize this?', insert: ' summarize this quickly?', detail: 'chat' },
      { label: 'explain simply?', insert: ' explain this simply?', detail: 'chat' },
      { label: 'help me write…', insert: ' help me write a clearer version of this?', detail: 'writing' },
    ],
  },
  {
    trigger: /\bthanks\s+for$/i,
    options: [
      { label: 'your help!', insert: ' your help!', detail: 'reply' },
      { label: 'sharing this!', insert: ' sharing this!', detail: 'reply' },
      { label: 'the quick update', insert: ' the quick update — really appreciate it.', detail: 'email' },
    ],
  },
  {
    trigger: /\bthank\s+you\s+so$/i,
    options: [{ label: 'much!', insert: ' much!', detail: 'reply' }],
  },
  {
    trigger: /\blet\s+me\s+know$/i,
    options: [
      { label: 'when you are free', insert: ' when you are free to review.', detail: 'chat' },
      { label: 'if you have questions', insert: ' if you have any questions!', detail: 'email' },
      { label: 'what you think', insert: ' what you think about this.', detail: 'chat' },
    ],
  },
  {
    trigger: /\bplease\s+let\s+me$/i,
    options: [{ label: 'know if…', insert: ' know if anything needs updating.', detail: 'email' }],
  },
  {
    trigger: /\blooking\s+forward$/i,
    options: [
      { label: 'to hearing from you', insert: ' to hearing from you.', detail: 'email' },
      { label: 'to our study session', insert: ' to our study session!', detail: 'chat' },
    ],
  },
  {
    trigger: /\bjust\s+wanted\s+to$/i,
    options: [
      { label: 'check in', insert: ' check in on how this is going.', detail: 'chat' },
      { label: 'share a quick update', insert: ' share a quick update on our progress.', detail: 'email' },
      { label: 'follow up', insert: ' follow up on my previous note.', detail: 'email' },
    ],
  },
  {
    trigger: /\bi\s+hope\s+you$/i,
    options: [{ label: 'are doing well!', insert: ' are doing well!', detail: 'email' }],
  },
  {
    trigger: /\bsounds\s+(good|great)$/i,
    options: [
      { label: '— talk soon!', insert: ' — talk soon!', detail: 'chat' },
      { label: 'to me!', insert: ' to me, let us go with that.', detail: 'chat' },
    ],
  },
  {
    trigger: /\bmakes\s+sense$/i,
    options: [{ label: ', thanks!', insert: ', thanks for clarifying!', detail: 'chat' }],
  },
  {
    trigger: /\bi\s+agree$/i,
    options: [
      { label: 'with that point', insert: ' with that point completely.', detail: 'writing' },
      { label: '— good idea', insert: ' — that is a really good idea.', detail: 'chat' },
    ],
  },
  {
    trigger: /\bin\s+other$/i,
    options: [{ label: 'words, …', insert: ' words, ', detail: 'writing' }],
  },
  {
    trigger: /\bon\s+the\s+other$/i,
    options: [{ label: 'hand, …', insert: ' hand, ', detail: 'writing' }],
  },
  {
    trigger: /\bfor\s+example$/i,
    options: [{ label: ', consider…', insert: ', consider ', detail: 'writing' }],
  },
  {
    trigger: /\bin\s+summary$/i,
    options: [{ label: ', the main takeaway is…', insert: ', the main takeaway is ', detail: 'writing' }],
  },
  {
    trigger: /\bin\s+conclusion$/i,
    options: [{ label: ', …', insert: ', ', detail: 'writing' }],
  },
  {
    trigger: /\bas\s+a\s+result$/i,
    options: [{ label: ', …', insert: ', ', detail: 'writing' }],
  },
  {
    trigger: /\bto\s+be\s+honest$/i,
    options: [{ label: ', I think…', insert: ', I think ', detail: 'chat' }],
  },
  {
    trigger: /\bquick\s+reminder$/i,
    options: [{ label: 'that…', insert: ' that ', detail: 'note' }],
  },
  {
    trigger: /\bbest\s+regards$/i,
    options: [{ label: ',', insert: ',\n', detail: 'email' }],
  },
  {
    trigger: /\bcan\s+we\s+meet$/i,
    options: [
      { label: 'tomorrow?', insert: ' tomorrow to go over this?', detail: 'chat' },
      { label: 'later today?', insert: ' later today for 15 minutes?', detail: 'chat' },
    ],
  },
  {
    trigger: /\bwhat\s+do\s+you$/i,
    options: [
      { label: 'think?', insert: ' think about this approach?', detail: 'chat' },
      { label: 'recommend?', insert: ' recommend focusing on first?', detail: 'chat' },
    ],
  },
  {
    trigger: /\bfeel\s+free$/i,
    options: [{ label: 'to reach out', insert: ' to reach out anytime.', detail: 'email' }],
  },
  {
    trigger: /\bno\s+worries$/i,
    options: [{ label: ', take your time!', insert: ', take your time!', detail: 'chat' }],
  },
  {
    trigger: /\bthat\s+being$/i,
    options: [{ label: 'said, …', insert: ' said, ', detail: 'writing' }],
  },
  {
    trigger: /\bdue\s+to\s+the$/i,
    options: [{ label: 'fact that…', insert: ' fact that ', detail: 'writing' }],
  },
  {
    trigger: /\bfirst\s+of$/i,
    options: [{ label: 'all, …', insert: ' all, ', detail: 'writing' }],
  },
  {
    trigger: /\bnext\s+steps$/i,
    options: [{ label: ': …', insert: ':\n- ', detail: 'note' }],
  },
  {
    trigger: /\bkey\s+takeaways?$/i,
    options: [{ label: ': …', insert: ':\n- ', detail: 'note' }],
  },
  {
    trigger: /\bpro\s+tip$/i,
    options: [{ label: ': …', insert: ': ', detail: 'note' }],
  },
];

const UNIT_CONVERSIONS: Array<{ from: string; to: string; fn: (v: number) => number; outUnit: string }> = [
  { from: 'km', to: 'mi', fn: (v) => v * 0.621371, outUnit: 'mi' },
  { from: 'mi', to: 'km', fn: (v) => v * 1.60934, outUnit: 'km' },
  { from: 'm', to: 'ft', fn: (v) => v * 3.28084, outUnit: 'ft' },
  { from: 'ft', to: 'm', fn: (v) => v * 0.3048, outUnit: 'm' },
  { from: 'cm', to: 'in', fn: (v) => v / 2.54, outUnit: 'in' },
  { from: 'in', to: 'cm', fn: (v) => v * 2.54, outUnit: 'cm' },
  { from: 'kg', to: 'lb', fn: (v) => v * 2.20462, outUnit: 'lb' },
  { from: 'kg', to: 'lbs', fn: (v) => v * 2.20462, outUnit: 'lb' },
  { from: 'lb', to: 'kg', fn: (v) => v * 0.453592, outUnit: 'kg' },
  { from: 'lbs', to: 'kg', fn: (v) => v * 0.453592, outUnit: 'kg' },
  { from: 'g', to: 'oz', fn: (v) => v * 0.035274, outUnit: 'oz' },
  { from: 'oz', to: 'g', fn: (v) => v * 28.3495, outUnit: 'g' },
  { from: 'l', to: 'ml', fn: (v) => v * 1000, outUnit: 'mL' },
  { from: 'ml', to: 'l', fn: (v) => v / 1000, outUnit: 'L' },
  { from: 'c', to: 'f', fn: (v) => (v * 9) / 5 + 32, outUnit: '°F' },
  { from: 'f', to: 'c', fn: (v) => ((v - 32) * 5) / 9, outUnit: '°C' },
  { from: 'c', to: 'k', fn: (v) => v + 273.15, outUnit: 'K' },
  { from: 'k', to: 'c', fn: (v) => v - 273.15, outUnit: '°C' },
  { from: 'hr', to: 'min', fn: (v) => v * 60, outUnit: 'min' },
  { from: 'min', to: 's', fn: (v) => v * 60, outUnit: 's' },
];

function getMacros(): Array<{ trigger: string; label: string; insert: string }> {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toTimeString().slice(0, 5);
  return [
    { trigger: ';today', label: dateStr, insert: dateStr },
    { trigger: ';time', label: timeStr, insert: timeStr },
    { trigger: ';stamp', label: `${dateStr} ${timeStr}`, insert: `${dateStr} ${timeStr}` },
    { trigger: ';hi', label: 'Friendly greeting', insert: 'Hi there! Hope you are doing well. ' },
    { trigger: ';thanks', label: 'Warm thank-you', insert: 'Thanks so much for your help — I really appreciate it!' },
    { trigger: ';followup', label: 'Polite follow-up', insert: 'Just following up quickly on my previous message. Let me know what you think whenever you have a moment.' },
    { trigger: ';email', label: 'Email skeleton', insert: 'Hi [Name],\n\nHope you are having a great week. I wanted to reach out regarding \n\nBest regards,\n' },
    { trigger: ';meeting', label: 'Meeting recap', insert: 'Attendees: \nKey Decisions: \n- \nNext Steps:\n- ' },
    { trigger: ';proscons', label: 'Pros & Cons frame', insert: 'Pros:\n- \n\nCons:\n- ' },
    { trigger: ';essay', label: 'Essay paragraph PEEL', insert: 'Point: \nEvidence: \nExplanation: \nLink: ' },
    { trigger: ';soap', label: 'SOAP Note frame', insert: 'S: \nO: \nA: \nP: ' },
    { trigger: ';cornell', label: 'Cornell summary', insert: 'Cue: \nNotes: \nSummary: ' },
    { trigger: ';proof', label: 'Proof block', insert: 'Given: \nClaim: \nProof: \n∴ Q.E.D. □' },
    { trigger: ';lab', label: 'Lab report frame', insert: 'Hypothesis: \nMethod: \nResults: \nConclusion: ' },
    { trigger: ';cite', label: 'APA cite stub', insert: '(Author, Year, p. )' },
  ];
}

/** Supercharged 0ms local autocomplete: conversational phrases, macros, math, unit conversions, \symbols, and corpus + academic vocab */
export function getSmartAutocomplete(
  text: string,
  extraCorpus: string[] = []
): SmartSuggestion[] {
  const out: SmartSuggestion[] = [];
  const lastLineRaw = text.split('\n').pop() || '';
  const lastLine = lastLineRaw.trim();
  if (!lastLine) return out;

  // 1. Macro shortcuts (;today, ;hi, ;email, ;soap, ;proof...)
  const macroMatch = lastLineRaw.match(/(;[a-zA-Z]*)$/);
  if (macroMatch) {
    const q = macroMatch[1].toLowerCase();
    for (const m of getMacros()) {
      if (m.trigger.startsWith(q)) {
        out.push({
          label: `${m.trigger}`,
          detail: m.label,
          insert: m.insert,
          replacePattern: 'macro',
          kind: 'macro',
        });
      }
    }
    if (out.length > 0) return out.slice(0, 7);
  }

  // 2. Backslash scientific symbols (\alpha, \sum, \rightleftharpoons, fuzzy label match)
  const slashMatch = lastLineRaw.match(/(\\[a-zA-Z0-9]*)$/);
  if (slashMatch) {
    const q = slashMatch[1].slice(1).toLowerCase();
    const ranked = DOMAIN_SYMBOLS.map((s) => {
      const tok = s.token.slice(1).toLowerCase();
      const lbl = s.label.toLowerCase();
      let score = 0;
      if (!q) score = 1;
      else if (tok === q) score = 100;
      else if (tok.startsWith(q)) score = 70;
      else if (lbl.startsWith(q)) score = 50;
      else if (tok.includes(q) || lbl.includes(q)) score = 25;
      return { s, score };
    })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    return ranked.map(({ s }) => ({
      label: s.symbol,
      detail: `${s.token} · ${s.label}`,
      insert: s.symbol,
      replacePattern: 'slash_symbol',
      kind: 'symbol',
    }));
  }

  // 3. Natural percentage calculation: e.g. "15% of 240" or "25% off 80"
  const pctMatch = lastLine.match(/(\d+(?:\.\d+)?)\s*%\s*(of|off)\s*(\d+(?:\.\d+)?)$/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const mode = pctMatch[2].toLowerCase();
    const base = Number(pctMatch[3]);
    const val = mode === 'of' ? (pct / 100) * base : base * (1 - pct / 100);
    const fmt = formatSciNumber(val);
    out.push({
      label: `= ${fmt}`,
      detail: `${pct}% ${mode} ${base}`,
      insert: ` = ${fmt}`,
      replacePattern: 'append',
      kind: 'calc',
    });
  }

  // 4. Unit conversion: e.g. "50 km to mi" or "100 c in f"
  const unitMatch = lastLine.match(/(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(?:to|in|->)\s*([a-zA-Z]+)$/i);
  if (unitMatch) {
    const val = Number(unitMatch[1]);
    const from = unitMatch[2].toLowerCase();
    const to = unitMatch[3].toLowerCase();
    const conv = UNIT_CONVERSIONS.find((c) => c.from === from && c.to === to);
    if (conv) {
      const converted = formatSciNumber(conv.fn(val));
      out.push({
        label: `= ${converted} ${conv.outUnit}`,
        detail: `${val} ${from} → ${to}`,
        insert: ` = ${converted} ${conv.outUnit}`,
        replacePattern: 'append',
        kind: 'unit',
      });
    }
  }

  // 5. Live math expression evaluation anywhere at end of line or full line
  const exprCandidate = lastLine.replace(/^.*[:;]\s*/, '').replace(/=\s*$/, '').trim();
  if (/[+\-*/^√]/.test(exprCandidate) || /^[a-z]+\(/i.test(exprCandidate)) {
    const val = safeEvaluateMath(exprCandidate);
    if (val !== null && exprCandidate.length >= 2) {
      const fmt = formatSciNumber(val);
      if (fmt !== exprCandidate) {
        out.push({
          label: `= ${fmt}`,
          detail: 'live calc',
          insert: lastLine.endsWith('=') ? ` ${fmt}` : ` = ${fmt}`,
          replacePattern: 'append',
          kind: 'calc',
        });
      }
    }
  }

  // 6. Interrogative / command hard-block for inline prose/bigram/word predictions
  // (macros, \symbols, math calc, and unit conversions above still work normally).
  const isInterrogativeOrCommand =
    /^\s*(?:\/ask|\/answer|\?\?|->\s*ai|::)\b/i.test(lastLine) ||
    /\?\s*["')\]}]*$/.test(lastLine) ||
    /^\s*(?:what\s+(?:is|are|was|were|does|do|did)|define|explain|why\s+(?:is|are|does|do|did)|how\s+(?:does|do|is|are|can|to)|who\s+(?:is|was|are)|when\s+(?:is|was|did)|where\s+(?:is|are|did))\b/i.test(
      lastLine
    );
  if (isInterrogativeOrCommand) {
    return out.slice(0, 8);
  }

  // Sanitize extraCorpus: exclude markdown headings, /ask, ??, citation markers ([1]), URLs, and command tokens
  const cleanCorpusTokens: string[] = [];
  for (const raw of extraCorpus) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^#{1,6}$/.test(trimmed) || /^(?:\/ask|\/answer|\?\?|::)$/i.test(trimmed)) continue;
    if (/^\[\d+\]$/.test(trimmed) || /^https?:\/\//i.test(trimmed)) continue;
    const clean = trimmed
      .replace(/\[\d+\]/g, '')
      .replace(/^[^a-zA-Z0-9'-]+|[^a-zA-Z0-9'-]+$/g, '');
    if (clean.length < 2 || /\?/.test(trimmed)) continue;
    cleanCorpusTokens.push(clean);
  }

  // Recent window token frequency for anti-repetition (block >=2 occurrences in last 16 words)
  const recentTokens = lastLine
    .toLowerCase()
    .replace(/[^a-zA-Z0-9'-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(-16);
  const lastWordLow = recentTokens[recentTokens.length - 1] || '';
  const recentCounts = new Map<string, number>();
  for (const t of recentTokens) {
    recentCounts.set(t, (recentCounts.get(t) || 0) + 1);
  }

  // 7. Conversational & writing phrase continuations ("thanks for" → "your help!", "in other" → "words, ")
  for (const rule of CONVO_CONTINUATIONS) {
    if (rule.trigger.test(lastLine)) {
      for (const opt of rule.options) {
        const firstTok = opt.insert.trim().toLowerCase().replace(/[^a-z0-9'-]/g, '');
        if (firstTok && firstTok === lastWordLow) continue;
        out.push({
          label: opt.label,
          detail: opt.detail,
          insert: opt.insert,
          replacePattern: 'append',
          kind: 'phrase',
        });
      }
      break;
    }
  }

  // 8. Smart next-word suggestions when user typed a trailing space (sanitized bigrams, zero loops)
  if (/\s$/.test(lastLineRaw) && out.length === 0) {
    const prevWordMatch = lastLine.match(/([a-zA-Z]{2,})$/);
    if (prevWordMatch && cleanCorpusTokens.length >= 2) {
      const prevLow = prevWordMatch[1].toLowerCase();
      const nextCounts = new Map<string, number>();
      for (let i = 0; i < cleanCorpusTokens.length - 1; i++) {
        const cur = cleanCorpusTokens[i].replace(/[^a-zA-Z0-9'-]/g, '').toLowerCase();
        const nxt = cleanCorpusTokens[i + 1].replace(/^[^a-zA-Z0-9'-]+|[^a-zA-Z0-9'-]+$/g, '');
        const key = nxt.toLowerCase();
        if (cur !== prevLow || nxt.length < 2) continue;
        // Block consecutive duplicate words and recently over-repeated tokens
        if (key === prevLow || (recentCounts.get(key) || 0) >= 2) continue;
        nextCounts.set(key, (nextCounts.get(key) || 0) + 1);
      }
      Array.from(nextCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .forEach(([w]) => {
          out.push({
            label: w,
            detail: 'next word',
            insert: w,
            replacePattern: 'append',
            kind: 'word',
          });
        });
    }
    return out.slice(0, 6);
  }

  // 9. Smart corpus + everyday + domain word/phrase completion (cleaned, deduplicated, strictly alpha prefix)
  const wordMatch = lastLineRaw.match(/(?:^|[\s([>"'])([a-zA-Z]{2,})$/);
  if (wordMatch) {
    const prefix = wordMatch[1].toLowerCase();
    const seen = new Set<string>([prefix]);
    const corpusCount = new Map<string, number>();
    const cleanCorpus: string[] = [];
    for (const raw of cleanCorpusTokens) {
      const clean = raw.replace(/^[^a-zA-Z]+|[^a-zA-Z0-9'-]+$/g, '');
      if (clean.length < 3) continue;
      const low = clean.toLowerCase();
      if ((recentCounts.get(low) || 0) >= 2) continue;
      corpusCount.set(low, (corpusCount.get(low) || 0) + 1);
      cleanCorpus.push(clean);
    }

    const candidates: Array<{ word: string; score: number; fromNote: boolean }> = [];
    const pool = [...cleanCorpus, ...DOMAIN_VOCAB];
    for (const rawWord of pool) {
      const clean = rawWord.trim();
      const low = clean.toLowerCase();
      if (clean.length <= prefix.length || seen.has(low) || low === lastWordLow) continue;
      if (low.startsWith(prefix)) {
        seen.add(low);
        const freq = corpusCount.get(low) || 0;
        candidates.push({
          word: low,
          score: (freq > 0 ? 60 + Math.min(25, freq * 5) : 40) - Math.min(20, clean.length - prefix.length),
          fromNote: freq > 0,
        });
      }
    }

    candidates
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .forEach((c) => {
        const isTitleCase =
          wordMatch[1][0] === wordMatch[1][0].toUpperCase() && wordMatch[1][0] !== wordMatch[1][0].toLowerCase();
        const matchedCasing = isTitleCase ? c.word[0].toUpperCase() + c.word.slice(1) : c.word;
        out.push({
          label: matchedCasing,
          detail: c.fromNote ? 'from notes' : 'word',
          insert: matchedCasing.slice(prefix.length),
          replacePattern: 'word_suffix',
          kind: c.word.includes(' ') ? 'phrase' : 'word',
        });
      });
  }

  return out.slice(0, 8);
}

/** Apply a chosen suggestion cleanly back onto the text value (end-of-text variant). */
export function applySmartSuggestion(currentText: string, sug: SmartSuggestion): string {
  if (sug.replacePattern === 'slash_symbol') {
    return currentText.replace(/\\[a-zA-Z0-9]*$/, sug.insert);
  }
  if (sug.replacePattern === 'macro') {
    return currentText.replace(/;[a-zA-Z]*$/, sug.insert);
  }
  if (sug.replacePattern === 'append' && /\s$/.test(currentText) && /^\s/.test(sug.insert)) {
    return `${currentText}${sug.insert.trimStart()}`;
  }
  return `${currentText}${sug.insert}`;
}

/** Apply a chosen suggestion cleanly AT an arbitrary cursor position (for Flow & multiline editors). */
export function applySmartSuggestionAtCursor(
  fullText: string,
  cursorPos: number,
  sug: SmartSuggestion
): { text: string; cursor: number } {
  const safeCursor = Math.max(0, Math.min(fullText.length, cursorPos));
  const before = fullText.slice(0, safeCursor);
  const after = fullText.slice(safeCursor);
  const updatedBefore = applySmartSuggestion(before, sug);
  return {
    text: updatedBefore + after,
    cursor: updatedBefore.length,
  };
}

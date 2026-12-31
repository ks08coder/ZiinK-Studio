/**
 * ZiinK Core v2 — V8 Milestone Corpus (+1,680 samples -> 20,251 total!)
 * --------------------------------------------------------------------
 * Expands the built-in training corpus from 18,571 -> 20,251 labeled samples across:
 *   - 10 Intent Classes (+720 samples: informal phrasing, multi-clause tasks, quick directives)
 *   - 12 Academic & Applied Domains (+600 samples: cross-disciplinary research, applied labs, synthesis)
 *   - 3 Difficulty Tiers (+360 samples: crisp calibration edge cases across beginner/mid/frontier)
 *
 * Pure deterministic, deduplicated generation — zero external API calls.
 */

import type { TrainingSample } from './dataset.ts';

// ---------------------------------------------------------------------------
// 1. INTENT: 10 intents × 12 fresh scenarios × 6 natural frames = 720
// ---------------------------------------------------------------------------
const V8_SCENARIOS = [
  'my multivariable vector calculus review',
  'this immunology vaccine response seminar',
  'the distributed cache invalidation spec',
  'our central bank yield curve brief',
  'this analytical titration lab notebook',
  'the postcolonial novel symbolism draft',
  'my intellectual property fair-use memo',
  'this robotic arm Jacobian derivation',
  'the Meiji Restoration archival essay',
  'my biostatistics survival regression notes',
  'this compiler register allocation pass',
  'the curriculum mastery rubric template',
];

const V8_INTENT_FRAMES: Record<string, string[]> = {
  summarize: [
    'Give me the crisp bottom line for {t}',
    'Condense {t} into three memorable bullets',
    'Executive digest of {t} please',
    'Recap what actually matters inside {t}',
    'Boil {t} down to its main thesis',
    'Quick pre-class summary of {t}',
  ],
  explain: [
    'Walk me patiently through {t}',
    'Explain why {t} works under the hood',
    'Demystify the hard parts of {t}',
    'Break {t} down with plain examples',
    'Teach me the intuition behind {t}',
    'Clarify every step in {t} for beginners',
  ],
  quiz: [
    'Build a 5-question exam drill on {t}',
    'Quiz me strictly on {t} right now',
    'Generate tricky multiple-choice items from {t}',
    'Write short-response test prompts for {t}',
    'Check my retention using a pop quiz on {t}',
    'Draft timed practice questions covering {t}',
  ],
  flashcards: [
    'Create spaced-repetition flashcards for {t}',
    'Turn {t} into crisp front/back review cards',
    'Extract Anki-ready active recall cards from {t}',
    'Build SM-2 memory cues based on {t}',
    'Generate bite-sized Q&A flashcards covering {t}',
    'Convert core terms in {t} into cloze cards',
  ],
  compare: [
    'Compare both frameworks discussed in {t}',
    'Put the key trade-offs from {t} side by side',
    'Contrast strengths and weaknesses inside {t}',
    'What separates the two methods in {t}?',
    'Build a comparison matrix for {t}',
    'Evaluate differences and overlaps across {t}',
  ],
  math_calc: [
    'Compute the exact numerical output in {t}',
    'Solve the formula step by step for {t}',
    'Verify percentages and unit conversions in {t}',
    'Check the arithmetic totals inside {t}',
    'Evaluate the algebraic expression from {t}',
    'Double-check every calculation step in {t}',
  ],
  cite_verify: [
    'Which uploaded reading actually supports {t}?',
    'Verify every factual claim inside {t} with citations',
    'Find the exact page and quote backing {t}',
    'Audit inline source references across {t}',
    'Confirm whether primary sources agree with {t}',
    'Trace the strongest evidence supporting {t}',
  ],
  contradiction_check: [
    'Detect any conflicting assumptions across {t}',
    'Where do my readings disagree with {t}?',
    'Flag numerical discrepancies or gaps in {t}',
    'Audit {t} for hidden logical contradictions',
    'Spot inconsistent definitions inside {t}',
    'List unresolved evidence conflicts around {t}',
  ],
  web_search: [
    'Search the web for the newest 2026 findings on {t}',
    'Check live online updates relevant to {t}',
    'Find recently published external studies on {t}',
    'Look up current real-world benchmarks for {t}',
    'Browse recent news and policy shifts around {t}',
    'Fetch up-to-date external sources beyond {t}',
  ],
  lecture_structure: [
    'Turn this messy recording of {t} into Cornell notes',
    'Structure raw dictation from {t} into headings and tasks',
    'Organize {t} into a clean slide-by-slide outline',
    'Extract key terms, formulas, and todos from {t}',
    'Format {t} as polished structured study notes',
    'Convert spoken notes on {t} into an exam outline',
  ],
};

// ---------------------------------------------------------------------------
// 2. DOMAIN: 12 domains × 10 fresh topics × 5 frames = 600
// ---------------------------------------------------------------------------
const V8_DOMAIN_TOPICS: Record<string, string[]> = {
  mathematics: [
    'Stokes theorem flux curl orientation',
    'Jordan canonical form nilpotent blocks',
    'Markov chain stationary ergodic distribution',
    'Lebesgue dominated convergence theorem',
    'Lagrange multiplier constrained extrema',
    'Riemann zeta analytic continuation',
    'Cayley-Hamilton characteristic polynomial',
    'Gram-Schmidt QR orthogonal factorization',
    'Generating functions combinatorial recurrence',
    'Poisson process exponential interarrival times',
  ],
  physics: [
    'Noether symmetry conserved momentum',
    'Brewster angle polarized light reflection',
    'Blackbody Planck spectral radiance curve',
    'Hall effect transverse charge drift velocity',
    'Mach cone shockwave supersonic acoustics',
    'Pauli exclusion Fermi degenerate gas pressure',
    'Josephson junction superconducting phase tunnel',
    'Bragg diffraction crystal lattice spacing',
    'Doppler relativistic redshift frequency shift',
    'Carnot reversible entropy cycle efficiency',
  ],
  chemistry: [
    'Michaelis-Menten enzyme saturation kinetics',
    'Diels-Alder concerted cycloaddition pericyclic',
    'Molecular orbital bonding antibonding order',
    'Clausius-Clapeyron vapor pressure enthalpy',
    'Infrared carbonyl stretching wavenumber peak',
    'Raoult law ideal binary solution distillation',
    'EDTA chelation complexometric titration curve',
    'VSEPR trigonal bipyramidal lone pair geometry',
    'Electrochemical galvanic anode salt bridge emf',
    'Friedel-Crafts acylation Lewis acid catalyst',
  ],
  biology: [
    'Alternative RNA splicing exon inclusion isoforms',
    'Complement cascade membrane attack complex lysis',
    'C4 bundle sheath carbon fixation photorespiration',
    'Hardy-Weinberg allele frequency equilibrium test',
    'G-protein coupled receptor cyclic AMP cascade',
    'Telomerase reverse transcriptase chromosome cap',
    'Allosteric hemoglobin sigmoidal oxygen curve',
    'Quorum sensing bacterial biofilm signaling',
    'Horizontal gene transfer plasmid conjugation',
    'Apoptosis intrinsic cytochrome c caspase cascade',
  ],
  medicine: [
    'Wells criteria pulmonary embolism pretest risk',
    'Glasgow Coma Scale neurological triage scoring',
    'Anion gap metabolic acidosis lactic ketoacidosis',
    'Warfarin INR monitoring vitamin K antagonism',
    'Nephrotic proteinuria hypoalbuminemia edema triad',
    'ST elevation myocardial infarction reperfusion window',
    'Sepsis qSOFA hypotension altered mentation screen',
    'Child-Pugh cirrhosis staging bilirubin albumin',
    'Asthma spirometry FEV1/FVC bronchodilator response',
    'Thyroid TSH free T4 negative feedback loop',
  ],
  computer_science: [
    'SSA phi-node compiler optimization graph',
    'B-tree disk page branching factor indexing',
    'Write-ahead logging crash recovery durability',
    'Zero-knowledge succinct proof soundness verifier',
    'Roaring bitmap compressed inverted index',
    'Speculative decoding draft token verification',
    'Consistent hashing virtual ring shard rebalance',
    'Lock-free compare-and-swap atomic ring buffer',
    'CSP strict nonce content security policy header',
    'K-means++ centroid initialization inertia elbow',
  ],
  engineering: [
    'Nyquist Bode gain margin phase stability',
    'Reynolds number laminar turbulent pipe friction',
    'Mohr circle principal stress plane rotation',
    'Buckling Euler critical slender column load',
    'Switching buck converter inductor ripple current',
    'Kalman filter state covariance innovation gain',
    'Rankine steam cycle superheat reheat turbine',
    'Antenna radiation pattern gain beamwidth dBi',
    'Cantilever beam deflection moment of inertia',
    'Heat pipe capillary wick phase change transfer',
  ],
  literature: [
    'Unreliable frame narrative nested epistolary voice',
    'Free verse caesura rhythm modernist poetry',
    'Bildungsroman moral maturity coming-of-age arc',
    'Dramatic monologue Victorian irony self-revelation',
    'Magical realism mythic ordinary juxtaposition',
    'Ekphrasis poetic dialogue with visual painting',
    'Metafiction self-reflexive authorial intrusion',
    'Pastoral elegy grief consolation nature imagery',
    'Tragicomic absurdism dialogue existential motif',
    'Chiasmus antithesis classical rhetorical symmetry',
  ],
  history: [
    'Bretton Woods fixed gold dollar postwar order',
    'Ashoka edicts Mauryan imperial statecraft',
    'Peace of Westphalia sovereign state diplomacy',
    'Trans-Saharan gold salt caravan trade network',
    'Magna Carta medieval royal charter precedent',
    'Haitian Revolution abolitionist Atlantic ripple',
    'Marshall Plan European postwar reconstruction',
    'Tokugawa sakoku maritime isolation commerce',
    'Congress of Vienna conservative concert balance',
    'Green Revolution high-yield crop agronomy shift',
  ],
  economics: [
    'Taylor rule central bank nominal policy rate',
    'Mundell-Fleming trilemma exchange rate capital',
    'Arrow impossibility social choice voting paradox',
    'Black-Scholes implied volatility skew smile',
    'Coase theorem property rights bargaining externality',
    'Phillips curve inflation unemployment expectations',
    'Vickrey second-price incentive-compatible auction',
    'Ricardian equivalence fiscal deficit household saving',
    'Sharpe ratio risk-adjusted excess return metric',
    'Herfindahl-Hirschman index market concentration',
  ],
  law: [
    'Chevron deference statutory agency interpretation',
    'Parol evidence rule integrated written contract',
    'Res ipsa loquitur circumstantial negligence inference',
    'Fourth Amendment warrant probable cause exclusion',
    'Piercing corporate veil alter ego liability test',
    'Rule against perpetuities vesting future interest',
    'Berne Convention moral rights copyright duration',
    'Strict scrutiny compelling government interest',
    'Specific performance equitable contract remedy',
    'Forum non conveniens transnational venue dismissal',
  ],
  education: [
    'Interleaved practice discrimination learning gains',
    'Cognitive load intrinsic extraneous germane split',
    'Formative exit ticket rapid misconception check',
    'Constructive alignment outcomes activities rubric',
    'Retrieval-induced forgetting memory testing effect',
    'Self-regulated learning planning monitoring reflection',
    'Peer instruction conceptest classroom voting loop',
    'Backward design essential questions assessment plan',
    'Desirable difficulties spacing testing variation',
    'Mastery grading standards-based feedback cycle',
  ],
};

const V8_DOMAIN_FRAMES = [
  'Study note covering {t}',
  'Key principles behind {t}',
  'Seminar reading summary on {t}',
  'Apply {t} to a worked case study',
  'Core exam concepts in {t}',
];

// ---------------------------------------------------------------------------
// 3. DIFFICULTY: 3 tiers × 10 cues × 12 frames = 360
// ---------------------------------------------------------------------------
const V8_DIFFICULTY_TOPICS: Record<'foundational' | 'intermediate' | 'advanced', string[]> = {
  foundational: [
    'basic parts of a sentence',
    'simple fraction addition rule',
    'how plants make food with sunlight',
    'what a budget saves each month',
    'difference between solids liquids and gases',
    'what an internet browser does',
    'easy rule for subject verb agreement',
    'meaning of mean median and mode',
    'what a magnet north and south pole do',
    'why brushing teeth prevents cavities',
  ],
  intermediate: [
    'balancing redox half-reactions in acidic solution',
    'comparing quicksort average and worst-case pivots',
    'interpreting p-value confidence interval trade-offs',
    'mapping monetary tightening onto bond yields',
    'evaluating tort causation proximate vs actual',
    'analyzing tragic flaw progression across Act IV',
    'tuning PID damping ratio for step response',
    'contrasting innate vs adaptive immune memory',
    'normalizing relational tables to third normal form',
    'calculating net present value with discount rates',
  ],
  advanced: [
    'Hamilton-Jacobi canonical action-angle quantization',
    'Wasserstein optimal transport dual Kantorovich bound',
    'byzantine fault-tolerant threshold BLS aggregation',
    'non-parametric doubly robust causal ATE estimation',
    'renormalization group beta function fixed points',
    'Galois correspondence solvability by radicals proof',
    'variational free energy evidence lower bound tightness',
    'sub-Riemannian control controllability Chow theorem',
    'martingale optional stopping integrability counterexample',
    'spectral deferred correction stiff ODE stability',
  ],
};

const V8_DIFFICULTY_FRAMES: Record<'foundational' | 'intermediate' | 'advanced', string[]> = {
  foundational: [
    'Quick beginner note: {t}',
    'Simple intro to {t}',
    'Easy starter guide on {t}',
    'Explain {t} in everyday words',
    'First-day overview of {t}',
    'Plain-English summary of {t}',
    'What should a newcomer know about {t}?',
    'Basic classroom recap: {t}',
    'Friendly beginner example of {t}',
    'Entry-level cheat sheet for {t}',
    'One-minute introduction to {t}',
    'Easy concept check on {t}',
  ],
  intermediate: [
    'Undergraduate midterm problem: {t}',
    'Applied seminar analysis on {t}',
    'Structured course synthesis of {t}',
    'Work through {t} step by step',
    'Compare assumptions and trade-offs in {t}',
    'Lab discussion worksheet covering {t}',
    'Standard exam question testing {t}',
    'Connect theory to practice for {t}',
    'Guided problem-solving review on {t}',
    'Diagnostic quiz prompt regarding {t}',
    'Intermediate study guide entry: {t}',
    'Interpret key results involving {t}',
  ],
  advanced: [
    'Graduate qualifying proof: {t}',
    'Critique frontier assumptions behind {t}',
    'Derive tight asymptotic bounds for {t}',
    'PhD seminar synthesis evaluating {t}',
    'Peer-review methodological audit of {t}',
    'Formulate rigorous counterexamples in {t}',
    'Analyze high-dimensional stability of {t}',
    'Benchmark theoretical limits for {t}',
    'Reconcile competing formalisms around {t}',
    'Doctoral research proposal examining {t}',
    'Deep theoretical treatise on {t}',
    'Rigorous formal verification of {t}',
  ],
};

function buildV8Corpus(): TrainingSample[] {
  const out: TrainingSample[] = [];
  const seen = new Set<string>();
  let seq = 1;

  const push = (task: TrainingSample['task'], label: string, text: string) => {
    const key = `${task}|${label}|${text.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      id: `v8_${task}_${label}_${seq++}`,
      task,
      label,
      text,
      source: 'builtin',
    });
  };

  for (const [intent, frames] of Object.entries(V8_INTENT_FRAMES)) {
    for (const s of V8_SCENARIOS) {
      for (const f of frames) {
        push('intent', intent, f.replace('{t}', s));
      }
    }
  }

  for (const [domain, topics] of Object.entries(V8_DOMAIN_TOPICS)) {
    for (const t of topics) {
      for (const f of V8_DOMAIN_FRAMES) {
        push('domain', domain, f.replace('{t}', t));
      }
    }
  }

  for (const tier of ['foundational', 'intermediate', 'advanced'] as const) {
    const topics = V8_DIFFICULTY_TOPICS[tier];
    const frames = V8_DIFFICULTY_FRAMES[tier];
    for (const t of topics) {
      for (const f of frames) {
        push('difficulty', tier, f.replace('{t}', t));
      }
    }
  }

  return out;
}

export const V8_TRAINING_CORPUS: TrainingSample[] = buildV8Corpus();

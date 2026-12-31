/**
 * ZiinK Core v2 — V7 Speed-Tuned Multi-Domain, Recognition & Continuation Corpus (+3,120 samples)
 * -----------------------------------------------------------------------------------------------
 * Expands the built-in training corpus from 15,451 -> ~18,571 labeled samples across:
 *   - 10 Intent Classes (+1,200 samples: terse queries, shorthand prompts, quick mobile commands)
 *   - 12 Academic & Applied Domains (+1,200 samples: STEM, clinical, legal, humanities, coding, econ)
 *   - 3 Difficulty Tiers (+720 samples: calibrated terse & long-form difficulty cues)
 *
 * Pure deterministic, deduplicated generation — zero external API calls.
 */

import type { TrainingSample } from './dataset.ts';

// ---------------------------------------------------------------------------
// 1. INTENT: 10 intents × 15 contexts × 8 crisp/shorthand frames = 1,200
// ---------------------------------------------------------------------------
const V7_CONTEXTS = [
  'this calculus worksheet',
  'my pharmacology flashcard deck',
  'the TypeScript API handler',
  'our macroeconomic inflation brief',
  'this microbiology lab protocol',
  'the Shakespeare Act III monologue',
  'my constitutional torts outline',
  'this civil engineering truss sketch',
  'the World War I diplomatic memo',
  'my linear algebra midterm sheet',
  'this neural network training log',
  'the cardiology ECG rhythm strip',
  'my organic reaction mechanism map',
  'this startup financial forecast',
  'the pedagogy flipped-class rubric',
];

const V7_INTENT_FRAMES: Record<string, string[]> = {
  summarize: [
    'TLDR: {t}',
    'Fast recap of {t}',
    '3-line summary for {t}',
    'Core gist of {t}?',
    'Digest {t} right now',
    'Short bullets summarizing {t}',
    'Main takeaways only from {t}',
    'Quick overview: {t}',
  ],
  explain: [
    'ELI5 {t}',
    'Simple breakdown of {t}',
    'Make {t} click for me',
    'Intuition behind {t}?',
    'Explain {t} step by step quickly',
    'Why does {t} behave like this?',
    'Clear analogy for {t}',
    'Teach me {t} from scratch',
  ],
  quiz: [
    'Quick quiz: {t}',
    'Test me fast on {t}',
    '3 MCQs from {t}',
    'Pop quiz questions on {t}',
    'Mock exam drill for {t}',
    'Short-answer check on {t}',
    'Hard practice test: {t}',
    'Rapid recall quiz using {t}',
  ],
  flashcards: [
    'Cards from {t}',
    'Make Anki deck for {t}',
    'Turn {t} into Q&A flashcards',
    'SM-2 deck from {t}',
    'Cloze cards for {t}',
    'Memory cues extracted from {t}',
    'Flip cards covering {t}',
    'Rapid review cards: {t}',
  ],
  compare: [
    'Compare options in {t}',
    'Pros vs cons: {t}',
    'Side-by-side table for {t}',
    'Key differences inside {t}',
    'Contrast both approaches in {t}',
    'Trade-offs across {t}',
    'Which wins in {t}?',
    'Differences and overlaps in {t}',
  ],
  math_calc: [
    'Calc exact values in {t}',
    'Solve the math for {t}',
    'Compute units and totals in {t}',
    'Check arithmetic inside {t}',
    'Quick percentage calc from {t}',
    'Evaluate formula results in {t}',
    'Number crunch {t} step by step',
    'Verify final digits for {t}',
  ],
  cite_verify: [
    'Cite source for {t}',
    'Verify facts in {t}',
    'Exact quote backing {t}?',
    'Audit claims inside {t}',
    'Page number reference for {t}',
    'Which source proves {t}?',
    'Add [1] citations to {t}',
    'Source-check every line of {t}',
  ],
  contradiction_check: [
    'Find conflicts in {t}',
    'Check contradictions across {t}',
    'Do sources clash on {t}?',
    'Spot gaps inside {t}',
    'Audit inconsistencies in {t}',
    'Where does {t} disagree?',
    'Flag opposing numbers in {t}',
    'Missing evidence check for {t}',
  ],
  web_search: [
    'Search web: {t}',
    'Latest 2026 info on {t}',
    'Live online updates for {t}',
    'Look up fresh papers on {t}',
    'Current news affecting {t}',
    'External docs lookup for {t}',
    'Browse internet for {t}',
    'Check live benchmarks on {t}',
  ],
  lecture_structure: [
    'Outline {t} cleanly',
    'Cornell notes format for {t}',
    'Structure raw points in {t}',
    'Extract todos from {t}',
    'Turn {t} into slide sections',
    'Group key terms inside {t}',
    'Format {t} with headings',
    'Clean seminar recap for {t}',
  ],
};

// ---------------------------------------------------------------------------
// 2. DOMAIN: 12 domains × 10 focused concepts × 10 frames = 1,200
// ---------------------------------------------------------------------------
const V7_DOMAINS: Record<string, string[]> = {
  mathematics: [
    'Fourier series orthogonality',
    'stochastic Poisson arrival processes',
    'Riemann curvature tensor basics',
    'Jordan canonical matrix blocks',
    'Euclidean GCD extended algorithm',
    'convex subgradient duality',
    'generating functions recurrences',
    'Monte Carlo variance reduction',
    'Banach fixed-point contraction',
    'Chi-square goodness of fit',
  ],
  physics: [
    'Hall effect carrier drift',
    'Zeeman magnetic spectral splitting',
    'Kirchhoff thermal radiation law',
    'Compton recoil photon shift',
    'Doppler relativistic aberration',
    'Lagrangian generalized coordinates',
    'Reynolds turbulent pipe transition',
    'Michelson interferometer fringes',
    'superfluid helium lambda point',
    'Bremsstrahlung X-ray continuum',
  ],
  chemistry: [
    'Claisen ester condensation',
    'Wittig alkene olefination',
    'Friedel-Crafts aromatic acylation',
    'Beer-Lambert absorbance calibration',
    'Clausius-Clapeyron vapor pressure',
    'Hess enthalpy cycle summation',
    'Michaelis-Menten Lineweaver-Burk',
    'Raman vibrational scattering',
    'electroplating Faraday constant',
    'chirality R/S Cahn-Ingold-Prelog',
  ],
  biology: [
    'alternative mRNA exon splicing',
    'GPCR cAMP signal cascade',
    'apoptosis caspase intrinsic pathway',
    'endosymbiotic organelle evolution',
    'quorum sensing bacterial biofilms',
    'telomerase lagging strand maintenance',
    'complement membrane attack complex',
    'phloem pressure-flow translocation',
    'C4 CAM carbon concentration',
    'optogenetic channelrhodopsin firing',
  ],
  medicine: [
    'atrial fibrillation anticoagulation CHADS-VASc',
    'diabetic ketoacidosis potassium repletion',
    'acute pancreatitis Ranson criteria',
    'community pneumonia CURB-65 triage',
    'hypothyroidism levothyroxine titration',
    'pulmonary embolism Wells score CTPA',
    'neonatal hyperbilirubinemia phototherapy',
    'iron deficiency ferritin microcytosis',
    'stroke NIHSS alteplase contraindications',
    'heart block Mobitz type ECG',
  ],
  computer_science: [
    'LSM-tree compaction write amplification',
    'Kubernetes pod readiness probes',
    'WebSocket backpressure heartbeats',
    'SIMD vectorized matrix multiplication',
    'OAuth2 PKCE S256 challenge flow',
    'CRDT conflict-free replicated sets',
    'speculative decoding KV-cache reuse',
    'Content Security Policy nonce rules',
    'gRPC protobuf bidirectional streaming',
    'garbage collector generational pause',
  ],
  engineering: [
    'Kalman filter state covariance update',
    'MPPT solar inverter boost stage',
    'stress concentration fillet geometry',
    'Buck-boost switching converter ripple',
    'hydraulic head loss Darcy-Weisbach',
    'modal vibration natural frequency',
    'radar phased-array beamforming',
    'cryogenic multi-layer insulation',
    'automotive ABS slip-ratio control',
    'orthotropic plywood delamination shear',
  ],
  literature: [
    'dramatic monologue persona irony',
    'magic realism ontological tension',
    'free verse rhythmic cadence',
    'bildungsroman mentor foil archetype',
    'metafiction authorial self-reflexivity',
    'neo-classical heroic couplet wit',
    'absurdist circular dialogue structure',
    'tragicomic tonal juxtaposition',
    'lyrical apostrophe elegiac tone',
    'picaresque episodic social satire',
  ],
  history: [
    'Song dynasty paper currency trade',
    'Haitian Revolution Atlantic emancipation',
    'Bretton Woods monetary architecture',
    'Byzantine Justinian legal codification',
    'Opium Wars unequal treaty ports',
    'Sengoku unification Tokugawa shogunate',
    'Marshall Plan European reconstruction',
    'Magna Carta baronial constitutionalism',
    'Islamic Golden Age algebra optics',
    'Scramble for Africa Berlin Conference',
  ],
  economics: [
    'Ricardian equivalence fiscal savings',
    'Taylor rule central bank rate',
    'Coase theorem bargaining externalities',
    'Black-Litterman portfolio allocation',
    'Gini coefficient Lorenz inequality',
    'Baumol cost disease productivity',
    'Vickrey second-price truthful auction',
    'purchasing power parity arbitrage',
    'Tobin Q investment valuation',
    'liquidity trap zero lower bound',
  ],
  law: [
    'res ipsa loquitur negligence inference',
    'parol evidence integrated contract rule',
    'Chevron deference administrative review',
    'Miranda custodial interrogation waiver',
    'patent obviousness prior-art analysis',
    'dormant commerce interstate burden',
    'adverse possession statutory hostility',
    'summary judgment genuine material fact',
    'attorney-client work-product privilege',
    'UNCITRAL cross-border arbitration award',
  ],
  education: [
    'elaborative interrogation why prompts',
    'testing effect desirable difficulty',
    'cognitive apprenticeship modeling coaching',
    'rubric inter-rater reliability calibration',
    'chunking working memory capacity',
    'self-explanation worked example transfer',
    'growth mindset mastery feedback',
    'peer instruction conceptest voting',
    'backwards design curriculum alignment',
    'adaptive spacing interval tuning',
  ],
};

const V7_DOMAIN_FRAMES = [
  'Concise study card explaining {x}',
  'Core equation or principle behind {x}',
  'High-yield exam review of {x}',
  'Typical problem scenario involving {x}',
  'Key vocabulary and scope of {x}',
  'Applied real-world case for {x}',
  'Compare baseline models inside {x}',
  'Quick lecture summary covering {x}',
  'Research methodology applied to {x}',
  'Active recall checklist for {x}',
];

// ---------------------------------------------------------------------------
// 3. DIFFICULTY: 3 tiers × 20 topics × 12 frames = 720
// ---------------------------------------------------------------------------
const V7_DIFF_TOPICS: Record<'foundational' | 'intermediate' | 'advanced', string[]> = {
  foundational: [
    'counting money and making change',
    'labeling continents on a world map',
    'basic food chain producer consumer',
    'simple past present future verbs',
    'measuring length in cm and meters',
    'why plants need water and light',
    'how magnets attract and repel',
    'what a browser bookmark saves',
    'sorting numbers from least to greatest',
    'basic recycling reduce reuse cycle',
    'reading analog clock hours minutes',
    'difference between fiction and nonfiction',
    'why brushing teeth prevents cavities',
    'simple compass north south east west',
    'converting minutes into hours',
    'meaning of prefix and suffix',
    'basic triangle square circle names',
    'what a thermometer measures daily',
    'saving weekly allowance goals',
    'keeping homework checklist organized',
  ],
  intermediate: [
    'solving quadratic equations via factoring',
    'balancing chemical combustion equations',
    'analyzing demand shifts versus movements',
    'writing SQL JOINs with GROUP BY',
    'interpreting z-scores on normal curves',
    'contrasting civil versus criminal burden',
    'tracing blood flow through heart valves',
    'computing kinetic versus potential energy',
    'evaluating thesis evidence in essays',
    'designing responsive CSS flexbox layouts',
    'calculating compound interest APR growth',
    'explaining mitosis versus cytokinesis',
    'reading topographic contour elevation maps',
    'tuning binary search boundary conditions',
    'measuring reaction rate molarity slopes',
    'comparing parliamentary vs presidential rule',
    'sketching free-body force friction vectors',
    'applying Bayes false-positive probability',
    'summarizing primary historical propaganda',
    'building SM-2 interval study schedules',
  ],
  advanced: [
    'renormalization group critical exponents',
    'Wasserstein optimal transport dual bounds',
    'elliptic curve isogeny post-quantum crypto',
    'stochastic volatility Heston calibration',
    'single-cell RNA velocity trajectory inference',
    'Byzantine threshold signature finality proofs',
    'gauge-invariant Yang-Mills curvature forms',
    'non-parametric kernel density minimax rates',
    'variational autoencoder ELBO posterior collapse',
    'sovereign debt default game equilibria',
    'constitutional originalism vs living scrutiny',
    'topological insulator Chern band invariants',
    'multi-agent reinforcement Nash convergence',
    'molecular dynamics umbrella sampling PMF',
    'synthetic control counterfactual inference',
    'zero-knowledge zk-SNARK polynomial commitments',
    'cryo-EM single-particle 3D reconstruction',
    'spectral graph Cheeger conductance bounds',
    'semidefinite relaxation MAX-CUT approximation',
    'metabolic flux isotopic tracing networks',
  ],
};

const V7_DIFF_FRAMES: Record<'foundational' | 'intermediate' | 'advanced', string[]> = {
  foundational: [
    'Easy starter lesson: {x}',
    'Explain {x} like I am ten',
    'Simple 1-sentence note on {x}',
    'Kid-friendly example of {x}',
    'Beginner basics for {x}',
    'Quick plain-English check: {x}',
    'First-day intro covering {x}',
    'Simple practice drill on {x}',
    'Easy everyday analogy for {x}',
    'Basic quiz card about {x}',
    'Starter flashcard: {x}',
    'Simple summary of {x}',
  ],
  intermediate: [
    'Practical college guide to {x}',
    'Problem-solving walkthrough for {x}',
    'Key comparisons inside {x}',
    'Midterm practice analysis of {x}',
    'Guided lab notes applying {x}',
    'Explain mechanisms behind {x}',
    'Case-study evaluation of {x}',
    'Exam strategy checklist for {x}',
    'Core formula derivation in {x}',
    'Worked numerical example of {x}',
    'Undergrad review brief on {x}',
    'Structured argument analyzing {x}',
  ],
  advanced: [
    'Formal theorem proof covering {x}',
    'PhD-level critique of {x}',
    'Asymptotic bound analysis for {x}',
    'Frontier research synthesis: {x}',
    'Rigorous perturbation study of {x}',
    'Peer-review methodology audit: {x}',
    'Duality and stability proof in {x}',
    'Technical benchmark critique of {x}',
    'Edge-case counterexample search in {x}',
    'Canonical operator derivation for {x}',
    'Sparse causal identification in {x}',
    'Advanced seminar reading notes on {x}',
  ],
};

function generateV7Corpus(): TrainingSample[] {
  const out: TrainingSample[] = [];
  const seen = new Set<string>();

  const add = (task: TrainingSample['task'], label: string, text: string) => {
    const key = `${task}|${text.trim().toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      id: `v7_${task}_${label}_${out.length + 1}`,
      task,
      label,
      text: text.trim(),
      source: 'builtin',
    });
  };

  for (const [intent, frames] of Object.entries(V7_INTENT_FRAMES)) {
    for (const ctx of V7_CONTEXTS) {
      for (const frame of frames) add('intent', intent, frame.replace('{t}', ctx));
    }
  }

  for (const [domain, topics] of Object.entries(V7_DOMAINS)) {
    for (const topic of topics) {
      for (const frame of V7_DOMAIN_FRAMES) add('domain', domain, frame.replace('{x}', topic));
    }
  }

  for (const [tier, topics] of Object.entries(V7_DIFF_TOPICS) as Array<
    ['foundational' | 'intermediate' | 'advanced', string[]]
  >) {
    for (const topic of topics) {
      for (const frame of V7_DIFF_FRAMES[tier]) add('difficulty', tier, frame.replace('{x}', topic));
    }
  }

  return out;
}

export const V7_TRAINING_CORPUS: TrainingSample[] = generateV7Corpus();

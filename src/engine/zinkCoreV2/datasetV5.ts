/**
 * ZiinK Core v2 — V5 Conversational, Everyday Writing & Study Chat Corpus (+2,040 samples)
 * ---------------------------------------------------------------------------------------
 * Expands the built-in training corpus from 8,602 -> 10,642 labeled samples across:
 *   - 10 Intent Classes (+1,000 samples: casual everyday chat, writing help, study convos)
 *   - 12 Academic Domains (+720 samples: everyday applied framing across all 12 subjects)
 *   - 3 Difficulty Tiers (+320 samples: casual-foundational, applied, rigorous)
 */

import type { TrainingSample } from './dataset.ts';

function buildV5(
  task: TrainingSample['task'],
  label: string,
  texts: string[]
): TrainingSample[] {
  return texts.map((text, idx) => ({
    id: `v5_${task}_${label}_${idx + 1}`,
    task,
    label,
    text,
    source: 'builtin',
  }));
}

// ---------------------------------------------------------------------------
// 1. CONVERSATIONAL INTENT EXPANSION (10 intents × 20 topics × 5 frames = 1,000)
// ---------------------------------------------------------------------------
const CONVO_TOPICS = [
  'my meeting notes from today',
  'this email draft to my professor',
  'our group project outline',
  'what I just pasted here',
  'the chapter I read this morning',
  'my messy bullet points',
  'last night study session',
  'this long WhatsApp study thread',
  'my essay intro paragraph',
  'the homework instructions',
  'these practice test mistakes',
  'my lab partner notes',
  'this quick brainstorming list',
  'the slides our teacher shared',
  'my daily journal entry',
  'this tough textbook section',
  'the interview transcript',
  'our club event plan',
  'my reading list for finals',
  'this confusing message',
];

const INTENT_FRAMES_V5: Record<string, string[]> = {
  summarize: [
    'Hey can you quickly sum up {t}?',
    'Give me the super short version of {t}',
    'What is the main point of {t} in plain English?',
    'Boil {t} down to 3 quick takeaways please',
    'Catch me up on {t} real fast',
  ],
  explain: [
    'Wait I am stuck on {t}, can you explain it simply?',
    'Help me actually understand {t} like we are chatting',
    'Break down {t} without fancy jargon please',
    'Why does {t} work that way? Walk me through it',
    'Can you give me an easy example for {t}?',
  ],
  quiz: [
    'Test me casually on {t} to see if I got it',
    'Throw 4 quick practice questions at me from {t}',
    'Let us do a mini pop quiz covering {t}',
    'Check my understanding of {t} with a few questions',
    'Make a fast warmup quiz based on {t}',
  ],
  flashcards: [
    'Turn {t} into quick flip cards for my commute',
    'Make easy study flashcards out of {t}',
    'Help me memorize {t} with front and back cards',
    'Pull the key terms from {t} into a review deck',
    'Convert {t} into spaced repetition cards please',
  ],
  compare: [
    'Compare the two main ideas inside {t}',
    'What is the real difference between options in {t}?',
    'Put the pros and cons from {t} side by side',
    'How does {t} stack up against our earlier notes?',
    'Line up similarities and contrasts mentioned in {t}',
  ],
  math_calc: [
    'Quick check the numbers and math inside {t}',
    'Solve the calculation I wrote down in {t}',
    'Compute the totals, percentages, and averages from {t}',
    'Verify the arithmetic step by step in {t}',
    'Plug the values from {t} into the formula and compute',
  ],
  cite_verify: [
    'Double check which facts in {t} have real sources',
    'Which claims inside {t} actually need a citation?',
    'Verify the quotes and page numbers inside {t}',
    'Flag any unsupported statements hiding in {t}',
    'Match the key statements in {t} back to our references',
  ],
  contradiction_check: [
    'Do any points in {t} disagree with each other?',
    'Spot any mixed messages or conflicts inside {t}',
    'Check whether {t} contradicts our textbook notes',
    'Is there a logical inconsistency anywhere in {t}?',
    'Point out clashing numbers or dates in {t}',
  ],
  web_search: [
    'Look up the latest info online about {t}',
    'Search the web for fresh context on {t}',
    'Find reliable external articles related to {t}',
    'Check current news or updates connected to {t}',
    'Grab up-to-date references from the web for {t}',
  ],
  lecture_structure: [
    'Organize {t} into a clean tidy outline for me',
    'Format {t} with neat headings and action bullets',
    'Turn {t} into a ready-to-share study plan',
    'Clean up {t} into a clear agenda with sections',
    'Structure {t} so it flows naturally from intro to recap',
  ],
};

// ---------------------------------------------------------------------------
// 2. EVERYDAY APPLIED DOMAIN EXPANSION (12 domains × 15 contexts × 4 = 720)
// ---------------------------------------------------------------------------
const DOMAIN_SNIPPETS_V5: Record<string, string[]> = {
  mathematics: [
    'splitting restaurant bills with percentages',
    'graphing a parabola for homework',
    'compound interest on student savings',
    'probability of rolling double sixes',
    'solving a quick system of two equations',
    'mean median and mode of quiz scores',
    'slope and y-intercept from a table',
    'unit circle radians and degrees shortcut',
    'matrix multiplication row by column',
    'area under a velocity curve estimate',
    'checking triangle congruence rules',
    'variance and standard deviation intuition',
    'factoring quadratics with mental math',
    'logarithm rules for doubling time',
    'simple combinatorics choosing team captains',
  ],
  physics: [
    'why coffee cools slower in a thermos',
    'stopping distance of a car in rain',
    'how noise-canceling headphones cancel waves',
    'why astronauts float in low Earth orbit',
    'phone charger watts volts and amps',
    'echo timing to estimate canyon depth',
    'friction pushing a box up a ramp',
    'why mirrors flip front to back',
    'doppler pitch shift of an ambulance siren',
    'buoyancy keeping a steel ship afloat',
    'prism separating white light into colors',
    'static shock touching a metal doorknob',
    'conservation of momentum on ice skates',
    'magnetic field around a copper wire',
    'solar panel converting photons to current',
  ],
  chemistry: [
    'baking soda reacting with vinegar bubbles',
    'why soap removes grease and oil',
    'pH scale of lemon juice versus water',
    'how rust slowly oxidizes iron nails',
    'dissolving salt lowering freezing point',
    'balancing a combustion reaction fast',
    'hydrogen bonds making water bead up',
    'molarity dilution using C1V1 equals C2V2',
    'buffer keeping blood pH steady',
    'exothermic glow of a campfire',
    'ideal gas pressure inside a bike tire',
    'catalyst lowering activation energy barrier',
    'ionic versus covalent everyday compounds',
    'electrolysis splitting water into gas',
    'half-life decay of carbon-14 dating',
  ],
  biology: [
    'how muscles recover after a workout',
    'why leaves turn orange in autumn',
    'gut microbiome helping digest fiber',
    'vaccines training memory B cells',
    'circadian rhythm guiding sleep cycles',
    'photosynthesis powering indoor houseplants',
    'ATP fueling rapid sprint energy',
    'DNA replication proofreading mistakes',
    'dominant and recessive eye color traits',
    'osmosis wilting salty lettuce leaves',
    'mitosis repairing a scraped knee',
    'natural selection shaping beak sizes',
    'enzyme lock-and-key temperature limits',
    'carbon cycle linking forests and oceans',
    'neuron synapses firing during learning',
  ],
  medicine: [
    'reading a normal blood pressure cuff value',
    'understanding dehydration signs and electrolytes',
    'why doctors ask about drug allergies first',
    'difference between viral and bacterial colds',
    'checking resting heart rate after jogging',
    'how ibuprofen reduces local swelling',
    'asthma inhaler opening constricted airways',
    'writing a neat SOAP clinic progress note',
    'why sleep boosts immune antibody response',
    'spotting low blood sugar symptoms quickly',
    'pulse oximeter oxygen saturation basics',
    'ECG rhythm strip P wave and QRS complex',
    'why antibiotic courses should be completed',
    'fluid balance charting intake and output',
    'basic triage prioritizing urgent symptoms',
  ],
  computer_science: [
    'saving notes locally with offline caching',
    'why hash maps make lookups super fast',
    'fixing an infinite loop inside a React hook',
    'comparing REST APIs against WebSockets',
    'securing user passwords with salted hashes',
    'sorting lists using merge sort divide conquer',
    'SQL joins combining students and grades',
    'Git branching without breaking main code',
    'preventing XSS by escaping untrusted text',
    'how DNS turns a domain name into an IP',
    'debugging null pointer errors with logs',
    'binary search cutting search time in half',
    'Docker containers keeping environments identical',
    'rate limiting protecting public endpoints',
    'regex validating an email address format',
  ],
  engineering: [
    'designing a sturdy wooden bridge truss',
    'cooling a laptop CPU with heat pipes',
    'voltage divider powering a sensor pin',
    'feedback loop keeping a thermostat steady',
    'solar battery sizing for a weekend cabin',
    '3D printing layer adhesion strength trade-offs',
    'stress versus strain on a steel cable',
    'choosing gear ratios for uphill bike torque',
    'Nyquist sampling avoiding audio aliasing',
    'sizing wire gauge to prevent overheating',
    'finite element mesh checking weak corners',
    'hydraulic jack multiplying small hand force',
    'aerodynamic drag on a cycling helmet',
    'PCB trace spacing minimizing signal noise',
    'tolerance stack-up in machined aluminum parts',
  ],
  literature: [
    'writing a hook sentence for a personal essay',
    'spotting an unreliable narrator clue early',
    'using vivid imagery instead of plain adjectives',
    'comparing tone shifts in a short story',
    'crafting a clear thesis statement sentence',
    'unreliable memory motif in modern fiction',
    'irony creating quiet humor in dialogue',
    'metaphor weaving an extended theme throughout',
    'pacing tension across a climax chapter',
    'rhetorical questions engaging an essay reader',
    'close reading a sonnet volta turn',
    'character foil highlighting moral choices',
    'symbolism of weather reflecting inner mood',
    'avoiding filler words when editing drafts',
    'balancing quotes with sharp original analysis',
  ],
  history: [
    'how printing presses accelerated new ideas',
    'causes leading into World War One alliances',
    'silk road trade exchanging spices and science',
    'timeline of the space race milestones',
    'women entering factory work during wartime',
    'Renaissance patronage funding art and maps',
    'primary versus secondary letter sources',
    'rise of railroads connecting frontier towns',
    'economic shocks of the 1929 market crash',
    'civil rights marches shaping federal laws',
    'ancient aqueduct engineering in Rome',
    'industrial cities growing near coal rivers',
    'Cold War diplomacy and nuclear treaties',
    'decolonization movements across the 1960s',
    'comparing two speeches from the same era',
  ],
  economics: [
    'why concert tickets surge in price',
    'opportunity cost of buying lunch every day',
    'inflation shrinking cash savings over time',
    'supply chain delays raising shipping fees',
    'elastic demand for coffee versus medicine',
    'minimum wage debates in local markets',
    'central bank nudging interest rates higher',
    'marginal benefit of one extra study hour',
    'gross domestic product measuring output',
    'network effects helping social apps grow',
    'tax brackets applying only to top dollars',
    'budgeting 50-30-20 for monthly income',
    'externalities like urban traffic congestion',
    'comparative advantage driving global trade',
    'risk diversification across index funds',
  ],
  law: [
    'what makes a rental lease legally binding',
    'fair use factors when quoting in class',
    'difference between civil claims and criminal charges',
    'privacy policy consent for mobile apps',
    'copyright protecting original essays automatically',
    'burden of proof beyond reasonable doubt',
    'freedom of speech exceptions for defamation',
    'negligence requiring duty breach and harm',
    'small claims court resolving unpaid deposits',
    'terms of service arbitration clauses explained',
    'warranty rules for defective electronics',
    'trademark protecting a startup logo name',
    'due process rights before disciplinary action',
    'contract offer acceptance and consideration',
    'landlord notice requirements before entering',
  ],
  education: [
    'building a realistic study schedule for finals',
    'active recall beating passive highlighting',
    'pomodoro breaks preventing mental burnout',
    'spaced repetition scheduling flashcards smartly',
    'teaching a friend to expose hidden gaps',
    'Cornell notes organizing lectures quickly',
    'setting weekly word goals for big essays',
    'formative quizzes giving fast feedback early',
    'rubric checklists clarifying grading expectations',
    'sleep consolidating memories before exam day',
    'peer review improving draft clarity together',
    'mind mapping linking messy chapter ideas',
    'metacognition tracking what I truly know',
    'scaffolding harder math steps gradually',
    'study group roles keeping sessions focused',
  ],
};

const DOMAIN_FRAMES_V5 = [
  'Quick question while studying: help me with {s}',
  'Can we chat briefly about {s}?',
  'I am writing notes on {s} — keep it practical',
  'Give me a friendly walkthrough of {s}',
];

// ---------------------------------------------------------------------------
// 3. DIFFICULTY EXPANSION (108 + 108 + 104 = 320 samples)
// ---------------------------------------------------------------------------
const DIFF_FOUNDATIONAL_SEEDS = [
  'what does this word mean', 'quick summary of chapter one', 'basic flashcard definitions',
  'easy example of photosynthesis', 'simple budget tip', 'how to start an essay intro',
  'what is a verb versus noun', 'easy addition of fractions', 'basic parts of a plant cell',
  'friendly intro to Git commits', 'why water boils at 100 degrees', 'short timeline of US states',
  'everyday meaning of opportunity cost', 'simple explanation of gravity', 'starter vocabulary for Spanish',
  'how to write a polite email', 'basic rules of punctuation', 'what is an atom made of',
  'simple supply and demand chart', 'friendly checklist for exam morning', 'basic HTML heading tags',
  'what does DNA stand for', 'easy percentage tip calculation', 'simple reading comprehension hint',
  'intro to primary sources', 'basic triangle area formula', 'easy analogy for electric current',
  'quick note on study breaks', 'what is copyright in plain words', 'starter tips for active recall',
  'simple recap of lab safety', 'friendly guide to paragraph flow', 'basic solar system order',
  'easy definition of empathy', 'how to set a 25 minute timer', 'beginner guide to spreadsheets',
];
const DIFF_FOUNDATIONAL_FRAMES = [
  'Explain gently for a complete beginner: {x}',
  'Just the simple basics please — {x}',
  'Can you show me {x} in plain everyday words?',
];

const DIFF_INTERMEDIATE_SEEDS = [
  'compare two historical revolutions', 'apply chain rule to composite trig', 'balance redox equation in acid',
  'analyze narrator bias in chapter five', 'interpret standard error on a poll', 'explain REST authentication tokens',
  'design a normalized three-table schema', 'evaluate elasticity of transit fares', 'contrast mitosis and meiosis steps',
  'draft a clear SOAP assessment section', 'calculate resistor network current draw', 'outline contract breach remedies',
  'structure a 5-paragraph persuasive essay', 'debug React useEffect dependency loops', 'compare ionic and covalent bonding',
  'model projectile range with air neglect', 'assess correlation versus causation traps', 'build a weekly spaced review plan',
  'interpret supply shock inflation shift', 'write clean TypeScript union guards', 'explain osmosis across cell membranes',
  'critique weak thesis statement drafts', 'compute Bayes posterior update example', 'trace recursion stack depth behavior',
  'analyze metaphor evolution in a poem', 'derive kinetic energy work theorem', 'evaluate fair use educational factors',
  'apply Henderson-Hasselbalch buffer pH', 'contrast SQL left join and inner join', 'explain PID proportional term response',
  'map causes of urban heat islands', 'compute compound growth over ten years', 'structure an APA literature review',
  'compare aerobic and anaerobic respiration', 'explain HTTP caching ETag headers', 'evaluate survey sampling bias risks',
];
const DIFF_INTERMEDIATE_FRAMES = [
  'Apply and work through {x} step by step',
  'Compare key trade-offs involved in {x}',
  'Show a mid-level worked example for {x}',
];

const DIFF_ADVANCED_SEEDS = [
  'prove Bellman optimality contraction mapping', 'analyze Byzantine fault tolerance quorum bounds',
  'derive Navier-Stokes boundary layer similarity', 'evaluate CRISPR off-target thermodynamic specificity',
  'formulate Lagrange multipliers with KKT slackness', 'critique post-structuralist hermeneutic ambiguity',
  'assess instrumental variable exclusion validity', 'derive Schrödinger harmonic oscillator ladder ops',
  'analyze zero-knowledge SNARK soundness assumptions', 'evaluate pharmacokinetic two-compartment clearance',
  'prove spectral theorem for Hermitian matrices', 'formulate stochastic volatility Heston calibration',
  'critique constitutional proportionality strict scrutiny', 'analyze transformer rotary positional extrapolation',
  'derive Gibbs-Duhem chemical potential relation', 'evaluate propensity score overlap sensitivity bounds',
  'prove NP-completeness via polynomial 3-SAT reduction', 'analyze finite element locking in thin shells',
  'formulate Bayesian hierarchical MCMC convergence checks', 'critique macroeconomic DSGE rational expectations',
  'derive relativistic covariant Lorentz tensor invariants', 'analyze enzyme allosteric Hill cooperativity models',
  'prove linearizability in lock-free CAS ring buffers', 'evaluate causal DAG backdoor adjustment completeness',
  'derive Fourier uncertainty bandwidth-time lower bound', 'analyze epistemic hedging in scholarly monographs',
  'formulate convex dual Lagrangian strong duality proof', 'critique distributed snapshot Chandy-Lamport latency',
  'derive Maxwell displacement current gauge invariance', 'analyze differential privacy epsilon-delta composition',
  'evaluate meta-analysis funnel plot publication bias', 'prove Arrow impossibility social welfare axioms',
  'derive transition-state Eyring activation free energy', 'analyze side-channel cache timing countermeasures',
  'formulate variational autoencoder ELBO KL decomposition',
];
const DIFF_ADVANCED_FRAMES = [
  'Provide a rigorous graduate-level derivation of {x}',
  'Critically evaluate mathematical assumptions behind {x}',
  'Analyze formal proofs and edge cases for {x}',
];

export const V5_TRAINING_CORPUS: TrainingSample[] = [
  // Intent: 1,000 samples
  ...Object.entries(INTENT_FRAMES_V5).flatMap(([label, frames]) =>
    buildV5(
      'intent',
      label,
      CONVO_TOPICS.flatMap((t) => frames.map((f) => f.replace('{t}', t)))
    )
  ),
  // Domain: 720 samples
  ...Object.entries(DOMAIN_SNIPPETS_V5).flatMap(([label, snippets]) =>
    buildV5(
      'domain',
      label,
      snippets.flatMap((s) => DOMAIN_FRAMES_V5.map((f) => f.replace('{s}', s)))
    )
  ),
  // Difficulty: 321 samples (108 + 108 + 105)
  ...buildV5(
    'difficulty',
    'foundational',
    DIFF_FOUNDATIONAL_SEEDS.flatMap((x) => DIFF_FOUNDATIONAL_FRAMES.map((f) => f.replace('{x}', x)))
  ),
  ...buildV5(
    'difficulty',
    'intermediate',
    DIFF_INTERMEDIATE_SEEDS.flatMap((x) => DIFF_INTERMEDIATE_FRAMES.map((f) => f.replace('{x}', x)))
  ),
  ...buildV5(
    'difficulty',
    'advanced',
    DIFF_ADVANCED_SEEDS.flatMap((x) => DIFF_ADVANCED_FRAMES.map((f) => f.replace('{x}', x)))
  ),
];

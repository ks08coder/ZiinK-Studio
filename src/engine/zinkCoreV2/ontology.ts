/**
 * ZiinK Core v2 — Module 1: Tokenizer, Stemmer & Multi-Domain Concept Ontology
 * --------------------------------------------------------------------------
 * Pure TypeScript, zero external dependencies, runs identically in Node & Browser.
 */

export interface SynonymCluster {
  id: string;
  domain: string;
  canonical: string;
  terms: string[];
}

export const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by',
  'can', 'could', 'did', 'do', 'does', 'doing', 'done', 'during', 'each',
  'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having', 'he',
  'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'i',
  'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more',
  'most', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on', 'once',
  'only', 'or', 'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own',
  'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the',
  'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they',
  'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very',
  'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who',
  'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'yours', 'yourself',
  'also', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'any',
  'because', 'before', 'below', 'between', 'both', 'down', 'get', 'got',
  'like', 'make', 'many', 'may', 'might', 'much', 'must', 'need', 'now',
  'one', 'shall', 'still', 'take', 'tell', 'two', 'use', 'used', 'using',
  'want', 'way', 'well', 'yet', 'via', 'etc', 'eg', 'ie', 'please', 'give',
]);

// 120+ domain-curated synonym & concept clusters spanning 12 academic domains
export const DEFAULT_ONTOLOGY_CLUSTERS: SynonymCluster[] = [
  // Mathematics (10)
  { id: 'math_1', domain: 'mathematics', canonical: 'derivative', terms: ['derivative', 'differentiation', 'slope', 'gradient', 'rate of change', 'tangent', 'df/dx', 'dy/dx'] },
  { id: 'math_2', domain: 'mathematics', canonical: 'integral', terms: ['integral', 'integration', 'antiderivative', 'area under curve', 'quadrature', 'riemann', 'accumulation'] },
  { id: 'math_3', domain: 'mathematics', canonical: 'matrix', terms: ['matrix', 'matrices', 'eigenvalue', 'eigenvector', 'determinant', 'linear algebra', 'transpose', 'rank'] },
  { id: 'math_4', domain: 'mathematics', canonical: 'probability', terms: ['probability', 'bayes', 'distribution', 'variance', 'standard deviation', 'expected value', 'stochastic', 'random variable'] },
  { id: 'math_5', domain: 'mathematics', canonical: 'theorem', terms: ['theorem', 'proof', 'lemma', 'corollary', 'axiom', 'postulate', 'induction', 'contradiction'] },
  { id: 'math_6', domain: 'mathematics', canonical: 'limit', terms: ['limit', 'convergence', 'divergence', 'asymptote', 'continuity', 'epsilon', 'delta', 'lhopital'] },
  { id: 'math_7', domain: 'mathematics', canonical: 'vector', terms: ['vector', 'dot product', 'cross product', 'norm', 'orthogonal', 'basis', 'span', 'subspace'] },
  { id: 'math_8', domain: 'mathematics', canonical: 'equation', terms: ['equation', 'formula', 'expression', 'solve', 'polynomial', 'quadratic', 'identity', 'roots'] },
  { id: 'math_9', domain: 'mathematics', canonical: 'topology', terms: ['topology', 'manifold', 'homeomorphism', 'open set', 'compactness', 'connected', 'metric space'] },
  { id: 'math_10', domain: 'mathematics', canonical: 'graph_theory', terms: ['vertex', 'edge', 'chromatic', 'planar', 'isomorphism', 'hamiltonian', 'eulerian', 'spanning tree'] },

  // Physics (10)
  { id: 'phys_1', domain: 'physics', canonical: 'entropy', terms: ['entropy', 'disorder', 'second law', 'thermodynamics', 'irreversible', 'boltzmann', 'microstate'] },
  { id: 'phys_2', domain: 'physics', canonical: 'gibbs', terms: ['gibbs', 'free energy', 'spontaneous', 'enthalpy', 'exergonic', 'endergonic', 'delta g', 'equilibrium'] },
  { id: 'phys_3', domain: 'physics', canonical: 'quantum', terms: ['quantum', 'wavefunction', 'schrodinger', 'superposition', 'entanglement', 'planck', 'heisenberg', 'eigenstate'] },
  { id: 'phys_4', domain: 'physics', canonical: 'mechanics', terms: ['force', 'newton', 'momentum', 'acceleration', 'velocity', 'inertia', 'kinetic', 'potential', 'torque'] },
  { id: 'phys_5', domain: 'physics', canonical: 'electromagnetism', terms: ['maxwell', 'electric field', 'magnetic field', 'flux', 'faraday', 'ampere', 'gauss', 'lorentz', 'voltage'] },
  { id: 'phys_6', domain: 'physics', canonical: 'optics', terms: ['optics', 'refraction', 'diffraction', 'interference', 'wavelength', 'frequency', 'photon', 'snell', 'lens'] },
  { id: 'phys_7', domain: 'physics', canonical: 'relativity', terms: ['relativity', 'spacetime', 'lorentz factor', 'time dilation', 'einstein', 'geodesic', 'gravity', 'redshift'] },
  { id: 'phys_8', domain: 'physics', canonical: 'waves', terms: ['wave', 'oscillation', 'harmonic', 'resonance', 'amplitude', 'phase', 'doppler', 'standing wave'] },
  { id: 'phys_9', domain: 'physics', canonical: 'nuclear', terms: ['fission', 'fusion', 'half-life', 'radioactive', 'decay', 'isotope', 'binding energy', 'alpha beta gamma'] },
  { id: 'phys_10', domain: 'physics', canonical: 'fluid', terms: ['fluid', 'bernoulli', 'viscosity', 'reynolds', 'buoyancy', 'pressure', 'laminar', 'turbulent'] },

  // Chemistry (10)
  { id: 'chem_1', domain: 'chemistry', canonical: 'bonding', terms: ['covalent', 'ionic', 'metallic bond', 'hydrogen bond', 'van der waals', 'hybridization', 'electronegativity'] },
  { id: 'chem_2', domain: 'chemistry', canonical: 'acid_base', terms: ['acid', 'base', 'ph', 'pka', 'buffer', 'titration', 'proton', 'bronsted', 'lewis acid', 'henderson'] },
  { id: 'chem_3', domain: 'chemistry', canonical: 'kinetics', terms: ['reaction rate', 'activation energy', 'arrhenius', 'catalyst', 'enzyme', 'order of reaction', 'rate law'] },
  { id: 'chem_4', domain: 'chemistry', canonical: 'redox', terms: ['oxidation', 'reduction', 'redox', 'electron transfer', 'anode', 'cathode', 'nernst', 'electrochemistry'] },
  { id: 'chem_5', domain: 'chemistry', canonical: 'stoichiometry', terms: ['mole', 'molarity', 'stoichiometry', 'limiting reagent', 'yield', 'avogadro', 'molar mass', 'solution'] },
  { id: 'chem_6', domain: 'chemistry', canonical: 'organic', terms: ['alkane', 'alkene', 'carbonyl', 'aromatic', 'nucleophile', 'electrophile', 'isomer', 'chirality', 'enantiomer'] },
  { id: 'chem_7', domain: 'chemistry', canonical: 'equilibrium', terms: ['le chatelier', 'equilibrium constant', 'keq', 'ksp', 'reaction quotient', 'reversible', 'steady state'] },
  { id: 'chem_8', domain: 'chemistry', canonical: 'orbital', terms: ['orbital', 'electron configuration', 'pauli', 'hund', 'aufbau', 'quantum number', 'valence', 'subshell'] },
  { id: 'chem_9', domain: 'chemistry', canonical: 'spectroscopy', terms: ['nmr', 'infrared', 'mass spec', 'chromatography', 'absorbance', 'beer lambert', 'spectral peak'] },
  { id: 'chem_10', domain: 'chemistry', canonical: 'gas_law', terms: ['ideal gas', 'boyle', 'charles', 'pressure volume', 'partial pressure', 'dalton', 'molar volume'] },

  // Biology (10)
  { id: 'bio_1', domain: 'biology', canonical: 'cell', terms: ['mitochondria', 'ribosome', 'nucleus', 'organelle', 'membrane', 'eukaryote', 'prokaryote', 'cytoplasm', 'golgi'] },
  { id: 'bio_2', domain: 'biology', canonical: 'genetics', terms: ['dna', 'rna', 'gene', 'allele', 'chromosome', 'mutation', 'genotype', 'phenotype', 'mendelian', 'dominant'] },
  { id: 'bio_3', domain: 'biology', canonical: 'expression', terms: ['transcription', 'translation', 'mrna', 'codon', 'promoter', 'polymerase', 'ribosomal', 'epigenetic'] },
  { id: 'bio_4', domain: 'biology', canonical: 'metabolism', terms: ['atp', 'glycolysis', 'krebs cycle', 'citric acid', 'oxidative phosphorylation', 'cellular respiration', 'fermentation'] },
  { id: 'bio_5', domain: 'biology', canonical: 'photosynthesis', terms: ['photosynthesis', 'chloroplast', 'chlorophyll', 'calvin cycle', 'thylakoid', 'light reaction', 'rubisco'] },
  { id: 'bio_6', domain: 'biology', canonical: 'evolution', terms: ['natural selection', 'evolution', 'speciation', 'genetic drift', 'adaptation', 'phylogeny', 'fitness', 'homology'] },
  { id: 'bio_7', domain: 'biology', canonical: 'division', terms: ['mitosis', 'meiosis', 'interphase', 'prophase', 'metaphase', 'anaphase', 'crossing over', 'cytokinesis'] },
  { id: 'bio_8', domain: 'biology', canonical: 'ecology', terms: ['ecosystem', 'biome', 'trophic', 'food web', 'biodiversity', 'symbiosis', 'carrying capacity', 'niche'] },
  { id: 'bio_9', domain: 'biology', canonical: 'immunology', terms: ['antibody', 'antigen', 't cell', 'b cell', 'cytokine', 'macrophage', 'innate immunity', 'adaptive immunity', 'vaccine'] },
  { id: 'bio_10', domain: 'biology', canonical: 'neuro', terms: ['neuron', 'synapse', 'axon', 'dendrite', 'action potential', 'neurotransmitter', 'myelin', 'depolarization'] },

  // Medicine (10)
  { id: 'med_1', domain: 'medicine', canonical: 'diagnosis', terms: ['diagnosis', 'differential', 'symptom', 'sign', 'prognosis', 'etiology', 'pathophysiology', 'presentation'] },
  { id: 'med_2', domain: 'medicine', canonical: 'pharmacology', terms: ['dosage', 'pharmacokinetics', 'bioavailability', 'half-life', 'agonist', 'antagonist', 'adverse effect', 'contraindication'] },
  { id: 'med_3', domain: 'medicine', canonical: 'cardiology', terms: ['ecg', 'arrhythmia', 'hypertension', 'myocardial', 'ischemia', 'ejection fraction', 'preload', 'afterload', 'bradycardia'] },
  { id: 'med_4', domain: 'medicine', canonical: 'respiratory', terms: ['hypoxia', 'hypercapnia', 'spirometry', 'pneumonia', 'asthma', 'copd', 'alveoli', 'ventilation', 'perfusion'] },
  { id: 'med_5', domain: 'medicine', canonical: 'renal', terms: ['gfr', 'nephron', 'creatinine', 'electrolyte', 'sodium', 'potassium', 'diuretic', 'acidosis', 'alkalosis'] },
  { id: 'med_6', domain: 'medicine', canonical: 'endocrine', terms: ['insulin', 'glucagon', 'thyroid', 'cortisol', 'diabetes', 'hormone', 'pituitary', 'feedback loop', 'hba1c'] },
  { id: 'med_7', domain: 'medicine', canonical: 'infectious', terms: ['antibiotic', 'antiviral', 'sepsis', 'bacteria', 'virus', 'gram stain', 'culture', 'resistance', 'fever'] },
  { id: 'med_8', domain: 'medicine', canonical: 'anatomy', terms: ['artery', 'vein', 'nerve', 'muscle', 'tendon', 'ligament', 'ventricle', 'cortex', 'posterior', 'anterior'] },
  { id: 'med_9', domain: 'medicine', canonical: 'clinical_trial', terms: ['randomized', 'placebo', 'sensitivity', 'specificity', 'odds ratio', 'p-value', 'cohort', 'meta-analysis'] },
  { id: 'med_10', domain: 'medicine', canonical: 'emergency', terms: ['triage', 'airway', 'breathing', 'circulation', 'anaphylaxis', 'shock', 'resuscitation', 'stroke', 'trauma'] },

  // Computer Science (10)
  { id: 'cs_1', domain: 'computer_science', canonical: 'algorithm', terms: ['algorithm', 'big-o', 'complexity', 'recursion', 'dynamic programming', 'greedy', 'memoization', 'divide and conquer'] },
  { id: 'cs_2', domain: 'computer_science', canonical: 'data_structure', terms: ['hash table', 'binary tree', 'bst', 'heap', 'trie', 'linked list', 'stack', 'queue', 'adjacency'] },
  { id: 'cs_3', domain: 'computer_science', canonical: 'ml', terms: ['machine learning', 'neural network', 'gradient descent', 'backpropagation', 'overfitting', 'regularization', 'transformer', 'embedding'] },
  { id: 'cs_4', domain: 'computer_science', canonical: 'nlp', terms: ['tokenization', 'bm25', 'tf-idf', 'cosine similarity', 'attention', 'rag', 'fine-tuning', 'lora', 'perplexity'] },
  { id: 'cs_5', domain: 'computer_science', canonical: 'database', terms: ['sql', 'index', 'normalization', 'acid', 'transaction', 'foreign key', 'nosql', 'replication', 'sharding'] },
  { id: 'cs_6', domain: 'computer_science', canonical: 'systems', terms: ['kernel', 'thread', 'process', 'deadlock', 'mutex', 'semaphore', 'virtual memory', 'paging', 'scheduler'] },
  { id: 'cs_7', domain: 'computer_science', canonical: 'network', terms: ['tcp', 'udp', 'http', 'dns', 'tls', 'socket', 'latency', 'throughput', 'routing', 'rest api'] },
  { id: 'cs_8', domain: 'computer_science', canonical: 'security', terms: ['encryption', 'hash', 'xss', 'csrf', 'ssrf', 'injection', 'oauth', 'jwt', 'authentication', 'authorization'] },
  { id: 'cs_9', domain: 'computer_science', canonical: 'frontend', terms: ['react', 'typescript', 'state', 'dom', 'css', 'tailwind', 'accessibility', 'responsive', 'component'] },
  { id: 'cs_10', domain: 'computer_science', canonical: 'distributed', terms: ['consensus', 'raft', 'cap theorem', 'idempotent', 'load balancer', 'cache', 'microservice', 'queue'] },

  // Engineering (10)
  { id: 'eng_1', domain: 'engineering', canonical: 'circuit', terms: ['resistor', 'capacitor', 'inductor', 'ohm law', 'kirchhoff', 'impedance', 'op-amp', 'mosfet', 'diode'] },
  { id: 'eng_2', domain: 'engineering', canonical: 'control', terms: ['pid', 'feedback', 'transfer function', 'laplace', 'bode plot', 'stability', 'nyquist', 'overshoot'] },
  { id: 'eng_3', domain: 'engineering', canonical: 'signals', terms: ['fourier', 'fft', 'sampling', 'aliasing', 'filter', 'bandwidth', 'modulation', 'snr', 'convolution'] },
  { id: 'eng_4', domain: 'engineering', canonical: 'statics', terms: ['stress', 'strain', 'young modulus', 'shear', 'bending moment', 'truss', 'load', 'beam', 'deflection'] },
  { id: 'eng_5', domain: 'engineering', canonical: 'thermo_eng', terms: ['carnot', 'rankine', 'heat exchanger', 'efficiency', 'conduction', 'convection', 'radiation', 'compressor'] },
  { id: 'eng_6', domain: 'engineering', canonical: 'materials', terms: ['alloy', 'polymer', 'ceramic', 'fatigue', 'corrosion', 'ductility', 'hardness', 'yield strength'] },
  { id: 'eng_7', domain: 'engineering', canonical: 'cad_mfg', terms: ['tolerance', 'cnc', 'finite element', 'fea', 'prototype', 'cad', 'additive', 'blueprint'] },
  { id: 'eng_8', domain: 'engineering', canonical: 'power', terms: ['transformer', 'three phase', 'power factor', 'inverter', 'rectifier', 'turbine', 'grid', 'battery'] },
  { id: 'eng_9', domain: 'engineering', canonical: 'robotics', terms: ['kinematics', 'actuator', 'sensor', 'servo', 'slam', 'trajectory', 'jacobian', 'manipulator'] },
  { id: 'eng_10', domain: 'engineering', canonical: 'civil', terms: ['concrete', 'foundation', 'reinforcement', 'hydrology', 'drainage', 'retaining wall', 'geotechnical'] },

  // Literature (10)
  { id: 'lit_1', domain: 'literature', canonical: 'devices', terms: ['metaphor', 'simile', 'allegory', 'irony', 'symbolism', 'foreshadowing', 'juxtaposition', 'allusion'] },
  { id: 'lit_2', domain: 'literature', canonical: 'narrative', terms: ['protagonist', 'antagonist', 'narrator', 'unreliable', 'plot', 'climax', 'motif', 'theme', 'arc'] },
  { id: 'lit_3', domain: 'literature', canonical: 'poetry', terms: ['stanza', 'meter', 'iambic', 'sonnet', 'caesura', 'enjambment', 'rhyme scheme', 'imagery'] },
  { id: 'lit_4', domain: 'literature', canonical: 'rhetoric', terms: ['ethos', 'pathos', 'logos', 'thesis', 'argument', 'anaphora', 'antithesis', 'persuasion'] },
  { id: 'lit_5', domain: 'literature', canonical: 'criticism', terms: ['modernism', 'postmodernism', 'romanticism', 'realism', 'feminist critique', 'marxist', 'structuralism'] },
  { id: 'lit_6', domain: 'literature', canonical: 'drama', terms: ['tragedy', 'comedy', 'soliloquy', 'monologue', 'catharsis', 'hamartia', 'act', 'stage direction'] },
  { id: 'lit_7', domain: 'literature', canonical: 'style', terms: ['diction', 'syntax', 'tone', 'voice', 'register', 'prose', 'cadence', 'subtext'] },
  { id: 'lit_8', domain: 'literature', canonical: 'genre', terms: ['dystopian', 'gothic', 'satire', 'epic', 'bildungsroman', 'memoir', 'essay', 'fiction'] },
  { id: 'lit_9', domain: 'literature', canonical: 'analysis', terms: ['close reading', 'exegesis', 'interpretation', 'textual evidence', 'passage', 'context', 'intertextual'] },
  { id: 'lit_10', domain: 'literature', canonical: 'writing', terms: ['revision', 'outline', 'paragraph', 'coherence', 'transition', 'bibliography', 'mla', 'apa'] },

  // History (10)
  { id: 'hist_1', domain: 'history', canonical: 'revolution', terms: ['revolution', 'uprising', 'rebellion', 'french revolution', 'industrial revolution', 'independence'] },
  { id: 'hist_2', domain: 'history', canonical: 'empire', terms: ['empire', 'dynasty', 'colony', 'imperialism', 'expansion', 'annexation', 'roman', 'ottoman', 'ming'] },
  { id: 'hist_3', domain: 'history', canonical: 'war', terms: ['treaty', 'armistice', 'allies', 'axis', 'cold war', 'campaign', 'siege', 'diplomacy'] },
  { id: 'hist_4', domain: 'history', canonical: 'modern', terms: ['decolonization', 'civil rights', 'great depression', 'new deal', 'united nations', 'globalization'] },
  { id: 'hist_5', domain: 'history', canonical: 'medieval', terms: ['feudalism', 'crusades', 'renaissance', 'reformation', 'manor', 'guild', 'printing press'] },
  { id: 'hist_6', domain: 'history', canonical: 'ancient', terms: ['mesopotamia', 'egypt', 'greek polis', 'silk road', 'bronze age', 'archaeology', 'inscription'] },
  { id: 'hist_7', domain: 'history', canonical: 'sources', terms: ['primary source', 'secondary source', 'historiography', 'archival', 'bias', 'chronology', 'corroboration'] },
  { id: 'hist_8', domain: 'history', canonical: 'politics', terms: ['constitution', 'parliament', 'monarchy', 'republic', 'suffrage', 'nationalism', 'liberalism'] },
  { id: 'hist_9', domain: 'history', canonical: 'trade', terms: ['mercantilism', 'tariff', 'maritime', 'spice trade', 'industrialization', 'urbanization'] },
  { id: 'hist_10', domain: 'history', canonical: 'culture', terms: ['enlightenment', 'scientific revolution', 'humanism', 'secularism', 'philosophy', 'ideology'] },

  // Economics (10)
  { id: 'econ_1', domain: 'economics', canonical: 'supply_demand', terms: ['supply', 'demand', 'elasticity', 'equilibrium price', 'shortage', 'surplus', 'marginal utility'] },
  { id: 'econ_2', domain: 'economics', canonical: 'macro', terms: ['gdp', 'inflation', 'unemployment', 'cpi', 'recession', 'aggregate demand', 'business cycle'] },
  { id: 'econ_3', domain: 'economics', canonical: 'policy', terms: ['monetary policy', 'fiscal policy', 'interest rate', 'central bank', 'stimulus', 'quantitative easing', 'taxation'] },
  { id: 'econ_4', domain: 'economics', canonical: 'market', terms: ['monopoly', 'oligopoly', 'perfect competition', 'externality', 'deadweight loss', 'market failure'] },
  { id: 'econ_5', domain: 'economics', canonical: 'game_theory', terms: ['nash equilibrium', 'prisoner dilemma', 'dominant strategy', 'payoff', 'auction', 'signaling'] },
  { id: 'econ_6', domain: 'economics', canonical: 'finance', terms: ['npv', 'irr', 'discount rate', 'bond', 'equity', 'volatility', 'diversification', 'capm', 'wacc'] },
  { id: 'econ_7', domain: 'economics', canonical: 'trade_econ', terms: ['comparative advantage', 'exchange rate', 'tariff', 'balance of payments', 'quota', 'export'] },
  { id: 'econ_8', domain: 'economics', canonical: 'growth', terms: ['productivity', 'capital', 'solow model', 'human capital', 'innovation', 'compound', 'roi'] },
  { id: 'econ_9', domain: 'economics', canonical: 'cost', terms: ['opportunity cost', 'fixed cost', 'variable cost', 'marginal cost', 'sunk cost', 'break-even'] },
  { id: 'econ_10', domain: 'economics', canonical: 'behavioral', terms: ['loss aversion', 'anchoring', 'nudge', 'bounded rationality', 'heuristic', 'moral hazard'] },

  // Law (10)
  { id: 'law_1', domain: 'law', canonical: 'contract', terms: ['offer', 'acceptance', 'consideration', 'breach', 'damages', 'promissory estoppel', 'remedy'] },
  { id: 'law_2', domain: 'law', canonical: 'tort', terms: ['negligence', 'duty of care', 'causation', 'strict liability', 'defamation', 'nuisance', 'plaintiff'] },
  { id: 'law_3', domain: 'law', canonical: 'constitutional', terms: ['due process', 'equal protection', 'judicial review', 'jurisdiction', 'federalism', 'free speech'] },
  { id: 'law_4', domain: 'law', canonical: 'criminal', terms: ['mens rea', 'actus reus', 'felony', 'misdemeanor', 'indictment', 'beyond reasonable doubt', 'verdict'] },
  { id: 'law_5', domain: 'law', canonical: 'property', terms: ['easement', 'deed', 'lease', 'adverse possession', 'title', 'intellectual property', 'patent', 'copyright'] },
  { id: 'law_6', domain: 'law', canonical: 'procedure', terms: ['statute', 'precedent', 'stare decisis', 'injunction', 'appeal', 'discovery', 'deposition', 'subpoena'] },
  { id: 'law_7', domain: 'law', canonical: 'corporate', terms: ['fiduciary duty', 'llc', 'shareholder', 'liability', 'merger', 'governance', 'compliance'] },
  { id: 'law_8', domain: 'law', canonical: 'evidence', terms: ['hearsay', 'relevance', 'admissible', 'witness', 'privilege', 'burden of proof', 'cross-examination'] },
  { id: 'law_9', domain: 'law', canonical: 'international', terms: ['sovereignty', 'treaty law', 'extradition', 'arbitration', 'convention', 'human rights'] },
  { id: 'law_10', domain: 'law', canonical: 'ethics', terms: ['conflict of interest', 'confidentiality', 'consent', 'regulation', 'audit', 'accountability'] },

  // Education / Pedagogy (10)
  { id: 'edu_1', domain: 'education', canonical: 'spaced_rep', terms: ['spaced repetition', 'sm-2', 'active recall', 'flashcard', 'forgetting curve', 'retrieval practice'] },
  { id: 'edu_2', domain: 'education', canonical: 'assessment', terms: ['rubric', 'formative', 'summative', 'quiz', 'exam', 'grading', 'diagnostic', 'benchmark'] },
  { id: 'edu_3', domain: 'education', canonical: 'pedagogy', terms: ['scaffolding', 'bloom taxonomy', 'lesson plan', 'curriculum', 'differentiation', 'learning objective'] },
  { id: 'edu_4', domain: 'education', canonical: 'memory', terms: ['working memory', 'cognitive load', 'chunking', 'elaboration', 'dual coding', 'metacognition'] },
  { id: 'edu_5', domain: 'education', canonical: 'classroom', terms: ['lecture', 'whiteboard', 'poll', 'discussion', 'seminar', 'workshop', 'attendance', 'syllabus'] },
  { id: 'edu_6', domain: 'education', canonical: 'research', terms: ['literature review', 'citation', 'synthesis', 'methodology', 'abstract', 'peer review', 'hypothesis'] },
  { id: 'edu_7', domain: 'education', canonical: 'study_skill', terms: ['pomodoro', 'feynman technique', 'cornell notes', 'mind map', 'outline', 'summary', 'revision'] },
  { id: 'edu_8', domain: 'education', canonical: 'writing_edu', terms: ['essay', 'thesis statement', 'feedback', 'draft', 'annotation', 'paraphrase', 'plagiarism'] },
  { id: 'edu_9', domain: 'education', canonical: 'accessibility', terms: ['universal design', 'accommodation', 'captioning', 'scaffolding', 'readability', 'inclusive'] },
  { id: 'edu_10', domain: 'education', canonical: 'outcomes', terms: ['mastery', 'competency', 'proficiency', 'retention', 'transfer', 'engagement', 'motivation'] },

  // Expanded AI / ML & Data Science Clusters (12)
  { id: 'cs_11', domain: 'computer_science', canonical: 'transformer', terms: ['transformer', 'attention', 'self-attention', 'token', 'embedding', 'kv cache', 'rope', 'logit'] },
  { id: 'cs_12', domain: 'computer_science', canonical: 'finetuning', terms: ['lora', 'qlora', 'fine-tune', 'adapter', 'rlhf', 'dpo', 'distillation', 'quantization'] },
  { id: 'cs_13', domain: 'computer_science', canonical: 'rag', terms: ['rag', 'retrieval', 'bm25', 'cosine similarity', 'mmr', 'vector search', 'chunking', 'grounding'] },
  { id: 'cs_14', domain: 'computer_science', canonical: 'distributed', terms: ['raft', 'paxos', 'consensus', 'sharding', 'replication', 'cap theorem', 'eventual consistency'] },
  { id: 'cs_15', domain: 'computer_science', canonical: 'security_cs', terms: ['oauth', 'jwt', 'csrf', 'xss', 'ssrf', 'encryption', 'sha-256', 'zero trust', 'rbac'] },
  { id: 'cs_16', domain: 'computer_science', canonical: 'cloud', terms: ['firestore', 'serverless', 'docker', 'kubernetes', 'container', 'microservice', 'cdn', 'load balancer'] },
  { id: 'math_11', domain: 'mathematics', canonical: 'stats_infer', terms: ['p-value', 'confidence interval', 'null hypothesis', 'bayes', 'posterior', 'likelihood', 'regression'] },
  { id: 'math_12', domain: 'mathematics', canonical: 'optimization', terms: ['gradient descent', 'adam', 'convex', 'lagrangian', 'hessian', 'regularization', 'l1', 'l2'] },
  { id: 'math_13', domain: 'mathematics', canonical: 'discrete', terms: ['graph theory', 'combinatorics', 'permutation', 'pigeonhole', 'recurrence', 'induction', 'modular'] },
  { id: 'phys_11', domain: 'physics', canonical: 'relativity', terms: ['lorentz', 'time dilation', 'spacetime', 'geodesic', 'schwarzschild', 'equivalence principle'] },
  { id: 'phys_12', domain: 'physics', canonical: 'optics', terms: ['refraction', 'snell law', 'diffraction', 'interference', 'polarization', 'focal length', 'laser'] },
  { id: 'phys_13', domain: 'physics', canonical: 'fluids', terms: ['bernoulli', 'navier-stokes', 'viscosity', 'reynolds number', 'buoyancy', 'laminar', 'turbulent'] },

  // Expanded Bio / Med / Chem / Psych / Env Clusters (12)
  { id: 'bio_11', domain: 'biology', canonical: 'neuroscience', terms: ['neuron', 'synapse', 'action potential', 'neurotransmitter', 'dopamine', 'serotonin', 'plasticity'] },
  { id: 'bio_12', domain: 'biology', canonical: 'crispr', terms: ['crispr', 'cas9', 'gene editing', 'epigenetics', 'methylation', 'histone', 'mrna', 'ribosome'] },
  { id: 'bio_13', domain: 'biology', canonical: 'ecology', terms: ['ecosystem', 'biodiversity', 'carbon cycle', 'trophic', 'biomass', 'photosynthesis', 'climate'] },
  { id: 'med_11', domain: 'medicine', canonical: 'pharmacology', terms: ['pharmacokinetics', 'half-life', 'bioavailability', 'agonist', 'antagonist', 'clearance', 'toxicity'] },
  { id: 'med_12', domain: 'medicine', canonical: 'diagnostics', terms: ['ecg', 'mri', 'ct scan', 'ultrasound', 'biomarker', 'sensitivity', 'specificity', 'triage'] },
  { id: 'med_13', domain: 'medicine', canonical: 'epidemiology', terms: ['incidence', 'prevalence', 'cohort', 'rct', 'placebo', 'odds ratio', 'vaccine', 'herd immunity'] },
  { id: 'chem_11', domain: 'chemistry', canonical: 'electrochem', terms: ['galvanic', 'nernst', 'redox', 'anode', 'cathode', 'faraday', 'battery', 'electrolysis'] },
  { id: 'chem_12', domain: 'chemistry', canonical: 'spectroscopy', terms: ['nmr', 'ir spectroscopy', 'mass spec', 'uv-vis', 'chromatography', 'hplc', 'titration'] },
  { id: 'chem_13', domain: 'chemistry', canonical: 'kinetics', terms: ['arrhenius', 'activation energy', 'catalyst', 'rate law', 'order of reaction', 'half life'] },
  { id: 'edu_11', domain: 'education', canonical: 'focus_habits', terms: ['deep work', 'pomodoro', 'time blocking', 'flow state', 'habit loop', 'streak', 'burnout'] },
  { id: 'edu_12', domain: 'education', canonical: 'notetaking', terms: ['zettelkasten', 'wikilink', 'backlink', 'second brain', 'progressive summarization', 'evergreen note'] },
  { id: 'econ_11', domain: 'economics', canonical: 'corporate_fin', terms: ['ebitda', 'dcf', 'cash flow', 'balance sheet', 'income statement', 'leverage', 'valuation'] },

  // Expanded Humanities, Law & Engineering Clusters (12)
  { id: 'eng_11', domain: 'engineering', canonical: 'control', terms: ['pid', 'bode plot', 'nyquist', 'laplace', 'transfer function', 'feedback loop', 'overshoot'] },
  { id: 'eng_12', domain: 'engineering', canonical: 'circuits', terms: ['kirchhoff', 'thevenin', 'mosfet', 'op-amp', 'capacitor', 'inductor', 'impedance', 'pwm'] },
  { id: 'eng_13', domain: 'engineering', canonical: 'materials', terms: ['stress', 'strain', 'young modulus', 'fatigue', 'yield strength', 'creep', 'composite'] },
  { id: 'lit_11', domain: 'literature', canonical: 'rhetoric', terms: ['ethos', 'pathos', 'logos', 'anaphora', 'juxtaposition', 'allegory', 'motif', 'subtext'] },
  { id: 'lit_12', domain: 'literature', canonical: 'narratology', terms: ['unreliable narrator', 'foreshadowing', 'hubris', 'catharsis', 'foil', 'bildungsroman', 'epilogue'] },
  { id: 'hist_11', domain: 'history', canonical: 'historiography', terms: ['primary source', 'secondary source', 'historiography', 'revisionism', 'archival', 'chronology'] },
  { id: 'hist_12', domain: 'history', canonical: 'geopolitics', terms: ['treaty', 'diplomacy', 'cold war', 'decolonization', 'hegemony', 'alliance', 'sanctions'] },
  { id: 'law_11', domain: 'law', canonical: 'privacy_law', terms: ['gdpr', 'ccpa', 'data protection', 'pii', 'compliance', 'breach notice', 'dpia', 'terms of service'] },
  { id: 'law_12', domain: 'law', canonical: 'ip_law', terms: ['fair use', 'trademark', 'trade secret', 'licensing', 'open source', 'mit license', 'infringement'] },
  { id: 'edu_13', domain: 'education', canonical: 'classroom_lms', terms: ['google classroom', 'canvas lms', 'schoology', 'assignment', 'rubric', 'pptx', 'slide deck'] },
  { id: 'edu_14', domain: 'education', canonical: 'audio_video', terms: ['podcast', 'debate', 'critique', 'briefing', 'storyboard', 'narration', 'transcript', 'timestamp'] },
  { id: 'econ_12', domain: 'economics', canonical: 'startup', terms: ['saas', 'arr', 'mrr', 'churn', 'cac', 'ltv', 'unit economics', 'pricing tier', 'freemium'] },
];

export function stemTokenV2(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('ational')) return w.slice(0, -5) + 'e';
  if (w.endsWith('ization')) return w.slice(0, -5) + 'ize';
  if (w.endsWith('iveness') || w.endsWith('fulness')) return w.slice(0, -4);
  if (w.endsWith('ment') && w.length > 6) return w.slice(0, -4);
  if (w.endsWith('tion') && w.length > 6) return w.slice(0, -3) + 't';
  if (w.endsWith('ing') && w.length > 5) {
    const base = w.slice(0, -3);
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) return base.slice(0, -1);
    return base;
  }
  if (w.endsWith('ed') && w.length > 4) {
    const base = w.slice(0, -2);
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) return base.slice(0, -1);
    return base;
  }
  if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  if (w.endsWith('ly') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('er') && w.length > 4) return w.slice(0, -2);
  return w;
}

export function normalizeText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeV2(text: string, keepStopwords = false): string[] {
  const norm = normalizeText(text);
  const raw = norm.match(/[a-z0-9]+(?:[-'][a-z0-9]+)*/g) || [];
  const out: string[] = [];
  for (const tok of raw) {
    if (!keepStopwords && STOPWORDS.has(tok)) continue;
    if (tok.length === 1 && !/\d/.test(tok)) continue;
    out.push(tok);
  }
  return out;
}

export function extractFeatures(text: string): string[] {
  const tokens = tokenizeV2(text, false);
  const stems = tokens.map(stemTokenV2);
  const feats: string[] = [];
  for (let i = 0; i < stems.length; i++) {
    feats.push(stems[i]);
    if (i < stems.length - 1) {
      feats.push(`${stems[i]}_${stems[i + 1]}`);
    }
  }
  // Symbolic cue features (boosts math / question / comparison classification)
  const raw = String(text || '');
  if (/[=+\-*/^∫∑√Δ∂]|sin\(|cos\(|log\(|\d+\s*%\s*of/i.test(raw)) feats.push('__sym_math__');
  if (/\?/.test(raw)) feats.push('__sym_question__');
  if (/\bvs\.?\b|\bversus\b|\bcompare\b|\bdifference between\b/i.test(raw)) feats.push('__sym_compare__');
  if (/\[\d+\]|\bcite\b|\bsource\b|\bpage \d+\b|\breference\b/i.test(raw)) feats.push('__sym_cite__');
  if (/\b202[4-9]\b|\blatest\b|\btoday\b|\bcurrent\b|\bnews\b|\bweb\b/i.test(raw)) feats.push('__sym_web__');
  return feats;
}

export function stripMarkdownForProse(text: string): string {
  const lines = String(text || '')
    .replace(/\r/g, '\n')
    .replace(/\[FORMAT:[^\]]*\]/gi, '')
    .replace(/```[\s\S]*?```/g, '\n')
    .split('\n');

  const kept: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      kept.push('');
      continue;
    }
    // Skip markdown horizontal rules & table separator/data rows (awful in TTS and prose summaries)
    if (/^[-*_]{3,}$/.test(line)) continue;
    if (/^\|[\s:|\-]+\|?$/.test(line)) continue;
    if (line.startsWith('|') && (line.match(/\|/g) || []).length >= 2) continue;
    // Strip callout/blockquote/heading/list prefixes and inline markdown styling
    const cleaned = line
      .replace(/^>+\s*/, '')
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+\.\s+/, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a, b) => b || a)
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/==([^=]+)==/g, '$1')
      .replace(/\[(\d+)\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 2) kept.push(cleaned);
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function splitSentences(text: string): string[] {
  const cleaned = stripMarkdownForProse(text);
  if (!cleaned) return [];
  const rawParts = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[•\-*]\s*/, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 22 && !/^\|/.test(s) && !/^\[FORMAT:/i.test(s));
  return rawParts.length > 0 ? rawParts : cleaned.length >= 12 ? [cleaned] : [];
}

export class ConceptOntology {
  private clusters: SynonymCluster[];
  private termToClusters = new Map<string, SynonymCluster[]>();

  constructor(initialClusters: SynonymCluster[] = DEFAULT_ONTOLOGY_CLUSTERS) {
    this.clusters = initialClusters.map((c) => ({ ...c, terms: [...c.terms] }));
    this.rebuildIndex();
  }

  private rebuildIndex() {
    this.termToClusters.clear();
    for (const c of this.clusters) {
      for (const term of [c.canonical, ...c.terms]) {
        const key = stemTokenV2(term);
        if (!key) continue;
        const arr = this.termToClusters.get(key) || [];
        if (!arr.includes(c)) arr.push(c);
        this.termToClusters.set(key, arr);
        // Also index full normalized phrase
        const pKey = normalizeText(term);
        const pArr = this.termToClusters.get(pKey) || [];
        if (!pArr.includes(c)) pArr.push(c);
        this.termToClusters.set(pKey, pArr);
      }
    }
  }

  getClusters(): SynonymCluster[] {
    return this.clusters;
  }

  upsertCluster(cluster: SynonymCluster) {
    const cleanTerms = Array.from(new Set(cluster.terms.map((t) => t.trim().toLowerCase()).filter(Boolean)));
    const next: SynonymCluster = {
      id: cluster.id || `ont_${Date.now()}`,
      domain: cluster.domain.trim().toLowerCase() || 'general',
      canonical: cluster.canonical.trim().toLowerCase() || cleanTerms[0] || 'concept',
      terms: cleanTerms,
    };
    const idx = this.clusters.findIndex((c) => c.id === next.id);
    if (idx >= 0) this.clusters[idx] = next;
    else this.clusters.push(next);
    this.rebuildIndex();
  }

  removeCluster(id: string) {
    this.clusters = this.clusters.filter((c) => c.id !== id);
    this.rebuildIndex();
  }

  expandQuery(query: string): { baseTokens: string[]; expandedTerms: string[]; matchedDomains: string[] } {
    const baseTokens = tokenizeV2(query, false);
    const normQ = normalizeText(query);
    const expanded = new Set<string>();
    const domains = new Set<string>();

    for (const tok of baseTokens) {
      const stem = stemTokenV2(tok);
      const hits = this.termToClusters.get(stem) || this.termToClusters.get(tok);
      if (hits) {
        for (const c of hits) {
          domains.add(c.domain);
          for (const t of c.terms.slice(0, 6)) {
            if (normalizeText(t) !== tok) expanded.add(t);
          }
        }
      }
    }

    // Check multi-word cluster phrases
    for (const c of this.clusters) {
      if (c.terms.some((t) => t.includes(' ') && normQ.includes(t.toLowerCase()))) {
        domains.add(c.domain);
        for (const t of c.terms.slice(0, 6)) expanded.add(t);
      }
    }

    return {
      baseTokens,
      expandedTerms: Array.from(expanded).slice(0, 14),
      matchedDomains: Array.from(domains),
    };
  }

  applyOcrCorrections(text: string, corrections: Array<{ recognizedText: string; correctedText: string }> = []): string {
    let out = text;
    for (const c of corrections) {
      if (!c.recognizedText || !c.correctedText) continue;
      out = out.split(c.recognizedText).join(c.correctedText);
    }
    return out;
  }
}

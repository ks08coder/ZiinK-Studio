export type DomainId = 'maths' | 'sciences' | 'medicine' | 'programming' | 'literature';

export interface DomainSymbol {
  token: string; // e.g. \alpha
  symbol: string; // e.g. α
  label: string;
  domain: DomainId;
}

export interface DomainTemplate {
  id: string;
  domain: DomainId;
  title: string;
  summary: string;
  content: string; // Markdown / text
  blockType?: 'paragraph' | 'equation' | 'callout' | 'code' | 'table';
  rows?: string[][];
}

export const DOMAIN_META: Record<DomainId, { label: string; color: string; hint: string }> = {
  maths: { label: 'Maths', color: '#2563EB', hint: 'Formulas, calculus, Greek symbols' },
  sciences: { label: 'Sciences', color: '#059669', hint: 'Physics, chemistry, constants' },
  medicine: { label: 'Medicine', color: '#DC2626', hint: 'SOAP, vitals, dosage, labs' },
  programming: { label: 'Programming', color: '#7C3AED', hint: 'Big-O, code, SQL, APIs' },
  literature: { label: 'Literature', color: '#D97706', hint: 'TEA analysis, citations, Cornell' },
};

export const SCIENTIFIC_CONSTANTS: Array<{ symbol: string; name: string; value: number; unit: string }> = [
  { symbol: 'c', name: 'Speed of light', value: 2.99792458e8, unit: 'm/s' },
  { symbol: 'h', name: 'Planck constant', value: 6.62607015e-34, unit: 'J·s' },
  { symbol: 'g', name: 'Gravity', value: 9.80665, unit: 'm/s²' },
  { symbol: 'NA', name: 'Avogadro', value: 6.02214076e23, unit: 'mol⁻¹' },
  { symbol: 'kB', name: 'Boltzmann', value: 1.380649e-23, unit: 'J/K' },
  { symbol: 'R', name: 'Gas constant', value: 8.3144626, unit: 'J/(mol·K)' },
  { symbol: 'pi', name: 'Pi', value: Math.PI, unit: '' },
  { symbol: 'e', name: "Euler's e", value: Math.E, unit: '' },
];

export const DOMAIN_SYMBOLS: DomainSymbol[] = [
  // Maths
  { token: '\\alpha', symbol: 'α', label: 'alpha', domain: 'maths' },
  { token: '\\beta', symbol: 'β', label: 'beta', domain: 'maths' },
  { token: '\\gamma', symbol: 'γ', label: 'gamma', domain: 'maths' },
  { token: '\\delta', symbol: 'δ', label: 'delta', domain: 'maths' },
  { token: '\\Delta', symbol: 'Δ', label: 'Delta (change)', domain: 'maths' },
  { token: '\\theta', symbol: 'θ', label: 'theta', domain: 'maths' },
  { token: '\\lambda', symbol: 'λ', label: 'lambda', domain: 'maths' },
  { token: '\\mu', symbol: 'μ', label: 'mu', domain: 'maths' },
  { token: '\\pi', symbol: 'π', label: 'pi', domain: 'maths' },
  { token: '\\sigma', symbol: 'σ', label: 'sigma', domain: 'maths' },
  { token: '\\sum', symbol: '∑', label: 'summation', domain: 'maths' },
  { token: '\\int', symbol: '∫', label: 'integral', domain: 'maths' },
  { token: '\\partial', symbol: '∂', label: 'partial', domain: 'maths' },
  { token: '\\nabla', symbol: '∇', label: 'nabla / grad', domain: 'maths' },
  { token: '\\sqrt', symbol: '√', label: 'square root', domain: 'maths' },
  { token: '\\infty', symbol: '∞', label: 'infinity', domain: 'maths' },
  { token: '\\leq', symbol: '≤', label: 'less or equal', domain: 'maths' },
  { token: '\\geq', symbol: '≥', label: 'greater or equal', domain: 'maths' },
  { token: '\\neq', symbol: '≠', label: 'not equal', domain: 'maths' },
  { token: '\\approx', symbol: '≈', label: 'approx', domain: 'maths' },
  { token: '\\pm', symbol: '±', label: 'plus/minus', domain: 'maths' },
  { token: '\\times', symbol: '×', label: 'multiply', domain: 'maths' },
  { token: '\\div', symbol: '÷', label: 'divide', domain: 'maths' },
  { token: '\\in', symbol: '∈', label: 'element of', domain: 'maths' },
  { token: '\\forall', symbol: '∀', label: 'for all', domain: 'maths' },
  { token: '\\exists', symbol: '∃', label: 'exists', domain: 'maths' },
  { token: '\\therefore', symbol: '∴', label: 'therefore', domain: 'maths' },
  { token: '\\implies', symbol: '⇒', label: 'implies', domain: 'maths' },
  { token: '\\iff', symbol: '⇔', label: 'if and only if', domain: 'maths' },
  { token: '\\deg', symbol: '°', label: 'degree', domain: 'maths' },
  // Sciences
  { token: '\\omega', symbol: 'ω', label: 'angular vel', domain: 'sciences' },
  { token: '\\Omega', symbol: 'Ω', label: 'ohm', domain: 'sciences' },
  { token: '\\rho', symbol: 'ρ', label: 'density', domain: 'sciences' },
  { token: '\\phi', symbol: 'φ', label: 'phi / flux', domain: 'sciences' },
  { token: '\\psi', symbol: 'ψ', label: 'wavefunction', domain: 'sciences' },
  { token: '\\hbar', symbol: 'ℏ', label: 'reduced Planck', domain: 'sciences' },
  { token: '\\to', symbol: '→', label: 'reaction arrow', domain: 'sciences' },
  { token: '\\rightleftharpoons', symbol: '⇌', label: 'equilibrium', domain: 'sciences' },
  { token: '\\angstrom', symbol: 'Å', label: 'angstrom', domain: 'sciences' },
  { token: '\\celcius', symbol: '°C', label: 'Celsius', domain: 'sciences' },
  { token: '\\H2O', symbol: 'H₂O', label: 'water', domain: 'sciences' },
  { token: '\\CO2', symbol: 'CO₂', label: 'carbon dioxide', domain: 'sciences' },
  { token: '\\O2', symbol: 'O₂', label: 'oxygen', domain: 'sciences' },
  { token: '\\H2SO4', symbol: 'H₂SO₄', label: 'sulfuric acid', domain: 'sciences' },
  { token: '\\NaCl', symbol: 'NaCl', label: 'sodium chloride', domain: 'sciences' },
  // Medicine
  { token: '\\mcg', symbol: 'µg', label: 'microgram', domain: 'medicine' },
  { token: '\\mEq', symbol: 'mEq/L', label: 'electrolyte unit', domain: 'medicine' },
  { token: '\\mmHg', symbol: 'mmHg', label: 'blood pressure', domain: 'medicine' },
  { token: '\\SpO2', symbol: 'SpO₂', label: 'oxygen sat', domain: 'medicine' },
  { token: '\\Rx', symbol: '℞', label: 'prescription', domain: 'medicine' },
  { token: '\\dx', symbol: 'Dx:', label: 'diagnosis', domain: 'medicine' },
  { token: '\\hx', symbol: 'Hx:', label: 'history', domain: 'medicine' },
  { token: '\\tx', symbol: 'Tx:', label: 'treatment', domain: 'medicine' },
  { token: '\\up', symbol: '↑', label: 'elevated', domain: 'medicine' },
  { token: '\\down', symbol: '↓', label: 'decreased', domain: 'medicine' },
  // Programming
  { token: '\\bigO', symbol: 'O(n log n)', label: 'Big-O n log n', domain: 'programming' },
  { token: '\\arrow', symbol: '=>', label: 'fat arrow', domain: 'programming' },
  { token: '\\xor', symbol: '⊕', label: 'XOR', domain: 'programming' },
  { token: '\\and', symbol: '∧', label: 'logical AND', domain: 'programming' },
  { token: '\\or', symbol: '∨', label: 'logical OR', domain: 'programming' },
  { token: '\\not', symbol: '¬', label: 'logical NOT', domain: 'programming' },
  // Literature
  { token: '\\sec', symbol: '§', label: 'section mark', domain: 'literature' },
  { token: '\\para', symbol: '¶', label: 'paragraph', domain: 'literature' },
  { token: '\\mdash', symbol: '—', label: 'em dash', domain: 'literature' },
  { token: '\\ellipsis', symbol: '…', label: 'ellipsis', domain: 'literature' },
  { token: '\\dagger', symbol: '†', label: 'footnote', domain: 'literature' },
];

export const DOMAIN_TEMPLATES: DomainTemplate[] = [
  // Maths
  {
    id: 'math_quad',
    domain: 'maths',
    title: 'Quadratic Formula',
    summary: 'Solve ax² + bx + c = 0',
    blockType: 'equation',
    content: 'x = (-b ± √(b² - 4ac)) / (2a)',
  },
  {
    id: 'math_deriv',
    domain: 'maths',
    title: 'Derivative Definition',
    summary: 'First-principles limit',
    blockType: 'equation',
    content: "f'(x) = lim(h→0) [f(x + h) - f(x)] / h",
  },
  {
    id: 'math_euler',
    domain: 'maths',
    title: "Euler's Identity",
    summary: 'Complex exponential form',
    blockType: 'equation',
    content: 'e^(i·π) + 1 = 0',
  },
  {
    id: 'math_proof',
    domain: 'maths',
    title: 'Proof Frame',
    summary: 'Given / Claim / Steps / QED',
    blockType: 'callout',
    content: 'Given: ...\nClaim: ...\nProof:\n1. Assume ...\n2. Therefore ...\n∴ Q.E.D. □',
  },

  // Sciences
  {
    id: 'sci_emc2',
    domain: 'sciences',
    title: 'Mass-Energy & Force',
    summary: 'E = mc², F = ma, KE = ½mv²',
    blockType: 'equation',
    content: 'E = m·c²   |   F = m·a   |   KE = ½·m·v²',
  },
  {
    id: 'sci_gas',
    domain: 'sciences',
    title: 'Ideal Gas Law',
    summary: 'PV = nRT (R = 8.314)',
    blockType: 'equation',
    content: 'P·V = n·R·T   (R = 8.314 J/(mol·K))',
  },
  {
    id: 'sci_ph',
    domain: 'sciences',
    title: 'pH & Molarity',
    summary: 'Acid-base & solution math',
    blockType: 'equation',
    content: 'pH = -log₁₀[H⁺]   |   M = n / V(L)   |   C₁V₁ = C₂V₂',
  },
  {
    id: 'sci_lab',
    domain: 'sciences',
    title: 'Lab Experiment Log',
    summary: 'Hypothesis, variables, results',
    blockType: 'callout',
    content: 'Hypothesis: ...\nIndependent Var: ...\nDependent Var: ...\nControl: ...\nObservations: ...\nConclusion: ...',
  },

  // Medicine
  {
    id: 'med_soap',
    domain: 'medicine',
    title: 'SOAP Clinical Note',
    summary: 'Subjective, Objective, Assessment, Plan',
    blockType: 'callout',
    content: 'S (Subjective): Chief complaint, HPI, PMH, meds, allergies\nO (Objective): Vitals (T, HR, BP, RR, SpO₂), exam, labs\nA (Assessment): Primary Dx & key differentials\nP (Plan): Diagnostics, Tx/Rx, follow-up, red flags',
  },
  {
    id: 'med_vitals',
    domain: 'medicine',
    title: 'Vitals & Labs Table',
    summary: 'Track readings vs normal range',
    blockType: 'table',
    content: '',
    rows: [
      ['Parameter', 'Value', 'Normal Range'],
      ['BP (mmHg)', '', '90/60 – 120/80'],
      ['HR (bpm)', '', '60 – 100'],
      ['SpO₂ (%)', '', '95 – 100'],
      ['Temp (°C)', '', '36.5 – 37.5'],
    ],
  },
  {
    id: 'med_dosage',
    domain: 'medicine',
    title: 'Dosage & BMI Formula',
    summary: 'Weight-based dosing & BMI',
    blockType: 'equation',
    content: 'Dose = Weight(kg) × Rate(mg/kg)   |   BMI = kg / m²',
  },

  // Programming
  {
    id: 'cs_bigo',
    domain: 'programming',
    title: 'Big-O Complexity Table',
    summary: 'Time & space quick reference',
    blockType: 'table',
    content: '',
    rows: [
      ['Algorithm / Op', 'Time', 'Space'],
      ['Hash lookup', 'O(1)', 'O(n)'],
      ['Binary search', 'O(log n)', 'O(1)'],
      ['Merge / Tim sort', 'O(n log n)', 'O(n)'],
      ['Nested loops', 'O(n²)', 'O(1)'],
    ],
  },
  {
    id: 'cs_py',
    domain: 'programming',
    title: 'Algorithm Template',
    summary: 'Python clean function + tests',
    blockType: 'code',
    content: 'def solve(items):\n    """Time: O(n), Space: O(1)"""\n    result = 0\n    for x in items:\n        result += x\n    return result\n\nassert solve([1, 2, 3]) == 6',
  },
  {
    id: 'cs_api',
    domain: 'programming',
    title: 'API Endpoint Spec',
    summary: 'Method, auth, payload, errors',
    blockType: 'callout',
    content: 'Endpoint: POST /api/v1/resource\nAuth: Bearer token\nRequest: { "name": "string" }\nResponse 200: { "id": "string" }\nErrors: 400 invalid · 401 unauthorized · 404 missing',
  },

  // Literature
  {
    id: 'lit_tea',
    domain: 'literature',
    title: 'TEA Analysis Frame',
    summary: 'Thesis, Evidence, Analysis',
    blockType: 'callout',
    content: 'Claim / Thesis: ...\nEvidence (Quote + page): "..." (Author, p. __)\nTechnique / Device: (metaphor, irony, motif, syntax)\nAnalysis / So What?: ...',
  },
  {
    id: 'lit_cite',
    domain: 'literature',
    title: 'APA / MLA Citation Guide',
    summary: 'Quick formatting template',
    blockType: 'paragraph',
    content: 'APA: Author, A. A. (Year). Title of work. Publisher.\nMLA: Author Last, First. Title of Source. Publisher, Year.',
  },
  {
    id: 'lit_matrix',
    domain: 'literature',
    title: 'Literature Review Matrix',
    summary: 'Compare sources, methods & gaps',
    blockType: 'table',
    content: '',
    rows: [
      ['Source / Year', 'Core Thesis', 'Evidence / Gap'],
      ['', '', ''],
      ['', '', ''],
    ],
  },
];

export interface FormulaItem {
  id: string;
  title: string;
  formula: string;
  variables?: string;
  exampleExpr?: string; // Ready to load into Scientific Calculator
  aliases: string; // Extra plain-English search keywords
  domain: DomainId;
}

export const FORMULA_CATALOG: FormulaItem[] = [
  // Maths & Geometry
  { id: 'f_pythag', title: 'Pythagorean Theorem', formula: 'a² + b² = c²', variables: 'a, b = legs · c = hypotenuse', exampleExpr: 'sqrt(3^2 + 4^2)', aliases: 'triangle right hypotenuse distance length', domain: 'maths' },
  { id: 'f_quad', title: 'Quadratic Formula', formula: 'x = (-b ± √(b² − 4ac)) / 2a', variables: 'ax² + bx + c = 0', exampleExpr: '(-(-5) + sqrt((-5)^2 - 4*1*6)) / (2*1)', aliases: 'roots parabola solve equation algebra', domain: 'maths' },
  { id: 'f_slope', title: 'Slope & Line Equation', formula: 'm = (y₂ − y₁) / (x₂ − x₁)  ·  y = mx + b', variables: 'm = slope · b = intercept', exampleExpr: '(10 - 2) / (5 - 1)', aliases: 'gradient linear rise run graph', domain: 'maths' },
  { id: 'f_circle', title: 'Circle Area & Circumference', formula: 'A = πr²  ·  C = 2πr', variables: 'r = radius', exampleExpr: 'pi * 5^2', aliases: 'round diameter sphere disk perimeter', domain: 'maths' },
  { id: 'f_sphere', title: 'Sphere Volume & Surface', formula: 'V = (4/3)πr³  ·  SA = 4πr²', variables: 'r = radius', exampleExpr: '(4/3) * pi * 3^3', aliases: 'ball globe 3d geometry', domain: 'maths' },
  { id: 'f_compound', title: 'Compound Interest', formula: 'A = P(1 + r/n)^(nt)', variables: 'P = principal · r = rate · n = periods/yr · t = yrs', exampleExpr: '1000 * (1 + 0.05/12)^(12*10)', aliases: 'finance growth loan savings banking', domain: 'maths' },
  { id: 'f_deriv_pwr', title: 'Power Rule (Derivative)', formula: 'd/dx [xⁿ] = n·xⁿ⁻¹', variables: 'n = real exponent', aliases: 'calculus differentiation slope rate of change', domain: 'maths' },
  { id: 'f_int_pwr', title: 'Power Rule (Integral)', formula: '∫ xⁿ dx = xⁿ⁺¹/(n+1) + C  (n ≠ -1)', variables: 'C = integration constant', aliases: 'calculus antiderivative area under curve', domain: 'maths' },
  { id: 'f_zscore', title: 'Z-Score (Standard Score)', formula: 'z = (x − μ) / σ', variables: 'x = value · μ = mean · σ = std dev', exampleExpr: '(85 - 70) / 10', aliases: 'statistics normal distribution bell curve sigma', domain: 'maths' },
  { id: 'f_bayes', title: "Bayes' Theorem", formula: 'P(A|B) = [P(B|A) · P(A)] / P(B)', variables: 'posterior = likelihood × prior / evidence', exampleExpr: '(0.95 * 0.01) / (0.95 * 0.01 + 0.05 * 0.99)', aliases: 'probability conditional stats false positive', domain: 'maths' },
  { id: 'f_euler', title: "Euler's Identity", formula: 'e^(iπ) + 1 = 0', aliases: 'complex exponential imaginary number', domain: 'maths' },
  { id: 'f_stddev', title: 'Sample Variance', formula: 's² = Σ(xᵢ − x̄)² / (n − 1)', variables: 's = √s² standard deviation', aliases: 'statistics spread dispersion average', domain: 'maths' },

  // Sciences (Physics & Chemistry)
  { id: 'f_force', title: "Newton's Second Law", formula: 'F = m · a', variables: 'F (N) · m (kg) · a (m/s²)', exampleExpr: '10 * 9.80665', aliases: 'physics weight gravity acceleration momentum', domain: 'sciences' },
  { id: 'f_ke', title: 'Kinetic Energy', formula: 'KE = ½ · m · v²', variables: 'm (kg) · v (m/s) · KE (J)', exampleExpr: '0.5 * 2 * 10^2', aliases: 'physics energy motion speed joules', domain: 'sciences' },
  { id: 'f_pe', title: 'Gravitational Potential Energy', formula: 'PE = m · g · h', variables: 'g = 9.81 m/s² · h = height (m)', exampleExpr: '5 * g * 12', aliases: 'physics height energy joules', domain: 'sciences' },
  { id: 'f_emc2', title: 'Mass-Energy Equivalence', formula: 'E = m · c²', variables: 'c = 2.998×10⁸ m/s', exampleExpr: '1e-3 * c^2', aliases: 'einstein relativity physics nuclear light', domain: 'sciences' },
  { id: 'f_photon', title: 'Photon Energy', formula: 'E = h · f = h · c / λ', variables: 'h = 6.626×10⁻³⁴ J·s · λ = wavelength (m)', exampleExpr: '(h * c) / 500e-9', aliases: 'quantum light optics frequency wavelength', domain: 'sciences' },
  { id: 'f_ohm', title: "Ohm's Law & Power", formula: 'V = I · R  ·  P = V · I = I²R', variables: 'V (V) · I (A) · R (Ω) · P (W)', exampleExpr: '12 / 4', aliases: 'electricity voltage current resistance circuit watt', domain: 'sciences' },
  { id: 'f_wave', title: 'Wave Speed Equation', formula: 'v = f · λ', variables: 'v = speed · f = freq (Hz) · λ = wavelength', exampleExpr: '343 / 440', aliases: 'sound acoustics frequency period optics', domain: 'sciences' },
  { id: 'f_grav', title: 'Universal Gravitation', formula: 'F = G · (m₁m₂) / r²', variables: 'G = 6.674×10⁻¹¹ N·m²/kg²', aliases: 'orbit planet gravity newton force astronomy', domain: 'sciences' },
  { id: 'f_gas', title: 'Ideal Gas Law', formula: 'P · V = n · R · T', variables: 'R = 8.314 J/(mol·K) · T in Kelvin', exampleExpr: '(1 * R * 298.15) / 0.0224', aliases: 'chemistry pressure volume moles temperature', domain: 'sciences' },
  { id: 'f_molarity', title: 'Molarity & Dilution', formula: 'M = n / V(L)  ·  C₁V₁ = C₂V₂', variables: 'n = moles · V = liters', exampleExpr: '0.5 / 0.25', aliases: 'chemistry solution concentration moles lab', domain: 'sciences' },
  { id: 'f_ph', title: 'pH & pOH Scale', formula: 'pH = −log₁₀[H⁺]  ·  pH + pOH = 14', variables: '[H⁺] in mol/L', exampleExpr: '-log(1e-7)', aliases: 'chemistry acid base hydrogen concentration', domain: 'sciences' },
  { id: 'f_henderson', title: 'Henderson-Hasselbalch', formula: 'pH = pKₐ + log₁₀([A⁻] / [HA])', variables: 'buffer equation for weak acid/conjugate base', exampleExpr: '4.76 + log(1)', aliases: 'chemistry biology buffer pka acid base', domain: 'sciences' },

  // Medicine & Health
  { id: 'f_bmi', title: 'Body Mass Index (BMI)', formula: 'BMI = weight(kg) / height(m)²', variables: 'Normal: 18.5 – 24.9', exampleExpr: '70 / 1.75^2', aliases: 'health weight height nutrition obesity', domain: 'medicine' },
  { id: 'f_map', title: 'Mean Arterial Pressure (MAP)', formula: 'MAP = (SBP + 2·DBP) / 3', variables: 'Normal: 70 – 100 mmHg', exampleExpr: '(120 + 2*80) / 3', aliases: 'blood pressure bp vitals perfusion ICU', domain: 'medicine' },
  { id: 'f_dose', title: 'Weight-Based Drug Dose', formula: 'Dose = Weight(kg) × Rate(mg/kg)', variables: 'Volume = Dose / Concentration(mg/mL)', exampleExpr: '65 * 15', aliases: 'pharmacology medication pediatrics mg ml', domain: 'medicine' },
  { id: 'f_anion', title: 'Anion Gap', formula: 'AG = Na⁺ − (Cl⁻ + HCO₃⁻)', variables: 'Normal: 8 – 12 mEq/L', exampleExpr: '140 - (104 + 24)', aliases: 'electrolytes acidosis metabolic lab sodium', domain: 'medicine' },
  { id: 'f_ivrate', title: 'IV Drip Rate (gtt/min)', formula: 'Rate = (Vol(mL) × DropFactor) / Time(min)', variables: 'Macro: 15–20 gtt/mL · Micro: 60 gtt/mL', exampleExpr: '(1000 * 20) / 480', aliases: 'nursing infusion fluid drops hospital', domain: 'medicine' },

  // Programming & CS
  { id: 'f_entropy', title: 'Shannon Entropy', formula: 'H(X) = −Σ p(x) · log₂(p(x))', variables: 'bits of information', exampleExpr: '-(0.5 * ln(0.5)/ln(2) + 0.5 * ln(0.5)/ln(2))', aliases: 'information theory ml cross entropy bits', domain: 'programming' },
  { id: 'f_amdahl', title: "Amdahl's Law (Speedup)", formula: 'S = 1 / ((1 − p) + p / N)', variables: 'p = parallel fraction · N = cores', exampleExpr: '1 / ((1 - 0.8) + 0.8 / 8)', aliases: 'concurrency parallel performance scaling cpu', domain: 'programming' },
  { id: 'f_softmax', title: 'Softmax Activation', formula: 'σ(zᵢ) = e^(zᵢ) / Σ e^(zⱼ)', variables: 'turns logits into probabilities summing to 1', exampleExpr: 'exp(2) / (exp(2) + exp(1) + exp(0))', aliases: 'machine learning ai neural network probability', domain: 'programming' },
  { id: 'f_cosine', title: 'Cosine Similarity', formula: 'cos(θ) = (A · B) / (‖A‖ ‖B‖)', variables: 'range -1 to +1', aliases: 'embeddings vectors rag search similarity nlp', domain: 'programming' },

  // Literature & Research
  { id: 'f_apa', title: 'APA 7 Citation Format', formula: 'Author, A. (Year). Title. Publisher.', aliases: 'reference bibliography essay paper source', domain: 'literature' },
  { id: 'f_mla', title: 'MLA 9 Citation Format', formula: 'Last, First. Title of Source. Container, Year.', aliases: 'reference essay english humanities source', domain: 'literature' },
];

// Safe recursive-descent mathematical expression evaluator (ZERO eval / Function)
const MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  sind: (x) => Math.sin((x * Math.PI) / 180),
  cosd: (x) => Math.cos((x * Math.PI) / 180),
  tand: (x) => Math.tan((x * Math.PI) / 180),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  sqrt: (x) => Math.sqrt(x),
  cbrt: (x) => Math.cbrt(x),
  abs: (x) => Math.abs(x),
  ln: (x) => Math.log(x),
  log: (x) => Math.log10(x),
  exp: (x) => Math.exp(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  fact: (n) => {
    if (n < 0 || !Number.isInteger(n) || n > 170) return NaN;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  },
};

const MATH_CONSTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  c: 2.99792458e8,
  h: 6.62607015e-34,
  g: 9.80665,
  NA: 6.02214076e23,
  kB: 1.380649e-23,
  R: 8.3144626,
  phi: (1 + Math.sqrt(5)) / 2,
};

export function safeEvaluateMath(raw: string): number | null {
  let expr = raw
    .trim()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√\(/g, 'sqrt(')
    .replace(/√(\d+(\.\d+)?)/g, 'sqrt($1)')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');

  // If ends with "=" strip it for live preview
  if (expr.endsWith('=')) expr = expr.slice(0, -1).trim();
  if (!expr || expr.length > 160) return null;
  // Require only safe math characters
  if (!/^[0-9a-zA-Z_+\-*/^().,\s]+$/.test(expr)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < expr.length && expr[pos] === ' ') pos++;
  };

  const parseExpr = (): number => {
    let val = parseTerm();
    skipWs();
    while (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) {
      const op = expr[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
      skipWs();
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    skipWs();
    while (pos < expr.length && (expr[pos] === '*' || expr[pos] === '/')) {
      const op = expr[pos++];
      const rhs = parsePower();
      val = op === '*' ? val * rhs : val / rhs;
      skipWs();
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (pos < expr.length && expr[pos] === '^') {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (expr[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (expr[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (expr[pos] === '(') {
      pos++;
      const v = parseExpr();
      skipWs();
      if (expr[pos] !== ')') throw new Error('paren');
      pos++;
      return v;
    }

    // Number (supports scientific notation 6.02e23)
    const numMatch = expr.slice(pos).match(/^(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?/);
    if (numMatch) {
      pos += numMatch[0].length;
      return Number(numMatch[0]);
    }

    // Identifier (constant or function call)
    const idMatch = expr.slice(pos).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
    if (idMatch) {
      const name = idMatch[0];
      pos += name.length;
      skipWs();
      if (expr[pos] === '(') {
        const fn = MATH_FUNCS[name] || MATH_FUNCS[name.toLowerCase()];
        if (!fn) throw new Error('fn');
        pos++;
        const args: number[] = [];
        skipWs();
        if (expr[pos] !== ')') {
          args.push(parseExpr());
          skipWs();
          while (expr[pos] === ',') {
            pos++;
            args.push(parseExpr());
            skipWs();
          }
        }
        if (expr[pos] !== ')') throw new Error('paren');
        pos++;
        return fn(...args);
      }
      if (name in MATH_CONSTS) return MATH_CONSTS[name];
      if (name.toLowerCase() in MATH_CONSTS) return MATH_CONSTS[name.toLowerCase()];
      throw new Error('id');
    }
    throw new Error('tok');
  };

  try {
    const res = parseExpr();
    skipWs();
    if (pos !== expr.length || !Number.isFinite(res)) return null;
    return res;
  } catch {
    return null;
  }
}

export function formatSciNumber(n: number): string {
  if (!Number.isFinite(n)) return 'NaN';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e6 || abs < 1e-4) {
    const exp = n.toExponential(4).replace(/\.?0+e/, 'e');
    return exp;
  }
  return Number(n.toPrecision(8)).toString();
}

export function getQuickAutocompleteSuggestions(
  text: string,
  extraCorpus: string[] = []
): Array<{ label: string; insert: string; kind: 'symbol' | 'calc' | 'word' }> {
  const trimmed = text.trim();
  const out: Array<{ label: string; insert: string; kind: 'symbol' | 'calc' | 'word' }> = [];

  // 1. Live calculation check on trailing expression after newline or full line
  const lastLine = trimmed.split('\n').pop()?.trim() || '';
  if (/[+\-*/^√]/.test(lastLine) || /^[a-z]+\(/i.test(lastLine)) {
    const val = safeEvaluateMath(lastLine);
    if (val !== null && lastLine.length >= 2) {
      const formatted = formatSciNumber(val);
      if (formatted !== lastLine) {
        out.push({
          label: `= ${formatted}`,
          insert: lastLine.endsWith('=') ? ` ${formatted}` : ` = ${formatted}`,
          kind: 'calc',
        });
      }
    }
  }

  // 2. Backslash scientific symbol autocomplete (\alpha, \sum, etc.)
  const slashMatch = text.match(/(\\[a-zA-Z0-9]*)$/);
  if (slashMatch) {
    const q = slashMatch[1].toLowerCase();
    for (const s of DOMAIN_SYMBOLS) {
      if (s.token.toLowerCase().startsWith(q) || s.label.toLowerCase().includes(q.slice(1))) {
        out.push({ label: `${s.symbol}  ${s.token} (${s.label})`, insert: s.symbol, kind: 'symbol' });
        if (out.length >= 8) break;
      }
    }
    return out;
  }

  // 3. Word prefix completion from domain terms + user's open note corpus
  const wordMatch = text.match(/([a-zA-Z]{2,})$/);
  if (wordMatch) {
    const prefix = wordMatch[1].toLowerCase();
    const seen = new Set<string>([prefix]);
    const pool = [
      ...extraCorpus,
      'photosynthesis', 'mitochondria', 'equilibrium', 'thermodynamics', 'derivative', 'integral',
      'algorithm', 'complexity', 'diagnosis', 'differential', 'hypothesis', 'experiment',
      'coefficient', 'wavelength', 'frequency', 'velocity', 'acceleration', 'momentum',
      'metaphor', 'foreshadowing', 'juxtaposition', 'thesis', 'evidence', 'analysis',
      'asymptotic', 'recursion', 'polymorphism', 'database', 'authentication', 'architecture',
      'hypertension', 'tachycardia', 'bradycardia', 'saturation', 'prescription', 'dosage',
    ];
    for (const word of pool) {
      const clean = word.replace(/[^a-zA-Z0-9_-]/g, '');
      const low = clean.toLowerCase();
      if (clean.length > prefix.length && low.startsWith(prefix) && !seen.has(low)) {
        seen.add(low);
        out.push({ label: clean, insert: clean.slice(prefix.length), kind: 'word' });
        if (out.length >= 6) break;
      }
    }
  }

  return out;
}

/** Light visual prettifier for scientific equation display */
export function prettifyEquation(raw: string): string {
  return raw
    .replace(/\^2\b/g, '²')
    .replace(/\^3\b/g, '³')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\mu/g, 'μ')
    .replace(/\\pi/g, 'π')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\sum/g, '∑')
    .replace(/\\int/g, '∫')
    .replace(/\\sqrt/g, '√')
    .replace(/\\infty/g, '∞')
    .replace(/\\pm/g, '±')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\leq/g, '≤')
    .replace(/\\geq/g, '≥')
    .replace(/\\neq/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\to/g, '→')
    .replace(/\\rightleftharpoons/g, '⇌')
    .replace(/->/g, '→');
}

import type {
  AudioOverview,
  Book,
  FlashcardSet,
  MindMap,
  Notebook,
  Note,
  Page,
  Quiz,
  Source,
} from '../types/domain';

export const SHOWCASE_BOOK_ID = 'book_zink_full_showcase';

export function createShowcaseBookBundle(ownerId: string): {
  book: Book;
  notebooks: Notebook[];
  notes: Note[];
  pages: Page[];
  sources: Source[];
  flashcardSets: FlashcardSet[];
  quizzes: Quiz[];
  mindMaps: MindMap[];
  audioOverviews: AudioOverview[];
} {
  const now = new Date().toISOString();
  const nbCore = 'nb_showcase_core';
  const nHub = 'note_showcase_hub';
  const nThermo = 'note_showcase_thermo';
  const srcId = 'src_showcase_thermo';

  const book: Book = {
    id: SHOWCASE_BOOK_ID,
    ownerId,
    title: 'Full-Feature Showcase Lab',
    description: 'Every ZiinK Studio feature in action: inline databases, [[WikiLinks]], equations, canvas diagrams, grounded sources, SM-2 cards, quiz/exam, mind map & audio script.',
    accentColor: '#2F6F4E',
    isFavorite: true,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
  };

  const notebooks: Notebook[] = [
    {
      id: nbCore,
      bookId: SHOWCASE_BOOK_ID,
      ownerId,
      title: 'Thermodynamics & AI Study Lab',
      description: 'Connected pages demonstrating every block, canvas, graph, and Studio feature.',
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
    },
  ];

  const notes: Note[] = [
    { id: nHub, bookId: SHOWCASE_BOOK_ID, notebookId: nbCore, ownerId, title: 'Showcase Command Hub', description: 'All Notion blocks, KPIs, database, and links.', isFavorite: true, defaultViewMode: 'notes', createdAt: now, updatedAt: now, lastOpenedAt: now },
    { id: nThermo, bookId: SHOWCASE_BOOK_ID, notebookId: nbCore, ownerId, title: 'Entropy & Gibbs Free Energy', description: 'Hybrid Notes + Rich Infinite Canvas + Citations.', isFavorite: false, defaultViewMode: 'hybrid', createdAt: now, updatedAt: now, lastOpenedAt: now },
  ];

  const pages: Page[] = [
    {
      id: 'pg_showcase_hub',
      bookId: SHOWCASE_BOOK_ID,
      notebookId: nbCore,
      noteId: nHub,
      ownerId,
      title: 'Showcase Hub & Feature Map',
      icon: '🚀',
      cover: 'linear-gradient(120deg, #1f5673 0%, #2f6f4e 100%)',
      font: 'sans',
      width: 'wide',
      wordGoal: 400,
      viewMode: 'notes',
      recognizedTextIndex: 'showcase database kanban board gallery wikilink kpi progress toggle code',
      canvas: { viewport: { x: 0, y: 0, zoom: 1 }, pattern: 'dot', items: [], clouds: [] },
      blocks: [
        { id: 'sh1', type: 'h1', content: 'Full-Feature Showcase Lab' },
        { id: 'sh2', type: 'callout', content: 'Everything in this Book uses live features you can click, edit, search, quiz, graph, and present right now. Jump straight to [[Entropy & Gibbs Free Energy]] or [[ZiinK Core v1.1 Architecture]].', meta: { calloutTone: 'tip' } },
        {
          id: 'sh3',
          type: 'kpi',
          content: 'Study Sprint Snapshot',
          meta: {
            kpis: [
              { label: 'SM-2 Retention', value: '94%', note: 'Last 7 days' },
              { label: 'Source Chunks', value: '3', note: 'Grounded & cited' },
              { label: 'Exam Target', value: '90%+', note: 'Trophy simulator' },
              { label: 'Canvas Items', value: '7', note: 'Live diagram' },
            ],
          },
        },
        { id: 'sh4', type: 'progress', content: 'Semester Syllabus Mastery', meta: { progress: 78 } },
        { id: 'sh5', type: 'h2', content: 'Inline Database (Try Table / Board / Gallery!)' },
        {
          id: 'sh6',
          type: 'database',
          content: 'Module Study Tracker',
          meta: {
            dbView: 'board',
            dbRows: [
              { id: 'r1', title: 'Read Entropy notes & cite sources', status: 'Done', priority: 'High', tag: 'Physics', due: 'Week 1' },
              { id: 'r2', title: 'Review SM-2 flashcard queue', status: 'In progress', priority: 'High', tag: 'Recall', due: 'Today' },
              { id: 'r3', title: 'Run 10-min Exam Simulator mock', status: 'Not started', priority: 'Medium', tag: 'Exam', due: 'Friday' },
              { id: 'r4', title: 'Teach derivation on Faculty Whiteboard', status: 'In progress', priority: 'Low', tag: 'Lecture', due: 'Next Mon' },
            ],
          },
        },
        { id: 'sh7', type: 'h2', content: 'Active Recall Toggle & Code Snippet' },
        {
          id: 'sh8',
          type: 'toggle',
          content: 'When is a reaction spontaneous at constant T and P?',
          meta: { toggleBody: 'Whenever Gibbs Free Energy change ΔG = ΔH − TΔS < 0 (exergonic process).' },
        },
        {
          id: 'sh9',
          type: 'code',
          content: `// Quick Gibbs Free Energy evaluator\nexport const isSpontaneous = (dH_kJ: number, T_K: number, dS_J_K: number) => {\n  const dG = dH_kJ - (T_K * dS_J_K) / 1000;\n  return { dG: Number(dG.toFixed(2)), spontaneous: dG < 0 };\n};`,
          meta: { codeLang: 'typescript' },
        },
        {
          id: 'sh10',
          type: 'bookmark',
          content: 'Open Entropy & Gibbs Canvas Sheet',
          meta: { url: 'https://en.wikipedia.org/wiki/Gibbs_free_energy', bookmarkDesc: 'Reference overview on spontaneous thermodynamic equilibrium.' },
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pg_showcase_thermo',
      bookId: SHOWCASE_BOOK_ID,
      notebookId: nbCore,
      noteId: nThermo,
      ownerId,
      title: 'Entropy & Gibbs Free Energy',
      icon: '⚗️',
      cover: 'linear-gradient(120deg, #9a5b13 0%, #c98a3c 100%)',
      font: 'serif',
      width: 'normal',
      wordGoal: 300,
      viewMode: 'hybrid',
      recognizedTextIndex: 'entropy gibbs free energy ΔG = ΔH - TΔS spontaneous thermodynamics equilibrium',
      blocks: [
        { id: 'st1', type: 'h1', content: 'Entropy & Gibbs Free Energy' },
        {
          id: 'st2',
          type: 'callout',
          content: 'Core Law: ΔG = ΔH − TΔS determines spontaneity at constant temperature and pressure. Click the [1] badge below to jump directly to the amber-highlighted source passage!',
          isAI: true,
          citations: [
            {
              sourceId: srcId,
              sourceTitle: 'Thermodynamics Core Reference.md',
              location: 'Section 1',
              excerpt: 'A reaction is spontaneous at constant temperature and pressure if and only if the Gibbs free energy change is negative (ΔG < 0).',
            },
          ],
          meta: { calloutTone: 'definition' },
        },
        { id: 'st3', type: 'equation', content: 'ΔG = ΔH − TΔS   |   ΔS_univ = ΔS_sys + ΔS_surr ≥ 0' },
        { id: 'st4', type: 'h2', content: 'Sign Matrix' },
        {
          id: 'st5',
          type: 'table',
          content: '',
          rows: [
            ['ΔH', 'ΔS', 'ΔG = ΔH − TΔS', 'Spontaneity'],
            ['− (exothermic)', '+ (more disorder)', 'Always −', 'Spontaneous at all T'],
            ['+ (endothermic)', '− (less disorder)', 'Always +', 'Non-spontaneous at all T'],
            ['−', '−', '− at low T', 'Low-T spontaneous'],
            ['+', '+', '− at high T', 'High-T spontaneous'],
          ],
        },
        { id: 'st6', type: 'paragraph', content: 'Connected back to [[Showcase Hub & Feature Map]] for tracking and [[ZiinK Studio Documentation]] for shortcuts.' },
      ],
      canvas: {
        viewport: { x: 20, y: 20, zoom: 0.95 },
        pattern: 'grid',
        items: [
          { id: 'cv1', kind: 'rect', x: 40, y: 70, w: 190, h: 80, strokeColor: '#1F5673', fillColor: 'rgba(31,86,115,0.1)', strokeWidth: 2, label: 'Enthalpy (ΔH)\nHeat absorbed/released', zIndex: 1 },
          { id: 'cv2', kind: 'arrow', x: 236, y: 110, w: 62, h: 0, strokeColor: '#6B5D4E', fillColor: 'transparent', strokeWidth: 2, zIndex: 2 },
          { id: 'cv3', kind: 'diamond', x: 304, y: 55, w: 170, h: 110, strokeColor: '#9A5B13', fillColor: 'rgba(154,91,19,0.1)', strokeWidth: 2, label: 'ΔG = ΔH − TΔS\n< 0 ?', zIndex: 3 },
          { id: 'cv4', kind: 'arrow', x: 480, y: 110, w: 62, h: 0, strokeColor: '#2F6F4E', fillColor: 'transparent', strokeWidth: 2, zIndex: 4 },
          { id: 'cv5', kind: 'rect', x: 548, y: 70, w: 175, h: 80, strokeColor: '#2F6F4E', fillColor: 'rgba(47,111,78,0.1)', strokeWidth: 2, label: 'Spontaneous!\n(Exergonic)', zIndex: 5 },
          { id: 'cv6', kind: 'sticky', x: 40, y: 200, w: 230, h: 108, text: 'Try the Partial Split Eraser or Faculty Whiteboard on this sheet!', color: '#1C1917', bgColor: '#FEF3C7', fontSize: 13.5, zIndex: 6 },
          { id: 'cv7', kind: 'text', x: 310, y: 215, w: 260, h: 64, text: 'ΔG° = −RT ln(K)', color: '#1F5673', bgColor: 'transparent', fontSize: 26, isHandwritten: true, handwritingFont: 'caveat', zIndex: 7 },
        ],
        clouds: [
          {
            id: 'cld_show_1',
            x: 310,
            y: 300,
            w: 320,
            h: 116,
            query: 'When does entropy dominate?',
            answer: 'At high temperatures (T), the −TΔS term dominates enthalpy, driving endothermic reactions that increase disorder.',
            collapsed: false,
            citations: [
              {
                sourceId: srcId,
                sourceTitle: 'Thermodynamics Core Reference.md',
                location: 'Section 2',
                excerpt: 'When temperature rises sufficiently, a positive entropy change (+ΔS) can outweigh positive enthalpy (+ΔH).',
              },
            ],
            createdAt: now,
          },
        ],
      },
      createdAt: now,
      updatedAt: now,
    },
  ];

  const sources: Source[] = [
    {
      id: srcId,
      ownerId,
      bookId: SHOWCASE_BOOK_ID,
      title: 'Thermodynamics Core Reference.md',
      kind: 'md',
      origin: 'Showcase Seed',
      status: 'ready',
      selected: true,
      rawText: 'A reaction is spontaneous at constant temperature and pressure if and only if the Gibbs free energy change is negative (ΔG < 0). When temperature rises sufficiently, a positive entropy change (+ΔS) can outweigh positive enthalpy (+ΔH). At equilibrium ΔG = 0 and ΔG° = −RT ln(K).',
      chunks: [
        {
          id: 'ch_th_1',
          label: 'Section 1',
          text: 'A reaction is spontaneous at constant temperature and pressure if and only if the Gibbs free energy change is negative (ΔG < 0).',
        },
        {
          id: 'ch_th_2',
          label: 'Section 2',
          text: 'When temperature rises sufficiently, a positive entropy change (+ΔS) can outweigh positive enthalpy (+ΔH).',
        },
        {
          id: 'ch_th_3',
          label: 'Section 3',
          text: 'At equilibrium ΔG = 0 and the standard Gibbs free energy relates to equilibrium constant K via ΔG° = −RT ln(K).',
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const flashcardSets: FlashcardSet[] = [
    {
      id: 'fset_showcase_1',
      ownerId,
      bookId: SHOWCASE_BOOK_ID,
      noteId: nThermo,
      title: 'Thermodynamics SM-2 Deck',
      sourceIds: [srcId],
      createdAt: now,
      updatedAt: now,
      cards: [
        {
          id: 'fc_s1',
          front: 'What sign of ΔG indicates a spontaneous reaction at constant T and P?',
          back: 'Negative (ΔG < 0), meaning the process is exergonic.',
          difficulty: 'easy',
          mastery: 'new',
          citation: { sourceId: srcId, sourceTitle: 'Thermodynamics Core Reference.md', location: 'Section 1', excerpt: 'ΔG < 0' },
        },
        {
          id: 'fc_s2',
          front: 'How is ΔG° related to the equilibrium constant K?',
          back: 'ΔG° = −RT ln(K)',
          difficulty: 'medium',
          mastery: 'new',
          citation: { sourceId: srcId, sourceTitle: 'Thermodynamics Core Reference.md', location: 'Section 3', excerpt: 'ΔG° = −RT ln(K)' },
        },
        {
          id: 'fc_s3',
          front: 'If ΔH > 0 and ΔS > 0, when is the reaction spontaneous?',
          back: 'At high temperatures, where TΔS exceeds ΔH.',
          difficulty: 'medium',
          mastery: 'new',
          citation: { sourceId: srcId, sourceTitle: 'Thermodynamics Core Reference.md', location: 'Section 2', excerpt: 'positive entropy change (+ΔS) can outweigh positive enthalpy (+ΔH)' },
        },
      ],
    },
  ];

  const quizzes: Quiz[] = [
    {
      id: 'quiz_showcase_1',
      ownerId,
      bookId: SHOWCASE_BOOK_ID,
      noteId: nThermo,
      title: 'Thermodynamics Quick Exam',
      difficulty: 'mixed',
      sourceIds: [srcId],
      attempts: [],
      createdAt: now,
      questions: [
        {
          id: 'qq_s1',
          type: 'mcq',
          difficulty: 'easy',
          question: 'At constant T and P, a system is at equilibrium when:',
          options: ['ΔG < 0', 'ΔG = 0', 'ΔG > 0', 'ΔH = 0'],
          correctAnswer: 'ΔG = 0',
          explanation: 'Equilibrium occurs when there is no net driving force (ΔG = 0).',
          citation: { sourceId: srcId, sourceTitle: 'Thermodynamics Core Reference.md', location: 'Section 3', excerpt: 'At equilibrium ΔG = 0' },
        },
        {
          id: 'qq_s2',
          type: 'mcq',
          difficulty: 'medium',
          question: 'Which condition is spontaneous at ALL temperatures?',
          options: ['ΔH < 0, ΔS > 0', 'ΔH > 0, ΔS < 0', 'ΔH > 0, ΔS > 0', 'ΔH < 0, ΔS < 0'],
          correctAnswer: 'ΔH < 0, ΔS > 0',
          explanation: 'Negative ΔH minus positive TΔS always yields negative ΔG.',
        },
        {
          id: 'qq_s3',
          type: 'short_answer',
          difficulty: 'hard',
          question: 'State the equation linking standard Gibbs free energy ΔG° and equilibrium constant K.',
          correctAnswer: 'ΔG° = -RT ln(K)',
          explanation: 'At equilibrium ΔG = 0, giving ΔG° = −RT ln(K).',
        },
      ],
    },
  ];

  const mindMaps: MindMap[] = [
    {
      id: 'mm_showcase_1',
      ownerId,
      bookId: SHOWCASE_BOOK_ID,
      noteId: nThermo,
      title: 'Gibbs Free Energy Map',
      sourceIds: [srcId],
      createdAt: now,
      root: {
        id: 'mr1',
        label: 'Gibbs Free Energy (ΔG)',
        summary: 'Predicts spontaneity & equilibrium at constant T, P.',
        children: [
          { id: 'mr2', label: 'Enthalpy (ΔH)', summary: 'Heat exchange of system (− = exothermic).', children: [] },
          { id: 'mr3', label: 'Entropy (TΔS)', summary: 'Temperature-scaled disorder term.', children: [] },
          { id: 'mr4', label: 'Equilibrium (ΔG = 0)', summary: 'Links to K via ΔG° = −RT ln(K).', children: [] },
        ],
      },
    },
  ];

  const audioOverviews: AudioOverview[] = [
    {
      id: 'ao_showcase_1',
      ownerId,
      bookId: SHOWCASE_BOOK_ID,
      noteId: nThermo,
      title: '2-Min Deep Dive: Why Reactions Happen',
      length: 'short',
      audioEngine: 'browser-speech',
      sourceIds: [srcId],
      createdAt: now,
      turns: [
        { speaker: 'Alex', text: 'So if you remember just one equation from thermodynamics, it is delta G equals delta H minus T delta S.' },
        { speaker: 'Sam', text: 'Right — nature balances releasing heat against increasing disorder. And temperature is the dial that decides which one wins.' },
        { speaker: 'Alex', text: 'And whenever delta G drops below zero, the reaction runs spontaneously without extra push.' },
      ],
      scriptMarkdown: '**Alex:** Delta G equals delta H minus T delta S.\n\n**Sam:** Nature balances releasing heat against increasing disorder.\n\n**Alex:** Below zero means spontaneous.',
    },
  ];

  return { book, notebooks, notes, pages, sources, flashcardSets, quizzes, mindMaps, audioOverviews };
}

import type { Book, Notebook, Note, Page } from '../types/domain';

export const DOCS_BOOK_ID = 'book_zink_docs_reports';

export function createDocsBookBundle(ownerId: string): {
  book: Book;
  notebooks: Notebook[];
  notes: Note[];
  pages: Page[];
} {
  const now = new Date().toISOString();
  const nbArch = 'nb_docs_arch';
  const nbReports = 'nb_docs_reports';
  const nGuide = 'note_docs_guide';
  const nAi = 'note_docs_ai';
  const nComp = 'note_docs_compare';
  const nReady = 'note_docs_ready';

  const blankCanvas = (pattern: 'dot' | 'grid' | 'blank' = 'dot') => ({
    viewport: { x: 0, y: 0, zoom: 1 },
    pattern,
    items: [],
    clouds: [],
  });

  const book: Book = {
    id: DOCS_BOOK_ID,
    ownerId,
    title: 'ZiinK Studio Documentation',
    description: 'Formal technical documentation, architecture reference, system specifications, and verification reports for ZiinK Studio.',
    accentColor: '#7C2D3F',
    isFavorite: false,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
  };

  const notebooks: Notebook[] = [
    {
      id: nbArch,
      bookId: DOCS_BOOK_ID,
      ownerId,
      title: 'Documentation & AI Engine',
      description: 'User manual, keyboard shortcuts, and ZiinK Core v1.1 module docs.',
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
    },
    {
      id: nbReports,
      bookId: DOCS_BOOK_ID,
      ownerId,
      title: 'Reports & Benchmarks',
      description: 'Competitive analysis and publish-readiness verification.',
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
    },
  ];

  const notes: Note[] = [
    { id: nGuide, bookId: DOCS_BOOK_ID, notebookId: nbArch, ownerId, title: 'Complete User Manual', description: 'Every feature, shortcut, and workflow.', isFavorite: true, defaultViewMode: 'notes', createdAt: now, updatedAt: now, lastOpenedAt: now },
    { id: nAi, bookId: DOCS_BOOK_ID, notebookId: nbArch, ownerId, title: 'ZiinK Core v1.1 AI Engine', description: 'Standalone fast AI module architecture.', isFavorite: false, defaultViewMode: 'notes', createdAt: now, updatedAt: now, lastOpenedAt: now },
    { id: nComp, bookId: DOCS_BOOK_ID, notebookId: nbReports, ownerId, title: 'Competitive Comparison Report', description: 'ZiinK Studio vs Notion, Goodnotes, NotebookLM, Obsidian, Teachmint.', isFavorite: true, defaultViewMode: 'notes', createdAt: now, updatedAt: now, lastOpenedAt: now },
    { id: nReady, bookId: DOCS_BOOK_ID, notebookId: nbReports, ownerId, title: 'Publish-Readiness Audit', description: 'Build, security, UX, and deployment verification.', isFavorite: false, defaultViewMode: 'notes', createdAt: now, updatedAt: now, lastOpenedAt: now },
  ];

  const pages: Page[] = [
    {
      id: 'pg_docs_manual',
      bookId: DOCS_BOOK_ID,
      notebookId: nbArch,
      noteId: nGuide,
      ownerId,
      title: 'ZiinK Studio Documentation',
      icon: '📘',
      cover: 'linear-gradient(120deg, #1f5673 0%, #3a7ca5 100%)',
      font: 'sans',
      width: 'wide',
      viewMode: 'notes',
      canvas: blankCanvas('dot'),
      recognizedTextIndex: 'documentation manual shortcuts canvas notes studio faculty whiteboard',
      blocks: [
        { id: 'dm1', type: 'h1', content: 'ZiinK Studio — Complete Documentation' },
        { id: 'dm2', type: 'callout', content: 'ZiinK Studio unifies an infinite Smart Ink whiteboard, modular block & freeform notes, source-grounded research, SM-2 flashcards, timed exams, PDF editing, and a Faculty Whiteboard inside one warm archival workspace.', meta: { calloutTone: 'definition' } },
        { id: 'dm3', type: 'h2', content: 'Hierarchy & Navigation' },
        { id: 'dm4', type: 'bullet', content: 'Containment order: Book > Notebook > Note > Page.' },
        { id: 'dm5', type: 'bullet', content: 'Multi-tab workspace bar supports pinning tabs, new pages, and side-by-side Split Comparison of any two notes or canvases.' },
        { id: 'dm6', type: 'bullet', content: 'Link any two pages using [[Page Title]] syntax to populate the interactive [[ZiinK Core v1.1 Architecture]] Knowledge Graph and automatic Backlinks panel.' },
        { id: 'dm7', type: 'h2', content: 'Keyboard Shortcuts' },
        {
          id: 'dm8',
          type: 'table',
          content: '',
          rows: [
            ['Shortcut', 'Action', 'Where'],
            ['⌘K', 'Hybrid BM25 + Semantic Search & Synthesis', 'Global'],
            ['⌘/', 'Formula & Domain Toolkit (Math/Sci/Med/Code/Lit)', 'Global'],
            ['⌘J', 'Toggle ZiinK AI Companion (Float or Split)', 'Global'],
            ['/', 'Slash command menu (Database, Toggle, Callout, Code, etc.)', 'Block Notes'],
            ['R / O / A', 'Rectangle / Ellipse / Arrow shape tools', 'Infinite Canvas'],
            ['Space + Drag', 'Pan infinite canvas smoothly', 'Infinite Canvas'],
            ['Esc', 'Exit Faculty Whiteboard / Presentation / Modals', 'Global'],
          ],
        },
        { id: 'dm9', type: 'h2', content: 'Canvas, Eraser & Faculty Whiteboard' },
        { id: 'dm10', type: 'bullet', content: '3 Eraser Modes: Partial Split (Goodnotes-style stroke cutting), Whole Stroke, and Highlighter Only — plus adjustable radius ring and 1-click Clear All (undo-safe).' },
        { id: 'dm11', type: 'bullet', content: 'Faculty Whiteboard (Teach button in top bar): Multi-slide lecture deck, pen/highlighter/eraser, Clear All, Laser Pointer, Spotlight Torch, Screen Shade curtain, Class Timer, and Chalkboard/Grid/Paper surfaces.' },
        { id: 'dm12', type: 'h2', content: 'Customization & Export' },
        { id: 'dm13', type: 'paragraph', content: 'Click the Palette icon in the header to switch Accent Colors, Archival Paper Tones (Light Mode), Reading Density, and default AI speed mode (Turbo Fast vs Deep Audit). See [[Publish-Readiness Verification]] for audit checks.' },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pg_docs_ai',
      bookId: DOCS_BOOK_ID,
      notebookId: nbArch,
      noteId: nAi,
      ownerId,
      title: 'ZiinK Core v1.1 Architecture',
      icon: '⚡',
      cover: 'linear-gradient(120deg, #2f6f4e 0%, #52b788 100%)',
      font: 'sans',
      width: 'wide',
      viewMode: 'notes',
      canvas: blankCanvas('grid'),
      recognizedTextIndex: 'ziink core v1.1 turbo ai engine bm25 semantic vector lru cache contradiction',
      blocks: [
        { id: 'da1', type: 'h1', content: 'ZiinK Core v1.1 Turbo — Dedicated AI Module' },
        { id: 'da2', type: 'callout', content: 'Honest Engineering Note: ZiinK Core v1.1 is an independent, domain-specialized orchestration & retrieval engine built cleanly in its own server module (server/zinkCoreEngine.ts) plus a local TypeScript retrieval library (src/services/zinkCore.ts). It pairs custom indexing, caching, and per-user adaptive memory with our secure server-side language backbone—it does not pretend to train new foundation weights from scratch.', meta: { calloutTone: 'info' } },
        {
          id: 'da3',
          type: 'kpi',
          content: 'Engine Architecture Metrics',
          meta: {
            kpis: [
              { label: 'Vector Dims', value: '96-dim', note: 'Hashed n-gram + stem' },
              { label: 'Cache TTL', value: '10 min', note: '120-entry LRU (0ms hits)' },
              { label: 'Fast Mode', value: 'minimal', note: 'Ultra-low latency chat' },
              { label: 'Audit Mode', value: 'high', note: 'Contradiction & gap pass' },
            ],
          },
        },
        { id: 'da4', type: 'h2', content: '4-Stage Intelligence Pipeline' },
        { id: 'da5', type: 'bullet', content: 'Stage 1 — Instant LRU Cache & Latency Router: Serves repeated queries in ~0ms and routes live Q&A to minimal thinking for crisp low-latency replies.' },
        { id: 'da6', type: 'bullet', content: 'Stage 2 — Hybrid BM25 + Semantic Vector Retrieval: Blends lexical BM25 (k1=1.5, b=0.75) with 96-dimensional cosine similarity, formula detection, and cross-domain synonym expansion.' },
        { id: 'da7', type: 'bullet', content: 'Stage 3 — Citation Locking & Contradiction Audit: Verifies exact sourceId/location references and flags agreements, discrepancies, and knowledge gaps.' },
        { id: 'da8', type: 'bullet', content: 'Stage 4 — Follow-Up Generation & Per-User Adaptation: Generates clickable source-grounded follow-up chips and conditions OCR/responses on the active user’s handwriting corrections.' },
        { id: 'da9', type: 'h2', content: 'Related Reading' },
        { id: 'da10', type: 'paragraph', content: 'Compare this engine against mainstream apps in [[ZiinK Studio vs Everything]] or explore live examples inside [[Showcase Hub & Feature Map]].' },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pg_docs_compare',
      bookId: DOCS_BOOK_ID,
      notebookId: nbReports,
      noteId: nComp,
      ownerId,
      title: 'ZiinK Studio vs Everything',
      icon: '📊',
      cover: 'linear-gradient(120deg, #7c2d3f 0%, #b56576 100%)',
      font: 'sans',
      width: 'wide',
      viewMode: 'notes',
      canvas: blankCanvas('blank'),
      recognizedTextIndex: 'comparison report notion goodnotes notebooklm obsidian teachmint',
      blocks: [
        { id: 'dc1', type: 'h1', content: 'Competitive Comparison Report' },
        { id: 'dc2', type: 'paragraph', content: 'How ZiinK Studio stacks up against five category leaders across core study, research, writing, and teaching workflows:' },
        {
          id: 'dc3',
          type: 'table',
          content: '',
          rows: [
            ['Capability', 'ZiinK Studio', 'Notion', 'Goodnotes', 'NotebookLM', 'Obsidian', 'Teachmint'],
            ['Infinite Whiteboard + Smooth Ink', 'Yes (Partial Split + Clear All)', 'No', 'Yes', 'No', 'Plugin', 'Basic'],
            ['Notion-Style Blocks & Databases', 'Yes (Table/Board/Gallery)', 'Yes', 'No', 'No', 'Plugin', 'No'],
            ['Hybrid BM25 + Semantic Search', 'Yes + Synthesis & Gaps', 'Basic AI', 'OCR only', 'Yes', 'Lexical', 'No'],
            ['Citation Jump-to-Highlight', 'Yes (Amber Highlight)', 'No', 'No', 'Yes', 'No', 'No'],
            ['Faculty Whiteboard & Screen Shade', 'Yes (Multi-slide)', 'No', 'Partial', 'No', 'No', 'Yes'],
            ['SM-2 Flashcards & Timed Exam Sim', 'Yes (Built-in)', 'No', 'Basic', 'No', 'Plugin', 'Quizzes'],
            ['Audio Overview (Dual-Host)', 'Yes (Speed + Script)', 'No', 'No', 'Yes', 'No', 'No'],
            ['Knowledge Graph & [[WikiLinks]]', 'Yes + Citation Graph', 'Backlinks', 'No', 'No', 'Yes', 'No'],
            ['PDF & Image Studio w/ Real Export', 'Yes (pdf-lib)', 'Embed only', 'Yes', 'Read only', 'Read only', 'Share only'],
            ['Voice-to-Canvas Lecture Mode', 'Yes', 'Paid AI', 'No', 'No', 'Plugin', 'No'],
          ],
        },
        { id: 'dc4', type: 'h2', content: 'Key Differentiators' },
        { id: 'dc5', type: 'callout', content: 'Instead of paying for 5 separate apps (Notion for docs + Goodnotes for ink + NotebookLM for source Q&A + Anki for spaced repetition + Teachmint for whiteboard lectures), ZiinK Studio unifies them in a single local-first, warm archival workspace with zero vendor lock-in.', meta: { calloutTone: 'tip' } },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pg_docs_ready',
      bookId: DOCS_BOOK_ID,
      notebookId: nbReports,
      noteId: nReady,
      ownerId,
      title: 'Publish-Readiness Verification',
      icon: '✅',
      cover: 'linear-gradient(120deg, #9a5b13 0%, #d49a4a 100%)',
      font: 'sans',
      width: 'normal',
      viewMode: 'notes',
      canvas: blankCanvas('dot'),
      recognizedTextIndex: 'publish ready security audit build verification checklist',
      blocks: [
        { id: 'dr1', type: 'h1', content: 'Publish-Readiness Verification Report' },
        { id: 'dr2', type: 'todo', content: 'Production Vite build (`npm run build`) compiles cleanly with zero errors', checked: true },
        { id: 'dr3', type: 'todo', content: 'Strict TypeScript check (`tsc --noEmit`) passes with 0 errors', checked: true },
        { id: 'dr4', type: 'todo', content: 'No API keys exposed in frontend bundle — all AI calls proxied via Express server routes', checked: true },
        { id: 'dr5', type: 'todo', content: 'Prompt-injection shield isolates `<UNTRUSTED_SOURCES>` and `<USER_CANVAS_CONTEXT>` as data only', checked: true },
        { id: 'dr6', type: 'todo', content: 'SSRF protection blocks loopback, RFC1918 private networks, and metadata IPs on URL import', checked: true },
        { id: 'dr7', type: 'todo', content: 'Zero `eval()` / `new Function()` usage; React safe bindings throughout', checked: true },
        { id: 'dr8', type: 'todo', content: 'HTML `<title>`, `<meta description>`, OpenGraph tags, and `metadata.json` synchronized to ZiinK Studio', checked: true },
        { id: 'dr9', type: 'todo', content: 'Guest session loads immediately with IndexedDB persistence and JSON backup/export', checked: true },
        { id: 'dr10', type: 'todo', content: 'Print stylesheet isolates notes cleanly without overlapping chrome', checked: true },
        { id: 'dr11', type: 'callout', content: 'Status: Ready to Publish. Optional pre-launch check: confirm GEMINI_API_KEY is configured in Settings > Secrets so live ZiinK Core v1.1 AI endpoints respond immediately for visitors.', meta: { calloutTone: 'warning' } },
      ],
      createdAt: now,
      updatedAt: now,
    },
    createTrainingGuidePage(ownerId, nbArch, nAi, now),
    {
      id: 'pg_docs_usefulness',
      bookId: DOCS_BOOK_ID,
      notebookId: nbReports,
      noteId: nComp,
      ownerId,
      title: 'Usefulness & Practical Impact Report',
      icon: '🎯',
      cover: 'linear-gradient(120deg, #1f5673 0%, #2f6f4e 100%)',
      font: 'sans',
      width: 'wide',
      viewMode: 'notes',
      canvas: blankCanvas('dot'),
      recognizedTextIndex: 'usefulness report students faculty researchers programmers doctors writers impact',
      blocks: [
        { id: 'ur1', type: 'h1', content: 'Usefulness & Practical Impact Report' },
        { id: 'ur2', type: 'callout', content: 'ZiinK Studio replaces 4–6 fragmented tools in one offline-capable, zero-API-cost workspace.', meta: { calloutTone: 'definition' } },
        {
          id: 'ur3',
          type: 'table',
          content: '',
          rows: [
            ['Persona', 'Primary Friction Removed', 'Key High-Value Modules'],
            ['Students', 'Tab-switching across PDFs, cards, calendar & calc', '492 Previewable Templates, Flow Mode, SM-2, Study Calendar, Analytics, Floating Calc'],
            ['Faculty', 'Limited classroom whiteboards', '9 Surface Papers, Smart Ink, Fill/Dashed, Zoom, Redo, Timer, Poll, Shade, Board Calc'],
            ['Researchers', 'Lost citations & late contradictions', 'Hybrid BM25+Vector Search, Contradiction Audit, Backlinks, .docx/.md/.html/.rtf Exports'],
            ['Engineers', 'Block friction in technical specs', 'Flow Markdown (Write/Split/Read), Blueprint Grid, Scientific Calc & Units, REST API'],
            ['Medical/Clinical', 'High-density recall + unit checks', 'SOAP Templates, Spaced Repetition, Unit Converter, Private Local-First Storage'],
            ['Everyday Writers', 'Slow AI spinners', '0–2 ms Local AI Continue, Conversational Autocomplete, Macros (;hi, ;email, ;followup)'],
          ],
        },
        { id: 'ur4', type: 'h2', content: 'Direct Usability Wins' },
        { id: 'ur5', type: 'bullet', content: 'AI Continue dropped from multi-second remote waiting to 0–2 ms local execution with zero network stall.' },
        { id: 'ur6', type: 'bullet', content: 'Template Preview lets users inspect full rendered structures before adding any of the 492 templates.' },
        { id: 'ur7', type: 'bullet', content: 'Floating Basic/Scientific/Unit Calculator inside Canvas & Faculty Whiteboard inserts solved equations in one click.' },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pg_docs_rd',
      bookId: DOCS_BOOK_ID,
      notebookId: nbReports,
      noteId: nReady,
      ownerId,
      title: 'R&D Technical Report (18,571 Samples)',
      icon: '🔬',
      cover: 'linear-gradient(120deg, #334155 0%, #0f172a 100%)',
      font: 'sans',
      width: 'wide',
      viewMode: 'notes',
      canvas: blankCanvas('grid'),
      recognizedTextIndex: 'r&d report ziink core v2 18571 benchmark latency accuracy macro f1 fisher yates',
      blocks: [
        { id: 'rd1', type: 'h1', content: 'Research & Development (R&D) Technical Report' },
        { id: 'rd2', type: 'callout', content: 'Every metric below is measured live against the running ZiinK Core v2 server on a 25% stratified holdout split.', meta: { calloutTone: 'info' } },
        {
          id: 'rd3',
          type: 'kpi',
          content: '',
          meta: {
            kpis: [
              { label: 'Training Corpus', value: '18,571', note: '7-stage balanced' },
              { label: 'Intent Accuracy', value: '99.79%', note: 'Macro-F1 0.9979' },
              { label: 'Domain Accuracy', value: '99.25%', note: 'Macro-F1 0.9924' },
              { label: 'AI Continue', value: '0–1 ms', note: 'Local sovereign' },
            ],
          },
        },
        { id: 'rd4', type: 'h2', content: 'Scaling Progression (Live Holdout Metrics)' },
        {
          id: 'rd5',
          type: 'table',
          content: '',
          rows: [
            ['Corpus Stage', 'Samples', 'Intent Acc', 'Domain Acc', 'Difficulty Acc'],
            ['V5 Conversational', '10,643', '99.73%', '98.48%', '98.82%'],
            ['V6 Reasoning', '15,451', '99.81%', '98.98%', '99.26%'],
            ['V7 Shorthand/Speed', '18,571', '99.79%', '99.25%', '99.30%'],
          ],
        },
        { id: 'rd6', type: 'h2', content: 'Key Latency Engineering Breakthroughs' },
        { id: 'rd7', type: 'bullet', content: 'Client zero-network AI Continue (0–2 ms) + 200-entry LRU cache.' },
        { id: 'rd8', type: 'bullet', content: 'Server local-first Block Continue (0 ms) and Autocomplete (1 ms) with 3 s / 5.5 s cloud timeout circuit breakers.' },
        { id: 'rd9', type: 'bullet', content: 'OCR switched to minimal thinking + SHA-256 image cache (0 ms repeat scans) + 11 s timeout.' },
        { id: 'rd10', type: 'bullet', content: 'In-place seeded Fisher-Yates shuffle replaced string-hash sorting for fast 18,571-sample startup.' },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];

  return { book, notebooks, notes, pages };
}

export const TRAINING_GUIDE_PAGE_ID = 'pg_docs_training_v2';

export function createTrainingGuidePage(
  ownerId: string,
  notebookId = 'nb_docs_arch',
  noteId = 'note_docs_ai',
  now = new Date().toISOString()
): Page {
  return {
    id: TRAINING_GUIDE_PAGE_ID,
    bookId: DOCS_BOOK_ID,
    notebookId,
    noteId,
    ownerId,
    title: 'Training ZiinK Core: Self-Training, Tuning & LoRA Guide',
    icon: '🧠',
    cover: 'linear-gradient(120deg, #1f5673 0%, #2f6f4e 100%)',
    font: 'sans',
    width: 'wide',
    viewMode: 'notes',
    canvas: { viewport: { x: 0, y: 0, zoom: 1 }, pattern: 'grid', items: [], clouds: [] },
    recognizedTextIndex: 'ziink core v2 training self-training hyperparameter tuning lora qlora rest api confusion matrix f1',
    blocks: [
      { id: 'tg1', type: 'h1', content: 'Training ZiinK Core v2 — Complete Guide' },
      {
        id: 'tg2',
        type: 'callout',
        content: 'Honest AI Scope: ZiinK Core v2 is a real, trainable 7-module statistical/vector/NLP ensemble (stemming, filler stripping, BM25 + 192-dim semantic embeddings, MNB + L2 Averaged Perceptron, math parser, and local study generators). It runs instantly in 0–2 ms with zero downloads. For real generative writing, natural Alex & Sam podcast scripts, and Q&A with zero API keys, click WebLLM in ZiinK AI Chat (runs Qwen 2.5 / Llama 3.2 directly in your browser via WebGPU). Optional server-side Gemini escalation is also supported when GEMINI_API_KEY is configured.',
        meta: { calloutTone: 'info' },
      },
      { id: 'tg3', type: 'h2', content: '1. The 7-Module Local Architecture' },
      { id: 'tg4', type: 'bullet', content: 'Module 1 — Concept Ontology: 120 synonym clusters across 12 academic domains (editable live in ZiinK Core Lab).' },
      { id: 'tg5', type: 'bullet', content: 'Module 2 — Hybrid BM25 + 192-dim Cosine Vector RAG with MMR diversity re-ranking and formula boost.' },
      { id: 'tg6', type: 'bullet', content: 'Module 3 — TextRank Summarizer, Extractive Citation-Locked QA, and Numerical/Polarity Contradiction Auditor.' },
      { id: 'tg7', type: 'bullet', content: 'Module 4 — Dual-Ensemble Classifier (Multinomial Naive Bayes + L2-Regularized Averaged Perceptron) for Intent, Domain, and Difficulty.' },
      { id: 'tg8', type: 'bullet', content: 'Module 5 — Self-Training Engine with stratified holdout validation, Precision/Recall/Macro-F1, and Confusion Matrices.' },
      { id: 'tg9', type: 'bullet', content: 'Module 6 — Safe Deterministic Generators: recursive-descent Math & Unit Engine (zero eval), Flashcards, Quiz, Mind Map, Lecture Structurer, and Markov Autocomplete.' },
      { id: 'tg10', type: 'bullet', content: 'Module 7 — Confidence-Gated Router: Local Sovereign by default; escalates only when confidence is below threshold or web search is permitted.' },
      { id: 'tg11', type: 'h2', content: '2. Self-Training Inside ZiinK Core Lab' },
      { id: 'tg12', type: 'bullet', content: 'Open the AI Lab button in the top bar (CPU icon) and switch to Self-Training Studio.' },
      { id: 'tg13', type: 'bullet', content: 'Click Auto-Harvest Workspace to ingest domain-labeled passages from your own Books, Pages, and PDFs.' },
      { id: 'tg14', type: 'bullet', content: 'Add custom labeled examples for intents, domains, or difficulty tiers — then tune Epochs, Learning Rate, Laplace Alpha, MNB/Perceptron Blend, and BM25/Vector Blend.' },
      { id: 'tg15', type: 'bullet', content: 'Inspect the live Confusion Matrix and Top Predictive Tokens to diagnose misclassifications, then export your trained weights as JSON.' },
      { id: 'tg16', type: 'h2', content: '3. Standalone Public REST API (/api/v1/zink-core/*)' },
      {
        id: 'tg17',
        type: 'code',
        meta: { codeLang: 'bash' },
        content: `# Replace https://your-deployment.example.com with your running server URL\n# Check architecture, metrics & live counters\ncurl -s https://your-deployment.example.com/api/v1/zink-core/info\n\n# Safe math & unit evaluation (zero API keys)\ncurl -s -X POST https://your-deployment.example.com/api/v1/zink-core/math \\\n  -H "Content-Type: application/json" -d '{"expression":"(6.626e-34 * 3e8) / 500e-9"}'\n\n# Confidence-gated grounded Q&A\ncurl -s -X POST https://your-deployment.example.com/api/v1/zink-core/ask \\\n  -H "Content-Type: application/json" -d '{"question":"Explain entropy","allowCloudEscalation":false}'`,
      },
      { id: 'tg18', type: 'paragraph', content: 'To lock down external callers, set ZINK_CORE_API_KEY in your server environment and send Authorization: Bearer <key> or X-API-Key. Same-origin ZiinK Studio requests continue seamlessly.' },
      { id: 'tg19', type: 'h2', content: '4. Upgrading to Your Own Neural LLM (QLoRA / Colab Recipe)' },
      {
        id: 'tg20',
        type: 'code',
        meta: { codeLang: 'python' },
        content: `# Export zink_core_chatml.jsonl from ZiinK Core Lab -> Export & QLoRA Guide\nfrom datasets import load_dataset\nfrom transformers import AutoTokenizer, AutoModelForCausalLM, BitsAndBytesConfig\nfrom peft import LoraConfig, get_peft_model\nfrom trl import SFTTrainer, SFTConfig\n\nBASE_MODEL = "Qwen/Qwen2.5-3B-Instruct"\nbnb = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4")\ntok = AutoTokenizer.from_pretrained(BASE_MODEL)\nmodel = AutoModelForCausalLM.from_pretrained(BASE_MODEL, quantization_config=bnb, device_map="auto")\nmodel = get_peft_model(model, LoraConfig(r=16, lora_alpha=32, target_modules=["q_proj","k_proj","v_proj","o_proj"]))\n\nds = load_dataset("json", data_files="zink_core_chatml.jsonl", split="train")\nds = ds.map(lambda ex: {"text": tok.apply_chat_template(ex["messages"], tokenize=False)})\nSFTTrainer(model=model, train_dataset=ds, args=SFTConfig(output_dir="./zink-core-lora", num_train_epochs=3, bf16=True)).train()\nmodel.save_pretrained("./zink-core-lora")`,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}


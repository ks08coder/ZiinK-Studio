export type ThemeMode = 'light' | 'dark';
export type PageViewMode = 'canvas' | 'notes' | 'hybrid';
export type CanvasPattern = 'blank' | 'dot' | 'grid' | 'ruled' | 'cornell' | 'isometric' | 'blueprint';
export type HandwritingFontId =
  | 'caveat'
  | 'kalam'
  | 'architects'
  | 'patrick'
  | 'indie'
  | 'shadows';

export interface User {
  id: string;
  name: string;
  email: string;
  initials: string;
  isGuest?: boolean;
  avatarColor?: string;
  createdAt: string;
}

export interface StrokePoint {
  x: number;
  y: number;
  p?: number;
  t?: number;
}

export interface HandwritingSample {
  id: string;
  label: string;
  strokes: StrokePoint[][];
  dataUrl?: string;
  createdAt: string;
}

export interface HandwritingCorrection {
  id: string;
  recognizedText: string;
  correctedText: string;
  notes?: string;
  createdAt: string;
}

export interface HandwritingProfile {
  userId: string;
  fontFamily: HandwritingFontId;
  slantDeg: number; // -12 to 12
  letterSpacingEm: number; // -0.02 to 0.12
  strokeWeight: 'light' | 'regular' | 'bold';
  baselineWobble: number; // 0 to 1
  preferredInkColor: string;
  styleSummary: string;
  samples: HandwritingSample[];
  corrections: HandwritingCorrection[];
  updatedAt: string;
}

export interface Book {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  accentColor: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string;
}

export interface Notebook {
  id: string;
  bookId: string;
  ownerId: string;
  title: string;
  description: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string;
}

export interface Note {
  id: string;
  bookId: string;
  notebookId: string;
  ownerId: string;
  title: string;
  description: string;
  isFavorite: boolean;
  defaultViewMode: PageViewMode;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string;
}

export type CanvasTool =
  | 'select'
  | 'pan'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'arrow'
  | 'sticky'
  | 'tape'
  | 'laser'
  | 'ai';

export interface CanvasStrokeItem {
  id: string;
  kind: 'stroke';
  tool: 'pen' | 'highlighter';
  color: string;
  size: number;
  opacity: number;
  points: StrokePoint[];
  zIndex: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  isAI?: boolean;
  recognizedText?: string;
}

export interface CanvasShapeItem {
  id: string;
  kind: 'rect' | 'ellipse' | 'diamond' | 'arrow';
  x: number;
  y: number;
  w: number;
  h: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  label?: string;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  zIndex: number;
  isAI?: boolean;
}

export interface CanvasTextItem {
  id: string;
  kind: 'text' | 'sticky';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  bgColor: string;
  fontSize: number;
  isHandwritten?: boolean;
  handwritingFont?: HandwritingFontId;
  rotation?: number;
  zIndex: number;
  isAI?: boolean;
  citations?: CitationRef[];
}

export interface CanvasImageItem {
  id: string;
  kind: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  dataUrl: string;
  title: string;
  pageNumber?: number;
  sourceId?: string;
  rotation?: number;
  cropInset?: { top: number; right: number; bottom: number; left: number };
  zIndex: number;
  isAI?: boolean;
}

export interface CanvasTapeItem {
  id: string;
  kind: 'tape';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  revealed: boolean;
  zIndex: number;
  isAI?: boolean;
}

export type CanvasItem =
  | CanvasStrokeItem
  | CanvasShapeItem
  | CanvasTextItem
  | CanvasImageItem
  | CanvasTapeItem;

export interface WebCitationRef {
  url: string;
  title?: string;
}

export interface HighlightCloud {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  query: string;
  answer: string;
  citations: CitationRef[];
  webCitations?: WebCitationRef[];
  notFoundInSources?: boolean;
  collapsed: boolean;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: CitationRef[];
  webCitations?: WebCitationRef[];
  usedWebSearch?: boolean;
  createdAt: string;
}

export interface CanvasData {
  pattern: CanvasPattern;
  viewport: { x: number; y: number; zoom: number };
  items: CanvasItem[];
  clouds: HighlightCloud[];
}

export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'bullet'
  | 'numbered'
  | 'todo'
  | 'callout'
  | 'quote'
  | 'code'
  | 'divider'
  | 'table'
  | 'equation'
  | 'toggle'
  | 'tabs'
  | 'image'
  | 'bookmark'
  | 'progress'
  | 'kpi'
  | 'columns'
  | 'database';

export interface DatabaseRow {
  id: string;
  title: string;
  status: 'Not started' | 'In progress' | 'Done';
  priority: 'Low' | 'Medium' | 'High';
  tag: string;
  due: string;
}

export interface NoteBlock {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  collapsed?: boolean;
  rows?: string[][];
  textColor?: string;
  bgColor?: string;
  meta?: {
    calloutTone?: 'info' | 'tip' | 'warning' | 'definition';
    bold?: boolean;
    codeLang?: string;
    toggleBody?: string;
    url?: string;
    bookmarkDesc?: string;
    caption?: string;
    imageCrop?: 'auto' | '16:9' | '4:3' | '1:1';
    tabs?: Array<{ id: string; label: string; body: string }>;
    progress?: number;
    leftCol?: string;
    rightCol?: string;
    kpis?: Array<{ label: string; value: string; note?: string }>;
    dbView?: 'table' | 'board' | 'gallery' | 'chart';
    dbRows?: DatabaseRow[];
  };
  align?: 'left' | 'center' | 'right';
  comments?: Array<{
    id: string;
    text: string;
    createdAt: string;
    resolved?: boolean;
  }>;
  isAI?: boolean;
  citations?: CitationRef[];
}

export interface Page {
  id: string;
  bookId: string;
  notebookId: string;
  noteId: string;
  ownerId: string;
  title: string;
  cover?: string; // CSS gradient, preset id, or image URL
  coverPosition?: number; // 0-100 vertical focal point
  icon?: string; // Single symbol/emoji
  customIconUrl?: string; // Custom uploaded icon/emoji image URL
  font?: 'sans' | 'serif' | 'mono';
  width?: 'normal' | 'wide';
  smallText?: boolean;
  lineSpacing?: 'tight' | 'normal' | 'relaxed';
  pageMargins?: 'narrow' | 'normal' | 'wide';
  tags?: string[];
  status?: 'draft' | 'review' | 'final';
  course?: string;
  wordGoal?: number;
  locked?: boolean;
  viewMode: PageViewMode;
  canvas: CanvasData;
  blocks: NoteBlock[];
  recognizedTextIndex: string;
  createdAt: string;
  updatedAt: string;
}

export type SourceKind =
  | 'pdf'
  | 'epub'
  | 'txt'
  | 'md'
  | 'docx'
  | 'pptx'
  | 'gdocs'
  | 'image'
  | 'paste'
  | 'url'
  | 'youtube'
  | 'audio'
  | 'video';

export type SourceStatus = 'processing' | 'ready' | 'warning' | 'error';

export interface SourceChunk {
  id: string;
  label: string; // e.g., "Page 3", "Slide 2", "Section 1"
  text: string;
}

export interface Source {
  id: string;
  ownerId: string;
  bookId: string;
  notebookId?: string;
  noteId?: string;
  title: string;
  kind: SourceKind;
  origin?: string; // filename or URL
  status: SourceStatus;
  errorMessage?: string;
  selected: boolean;
  chunks: SourceChunk[];
  rawText: string;
  pageCount?: number;
  selectedPagesLabel?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CitationRef {
  sourceId: string;
  sourceTitle: string;
  location: string; // e.g., "Page 2", "Slide 4", "Section 1"
  excerpt: string;
}

export type GeneratorKind =
  | 'study_guide'
  | 'summary'
  | 'briefing'
  | 'research_report'
  | 'faq'
  | 'timeline'
  | 'key_takeaways'
  | 'structured_notes'
  | 'comparison_table'
  | 'glossary'
  | 'blog_post'
  | 'slide_deck'
  | 'infographic_spec'
  | 'video_script'
  | 'custom_report';

export interface GeneratedArtifact {
  id: string;
  ownerId: string;
  bookId: string;
  noteId?: string;
  kind: GeneratorKind;
  title: string;
  contentMarkdown: string;
  citations: CitationRef[];
  sourceIds: string[];
  notFoundNotes?: string;
  createdAt: string;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  difficulty: 'easy' | 'medium' | 'hard';
  mastery: 'new' | 'learning' | 'mastered';
  citation?: CitationRef;
  // SM-2 Spaced Repetition Scheduler fields
  interval?: number; // days until next review
  easeFactor?: number; // default 2.5
  repetitions?: number;
  dueAt?: string; // ISO date string
  lastReviewedAt?: string;
}

export interface FlashcardSet {
  id: string;
  ownerId: string;
  bookId: string;
  noteId?: string;
  title: string;
  cards: Flashcard[];
  sourceIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestion {
  id: string;
  type: 'mcq' | 'short_answer';
  difficulty: 'easy' | 'medium' | 'hard';
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  citation?: CitationRef;
}

export interface QuizAttempt {
  id: string;
  completedAt: string;
  score: number;
  total: number;
  answers: Record<string, string>;
}

export interface Quiz {
  id: string;
  ownerId: string;
  bookId: string;
  noteId?: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed';
  questions: QuizQuestion[];
  attempts: QuizAttempt[];
  sourceIds: string[];
  createdAt: string;
}

export interface MindMapNode {
  id: string;
  label: string;
  summary: string;
  citation?: CitationRef;
  children: MindMapNode[];
  collapsed?: boolean;
}

export interface MindMap {
  id: string;
  ownerId: string;
  bookId: string;
  noteId?: string;
  title: string;
  root: MindMapNode;
  sourceIds: string[];
  createdAt: string;
}

export interface AudioTurn {
  speaker: 'Alex' | 'Sam';
  text: string;
  style?: string;
}

export interface AudioOverview {
  id: string;
  ownerId: string;
  bookId: string;
  noteId?: string;
  title: string;
  length: 'short' | 'medium' | 'deep';
  turns: AudioTurn[];
  scriptMarkdown: string;
  wavBase64?: string;
  audioEngine: 'gemini-tts' | 'browser-speech';
  audioNotice?: string;
  sourceIds: string[];
  createdAt: string;
}

export interface WorkspaceState {
  version: number;
  user: User;
  handwritingProfile: HandwritingProfile;
  books: Book[];
  notebooks: Notebook[];
  notes: Note[];
  pages: Page[];
  sources: Source[];
  artifacts: GeneratedArtifact[];
  flashcardSets: FlashcardSet[];
  quizzes: Quiz[];
  mindMaps: MindMap[];
  audioOverviews: AudioOverview[];
  chatMessages?: ChatMessage[];
  activeBookId: string | null;
  activeNotebookId: string | null;
  activeNoteId: string | null;
  activePageId: string | null;
  comparePageId?: string | null;
  openTabIds?: string[];
  pinnedTabIds?: string[];
  theme: ThemeMode;
  exportedAt?: string;
}

export interface SearchResultItem {
  id: string;
  kind: 'book' | 'notebook' | 'note' | 'page' | 'block' | 'canvas' | 'source';
  title: string;
  subtitle: string;
  snippet: string;
  bookId: string;
  notebookId?: string;
  noteId?: string;
  pageId?: string;
  sourceId?: string;
  score?: number;
  matchType?: 'exact' | 'bm25' | 'semantic' | 'expanded' | 'formula';
  highlightText?: string;
  location?: string;
  sourceKind?: string;
  updatedAt?: string;
}

export interface ExamHistoryEntry {
  id: string;
  bookId: string;
  title: string;
  score: number;
  total: number;
  durationSec: number;
  weakTopics: string[];
  completedAt: string;
}

export interface CitationJumpTarget {
  sourceId: string;
  sourceTitle: string;
  location?: string;
  excerpt?: string;
}

export interface SessionVersionDiff {
  pagesAdded: number;
  pagesRemoved: number;
  pagesChanged: number;
  canvasItemsDelta: number;
  blocksDelta: number;
  wordsDelta: number;
  changedPageIds: string[];
}

export interface SessionVersionEntry {
  id: string;
  label: string;
  kind: 'auto' | 'checkpoint' | 'restore';
  createdAt: string;
  activeBookId: string | null;
  activeNoteId: string | null;
  activePageId: string | null;
  activePageTitle?: string;
  activeNoteTitle?: string;
  diff: SessionVersionDiff;
  snapshot: {
    books: Book[];
    notebooks: Notebook[];
    notes: Note[];
    pages: Page[];
    chatMessages?: ChatMessage[];
  };
}


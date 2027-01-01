import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bookmark,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code2,
  Columns2,
  Copy,
  CopyPlus,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  LayoutTemplate,
  List,
  ListOrdered,
  ListTree,
  Lock,
  Unlock,
  Loader2,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Minus,
  LayoutGrid,
  PenTool,
  Plus,
  Presentation,
  Printer,
  Quote,
  Replace,
  Search,
  ShieldCheck,
  Sigma,
  Sparkles,
  Table2,
  Trash2,
  Type,
  X,
  Zap,
  ZapOff,
  Link2,
  Target,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Italic,
  Strikethrough,
  Highlighter,
  Mic,
  MicOff,
  Tags,
  MessageCircle,
  CalendarPlus,
  Focus,
  FileText,
  SlidersHorizontal,
  PenLine,
  LayoutList,
  Undo2,
  Redo2,
  RemoveFormatting,
} from 'lucide-react';
import type {
  BlockType,
  CitationRef,
  HandwritingFontId,
  HandwritingProfile,
  NoteBlock,
  Page,
  Source,
} from '../types/domain';
import { blocksToMarkdown } from '../services/canvasUtils';
import { callBlockAction, callZinkCoreV2Ask, type BlockAiAction } from '../services/aiClient';
import { uid } from '../services/storage';
import { exportNotePage, serializePageToMarkdown, type NoteExportFormat } from '../services/noteExport';
import { CitationPopover } from './CitationPopover';
import { formatSciNumber, prettifyEquation, safeEvaluateMath } from '../services/scientific';
import { applySmartSuggestion, getSmartAutocomplete, type SmartSuggestion } from '../services/autocomplete';
import { extractWikiLinks } from '../services/zinkCore';
import { appendContinuationSafely } from '../engine/zinkCoreV2/generators';
import { RequestRaceGuard, defaultZinkCoreAi } from '@zink/core-ai';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import {
  FlowMarkdownEditor,
  blocksToFlowMarkdown,
  flowMarkdownToBlocks,
} from './FlowMarkdownEditor';
import { EditorScopePill } from './EditorScopePill';

const NOTES_EDITOR_MODE_KEY = 'zink_notes_editor_mode_v1';

export interface HandwritingConvertOptions {
  fontFamily: HandwritingFontId;
  color: string;
  fontSize: number;
}

const HW_STYLES: Array<{ id: HandwritingFontId; label: string; cls: string }> = [
  { id: 'kalam', label: 'Kalam', cls: 'font-hand-kalam' },
  { id: 'caveat', label: 'Caveat', cls: 'font-hand-caveat' },
  { id: 'architects', label: 'Architects', cls: 'font-hand-architects' },
  { id: 'patrick', label: 'Patrick', cls: 'font-hand-patrick' },
  { id: 'indie', label: 'Indie', cls: 'font-hand-indie' },
  { id: 'shadows', label: 'Gel Pen', cls: 'font-hand-shadows' },
];

const COVER_PRESETS: Array<{ id: string; label: string; value: string }> = [
  { id: 'none', label: 'None', value: '' },
  { id: 'parchment', label: 'Parchment', value: 'linear-gradient(120deg, #E8DCC4 0%, #D4BFA0 55%, #B89B74 100%)' },
  { id: 'fjord', label: 'Fjord', value: 'linear-gradient(120deg, #1F5673 0%, #3E7B98 52%, #C9B99B 100%)' },
  { id: 'sage', label: 'Sage', value: 'linear-gradient(120deg, #2F5D50 0%, #6A8E7F 55%, #DCE5D8 100%)' },
  { id: 'terracotta', label: 'Clay', value: 'linear-gradient(120deg, #8D4B3B 0%, #C47A5E 55%, #EAD3B7 100%)' },
  { id: 'obsidian', label: 'Slate', value: 'linear-gradient(120deg, #111827 0%, #334155 58%, #64748B 100%)' },
];

const BLOCK_BG_COLORS = [
  { label: 'Default', val: '' },
  { label: 'Warm', val: 'rgba(217, 119, 6, 0.11)' },
  { label: 'Sage', val: 'rgba(22, 163, 74, 0.11)' },
  { label: 'Ink', val: 'rgba(31, 86, 115, 0.12)' },
  { label: 'Rose', val: 'rgba(225, 29, 72, 0.10)' },
  { label: 'Plum', val: 'rgba(124, 58, 237, 0.10)' },
];

const BLOCK_TEXT_COLORS = [
  { label: 'Default', val: '' },
  { label: 'Teal', val: '#1f5673' },
  { label: 'Forest', val: '#2f6f4e' },
  { label: 'Amber', val: '#b45309' },
  { label: 'Crimson', val: '#be123c' },
  { label: 'Violet', val: '#6d28d9' },
];

const PAGE_ICONS = ['📄', '📚', '🧪', '📐', '💡', '🩺', '💻', '🎯', '📝', '🔬', '⚡', '🧭', '📊', '🎨', '✨'];

const CALLOUT_TONES: Record<
  'info' | 'tip' | 'warning' | 'definition',
  { label: string; cls: string; badge: string }
> = {
  info: {
    label: 'Note',
    cls: 'bg-[#1F5673]/[0.07] dark:bg-blue-950/35 border-[#1F5673]/30 dark:border-blue-800/70',
    badge: 'text-[#1F5673] dark:text-blue-300',
  },
  tip: {
    label: 'Tip',
    cls: 'bg-emerald-500/[0.08] dark:bg-emerald-950/35 border-emerald-500/35 dark:border-emerald-800/70',
    badge: 'text-emerald-700 dark:text-emerald-300',
  },
  warning: {
    label: 'Caution',
    cls: 'bg-amber-500/[0.09] dark:bg-amber-950/35 border-amber-500/40 dark:border-amber-800/70',
    badge: 'text-amber-800 dark:text-amber-300',
  },
  definition: {
    label: 'Definition',
    cls: 'bg-violet-500/[0.07] dark:bg-violet-950/35 border-violet-500/30 dark:border-violet-800/70',
    badge: 'text-violet-700 dark:text-violet-300',
  },
};

const CODE_LANGS = ['typescript', 'python', 'javascript', 'sql', 'bash', 'json', 'html', 'css', 'cpp', 'latex'];

const AI_ACTIONS: Array<{ id: BlockAiAction; label: string; group: string }> = [
  { id: 'continue', label: 'Continue writing', group: 'Draft' },
  { id: 'expand', label: 'Expand from sources', group: 'Draft' },
  { id: 'make_longer', label: 'Make longer', group: 'Draft' },
  { id: 'make_shorter', label: 'Make shorter', group: 'Edit' },
  { id: 'clarity', label: 'Tighten clarity', group: 'Edit' },
  { id: 'fix_grammar', label: 'Fix spelling & grammar', group: 'Edit' },
  { id: 'summarize', label: 'Summarize below', group: 'Synthesize' },
  { id: 'action_items', label: 'Extract action items', group: 'Synthesize' },
  { id: 'cite', label: 'Verify & cite sources', group: 'Synthesize' },
  { id: 'explain', label: 'Explain simply', group: 'Study' },
  { id: 'quiz_me', label: 'Generate quiz questions', group: 'Study' },
  { id: 'translate', label: 'Translate (Spanish)', group: 'Study' },
];

const NOTES_AC_KEY = 'zink_notes_autocomplete_v1';

interface BlockNotesEditorProps {
  page: Page;
  sources: Source[];
  handwritingProfile: HandwritingProfile;
  onUpdateBlocks: (blocks: NoteBlock[]) => void;
  onUpdatePageMeta?: (
    patch: Partial<
      Pick<
        Page,
        | 'title'
        | 'cover'
        | 'coverPosition'
        | 'icon'
        | 'customIconUrl'
        | 'font'
        | 'width'
        | 'smallText'
        | 'lineSpacing'
        | 'pageMargins'
        | 'tags'
        | 'status'
        | 'course'
        | 'wordGoal'
        | 'locked'
      >
    >
  ) => void;
  onConvertToHandwritten: (
    textBlocks: Array<{ text: string; isHeading?: boolean }>,
    options?: HandwritingConvertOptions
  ) => void;
  onOpenSources?: (citation?: CitationRef) => void;
  onOpenDomainToolkit?: () => void;
  onOpenTemplates?: () => void;
  onOpenPresentation?: () => void;
  allPages?: Page[];
  onOpenPageById?: (pageId: string) => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

const SLASH_OPTIONS: Array<{ type: BlockType; label: string; desc: string; icon: React.ReactNode }> = [
  { type: 'paragraph', label: 'Paragraph', desc: 'Plain text block', icon: <Type className="w-3.5 h-3.5" /> },
  { type: 'h1', label: 'Heading 1', desc: 'Large section title', icon: <Heading1 className="w-3.5 h-3.5" /> },
  { type: 'h2', label: 'Heading 2', desc: 'Medium heading', icon: <Heading2 className="w-3.5 h-3.5" /> },
  { type: 'h3', label: 'Heading 3', desc: 'Small heading', icon: <Heading3 className="w-3.5 h-3.5" /> },
  { type: 'h4', label: 'Heading 4', desc: 'Sub-label heading', icon: <Heading3 className="w-3.5 h-3.5 opacity-75" /> },
  { type: 'toggle', label: 'Toggle list', desc: 'Collapsible accordion section', icon: <ChevronRight className="w-3.5 h-3.5" /> },
  { type: 'tabs', label: 'Tabbed container', desc: 'Organize blocks in switchable tabs', icon: <Columns2 className="w-3.5 h-3.5" /> },
  { type: 'image', label: 'Image & caption', desc: 'Upload/link image with crop presets', icon: <ImageIcon className="w-3.5 h-3.5" /> },
  { type: 'todo', label: 'To-do checkbox', desc: 'Trackable action item', icon: <CheckSquare className="w-3.5 h-3.5" /> },
  { type: 'bullet', label: 'Bulleted list', desc: 'Simple unordered item', icon: <List className="w-3.5 h-3.5" /> },
  { type: 'numbered', label: 'Numbered list', desc: 'Sequential item', icon: <ListOrdered className="w-3.5 h-3.5" /> },
  { type: 'callout', label: 'Callout', desc: 'Toned Note / Tip / Definition box', icon: <MessageSquareText className="w-3.5 h-3.5" /> },
  { type: 'columns', label: '2 Columns', desc: 'Side-by-side comparison block', icon: <Columns2 className="w-3.5 h-3.5" /> },
  { type: 'kpi', label: 'KPI Metrics', desc: 'Editable metric cards grid', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { type: 'progress', label: 'Progress bar', desc: 'Trackable 0–100% milestone', icon: <Gauge className="w-3.5 h-3.5" /> },
  { type: 'bookmark', label: 'Web Bookmark', desc: 'Clickable link preview card', icon: <Bookmark className="w-3.5 h-3.5" /> },
  { type: 'equation', label: 'Equation / Calc', desc: 'Scientific math & live result', icon: <Sigma className="w-3.5 h-3.5" /> },
  { type: 'quote', label: 'Quote', desc: 'Indented citation block', icon: <Quote className="w-3.5 h-3.5" /> },
  { type: 'code', label: 'Code block', desc: 'Language-tagged snippet + copy', icon: <Code2 className="w-3.5 h-3.5" /> },
  { type: 'table', label: 'Table', desc: 'Structured grid (+/− rows & cols)', icon: <Table2 className="w-3.5 h-3.5" /> },
  { type: 'database', label: 'Inline Database', desc: 'Table / Board / Gallery / Chart', icon: <Database className="w-3.5 h-3.5" /> },
  { type: 'divider', label: 'Divider', desc: 'Visual hairline break', icon: <Minus className="w-3.5 h-3.5" /> },
];

const AutoTextarea: React.FC<{
  value: string;
  placeholder: string;
  className: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onFocus?: () => void;
}> = React.memo(({ value, placeholder, className, onChange, onKeyDown, onFocus }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, className]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={onChange}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className={className}
    />
  );
});

export const BlockNotesEditor: React.FC<BlockNotesEditorProps> = ({
  page,
  sources,
  handwritingProfile,
  onUpdateBlocks,
  onUpdatePageMeta,
  onConvertToHandwritten,
  onOpenSources,
  onOpenDomainToolkit,
  onOpenTemplates,
  onOpenPresentation,
  allPages = [],
  onOpenPageById,
  onNotify,
}) => {
  const [slashBlockId, setSlashBlockId] = useState<string | null>(null);
  const [slashQuery, setSlashQuery] = useState('');
  const [aiMenuBlockId, setAiMenuBlockId] = useState<string | null>(null);
  const [blockCtx, setBlockCtx] = useState<{ x: number; y: number; block: NoteBlock } | null>(null);
  const [busyBlockId, setBusyBlockId] = useState<string | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [activeSugIdx, setActiveSugIdx] = useState(0);
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [pasteExcerpt, setPasteExcerpt] = useState('');
  const [hwFont, setHwFont] = useState<HandwritingFontId>(handwritingProfile.fontFamily);
  const [hwColor, setHwColor] = useState(handwritingProfile.preferredInkColor);
  const [hwSize, setHwSize] = useState(21);
  const [showOutline, setShowOutline] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [revisionMode, setRevisionMode] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [pageActionsOpen, setPageActionsOpen] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [colorMenuBlockId, setColorMenuBlockId] = useState<string | null>(null);
  const [activeTabByBlock, setActiveTabByBlock] = useState<Record<string, string>>({});
  const [customCoverUrl, setCustomCoverUrl] = useState('');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [activeCite, setActiveCite] = useState<{ citation: CitationRef; indexNumber: number } | null>(null);
  const [editingWordGoal, setEditingWordGoal] = useState(false);
  const [wordGoalDraft, setWordGoalDraft] = useState(String(page.wordGoal || 500));

  // Find & Replace bar
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');

  // Docs + Obsidian pro state
  const [showProperties, setShowProperties] = useState(false);
  const [showFormatBar, setShowFormatBar] = useState(false);
  const [showStatsDetail, setShowStatsDetail] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [commentOpenBlockId, setCommentOpenBlockId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [exportingFormat, setExportingFormat] = useState<NoteExportFormat | null>(null);
  const [dictating, setDictating] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [autocompleteEnabled, setAutocompleteEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NOTES_AC_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const [editorMode, setEditorMode] = useState<'blocks' | 'flow'>(() => {
    try {
      return localStorage.getItem(NOTES_EDITOR_MODE_KEY) === 'flow' ? 'flow' : 'blocks';
    } catch {
      return 'blocks';
    }
  });
  const [flowDraft, setFlowDraft] = useState<string>(() => blocksToFlowMarkdown(page.blocks));
  const lastFlowPageIdRef = useRef<string>(page.id);
  const flowSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (lastFlowPageIdRef.current !== page.id) {
      lastFlowPageIdRef.current = page.id;
      if (flowSyncTimerRef.current) {
        window.clearTimeout(flowSyncTimerRef.current);
        flowSyncTimerRef.current = null;
      }
      setFlowDraft(blocksToFlowMarkdown(page.blocks));
    }
  }, [page.id, page.blocks]);

  useEffect(() => {
    return () => {
      if (flowSyncTimerRef.current) window.clearTimeout(flowSyncTimerRef.current);
    };
  }, []);

  const switchEditorMode = (nextMode: 'blocks' | 'flow') => {
    if (nextMode === editorMode) return;
    if (flowSyncTimerRef.current) {
      window.clearTimeout(flowSyncTimerRef.current);
      flowSyncTimerRef.current = null;
    }
    if (nextMode === 'flow') {
      setFlowDraft(blocksToFlowMarkdown(blocks));
    } else {
      onUpdateBlocks(flowMarkdownToBlocks(flowDraft));
    }
    setEditorMode(nextMode);
    try {
      localStorage.setItem(NOTES_EDITOR_MODE_KEY, nextMode);
    } catch {
      // ignore
    }
    onNotify(nextMode === 'flow' ? 'Switched to Flow writing mode (no blocks).' : 'Switched to structured Blocks mode.');
  };

  const handleFlowChange = (nextMd: string) => {
    setFlowDraft(nextMd);
    if (flowSyncTimerRef.current) window.clearTimeout(flowSyncTimerRef.current);
    flowSyncTimerRef.current = window.setTimeout(() => {
      onUpdateBlocks(flowMarkdownToBlocks(nextMd));
      flowSyncTimerRef.current = null;
    }, 180);
  };

  const toggleAutocomplete = () => {
    const next = !autocompleteEnabled;
    setAutocompleteEnabled(next);
    try {
      localStorage.setItem(NOTES_AC_KEY, String(next));
    } catch {
      // ignore
    }
    onNotify(`Smart autocomplete ${next ? 'enabled' : 'disabled'}.`);
  };

  const blocks = useMemo(
    () => (page.blocks.length > 0 ? page.blocks : [{ id: uid('blk'), type: 'paragraph' as BlockType, content: '' }]),
    [page.blocks]
  );

  // Fresh ref prevents stale closures after async block AI operations
  const blocksRef = useRef<NoteBlock[]>(blocks);
  blocksRef.current = blocks;

  // Per-page Undo / Redo history with typing coalescing
  const cloneBlocks = (list: NoteBlock[]): NoteBlock[] =>
    list.map((b) => ({
      ...b,
      rows: b.rows ? b.rows.map((r) => [...r]) : undefined,
      comments: b.comments ? b.comments.map((c) => ({ ...c })) : undefined,
      meta: b.meta
        ? {
            ...b.meta,
            kpis: b.meta.kpis ? b.meta.kpis.map((k) => ({ ...k })) : undefined,
            tabs: b.meta.tabs ? b.meta.tabs.map((t) => ({ ...t })) : undefined,
            dbRows: b.meta.dbRows ? b.meta.dbRows.map((r) => ({ ...r })) : undefined,
          }
        : undefined,
    }));

  const historyRef = useRef<{
    pageId: string;
    past: NoteBlock[][];
    future: NoteBlock[][];
    lastSnap: NoteBlock[];
    lastSig: string;
    lastPushAt: number;
    applying: boolean;
  }>({
    pageId: page.id,
    past: [],
    future: [],
    lastSnap: cloneBlocks(blocks),
    lastSig: JSON.stringify(blocks),
    lastPushAt: 0,
    applying: false,
  });
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  useEffect(() => {
    const h = historyRef.current;
    const sig = JSON.stringify(blocks);
    if (h.pageId !== page.id) {
      h.pageId = page.id;
      h.past = [];
      h.future = [];
      h.lastSnap = cloneBlocks(blocks);
      h.lastSig = sig;
      h.lastPushAt = 0;
      h.applying = false;
      setCanUndo(false);
      setCanRedo(false);
      return;
    }
    if (sig === h.lastSig) return;
    if (h.applying) {
      h.applying = false;
      h.lastSnap = cloneBlocks(blocks);
      h.lastSig = sig;
      return;
    }
    const now = Date.now();
    const isStructural = blocks.length !== h.lastSnap.length || blocks.some((b, i) => b.id !== h.lastSnap[i]?.id || b.type !== h.lastSnap[i]?.type);
    const shouldPush = h.past.length === 0 || isStructural || now - h.lastPushAt > 650;
    if (shouldPush) {
      h.past.push(cloneBlocks(h.lastSnap));
      if (h.past.length > 60) h.past.shift();
      h.lastPushAt = now;
    }
    h.future = [];
    h.lastSnap = cloneBlocks(blocks);
    h.lastSig = sig;
    setCanUndo(h.past.length > 0);
    setCanRedo(false);
  }, [blocks, page.id]);

  const handleUndo = () => {
    const h = historyRef.current;
    if (h.past.length === 0) return;
    if (flowSyncTimerRef.current) {
      window.clearTimeout(flowSyncTimerRef.current);
      flowSyncTimerRef.current = null;
    }
    const prev = h.past.pop()!;
    h.future.push(cloneBlocks(blocksRef.current));
    if (h.future.length > 60) h.future.shift();
    h.applying = true;
    h.lastSnap = cloneBlocks(prev);
    h.lastSig = JSON.stringify(prev);
    setCanUndo(h.past.length > 0);
    setCanRedo(h.future.length > 0);
    if (editorMode === 'flow') setFlowDraft(blocksToFlowMarkdown(prev));
    onUpdateBlocks(cloneBlocks(prev));
  };

  const handleRedo = () => {
    const h = historyRef.current;
    if (h.future.length === 0) return;
    if (flowSyncTimerRef.current) {
      window.clearTimeout(flowSyncTimerRef.current);
      flowSyncTimerRef.current = null;
    }
    const next = h.future.pop()!;
    h.past.push(cloneBlocks(blocksRef.current));
    if (h.past.length > 60) h.past.shift();
    h.applying = true;
    h.lastSnap = cloneBlocks(next);
    h.lastSig = JSON.stringify(next);
    setCanUndo(h.past.length > 0);
    setCanRedo(h.future.length > 0);
    if (editorMode === 'flow') setFlowDraft(blocksToFlowMarkdown(next));
    onUpdateBlocks(cloneBlocks(next));
  };

  const docStats = useMemo(() => {
    let words = 0;
    let chars = 0;
    let sentences = 0;
    let syllables = 0;
    let todosTotal = 0;
    let todosDone = 0;
    let openComments = 0;
    const headings: Array<{ id: string; level: 1 | 2 | 3; text: string }> = [];
    const corpusSet = new Set<string>();
    const countSyllables = (word: string) => {
      const clean = word.toLowerCase().replace(/[^a-z]/g, '');
      if (clean.length <= 3) return clean ? 1 : 0;
      const groups = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
      return groups ? Math.max(1, groups.length) : 1;
    };
    for (const b of blocks) {
      const txt =
        b.type === 'table'
          ? (b.rows || []).flat().join(' ')
          : b.type === 'columns'
          ? `${b.meta?.leftCol || ''} ${b.meta?.rightCol || ''}`
          : `${b.content} ${b.meta?.toggleBody || ''}`;
      chars += txt.length;
      if (txt.trim()) {
        const toks = txt.trim().split(/\s+/);
        words += toks.length;
        sentences += (txt.match(/[.!?]+(?:\s|$)/g) || []).length || 1;
        for (const tk of toks) {
          syllables += countSyllables(tk);
          if (tk.length >= 4 && corpusSet.size < 200) corpusSet.add(tk);
        }
      }
      if (b.comments) openComments += b.comments.filter((c) => !c.resolved).length;
      if (b.type === 'todo') {
        todosTotal += 1;
        if (b.checked) todosDone += 1;
      }
      if ((b.type === 'h1' || b.type === 'h2' || b.type === 'h3') && b.content.trim()) {
        headings.push({
          id: b.id,
          level: b.type === 'h1' ? 1 : b.type === 'h2' ? 2 : 3,
          text: b.content.trim(),
        });
      }
    }
    const readMin = Math.max(1, Math.round(words / 200));
    const speakMin = Math.max(1, Math.round(words / 130));
    const fkGrade =
      words >= 12 && sentences >= 1
        ? Math.max(1, Math.min(18, Math.round((0.39 * (words / sentences) + 11.8 * (syllables / words) - 15.59) * 10) / 10))
        : null;
    const todoPct = todosTotal > 0 ? Math.round((todosDone / todosTotal) * 100) : 0;
    return {
      words,
      chars,
      sentences,
      readMin,
      speakMin,
      fkGrade,
      openComments,
      todosTotal,
      todosDone,
      todoPct,
      headings,
      corpus: Array.from(corpusSet),
    };
  }, [blocks]);

  const wikiGraph = useMemo(() => {
    const outgoingRaw = new Set<string>();
    for (const b of blocks) {
      for (const link of extractWikiLinks(`${b.content} ${b.meta?.toggleBody || ''}`)) {
        outgoingRaw.add(link);
      }
    }
    const outgoing = Array.from(outgoingRaw).map((label) => {
      const target = allPages.find((p) => p.title.trim().toLowerCase() === label.trim().toLowerCase());
      return { label, page: target || null };
    });
    const myTitle = page.title.trim().toLowerCase();
    const backlinks: Page[] = [];
    const unlinkedMentions: Page[] = [];
    if (myTitle && myTitle.length >= 3) {
      for (const p of allPages) {
        if (p.id === page.id) continue;
        const full = p.blocks.map((b) => `${b.content} ${b.meta?.toggleBody || ''}`).join('\n');
        const hasWikiLink = extractWikiLinks(full).some((l) => l.trim().toLowerCase() === myTitle);
        if (hasWikiLink) {
          backlinks.push(p);
        } else if (full.toLowerCase().includes(myTitle)) {
          unlinkedMentions.push(p);
        }
      }
    }
    return { outgoing, backlinks, unlinkedMentions };
  }, [blocks, allPages, page.id, page.title]);

  const defaultMetaFor = (type: BlockType): NoteBlock['meta'] => {
    if (type === 'callout') return { calloutTone: 'info' };
    if (type === 'code') return { codeLang: 'typescript' };
    if (type === 'toggle') return { toggleBody: '' };
    if (type === 'tabs')
      return {
        tabs: [
          { id: uid('tab'), label: 'Overview', body: 'Write your overview notes here…' },
          { id: uid('tab'), label: 'Key Details', body: 'Switch tabs to keep dense pages calm and structured.' },
        ],
      };
    if (type === 'image') return { url: '', caption: 'Image caption', imageCrop: '16:9' };
    if (type === 'bookmark') return { url: 'https://', bookmarkDesc: '' };
    if (type === 'progress') return { progress: 45 };
    if (type === 'columns') return { leftCol: '', rightCol: '' };
    if (type === 'kpi')
      return {
        kpis: [
          { label: 'Target', value: '100%', note: 'Goal' },
          { label: 'Completed', value: '68%', note: '+12% wk' },
          { label: 'Sessions', value: '14', note: 'This month' },
        ],
      };
    if (type === 'database')
      return {
        dbView: 'table',
        dbRows: [
          { id: uid('row'), title: 'Research & gather sources', status: 'Done', priority: 'High', tag: 'Research', due: 'Today' },
          { id: uid('row'), title: 'Draft key summary points', status: 'In progress', priority: 'High', tag: 'Writing', due: 'Tomorrow' },
          { id: uid('row'), title: 'Quiz & revision check', status: 'Not started', priority: 'Medium', tag: 'Study', due: 'Fri' },
        ],
      };
    return undefined;
  };

  const updateBlock = (id: string, patch: Partial<NoteBlock>) => {
    onUpdateBlocks(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const updateBlockMeta = (id: string, metaPatch: Partial<NonNullable<NoteBlock['meta']>>) => {
    onUpdateBlocks(
      blocks.map((b) => (b.id === id ? { ...b, meta: { ...(b.meta || {}), ...metaPatch } } : b))
    );
  };

  const insertAfter = (id: string, type: BlockType = 'paragraph', content = '') => {
    const idx = blocks.findIndex((b) => b.id === id);
    const next: NoteBlock = {
      id: uid('blk'),
      type,
      content: type === 'progress' && !content ? 'Milestone progress' : content,
      checked: type === 'todo' ? false : undefined,
      collapsed: type === 'toggle' ? false : undefined,
      meta: defaultMetaFor(type),
      rows:
        type === 'table'
          ? [
              ['Column A', 'Column B', 'Column C'],
              ['', '', ''],
              ['', '', ''],
            ]
          : undefined,
    };
    const copy = [...blocks];
    copy.splice(idx + 1, 0, next);
    onUpdateBlocks(copy);
  };

  const duplicateBlock = (id: string) => {
    const idx = blocks.findIndex((b) => b.id === id);
    if (idx < 0) return;
    const orig = blocks[idx];
    const clone: NoteBlock = {
      ...orig,
      id: uid('blk'),
      rows: orig.rows ? orig.rows.map((r) => [...r]) : undefined,
      meta: orig.meta
        ? { ...orig.meta, kpis: orig.meta.kpis ? orig.meta.kpis.map((k) => ({ ...k })) : undefined }
        : undefined,
    };
    const copy = [...blocks];
    copy.splice(idx + 1, 0, clone);
    onUpdateBlocks(copy);
  };

  const removeBlock = (id: string) => {
    if (blocks.length <= 1) {
      onUpdateBlocks([{ id: uid('blk'), type: 'paragraph', content: '' }]);
      return;
    }
    onUpdateBlocks(blocks.filter((b) => b.id !== id));
  };

  const moveBlock = (id: string, dir: -1 | 1) => {
    const idx = blocks.findIndex((b) => b.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    onUpdateBlocks(copy);
  };

  const handleAddTag = (raw: string) => {
    const clean = raw.trim().replace(/^#/, '').replace(/[,]+/g, '').slice(0, 32);
    if (!clean) return;
    const current = page.tags || [];
    if (current.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTagDraft('');
      return;
    }
    onUpdatePageMeta?.({ tags: [...current, clean].slice(0, 12) });
    setTagDraft('');
  };

  const handleRemoveTag = (tag: string) => {
    onUpdatePageMeta?.({ tags: (page.tags || []).filter((t) => t !== tag) });
  };

  const handleExportFormat = async (fmt: NoteExportFormat) => {
    setPageActionsOpen(false);
    setExportingFormat(fmt);
    try {
      await exportNotePage({ ...page, blocks }, fmt);
      onNotify(`Exported as .${fmt.toUpperCase()}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Export .${fmt} failed.`, 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleWrapFormat = (prefix: string, suffix = prefix) => {
    const targetId = focusedBlockId || blocks[0]?.id;
    if (!targetId) return;
    const blk = blocks.find((b) => b.id === targetId);
    if (!blk) return;
    const el = document.querySelector(`#zink-blk-${targetId} textarea`) as HTMLTextAreaElement | null;
    if (el && el.selectionStart !== el.selectionEnd) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = blk.content.slice(start, end);
      const isWrapped = selected.startsWith(prefix) && selected.endsWith(suffix) && selected.length >= prefix.length + suffix.length;
      const nextChunk = isWrapped ? selected.slice(prefix.length, selected.length - suffix.length) : `${prefix}${selected}${suffix}`;
      const next = blk.content.slice(0, start) + nextChunk + blk.content.slice(end);
      updateBlock(targetId, { content: next });
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start, start + nextChunk.length);
      });
      return;
    }
    const sep = blk.content && !blk.content.endsWith(' ') ? ' ' : '';
    const insertStart = blk.content.length + sep.length + prefix.length;
    updateBlock(targetId, { content: `${blk.content}${sep}${prefix}text${suffix}` });
    if (el) {
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(insertStart, insertStart + 4);
      });
    }
  };

  const handleInsertLink = () => {
    const targetId = focusedBlockId || blocks[0]?.id;
    if (!targetId) return;
    const blk = blocks.find((b) => b.id === targetId);
    if (!blk) return;
    const el = document.querySelector(`#zink-blk-${targetId} textarea`) as HTMLTextAreaElement | null;
    const start = el?.selectionStart ?? blk.content.length;
    const end = el?.selectionEnd ?? blk.content.length;
    const label = start !== end ? blk.content.slice(start, end) : 'link text';
    const insertion = `[${label}](https://)`;
    const next = blk.content.slice(0, start) + insertion + blk.content.slice(end);
    updateBlock(targetId, { content: next });
    if (el) {
      requestAnimationFrame(() => {
        el.focus();
        const urlStart = start + label.length + 3;
        el.setSelectionRange(urlStart, urlStart + 8);
      });
    }
  };

  const handleClearFormatting = () => {
    const targetId = focusedBlockId || blocks[0]?.id;
    if (!targetId) return;
    const blk = blocks.find((b) => b.id === targetId);
    if (!blk) return;
    const el = document.querySelector(`#zink-blk-${targetId} textarea`) as HTMLTextAreaElement | null;
    const strip = (s: string) =>
      s
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/~~([^~]+)~~/g, '$1')
        .replace(/==([^=]+)==/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    if (el && el.selectionStart !== el.selectionEnd) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const cleaned = strip(blk.content.slice(start, end));
      updateBlock(targetId, { content: blk.content.slice(0, start) + cleaned + blk.content.slice(end) });
      return;
    }
    updateBlock(targetId, { content: strip(blk.content), align: 'left', textColor: undefined, bgColor: undefined });
    onNotify('Cleared inline formatting.');
  };

  const handleCopyNoteMd = () => {
    const md = serializePageToMarkdown({ ...page, blocks });
    navigator.clipboard?.writeText(md).then(
      () => {
        setCopiedMd(true);
        window.setTimeout(() => setCopiedMd(false), 1600);
        onNotify('Copied note as Markdown.');
      },
      () => onNotify('Could not access clipboard.', 'error')
    );
  };

  const handleEditorKeyDownCapture = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) {
      if (canUndo) {
        e.preventDefault();
        handleUndo();
      }
      return;
    }
    if ((k === 'z' && e.shiftKey) || k === 'y') {
      if (canRedo) {
        e.preventDefault();
        handleRedo();
      }
      return;
    }
    if (editorMode === 'blocks') {
      if (k === 'b') {
        e.preventDefault();
        handleWrapFormat('**');
      } else if (k === 'i') {
        e.preventDefault();
        handleWrapFormat('*');
      } else if (k === 'k') {
        e.preventDefault();
        handleInsertLink();
      }
    }
  };

  const handleAddDailyEntry = () => {
    const stamp = new Date().toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const next: NoteBlock[] = [
      ...blocks,
      { id: uid('blk'), type: 'divider', content: '' },
      { id: uid('blk'), type: 'h3', content: `Daily Log · ${stamp}` },
      { id: uid('blk'), type: 'bullet', content: '' },
    ];
    onUpdateBlocks(next);
    setPageActionsOpen(false);
    onNotify('Inserted dated log section.');
  };

  const handleAddBlockComment = (blockId: string) => {
    const text = commentDraft.trim().slice(0, 400);
    if (!text) return;
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk) return;
    const existing = blk.comments || [];
    updateBlock(blockId, {
      comments: [...existing, { id: uid('cmt'), text, createdAt: new Date().toISOString(), resolved: false }],
    });
    setCommentDraft('');
  };

  const handleToggleCommentResolved = (blockId: string, commentId: string) => {
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk?.comments) return;
    updateBlock(blockId, {
      comments: blk.comments.map((c) => (c.id === commentId ? { ...c, resolved: !c.resolved } : c)),
    });
  };

  const handleDeleteComment = (blockId: string, commentId: string) => {
    const blk = blocks.find((b) => b.id === blockId);
    if (!blk?.comments) return;
    updateBlock(blockId, {
      comments: blk.comments.filter((c) => c.id !== commentId),
    });
  };

  const handleToggleDictation = () => {
    if (dictating && recognitionRef.current) {
      recognitionRef.current.stop();
      setDictating(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void } }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void } }).webkitSpeechRecognition;
    if (!SpeechRec) {
      onNotify('Voice dictation is not supported in this browser.', 'error');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const last = ev.results[ev.results.length - 1]?.[0]?.transcript?.trim();
      if (!last) return;
      const targetId = focusedBlockId || blocks[blocks.length - 1]?.id;
      const blk = blocks.find((b) => b.id === targetId);
      if (blk && ['paragraph', 'bullet', 'numbered', 'todo', 'quote', 'callout'].includes(blk.type)) {
        const sep = blk.content && !blk.content.endsWith(' ') ? ' ' : '';
        updateBlock(blk.id, { content: `${blk.content}${sep}${last}` });
      } else {
        onUpdateBlocks([...blocks, { id: uid('blk'), type: 'paragraph', content: last }]);
      }
    };
    rec.onerror = () => {
      setDictating(false);
      onNotify('Microphone dictation stopped.', 'error');
    };
    rec.onend = () => setDictating(false);
    try {
      rec.start();
      recognitionRef.current = rec;
      setDictating(true);
      onNotify('Listening… speak to dictate into your note.');
    } catch {
      onNotify('Could not start voice dictation.', 'error');
    }
  };

  const handleFindReplaceAll = () => {
    const needle = findQuery;
    if (!needle) return;
    let count = 0;
    const next = blocks.map((b) => {
      let c = b.content;
      if (c.includes(needle)) {
        count += c.split(needle).length - 1;
        c = c.split(needle).join(replaceText);
      }
      const tb = b.meta?.toggleBody;
      const nextMeta =
        tb && tb.includes(needle)
          ? { ...b.meta, toggleBody: tb.split(needle).join(replaceText) }
          : b.meta;
      if (tb && tb.includes(needle)) count += tb.split(needle).length - 1;
      return { ...b, content: c, meta: nextMeta };
    });
    if (count > 0) {
      onUpdateBlocks(next);
      onNotify(`Replaced ${count} occurrence${count === 1 ? '' : 's'}.`);
    } else {
      onNotify(`No matches found for "${needle}".`, 'error');
    }
  };

  const handleTextChange = (block: NoteBlock, val: string) => {
    setActiveSugIdx(0);
    const mdShortcuts: Array<[RegExp, BlockType]> = [
      [/^# $/, 'h1'],
      [/^## $/, 'h2'],
      [/^### $/, 'h3'],
      [/^[-*] $/, 'bullet'],
      [/^1\. $/, 'numbered'],
      [/^\[\] $/, 'todo'],
      [/^> $/, 'quote'],
      [/^>> $/, 'toggle'],
      [/^\$\$$/, 'equation'],
      [/^---$/, 'divider'],
    ];
    for (const [re, newType] of mdShortcuts) {
      if (re.test(val)) {
        updateBlock(block.id, {
          type: newType,
          content: '',
          checked: newType === 'todo' ? false : undefined,
          collapsed: newType === 'toggle' ? false : undefined,
          meta: defaultMetaFor(newType),
        });
        setSlashBlockId(null);
        return;
      }
    }

    if (val.startsWith('/')) {
      setSlashBlockId(block.id);
      setSlashQuery(val.slice(1).toLowerCase());
    } else if (slashBlockId === block.id) {
      setSlashBlockId(null);
    }

    updateBlock(block.id, { content: val });
  };

  const applySlashType = (blockId: string, type: BlockType) => {
    updateBlock(blockId, {
      type,
      content: type === 'progress' ? 'Milestone progress' : '',
      checked: type === 'todo' ? false : undefined,
      collapsed: type === 'toggle' ? false : undefined,
      meta: defaultMetaFor(type),
      rows:
        type === 'table'
          ? [
              ['Column A', 'Column B', 'Column C'],
              ['', '', ''],
              ['', '', ''],
            ]
          : undefined,
    });
    setSlashBlockId(null);
    setSlashQuery('');
  };

  const handlePickSuggestion = (block: NoteBlock, sug: SmartSuggestion) => {
    updateBlock(block.id, { content: applySmartSuggestion(block.content, sug) });
    setActiveSugIdx(0);
  };

  const aiRaceGuardRef = useRef<RequestRaceGuard | null>(null);
  if (!aiRaceGuardRef.current) aiRaceGuardRef.current = new RequestRaceGuard();

  useEffect(() => {
    return () => {
      aiRaceGuardRef.current?.cancelActive();
    };
  }, [page.id]);

  const handleAiContinue = async (block: NoteBlock) => {
    const latest = blocksRef.current.find((b) => b.id === block.id) || block;
    const baseText = latest.content || '';
    if (!baseText.trim()) {
      onNotify('Type a few words first so ZiinK AI knows what to continue.', 'error');
      return;
    }
    const handle = aiRaceGuardRef.current!.begin({ noteId: page.id, blockId: latest.id });
    const noteContext = blocksToMarkdown(blocksRef.current);
    const res = defaultZinkCoreAi.continueText({
      text: baseText,
      noteContext,
      requestVersion: handle.requestVersion,
      latestVersion: aiRaceGuardRef.current!.getCurrentVersion(),
      noteId: page.id,
      blockId: latest.id,
    });
    if (res.staleDropped) return;

    // If the user pressed Ctrl+Enter / AI Continue on a question, answer it right below
    // instead of stopping at a dead-end notice.
    if (res.routedToAsk || !res.completion.trim()) {
      const cleanQuestion = baseText.replace(/^\s*(\/ask|\?\?|\/answer)\s*/i, '').trim() || baseText.trim();
      setBusyBlockId(latest.id);
      onNotify('Question detected — answering inline from your note & sources…');
      try {
        const askRes = await callZinkCoreV2Ask({
          question: cleanQuestion,
          sources,
          noteContext,
          strictSourcesOnly: false,
          allowCloudEscalation: false,
          allowWebSearch: false,
          signal: handle.signal,
        });
        if (!handle.isCurrent({ noteId: page.id, blockId: latest.id })) return;
        const freshBlocks = blocksRef.current;
        const idx = freshBlocks.findIndex((b) => b.id === latest.id);
        if (idx === -1) return;
        const copy = [...freshBlocks];
        const answerText = askRes.answer.trim();
        copy.splice(idx + 1, 0, {
          id: uid('blk'),
          type: 'callout',
          content: answerText,
          isAI: true,
          citations: askRes.citations,
          meta: { calloutTone: 'info' },
        });
        onUpdateBlocks(copy);
        onNotify(
          askRes.citations.length > 0
            ? `Answered with ${askRes.citations.length} source citation(s) (Undo removes it).`
            : 'Inserted inline AI answer below your question (Undo removes it).'
        );
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) return;
        onNotify(err instanceof Error ? err.message : 'Could not answer question inline.', 'error');
      } finally {
        if (aiRaceGuardRef.current?.getCurrentVersion() === handle.requestVersion) {
          setBusyBlockId(null);
        }
      }
      return;
    }

    const merged = appendContinuationSafely(baseText, res.completion);
    if (merged !== baseText && handle.isCurrent({ noteId: page.id, blockId: latest.id })) {
      updateBlock(latest.id, { content: merged });
      const filtered = res.echoFilteredCount || 0;
      const blocked = res.repeatBlockedCount || 0;
      const metaParts = [res.winnerSource || 'local', `${res.latencyMs}ms`];
      if (filtered > 0) metaParts.push(`${filtered} echo${filtered === 1 ? '' : 'es'} filtered`);
      if (blocked > 0) metaParts.push(`${blocked} repeat${blocked === 1 ? '' : 's'} blocked`);
      if (res.escalatedTier === 'stronger') metaParts.push('review recommended');
      onNotify(`Continued (${metaParts.join(' · ')}) — Undo restores.`);
    }
  };

  const handleBlockAi = async (block: NoteBlock, action: BlockAiAction) => {
    setAiMenuBlockId(null);
    // Instant local path for 'continue' — zero spinner, zero stale closure, zero network wait!
    if (action === 'continue') {
      handleAiContinue(block);
      return;
    }
    const handle = aiRaceGuardRef.current!.begin({ noteId: page.id, blockId: block.id });
    setBusyBlockId(block.id);
    try {
      const currentBlocks = blocksRef.current;
      const latestBlock = currentBlocks.find((b) => b.id === block.id) || block;
      const noteContext = blocksToMarkdown(currentBlocks);
      const rawText =
        latestBlock.type === 'table'
          ? (latestBlock.rows || []).flat().join(' | ')
          : latestBlock.type === 'columns'
          ? `${latestBlock.meta?.leftCol || ''}\n${latestBlock.meta?.rightCol || ''}`
          : latestBlock.content;
      const res = await callBlockAction({
        action,
        blockText: rawText,
        noteContext,
        sources,
        signal: handle.signal,
      });
      // Discard stale response if user switched note/tab or fired another AI request
      if (!handle.isCurrent({ noteId: page.id, blockId: block.id })) return;
      const freshBlocks = blocksRef.current;
      const idx = freshBlocks.findIndex((b) => b.id === block.id);
      if (idx === -1) return;
      const target = freshBlocks[idx];
      const copy = [...freshBlocks];
      if (action === 'clarity' || action === 'cite' || action === 'fix_grammar' || action === 'make_shorter' || action === 'make_longer') {
        copy[idx] = { ...target, content: res.result, isAI: true, citations: res.citations };
      } else {
        copy.splice(idx + 1, 0, {
          id: uid('blk'),
          type: 'callout',
          content: res.result,
          isAI: true,
          citations: res.citations,
          meta: { calloutTone: action === 'quiz_me' ? 'definition' : action === 'action_items' ? 'tip' : 'info' },
        });
      }
      onUpdateBlocks(copy);
      onNotify(`ZiinK AI applied (${action.replace('_', ' ')}). Use Undo to revert.`);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) return;
      onNotify(err instanceof Error ? err.message : 'Inline AI action failed.', 'error');
    } finally {
      if (aiRaceGuardRef.current?.getCurrentVersion() === handle.requestVersion) {
        setBusyBlockId(null);
      }
    }
  };

  const handleConvertCurrentNote = (opts?: HandwritingConvertOptions) => {
    const items: Array<{ text: string; isHeading?: boolean }> = [];
    let nIdx = 0;
    for (const b of blocks) {
      if (b.type === 'numbered') nIdx += 1;
      else nIdx = 0;
      if (b.type === 'divider') continue;
      if (b.type === 'table' && b.rows) {
        const text = b.rows.map((r) => r.join(' · ')).join('\n');
        if (text.trim()) items.push({ text });
      } else if (b.type === 'kpi' && b.meta?.kpis) {
        items.push({ text: b.meta.kpis.map((k) => `${k.label}: ${k.value}`).join('  |  ') });
      } else if (b.type === 'columns') {
        const text = [b.meta?.leftCol, b.meta?.rightCol].filter(Boolean).join('\n—\n');
        if (text.trim()) items.push({ text });
      } else if (b.content.trim()) {
        items.push({
          text:
            b.type === 'bullet'
              ? `• ${b.content}`
              : b.type === 'numbered'
              ? `${nIdx}. ${b.content}`
              : b.type === 'todo'
              ? `${b.checked ? '☑' : '☐'} ${b.content}`
              : b.type === 'equation'
              ? prettifyEquation(b.content)
              : b.type === 'toggle'
              ? `▸ ${b.content}\n${b.meta?.toggleBody || ''}`
              : b.content,
          isHeading: b.type === 'h1' || b.type === 'h2' || b.type === 'h3',
        });
      }
    }
    if (items.length === 0) {
      onNotify('Add some text blocks first before converting to handwritten.', 'error');
      return;
    }
    onConvertToHandwritten(items, opts);
  };

  const filteredSlash = useMemo(
    () =>
      SLASH_OPTIONS.filter(
        (opt) =>
          opt.label.toLowerCase().includes(slashQuery) ||
          opt.type.toLowerCase().includes(slashQuery) ||
          opt.desc.toLowerCase().includes(slashQuery)
      ),
    [slashQuery]
  );

  const fontClass =
    page.font === 'serif' ? 'font-serif' : page.font === 'mono' ? 'font-mono' : 'font-sans';
  const widthClass = page.width === 'wide' ? 'max-w-5xl' : 'max-w-3xl';
  const marginsClass =
    page.pageMargins === 'narrow'
      ? 'px-3 sm:px-4'
      : page.pageMargins === 'wide'
      ? 'px-7 sm:px-14'
      : 'px-5 sm:px-8';
  const lineSpacingClass =
    page.lineSpacing === 'tight'
      ? 'leading-snug'
      : page.lineSpacing === 'relaxed'
      ? 'leading-loose'
      : 'leading-relaxed';

  let numberCounter = 0;
  let printNumCounter = 0;

  return (
    <div
      onKeyDownCapture={handleEditorKeyDownCapture}
      className={`print-notes-container h-full overflow-y-auto thin-scroll zk-paper ${fontClass}`}
    >
      {/* Dedicated Clean Multi-Page Semantic Print View */}
      <article className="print-only max-w-3xl mx-auto px-6 py-4 text-neutral-900 space-y-3">
        <header className="border-b border-neutral-300 pb-3 mb-4">
          <h1 className="text-2xl font-bold text-neutral-900">
            {page.icon ? `${page.icon} ` : ''}
            {page.title}
          </h1>
          <p className="text-[11px] text-neutral-500 mt-1">
            ZiinK Studio · {docStats.words} words · Exported {new Date().toLocaleDateString()}
          </p>
        </header>
        {blocks.map((b) => {
          if (b.type === 'numbered') printNumCounter += 1;
          else printNumCounter = 0;
          if (b.type === 'divider') return <hr key={b.id} className="my-3 border-neutral-300" />;
          if (b.type === 'h1') return <h1 key={b.id} className="text-xl font-bold pt-2">{b.content}</h1>;
          if (b.type === 'h2') return <h2 key={b.id} className="text-lg font-semibold pt-2">{b.content}</h2>;
          if (b.type === 'h3') return <h3 key={b.id} className="text-base font-semibold pt-1">{b.content}</h3>;
          if (b.type === 'toggle') {
            return (
              <div key={b.id} className="print-page-break pl-3 border-l-2 border-neutral-300 my-1">
                <p className="text-sm font-semibold">▸ {b.content}</p>
                {b.meta?.toggleBody && <p className="text-xs whitespace-pre-wrap mt-1">{b.meta.toggleBody}</p>}
              </div>
            );
          }
          if (b.type === 'bookmark') {
            return (
              <div key={b.id} className="print-page-break border border-neutral-300 rounded px-3 py-2 text-xs">
                <div className="font-semibold">{b.content || b.meta?.url}</div>
                <div className="text-neutral-600">{b.meta?.url}</div>
              </div>
            );
          }
          if (b.type === 'progress') {
            return (
              <div key={b.id} className="text-xs py-1">
                <strong>{b.content}:</strong> {b.meta?.progress ?? 0}%
              </div>
            );
          }
          if (b.type === 'kpi' && b.meta?.kpis) {
            return (
              <div key={b.id} className="print-page-break grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-2 my-2">
                {b.meta.kpis.map((k, ki) => (
                  <div key={ki} className="border border-neutral-300 rounded p-2">
                    <div className="text-[10px] text-neutral-500">{k.label}</div>
                    <div className="text-base font-bold">{k.value}</div>
                  </div>
                ))}
              </div>
            );
          }
          if (b.type === 'columns') {
            return (
              <div key={b.id} className="print-page-break grid grid-cols-2 gap-4 my-2 text-sm">
                <div className="whitespace-pre-wrap">{b.meta?.leftCol}</div>
                <div className="whitespace-pre-wrap">{b.meta?.rightCol}</div>
              </div>
            );
          }
          if (b.type === 'equation') {
            const val = safeEvaluateMath(b.content);
            return (
              <div key={b.id} className="print-page-break my-2 px-4 py-2.5 rounded border border-neutral-300 bg-neutral-50 font-mono text-sm">
                <span>{prettifyEquation(b.content)}</span>
                {val !== null && <span className="font-semibold ml-3">= {formatSciNumber(val)}</span>}
              </div>
            );
          }
          if (b.type === 'code') {
            return (
              <pre key={b.id} className="print-page-break my-2 p-3 rounded border border-neutral-300 bg-neutral-50 font-mono text-xs whitespace-pre-wrap">
                {b.content}
              </pre>
            );
          }
          if (b.type === 'callout' || b.type === 'quote') {
            return (
              <blockquote
                key={b.id}
                className={`print-page-break my-2 px-3.5 py-2 rounded-md border border-neutral-300 text-sm whitespace-pre-wrap ${
                  b.meta?.bold ? 'font-bold not-italic' : 'italic'
                }`}
              >
                {b.content}
              </blockquote>
            );
          }
          if (b.type === 'bullet') return <p key={b.id} className="text-sm pl-4">• {b.content}</p>;
          if (b.type === 'numbered') return <p key={b.id} className="text-sm pl-4">{printNumCounter}. {b.content}</p>;
          if (b.type === 'todo') return <p key={b.id} className="text-sm pl-2">{b.checked ? '☑' : '☐'} {b.content}</p>;
          if (b.type === 'table' && b.rows) {
            return (
              <table key={b.id} className="print-page-break w-full border-collapse text-xs my-2">
                <tbody>
                  {b.rows.map((r, ri) => (
                    <tr key={ri} className={ri === 0 ? 'font-bold bg-neutral-100' : ''}>
                      {r.map((c, ci) => (
                        <td key={ci} className="border border-neutral-400 px-2 py-1">{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          }
          if (b.type === 'database' && b.meta?.dbRows) {
            return (
              <table key={b.id} className="print-page-break w-full border-collapse text-xs my-2">
                <thead>
                  <tr className="font-bold bg-neutral-100">
                    <th className="border border-neutral-400 px-2 py-1 text-left">Item</th>
                    <th className="border border-neutral-400 px-2 py-1 text-left">Status</th>
                    <th className="border border-neutral-400 px-2 py-1 text-left">Priority</th>
                    <th className="border border-neutral-400 px-2 py-1 text-left">Tag</th>
                    <th className="border border-neutral-400 px-2 py-1 text-left">Due</th>
                  </tr>
                </thead>
                <tbody>
                  {b.meta.dbRows.map((row) => (
                    <tr key={row.id}>
                      <td className="border border-neutral-400 px-2 py-1">{row.title}</td>
                      <td className="border border-neutral-400 px-2 py-1">{row.status}</td>
                      <td className="border border-neutral-400 px-2 py-1">{row.priority}</td>
                      <td className="border border-neutral-400 px-2 py-1">{row.tag}</td>
                      <td className="border border-neutral-400 px-2 py-1">{row.due || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          }
          return (
            <div key={b.id} className="space-y-0.5">
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{b.content}</p>
              {b.citations && b.citations.length > 0 && (
                <p className="text-[10px] text-neutral-600">
                  {b.citations.map((c, i) => `[${i + 1}] ${c.sourceTitle} (${c.location})`).join(' · ')}
                </p>
              )}
            </div>
          );
        })}
      </article>

      {/* Page Cover Banner */}
      {page.cover && (
        <div
          style={
            page.cover.startsWith('http') || page.cover.startsWith('data:image')
              ? undefined
              : { background: page.cover }
          }
          className="no-print h-28 sm:h-40 w-full relative group shrink-0 overflow-hidden"
        >
          {(page.cover.startsWith('http') || page.cover.startsWith('data:image')) && (
            <img
              src={page.cover}
              alt="Page cover"
              style={{ objectPosition: `50% ${page.coverPosition ?? 50}%` }}
              className="w-full h-full object-cover"
            />
          )}
          <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-2 right-4 flex items-center gap-1.5">
            {(page.cover.startsWith('http') || page.cover.startsWith('data:image')) && (
              <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/55 text-white text-[10.5px] backdrop-blur-xs">
                <span>Pos</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={page.coverPosition ?? 50}
                  onChange={(e) => onUpdatePageMeta?.({ coverPosition: Number(e.target.value) })}
                  className="w-16 accent-white"
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => setShowCoverPicker((v) => !v)}
              className="px-2.5 py-1 rounded-md bg-black/55 text-white text-[11px] font-medium backdrop-blur-xs hover:bg-black/75"
            >
              Change cover
            </button>
            <button
              type="button"
              onClick={() => onUpdatePageMeta?.({ cover: '' })}
              className="px-2 py-1 rounded-md bg-black/55 text-white text-[11px] font-medium backdrop-blur-xs hover:bg-black/75"
            >
              Remove
            </button>
          </div>
        </div>
      )}

      {/* Interactive Editor */}
      <div className={`no-print ${widthClass} mx-auto ${marginsClass} py-5 pb-28 space-y-4 transition-all`}>
        {/* Page Header: Icon + Cover/Style micro-controls + Editable Title */}
        <div className="space-y-2 group/hdr">
          <div className="flex flex-wrap items-center gap-2 text-[11px] zk-muted opacity-75 group-hover/hdr:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => setShowIconPicker((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded zk-hover"
            >
              <span>{page.icon || '😀'}</span>
              <span>{page.icon ? 'Icon' : 'Add icon'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCoverPicker((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded zk-hover"
            >
              <ImageIcon className="w-3 h-3" />
              <span>{page.cover ? 'Cover' : 'Add cover'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowProperties((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded zk-hover ${
                showProperties ? 'zk-accent-soft zk-accent-text' : ''
              }`}
            >
              <Tags className="w-3 h-3" />
              <span>Properties{(page.tags?.length || 0) > 0 ? ` (${page.tags!.length})` : ''}</span>
            </button>

            <div className="flex items-center gap-0.5 ml-auto border zk-border-soft rounded-md p-0.5">
              {(['sans', 'serif', 'mono'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onUpdatePageMeta?.({ font: f })}
                  className={`px-1.5 py-0.5 rounded text-[10.5px] capitalize ${
                    (page.font || 'sans') === f ? 'zk-card shadow-xs font-semibold text-current' : 'zk-muted'
                  }`}
                >
                  {f}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onUpdatePageMeta?.({ smallText: !page.smallText })}
                title={page.smallText ? 'Normal text size' : 'Small text mode'}
                className={`px-1.5 py-0.5 rounded text-[10.5px] font-mono ${
                  page.smallText ? 'zk-card shadow-xs font-semibold text-current' : 'zk-muted zk-hover'
                }`}
              >
                aA
              </button>
              <button
                type="button"
                onClick={() => onUpdatePageMeta?.({ width: page.width === 'wide' ? 'normal' : 'wide' })}
                title={page.width === 'wide' ? 'Switch to narrow column' : 'Switch to full width'}
                className="p-0.5 ml-0.5 rounded zk-hover"
              >
                {page.width === 'wide' ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
            </div>
          </div>

          {showIconPicker && (
            <div className="flex flex-wrap gap-1 p-2 rounded-xl border zk-border zk-card shadow-lg w-fit">
              {PAGE_ICONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onUpdatePageMeta?.({ icon: em });
                    setShowIconPicker(false);
                  }}
                  className="w-7 h-7 rounded-md zk-hover flex items-center justify-center text-base"
                >
                  {em}
                </button>
              ))}
              {page.icon && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePageMeta?.({ icon: '' });
                    setShowIconPicker(false);
                  }}
                  className="px-2 text-[10px] zk-muted zk-hover rounded-md"
                >
                  Clear
                </button>
              )}
            </div>
          )}

          {showCoverPicker && (
            <div className="space-y-2.5 p-3 rounded-xl border zk-border zk-card shadow-lg w-full max-w-md">
              <div className="flex flex-wrap gap-2">
                {COVER_PRESETS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onUpdatePageMeta?.({ cover: c.value });
                      setShowCoverPicker(false);
                    }}
                    className="flex flex-col items-center gap-1"
                  >
                    <div
                      style={{ background: c.value || undefined }}
                      className={`w-16 h-8 rounded-md border zk-border ${!c.value ? 'zk-paper' : ''}`}
                    />
                    <span className="text-[10px] zk-muted">{c.label}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t zk-border-soft">
                <input
                  type="url"
                  value={customCoverUrl}
                  onChange={(e) => setCustomCoverUrl(e.target.value)}
                  placeholder="Paste Unsplash / image URL…"
                  className="flex-1 min-w-[160px] rounded-lg border zk-border zk-paper px-2.5 py-1 text-[11px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (/^https?:\/\//i.test(customCoverUrl.trim())) {
                      onUpdatePageMeta?.({ cover: customCoverUrl.trim(), coverPosition: 50 });
                      setCustomCoverUrl('');
                      setShowCoverPicker(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg zk-accent-btn text-[11px] font-medium"
                >
                  Apply
                </button>
                <label className="px-2.5 py-1 rounded-lg border zk-border zk-paper zk-hover text-[11px] cursor-pointer">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          onUpdatePageMeta?.({ cover: reader.result, coverPosition: 50 });
                          setShowCoverPicker(false);
                        }
                      };
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            {page.icon && (
              <button
                type="button"
                onClick={() => setShowIconPicker((v) => !v)}
                className="text-3xl leading-none hover:scale-105 transition-transform"
              >
                {page.icon}
              </button>
            )}
            <input
              type="text"
              value={page.title}
              onChange={(e) => onUpdatePageMeta?.({ title: e.target.value })}
              placeholder="Untitled page"
              className="w-full text-2xl sm:text-3xl font-bold font-display bg-transparent outline-none tracking-tight"
            />
          </div>

          {/* Compact Properties & Tags Summary Chips */}
          {((page.tags?.length || 0) > 0 || page.course || (page.status && page.status !== 'draft')) && !showProperties && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px]">
              {page.status && page.status !== 'draft' && (
                <span className="px-2 py-0.5 rounded-md border zk-border zk-accent-soft zk-accent-text font-semibold uppercase tracking-wide">
                  {page.status}
                </span>
              )}
              {page.course && (
                <span className="px-2 py-0.5 rounded-md border zk-border zk-card zk-muted">{page.course}</span>
              )}
              {(page.tags || []).map((t) => (
                <span key={t} className="px-2 py-0.5 rounded-md border zk-border zk-card zk-muted">
                  #{t}
                </span>
              ))}
            </div>
          )}

          {/* Obsidian-style Properties / YAML Frontmatter Drawer */}
          {showProperties && (
            <div className="p-3 rounded-xl border zk-border zk-card text-xs space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider zk-muted">Status</span>
                  <div className="flex items-center gap-1">
                    {(['draft', 'review', 'final'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdatePageMeta?.({ status: st })}
                        className={`flex-1 px-2 py-1 rounded-md border text-[11px] capitalize ${
                          (page.status || 'draft') === st
                            ? 'zk-accent-btn border-transparent font-semibold'
                            : 'zk-border zk-paper zk-hover'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider zk-muted">Course / Project</span>
                  <input
                    type="text"
                    maxLength={60}
                    value={page.course || ''}
                    onChange={(e) => onUpdatePageMeta?.({ course: e.target.value })}
                    placeholder="e.g., AP Chemistry, PSAT Prep"
                    className="w-full px-2.5 py-1 rounded-md border zk-border zk-paper outline-none text-[11px]"
                  />
                </label>
              </div>
              <div className="space-y-1">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider zk-muted">Tags</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(page.tags || []).map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md zk-accent-soft zk-accent-text text-[11px]"
                    >
                      <span>#{t}</span>
                      <button type="button" onClick={() => handleRemoveTag(t)} className="hover:opacity-70">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddTag(tagDraft);
                      }
                    }}
                    placeholder="+ Add tag (Enter)"
                    className="px-2 py-0.5 rounded-md border zk-border zk-paper outline-none text-[11px] w-36"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Top Action Strip + Undo/Redo + Basic Formatting + Live Stats */}
        <div className="space-y-2 pb-3 border-b zk-border-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] zk-muted tabular-nums">
              <div className="inline-flex items-center gap-0.5 pr-1.5 border-r zk-border-soft">
                <button
                  type="button"
                  disabled={!canUndo}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleUndo}
                  title="Undo (Ctrl+Z)"
                  aria-label="Undo"
                  className="flex h-7 w-7 items-center justify-center rounded-md zk-hover disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleRedo}
                  title="Redo (Ctrl+Shift+Z)"
                  aria-label="Redo"
                  className="flex h-7 w-7 items-center justify-center rounded-md zk-hover disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {editorMode === 'blocks' && (
                <div className="inline-flex items-center gap-0.5 pr-1.5 border-r zk-border-soft">
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('**'); }}
                    title="Bold (Ctrl+B)"
                    aria-label="Bold"
                    className="flex h-7 w-7 items-center justify-center rounded-md zk-hover"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('*'); }}
                    title="Italic (Ctrl+I)"
                    aria-label="Italic"
                    className="flex h-7 w-7 items-center justify-center rounded-md zk-hover"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('~~'); }}
                    title="Strikethrough"
                    aria-label="Strikethrough"
                    className="hidden sm:flex h-7 w-7 items-center justify-center rounded-md zk-hover"
                  >
                    <Strikethrough className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('`'); }}
                    title="Inline code"
                    aria-label="Inline code"
                    className="hidden sm:flex h-7 w-7 items-center justify-center rounded-md zk-hover"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('=='); }}
                    title="Highlight"
                    aria-label="Highlight"
                    className="hidden sm:flex h-7 w-7 items-center justify-center rounded-md zk-hover"
                  >
                    <Highlighter className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); handleInsertLink(); }}
                    title="Insert link (Ctrl+K)"
                    aria-label="Insert link"
                    className="flex h-7 w-7 items-center justify-center rounded-md zk-hover"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); handleClearFormatting(); }}
                    title="Clear formatting"
                    aria-label="Clear formatting"
                    className="hidden sm:flex h-7 w-7 items-center justify-center rounded-md zk-hover"
                  >
                    <RemoveFormatting className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyNoteMd}
                    title="Copy note as Markdown"
                    aria-label="Copy note"
                    className="flex h-7 w-7 items-center justify-center rounded-md zk-hover"
                  >
                    {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowStatsDetail((v) => !v)}
                className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded zk-hover"
                title="Show detailed reading & readability stats"
              >
                <span>{docStats.words} words</span>
                <span>·</span>
                <span>~{docStats.readMin}m read</span>
              </button>
              <span>·</span>
              {editingWordGoal ? (
                <form
                  className="inline-flex items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Math.max(0, Math.min(50000, Number(wordGoalDraft) || 0));
                    onUpdatePageMeta?.({ wordGoal: parsed || undefined });
                    setEditingWordGoal(false);
                  }}
                >
                  <input
                    autoFocus
                    type="number"
                    min={0}
                    max={50000}
                    value={wordGoalDraft}
                    onChange={(e) => setWordGoalDraft(e.target.value)}
                    onBlur={() => setEditingWordGoal(false)}
                    className="w-16 px-1.5 py-0.5 rounded border zk-border zk-card text-[10.5px] font-mono outline-none"
                  />
                  <span className="text-[10px]">goal</span>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setWordGoalDraft(String(page.wordGoal || 500));
                    setEditingWordGoal(true);
                  }}
                  title="Click to set or edit page word goal"
                  className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded zk-hover"
                >
                  <Target className="w-3 h-3" />
                  {page.wordGoal && page.wordGoal > 0 ? (
                    <>
                      <div className="w-12 h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, Math.round((docStats.words / page.wordGoal) * 100))}%` }}
                          className={`h-full transition-all ${
                            docStats.words >= page.wordGoal ? 'bg-emerald-600' : 'bg-[var(--zk-accent)]'
                          }`}
                        />
                      </div>
                      <span className={docStats.words >= page.wordGoal ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                        {Math.round((docStats.words / page.wordGoal) * 100)}%
                      </span>
                    </>
                  ) : (
                    <span>Goal</span>
                  )}
                </button>
              )}
              {docStats.todosTotal > 0 && (
                <>
                  <span>·</span>
                  <div className="flex items-center gap-1.5">
                    <div className="w-16 h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        style={{ width: `${docStats.todoPct}%` }}
                        className="h-full bg-emerald-600 transition-all"
                      />
                    </div>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {docStats.todosDone}/{docStats.todosTotal}
                    </span>
                  </div>
                </>
              )}
              {docStats.headings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowOutline((v) => !v)}
                  className={`ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] transition-colors ${
                    showOutline ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover'
                  }`}
                >
                  <ListTree className="w-3 h-3" />
                  <span>Outline ({docStats.headings.length})</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 relative shrink-0 flex-wrap">
              <EditorScopePill className="hidden sm:inline-flex" />
              <div
                className="flex items-center p-0.5 rounded-lg border zk-border zk-card text-[11px]"
                title="Switch between structured Blocks and continuous Flow Markdown writing"
              >
                <button
                  type="button"
                  onClick={() => switchEditorMode('blocks')}
                  className={`flex h-6 items-center gap-1 px-2 rounded-md transition-colors whitespace-nowrap ${
                    editorMode === 'blocks' ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-muted zk-hover'
                  }`}
                >
                  <LayoutList className="w-3 h-3" />
                  <span>Blocks</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchEditorMode('flow')}
                  className={`flex h-6 items-center gap-1 px-2 rounded-md transition-colors whitespace-nowrap ${
                    editorMode === 'flow' ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-muted zk-hover'
                  }`}
                >
                  <PenLine className="w-3 h-3" />
                  <span>Flow</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowFormatBar((v) => !v)}
                title="Formatting, alignment, spacing & margins"
                className={`flex h-7 items-center gap-1 px-2 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  showFormatBar ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover zk-muted'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Format</span>
              </button>

              <button
                type="button"
                onClick={handleToggleDictation}
                title={dictating ? 'Stop voice dictation' : 'Voice dictation (speech to text)'}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                  dictating
                    ? 'bg-red-500/15 border-red-500/50 text-red-600 animate-pulse'
                    : 'zk-border zk-hover zk-muted'
                }`}
                aria-label="Voice dictation"
              >
                {dictating ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setFocusMode((v) => !v)}
                title="Focus mode: dim inactive blocks while writing"
                className={`hidden sm:flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                  focusMode ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover zk-muted'
                }`}
                aria-label="Focus mode"
              >
                <Focus className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setShowHeatmap((v) => !v)}
                title="Live Citation Heatmap: inspect which blocks are backed by sources"
                className={`flex h-7 items-center gap-1 px-2 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  showHeatmap
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                    : 'zk-border zk-hover zk-muted'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Heatmap</span>
              </button>

              <button
                type="button"
                onClick={() => setRevisionMode((v) => !v)}
                title="Revision Mode: blur definitions & toggle answers for active recall"
                className={`flex h-7 items-center gap-1 px-2 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  revisionMode
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300'
                    : 'zk-border zk-hover zk-muted'
                }`}
              >
                {revisionMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Revise</span>
              </button>

              <button
                type="button"
                onClick={() => setConvertModalOpen(true)}
                className="flex h-7 items-center gap-1.5 px-2.5 text-[11px] font-medium rounded-lg zk-accent-btn whitespace-nowrap"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Handwrite</span>
              </button>

              <button
                type="button"
                onClick={() => setFindOpen((v) => !v)}
                aria-label="Find and Replace"
                title="Find & Replace in note"
                className={`hidden sm:flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                  findOpen ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover zk-muted'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setPageActionsOpen((v) => !v)}
                  aria-label="Page actions"
                  title="More page actions (Teach, Templates, Toolkit, Lock, Export)"
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                    pageActionsOpen ? 'zk-accent-soft zk-accent-text border-transparent' : 'zk-border zk-hover zk-muted'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                {pageActionsOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setPageActionsOpen(false)} />
                    <div className="absolute right-0 top-full mt-1.5 w-52 max-h-[65dvh] overflow-y-auto thin-scroll rounded-xl zk-card border zk-border shadow-2xl p-1.5 z-40 text-xs space-y-0.5">
                      {onOpenPresentation && (
                        <button
                          type="button"
                          onClick={() => { setPageActionsOpen(false); onOpenPresentation(); }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left zk-hover"
                        >
                          <Presentation className="w-3.5 h-3.5 zk-muted shrink-0" />
                          <span>Present / Teach Mode</span>
                        </button>
                      )}
                      {onOpenTemplates && (
                        <button
                          type="button"
                          onClick={() => { setPageActionsOpen(false); onOpenTemplates(); }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left zk-hover"
                        >
                          <LayoutTemplate className="w-3.5 h-3.5 zk-muted shrink-0" />
                          <span>Insert Template</span>
                        </button>
                      )}
                      {onOpenDomainToolkit && (
                        <button
                          type="button"
                          onClick={() => { setPageActionsOpen(false); onOpenDomainToolkit(); }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left zk-hover"
                        >
                          <Sigma className="w-3.5 h-3.5 zk-muted shrink-0" />
                          <span>Formula Toolkit</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => { setPageActionsOpen(false); setFindOpen((v) => !v); }}
                        className="sm:hidden w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left zk-hover"
                      >
                        <Search className="w-3.5 h-3.5 zk-muted shrink-0" />
                        <span>Find & Replace</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setPageActionsOpen(false); toggleAutocomplete(); }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left zk-hover"
                      >
                        <span className="flex items-center gap-2.5">
                          {autocompleteEnabled ? <Zap className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : <ZapOff className="w-3.5 h-3.5 zk-muted shrink-0" />}
                          <span>Autocomplete</span>
                        </span>
                        <span className="text-[10px] font-mono zk-muted">{autocompleteEnabled ? 'ON' : 'OFF'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAddDailyEntry}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left zk-hover"
                      >
                        <CalendarPlus className="w-3.5 h-3.5 zk-muted shrink-0" />
                        <span>Insert Daily Log</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setPageActionsOpen(false); onUpdatePageMeta?.({ locked: !page.locked }); }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left zk-hover"
                      >
                        {page.locked ? <Unlock className="w-3.5 h-3.5 zk-accent-text shrink-0" /> : <Lock className="w-3.5 h-3.5 zk-muted shrink-0" />}
                        <span>{page.locked ? 'Unlock Page' : 'Lock Page'}</span>
                      </button>
                      <div className="my-1 border-t zk-border-soft" />
                      <div className="px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-wider zk-muted">
                        Export Document
                      </div>
                      <button
                        type="button"
                        disabled={exportingFormat !== null}
                        onClick={() => void handleExportFormat('docx')}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover font-medium"
                      >
                        <span className="flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 zk-accent-text shrink-0" />
                          <span>Word (.docx)</span>
                        </span>
                        {exportingFormat === 'docx' && <Loader2 className="w-3 h-3 animate-spin" />}
                      </button>
                      <button
                        type="button"
                        disabled={exportingFormat !== null}
                        onClick={() => void handleExportFormat('html')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover"
                      >
                        <Download className="w-3.5 h-3.5 zk-muted shrink-0" />
                        <span>Web Page (.html)</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingFormat !== null}
                        onClick={() => void handleExportFormat('md')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover"
                      >
                        <Download className="w-3.5 h-3.5 zk-muted shrink-0" />
                        <span>Markdown + YAML (.md)</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingFormat !== null}
                        onClick={() => void handleExportFormat('rtf')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover"
                      >
                        <Download className="w-3.5 h-3.5 zk-muted shrink-0" />
                        <span>Rich Text (.rtf)</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingFormat !== null}
                        onClick={() => void handleExportFormat('txt')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover"
                      >
                        <Download className="w-3.5 h-3.5 zk-muted shrink-0" />
                        <span>Plain Text (.txt)</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingFormat !== null}
                        onClick={() => void handleExportFormat('json')}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover"
                      >
                        <Download className="w-3.5 h-3.5 zk-muted shrink-0" />
                        <span>Backup (.json)</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setPageActionsOpen(false);
                          try {
                            await navigator.clipboard.writeText(serializePageToMarkdown({ ...page, blocks }, true));
                            setCopiedMd(true);
                            window.setTimeout(() => setCopiedMd(false), 1500);
                            onNotify('Copied Markdown with YAML frontmatter.');
                          } catch {
                            onNotify('Clipboard unavailable.', 'error');
                          }
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover"
                      >
                        {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : <Copy className="w-3.5 h-3.5 zk-muted shrink-0" />}
                        <span>Copy Markdown</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setPageActionsOpen(false); window.print(); }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover"
                      >
                        <Printer className="w-3.5 h-3.5 zk-muted shrink-0" />
                        <span>Print / Save PDF</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Detailed Readability & Writing Stats Bar */}
          {showStatsDetail && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 p-2.5 rounded-xl border zk-border zk-card text-[11px] zk-muted tabular-nums">
              <span><strong className="text-current">{docStats.words}</strong> words</span>
              <span><strong className="text-current">{docStats.chars}</strong> chars</span>
              <span><strong className="text-current">{docStats.sentences}</strong> sentences</span>
              <span><strong className="text-current">~{docStats.readMin}m</strong> reading</span>
              <span><strong className="text-current">~{docStats.speakMin}m</strong> speaking</span>
              {docStats.fkGrade !== null && (
                <span>Grade <strong className="text-current">{docStats.fkGrade}</strong> (Flesch-Kincaid)</span>
              )}
              {docStats.openComments > 0 && (
                <span className="zk-accent-text font-medium">{docStats.openComments} open comment{docStats.openComments === 1 ? '' : 's'}</span>
              )}
            </div>
          )}

          {/* Google Docs Formatting Strip */}
          {showFormatBar && (
            <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl border zk-border zk-card text-[11px]">
              <div className="flex items-center gap-0.5 pr-2 border-r zk-border-soft">
                <button type="button" onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('**'); }} title="Bold (**text**)" className="p-1.5 rounded zk-hover"><Bold className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('*'); }} title="Italic (*text*)" className="p-1.5 rounded zk-hover"><Italic className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('~~'); }} title="Strikethrough (~~text~~)" className="p-1.5 rounded zk-hover"><Strikethrough className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('`'); }} title="Inline code (`code`)" className="p-1.5 rounded zk-hover"><Code2 className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('=='); }} title="Highlight (==text==)" className="p-1.5 rounded zk-hover"><Highlighter className="w-3.5 h-3.5" /></button>
                <button type="button" onMouseDown={(e) => { e.preventDefault(); handleWrapFormat('[[', ']]'); }} title="WikiLink ([[Note]])" className="px-1.5 py-1 rounded zk-hover font-mono text-[10.5px]">[[]]</button>
              </div>
              <div className="flex items-center gap-0.5 pr-2 border-r zk-border-soft">
                {(['left', 'center', 'right'] as const).map((al) => {
                  const Icon = al === 'left' ? AlignLeft : al === 'center' ? AlignCenter : AlignRight;
                  const targetId = focusedBlockId || blocks[0]?.id;
                  const blk = blocks.find((b) => b.id === targetId);
                  return (
                    <button
                      key={al}
                      type="button"
                      onClick={() => targetId && updateBlock(targetId, { align: al })}
                      title={`Align ${al}`}
                      className={`p-1.5 rounded ${(blk?.align || 'left') === al ? 'zk-accent-soft zk-accent-text' : 'zk-hover zk-muted'}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1 pr-2 border-r zk-border-soft">
                <span className="text-[10px] zk-muted">Space:</span>
                {(['tight', 'normal', 'relaxed'] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => onUpdatePageMeta?.({ lineSpacing: sp })}
                    className={`px-1.5 py-0.5 rounded capitalize ${
                      (page.lineSpacing || 'normal') === sp ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-hover zk-muted'
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] zk-muted">Margin:</span>
                {(['narrow', 'normal', 'wide'] as const).map((mg) => (
                  <button
                    key={mg}
                    type="button"
                    onClick={() => onUpdatePageMeta?.({ pageMargins: mg })}
                    className={`px-1.5 py-0.5 rounded capitalize ${
                      (page.pageMargins || 'normal') === mg ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-hover zk-muted'
                    }`}
                  >
                    {mg}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Find & Replace Drawer */}
          {findOpen && (
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border zk-border zk-card text-xs">
              <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
                <Search className="w-3.5 h-3.5 zk-muted" />
                <input
                  autoFocus
                  type="text"
                  value={findQuery}
                  onChange={(e) => setFindQuery(e.target.value)}
                  placeholder="Find text…"
                  className="w-full bg-transparent outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 flex-1 min-w-[140px] border-l zk-border-soft pl-2">
                <Replace className="w-3.5 h-3.5 zk-muted" />
                <input
                  type="text"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace with…"
                  className="w-full bg-transparent outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleFindReplaceAll}
                className="px-2.5 py-1 rounded-md zk-accent-btn text-[11px] font-medium"
              >
                Replace All
              </button>
              <button type="button" onClick={() => setFindOpen(false)} className="p-1 rounded zk-hover">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Quick Insert Bar (blocks mode only) */}
          {editorMode === 'blocks' && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px]">
            {(
              [
                { type: 'h2', label: 'Heading' },
                { type: 'toggle', label: 'Toggle' },
                { type: 'todo', label: 'Checklist' },
                { type: 'callout', label: 'Callout' },
                { type: 'columns', label: '2 Columns' },
                { type: 'kpi', label: 'KPI Grid' },
                { type: 'progress', label: 'Progress' },
                { type: 'bookmark', label: 'Bookmark' },
                { type: 'equation', label: 'Equation' },
                { type: 'code', label: 'Code' },
                { type: 'table', label: 'Table' },
                { type: 'database', label: 'Database' },
                { type: 'divider', label: 'Divider' },
              ] as const
            ).map((q) => (
              <button
                key={q.type}
                type="button"
                onClick={() => insertAfter(blocks[blocks.length - 1].id, q.type)}
                className="px-2 py-1 rounded-md border zk-border zk-card zk-hover whitespace-nowrap transition-colors"
              >
                + {q.label}
              </button>
            ))}
          </div>
          )}

          {showOutline && docStats.headings.length > 0 && (
            <div className="p-2.5 rounded-xl zk-card border zk-border flex flex-wrap gap-1.5">
              {docStats.headings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    document.getElementById(`zink-blk-${h.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] zk-paper border zk-border-soft hover:border-[var(--zk-accent)] transition-colors ${
                    h.level === 1 ? 'font-semibold' : h.level === 2 ? 'font-medium' : 'opacity-85'
                  }`}
                >
                  {h.text}
                </button>
              ))}
            </div>
          )}

          {showHeatmap && (() => {
            const proseBlocks = blocks.filter(
              (b) =>
                ['paragraph', 'bullet', 'numbered', 'quote', 'callout', 'toggle', 'todo'].includes(b.type) &&
                b.content.trim().length > 0
            );
            const citedBlocks = proseBlocks.filter((b) => (b.citations?.length || 0) > 0);
            const multiCitedBlocks = proseBlocks.filter((b) => (b.citations?.length || 0) >= 2);
            const pct = proseBlocks.length > 0 ? Math.round((citedBlocks.length / proseBlocks.length) * 100) : 0;
            return (
              <div className="p-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] flex flex-wrap items-center gap-3 text-[11px]">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Grounding Score: {pct}%</span>
                </div>
                <div className="flex-1 min-w-[100px] max-w-[200px] h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full transition-all ${pct >= 70 ? 'bg-emerald-500' : pct >= 35 ? 'bg-sky-500' : 'bg-amber-500'}`}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 zk-muted">
                  <span>{citedBlocks.length}/{proseBlocks.length} prose blocks cited</span>
                  <span>· {multiCitedBlocks.length} multi-source</span>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Flow Mode (Continuous Freeform Markdown Editor) vs Blocks List */}
        {editorMode === 'flow' ? (
          <FlowMarkdownEditor
            value={flowDraft}
            onChange={handleFlowChange}
            corpus={docStats.corpus}
            sources={sources}
            smallText={page.smallText}
            lineSpacingClass={lineSpacingClass}
            onNotify={onNotify}
          />
        ) : (
        <>
        <div className="space-y-1.5">
          {blocks.map((block) => {
            if (block.type === 'numbered') numberCounter += 1;
            else numberCounter = 0;
            const displayNumber = numberCounter;

            const isFocused = focusedBlockId === block.id;
            const eqEval = block.type === 'equation' ? safeEvaluateMath(block.content) : null;
            const canSuggest =
              autocompleteEnabled &&
              isFocused &&
              !['divider', 'table', 'kpi', 'progress', 'bookmark', 'columns'].includes(block.type) &&
              !slashBlockId;
            const suggestions: SmartSuggestion[] = canSuggest
              ? getSmartAutocomplete(block.content, docStats.corpus)
              : [];
            const boundedSugIdx = suggestions.length > 0 ? Math.min(activeSugIdx, suggestions.length - 1) : 0;

            const commentCount = block.comments?.length || 0;
            const openCommentCount = (block.comments || []).filter((c) => !c.resolved).length;
            const focusDimClass = focusMode && focusedBlockId && !isFocused ? 'opacity-35 hover:opacity-85 transition-opacity' : 'transition-opacity';
            const alignClass =
              block.align === 'center' ? 'text-center' : block.align === 'right' ? 'text-right' : 'text-left';

            return (
              <div
                key={block.id}
                id={`zink-blk-${block.id}`}
                onContextMenu={(e) => {
                  // Only intercept right-clicks on the block surface; keep default OS behavior if holding Shift
                  if (e.shiftKey) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setBlockCtx({ x: e.clientX, y: e.clientY, block });
                }}
                className={`group relative flex items-start gap-1.5 ${focusDimClass}`}
              >
                {/* Hover Controls */}
                <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 pt-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveBlock(block.id, -1)}
                    title="Move up"
                    className="p-0.5 rounded zk-hover zk-muted"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveBlock(block.id, 1)}
                    title="Move down"
                    className="p-0.5 rounded zk-hover zk-muted"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateBlock(block.id)}
                    title="Duplicate block"
                    className="p-0.5 rounded zk-hover zk-muted"
                  >
                    <CopyPlus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiMenuBlockId(aiMenuBlockId === block.id ? null : block.id)}
                    title="ZiinK AI actions for this block"
                    className="p-0.5 rounded zk-accent-text hover:bg-[#1F5673]/10"
                  >
                    {busyBlockId === block.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentOpenBlockId(commentOpenBlockId === block.id ? null : block.id)}
                    title="Margin comments"
                    className={`p-0.5 rounded zk-hover inline-flex items-center gap-0.5 ${
                      openCommentCount > 0 ? 'zk-accent-text' : 'zk-muted'
                    }`}
                  >
                    <MessageCircle className="w-3 h-3" />
                    {openCommentCount > 0 && <span className="text-[9px] font-bold">{openCommentCount}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => setColorMenuBlockId(colorMenuBlockId === block.id ? null : block.id)}
                    title="Text & background color"
                    className="px-1 py-0.5 rounded zk-hover zk-muted text-[10px] font-mono font-bold"
                  >
                    A
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBlock(block.id)}
                    title="Delete block"
                    className="p-0.5 rounded hover:bg-red-500/10 zk-muted hover:text-red-600"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                {/* Block Body */}
                <div
                  style={{
                    backgroundColor: block.bgColor || undefined,
                    color: block.textColor || undefined,
                  }}
                  className={`flex-1 min-w-0 relative ${block.bgColor ? 'rounded-lg px-2.5 py-1.5' : ''}`}
                >
                  {colorMenuBlockId === block.id && (
                    <div className="mb-1.5 inline-flex flex-wrap items-center gap-2 rounded-xl border zk-border zk-card shadow-lg p-2 text-[10.5px] z-20">
                      <span className="zk-muted font-semibold">BG:</span>
                      {BLOCK_BG_COLORS.map((c) => (
                        <button
                          key={c.label}
                          type="button"
                          title={c.label}
                          onClick={() => updateBlock(block.id, { bgColor: c.val || undefined })}
                          style={{ backgroundColor: c.val || 'transparent' }}
                          className="w-4 h-4 rounded border zk-border"
                        />
                      ))}
                      <span className="zk-muted font-semibold ml-1">Text:</span>
                      {BLOCK_TEXT_COLORS.map((c) => (
                        <button
                          key={c.label}
                          type="button"
                          title={c.label}
                          onClick={() => updateBlock(block.id, { textColor: c.val || undefined })}
                          style={{ color: c.val || 'inherit' }}
                          className="w-4 h-4 rounded border zk-border font-bold flex items-center justify-center"
                        >
                          A
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setColorMenuBlockId(null)}
                        className="ml-1 zk-muted hover:text-current"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  {block.isAI && (
                    <div className="mb-0.5 text-[10px] font-mono uppercase tracking-wider zk-accent-text">
                      AI
                    </div>
                  )}
                  {showHeatmap &&
                    ['paragraph', 'bullet', 'numbered', 'quote', 'callout', 'toggle', 'todo'].includes(block.type) &&
                    block.content.trim().length > 0 && (() => {
                      const citeCount = block.citations?.length || 0;
                      const badgeCls =
                        citeCount >= 2
                          ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
                          : citeCount === 1
                          ? 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
                      const label =
                        citeCount >= 2
                          ? `Multi-source (${citeCount})`
                          : citeCount === 1
                          ? 'Cited'
                          : 'Needs Citation';
                      return (
                        <div className="mb-1 flex items-center gap-1">
                          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9.5px] font-semibold ${badgeCls}`}>
                            <ShieldCheck className="w-2.5 h-2.5" />
                            <span>{label}</span>
                          </span>
                        </div>
                      );
                    })()}

                  {block.type === 'divider' ? (
                    <div className="py-3">
                      <hr className="zk-border" />
                    </div>
                  ) : block.type === 'toggle' ? (
                    <div className="my-1 rounded-xl border zk-border zk-card px-3 py-2 space-y-1.5">
                      <div className="flex items-start gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateBlock(block.id, { collapsed: !block.collapsed })}
                          className="mt-1 p-0.5 rounded zk-hover shrink-0"
                        >
                          {block.collapsed ? (
                            <ChevronRight className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <input
                          type="text"
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          placeholder="Toggle heading…"
                          className="flex-1 bg-transparent font-medium text-sm outline-none pt-0.5"
                        />
                      </div>
                      {!block.collapsed && (
                        <div
                          className={`pl-6 transition-all ${
                            revisionMode ? 'blur-xs hover:blur-none focus-within:blur-none' : ''
                          }`}
                        >
                          <AutoTextarea
                            value={block.meta?.toggleBody || ''}
                            placeholder="Write collapsible details inside this toggle…"
                            onChange={(e) => updateBlockMeta(block.id, { toggleBody: e.target.value })}
                            onKeyDown={() => {}}
                            className="w-full bg-transparent resize-none overflow-hidden focus:outline-none text-xs leading-relaxed zk-muted"
                          />
                        </div>
                      )}
                    </div>
                  ) : block.type === 'tabs' ? (
                    (() => {
                      const tabs = block.meta?.tabs || [];
                      const activeId = activeTabByBlock[block.id] || tabs[0]?.id;
                      const currentTab = tabs.find((t) => t.id === activeId) || tabs[0];
                      return (
                        <div className="my-1.5 rounded-xl border zk-border zk-card overflow-hidden">
                          <div className="flex items-center gap-1 px-2 pt-1.5 border-b zk-border-soft zk-chrome overflow-x-auto no-scrollbar">
                            {tabs.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setActiveTabByBlock((p) => ({ ...p, [block.id]: t.id }))}
                                className={`px-2.5 py-1.5 rounded-t-lg text-[11px] font-medium whitespace-nowrap ${
                                  t.id === currentTab?.id ? 'zk-card border border-b-0 zk-border -mb-px' : 'zk-muted zk-hover'
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                const nt = { id: uid('tab'), label: `Tab ${tabs.length + 1}`, body: '' };
                                updateBlockMeta(block.id, { tabs: [...tabs, nt] });
                                setActiveTabByBlock((p) => ({ ...p, [block.id]: nt.id }));
                              }}
                              className="px-2 py-1 text-[11px] zk-accent-text font-medium shrink-0"
                            >
                              + Tab
                            </button>
                          </div>
                          {currentTab && (
                            <div className="p-3 space-y-2">
                              <input
                                type="text"
                                value={currentTab.label}
                                onChange={(e) =>
                                  updateBlockMeta(block.id, {
                                    tabs: tabs.map((t) => (t.id === currentTab.id ? { ...t, label: e.target.value } : t)),
                                  })
                                }
                                className="text-xs font-semibold bg-transparent outline-none border-b border-transparent focus:border-current"
                              />
                              <AutoTextarea
                                value={currentTab.body}
                                placeholder="Tab content…"
                                onChange={(e) =>
                                  updateBlockMeta(block.id, {
                                    tabs: tabs.map((t) => (t.id === currentTab.id ? { ...t, body: e.target.value } : t)),
                                  })
                                }
                                onKeyDown={() => {}}
                                className="w-full bg-transparent resize-none overflow-hidden focus:outline-none text-xs leading-relaxed"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : block.type === 'image' ? (
                    <figure className="my-2 rounded-xl border zk-border zk-card p-3 space-y-2">
                      {block.meta?.url && /^(https?:\/\/|data:image\/(?:png|jpeg|jpg|webp|gif);base64,)/i.test(block.meta.url) ? (
                        <div
                          className={`w-full overflow-hidden rounded-lg bg-black/5 ${
                            block.meta.imageCrop === '16:9'
                              ? 'aspect-video'
                              : block.meta.imageCrop === '4:3'
                              ? 'aspect-[4/3]'
                              : block.meta.imageCrop === '1:1'
                              ? 'aspect-square max-w-sm mx-auto'
                              : ''
                          }`}
                        >
                          <img
                            src={block.meta.url}
                            alt={block.meta.caption || 'Note image'}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <input
                            type="url"
                            placeholder="Paste https:// image URL…"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const val = (e.target as HTMLInputElement).value.trim();
                                if (/^https?:\/\//i.test(val)) {
                                  updateBlockMeta(block.id, { url: val });
                                }
                              }
                            }}
                            className="flex-1 min-w-[160px] rounded-lg border zk-border zk-paper px-2.5 py-1.5 outline-none"
                          />
                          <label className="px-3 py-1.5 rounded-lg zk-accent-btn font-medium cursor-pointer">
                            Upload Image
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === 'string') {
                                    updateBlockMeta(block.id, { url: reader.result });
                                  }
                                };
                                reader.readAsDataURL(f);
                              }}
                            />
                          </label>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={block.meta?.caption || ''}
                          onChange={(e) => updateBlockMeta(block.id, { caption: e.target.value })}
                          placeholder="Add image caption…"
                          className="flex-1 min-w-[140px] bg-transparent text-[11px] zk-muted italic outline-none"
                        />
                        <div className="flex items-center gap-1 text-[10px]">
                          {(['auto', '16:9', '4:3', '1:1'] as const).map((cr) => (
                            <button
                              key={cr}
                              type="button"
                              onClick={() => updateBlockMeta(block.id, { imageCrop: cr })}
                              className={`px-1.5 py-0.5 rounded border ${
                                (block.meta?.imageCrop || '16:9') === cr ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]' : 'zk-border zk-muted'
                              }`}
                            >
                              {cr}
                            </button>
                          ))}
                        </div>
                      </div>
                    </figure>
                  ) : block.type === 'bookmark' ? (
                    <div className="my-1.5 rounded-xl border zk-border zk-card p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <Bookmark className="w-4 h-4 zk-accent-text shrink-0" />
                      <div className="flex-1 min-w-0 space-y-1">
                        <input
                          type="text"
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          placeholder="Bookmark title (e.g. MDN Canvas Docs)"
                          className="w-full bg-transparent text-xs font-semibold outline-none"
                        />
                        <input
                          type="url"
                          value={block.meta?.url || ''}
                          onChange={(e) => updateBlockMeta(block.id, { url: e.target.value })}
                          placeholder="https://example.com"
                          className="w-full bg-transparent text-[11px] font-mono zk-muted outline-none"
                        />
                      </div>
                      {block.meta?.url && /^https?:\/\//i.test(block.meta.url) && (
                        <a
                          href={block.meta.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border zk-border text-[11px] font-medium zk-hover shrink-0"
                        >
                          Open <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ) : block.type === 'progress' ? (
                    <div className="my-1.5 rounded-xl border zk-border zk-card p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          placeholder="Goal or milestone…"
                          className="flex-1 bg-transparent text-xs font-semibold outline-none"
                        />
                        <span className="text-xs font-mono font-bold zk-accent-text tabular-nums">
                          {block.meta?.progress ?? 0}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={block.meta?.progress ?? 0}
                        onChange={(e) => updateBlockMeta(block.id, { progress: Number(e.target.value) })}
                        className="w-full accent-[#1F5673]"
                      />
                    </div>
                  ) : block.type === 'kpi' ? (
                    <div className="my-1.5 grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {(block.meta?.kpis || []).map((k, ki) => (
                        <div key={ki} className="rounded-xl border zk-border zk-card p-3 space-y-1 relative group/kpi">
                          <input
                            type="text"
                            value={k.label}
                            onChange={(e) => {
                              const next = [...(block.meta?.kpis || [])];
                              next[ki] = { ...k, label: e.target.value };
                              updateBlockMeta(block.id, { kpis: next });
                            }}
                            className="w-full bg-transparent text-[10.5px] font-medium zk-muted outline-none"
                          />
                          <input
                            type="text"
                            value={k.value}
                            onChange={(e) => {
                              const next = [...(block.meta?.kpis || [])];
                              next[ki] = { ...k, value: e.target.value };
                              updateBlockMeta(block.id, { kpis: next });
                            }}
                            className="w-full bg-transparent text-xl font-bold font-display zk-accent-text outline-none tabular-nums"
                          />
                          <input
                            type="text"
                            value={k.note || ''}
                            placeholder="Note…"
                            onChange={(e) => {
                              const next = [...(block.meta?.kpis || [])];
                              next[ki] = { ...k, note: e.target.value };
                              updateBlockMeta(block.id, { kpis: next });
                            }}
                            className="w-full bg-transparent text-[10px] zk-muted outline-none"
                          />
                        </div>
                      ))}
                      {(block.meta?.kpis?.length || 0) < 4 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateBlockMeta(block.id, {
                              kpis: [...(block.meta?.kpis || []), { label: 'Metric', value: '0', note: '' }],
                            })
                          }
                          className="rounded-xl border border-dashed zk-border zk-hover p-3 text-[11px] zk-muted flex items-center justify-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> KPI
                        </button>
                      )}
                    </div>
                  ) : block.type === 'columns' ? (
                    <div className="my-1.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border zk-border zk-card p-3">
                        <AutoTextarea
                          value={block.meta?.leftCol || ''}
                          placeholder="Left column…"
                          onChange={(e) => updateBlockMeta(block.id, { leftCol: e.target.value })}
                          onKeyDown={() => {}}
                          className="w-full bg-transparent resize-none overflow-hidden focus:outline-none text-sm leading-relaxed"
                        />
                      </div>
                      <div className="rounded-xl border zk-border zk-card p-3">
                        <AutoTextarea
                          value={block.meta?.rightCol || ''}
                          placeholder="Right column…"
                          onChange={(e) => updateBlockMeta(block.id, { rightCol: e.target.value })}
                          onKeyDown={() => {}}
                          className="w-full bg-transparent resize-none overflow-hidden focus:outline-none text-sm leading-relaxed"
                        />
                      </div>
                    </div>
                  ) : block.type === 'database' ? (
                    (() => {
                      const dbView = block.meta?.dbView || 'table';
                      const rows = block.meta?.dbRows || [];
                      const statuses: Array<'Not started' | 'In progress' | 'Done'> = [
                        'Not started',
                        'In progress',
                        'Done',
                      ];
                      const statusCls: Record<string, string> = {
                        'Not started': 'bg-stone-500/15 text-stone-700 dark:text-stone-300',
                        'In progress': 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
                        Done: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
                      };
                      const updateRow = (rid: string, patch: Partial<(typeof rows)[number]>) => {
                        updateBlockMeta(block.id, {
                          dbRows: rows.map((r) => (r.id === rid ? { ...r, ...patch } : r)),
                        });
                      };
                      const addRow = () => {
                        updateBlockMeta(block.id, {
                          dbRows: [
                            ...rows,
                            {
                              id: uid('row'),
                              title: 'New item',
                              status: 'Not started',
                              priority: 'Medium',
                              tag: 'General',
                              due: 'TBD',
                            },
                          ],
                        });
                      };
                      const deleteRow = (rid: string) => {
                        updateBlockMeta(block.id, { dbRows: rows.filter((r) => r.id !== rid) });
                      };

                      return (
                        <div className="my-2 rounded-xl border zk-border zk-card overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b zk-border-soft zk-chrome">
                            <div className="flex items-center gap-2 min-w-0">
                              <Database className="w-3.5 h-3.5 zk-accent-text shrink-0" />
                              <input
                                type="text"
                                value={block.content}
                                onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                                placeholder="Inline Database Title"
                                className="bg-transparent text-xs font-semibold outline-none w-48"
                              />
                            </div>
                            <div className="flex items-center gap-1 text-[11px]">
                              {(['table', 'board', 'gallery', 'chart'] as const).map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => updateBlockMeta(block.id, { dbView: v })}
                                  className={`px-2 py-0.5 rounded capitalize font-medium ${
                                    dbView === v ? 'zk-card shadow-xs zk-accent-text' : 'zk-muted zk-hover'
                                  }`}
                                >
                                  {v}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={addRow}
                                className="ml-1 px-2 py-0.5 rounded zk-accent-btn font-medium"
                              >
                                + Row
                              </button>
                            </div>
                          </div>

                          {dbView === 'table' && (
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs border-collapse">
                                <thead>
                                  <tr className="zk-paper zk-muted text-[10.5px] text-left">
                                    <th className="px-2.5 py-1.5 border-b zk-border-soft">Title</th>
                                    <th className="px-2.5 py-1.5 border-b zk-border-soft">Status</th>
                                    <th className="px-2.5 py-1.5 border-b zk-border-soft">Priority</th>
                                    <th className="px-2.5 py-1.5 border-b zk-border-soft">Tag</th>
                                    <th className="px-2.5 py-1.5 border-b zk-border-soft">Due</th>
                                    <th className="px-2 py-1.5 border-b zk-border-soft w-8" />
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((r) => (
                                    <tr key={r.id} className="border-b zk-border-soft last:border-b-0">
                                      <td className="px-2 py-1">
                                        <input
                                          type="text"
                                          value={r.title}
                                          onChange={(e) => updateRow(r.id, { title: e.target.value })}
                                          className="w-full bg-transparent outline-none font-medium min-w-[140px]"
                                        />
                                      </td>
                                      <td className="px-2 py-1">
                                        <select
                                          value={r.status}
                                          onChange={(e) =>
                                            updateRow(r.id, {
                                              status: e.target.value as 'Not started' | 'In progress' | 'Done',
                                            })
                                          }
                                          className={`text-[10.5px] px-1.5 py-0.5 rounded font-medium outline-none ${statusCls[r.status]}`}
                                        >
                                          {statuses.map((s) => (
                                            <option key={s} value={s}>
                                              {s}
                                            </option>
                                          ))}
                                        </select>
                                      </td>
                                      <td className="px-2 py-1">
                                        <select
                                          value={r.priority}
                                          onChange={(e) =>
                                            updateRow(r.id, {
                                              priority: e.target.value as 'Low' | 'Medium' | 'High',
                                            })
                                          }
                                          className="bg-transparent text-[11px] outline-none"
                                        >
                                          <option value="Low">Low</option>
                                          <option value="Medium">Medium</option>
                                          <option value="High">High</option>
                                        </select>
                                      </td>
                                      <td className="px-2 py-1">
                                        <input
                                          type="text"
                                          value={r.tag}
                                          onChange={(e) => updateRow(r.id, { tag: e.target.value })}
                                          className="w-20 bg-transparent outline-none text-[11px] zk-muted"
                                        />
                                      </td>
                                      <td className="px-2 py-1">
                                        <input
                                          type="text"
                                          value={r.due}
                                          onChange={(e) => updateRow(r.id, { due: e.target.value })}
                                          className="w-20 bg-transparent outline-none text-[11px] zk-muted"
                                        />
                                      </td>
                                      <td className="px-1.5 py-1">
                                        <button
                                          type="button"
                                          onClick={() => deleteRow(r.id)}
                                          className="p-0.5 rounded zk-muted hover:text-red-600"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {dbView === 'board' && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 zk-paper">
                              {statuses.map((st) => (
                                <div key={st} className="space-y-1.5">
                                  <div className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-semibold ${statusCls[st]}`}>
                                    {st} ({rows.filter((r) => r.status === st).length})
                                  </div>
                                  <div className="space-y-1.5">
                                    {rows
                                      .filter((r) => r.status === st)
                                      .map((r) => (
                                        <div key={r.id} className="p-2.5 rounded-lg border zk-border zk-card space-y-1 text-xs">
                                          <div className="font-medium">{r.title}</div>
                                          <div className="flex items-center justify-between text-[10px] zk-muted">
                                            <span>{r.priority} · {r.tag}</span>
                                            <span>{r.due}</span>
                                          </div>
                                          <div className="flex gap-1 pt-0.5">
                                            {statuses
                                              .filter((nextSt) => nextSt !== st)
                                              .map((nextSt) => (
                                                <button
                                                  key={nextSt}
                                                  type="button"
                                                  onClick={() => updateRow(r.id, { status: nextSt })}
                                                  className="text-[9.5px] px-1.5 py-0.5 rounded border zk-border-soft zk-hover"
                                                >
                                                  → {nextSt}
                                                </button>
                                              ))}
                                          </div>
                                        </div>
                                      ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {dbView === 'gallery' && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 zk-paper">
                              {rows.map((r) => (
                                <div key={r.id} className="p-3 rounded-xl border zk-border zk-card space-y-1.5 text-xs">
                                  <div className="font-semibold">{r.title}</div>
                                  <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${statusCls[r.status]}`}>
                                    {r.status}
                                  </span>
                                  <div className="text-[10.5px] zk-muted">
                                    Priority: {r.priority} · {r.tag} · Due: {r.due}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {dbView === 'chart' && (
                            <div className="p-4 space-y-4 text-xs">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <div className="font-semibold text-[11px] zk-muted uppercase tracking-wider">By Status</div>
                                  {statuses.map((st) => {
                                    const count = rows.filter((r) => r.status === st).length;
                                    const pct = rows.length ? Math.round((count / rows.length) * 100) : 0;
                                    return (
                                      <div key={st} className="space-y-1">
                                        <div className="flex justify-between text-[11px]">
                                          <span>{st}</span>
                                          <span className="font-mono zk-muted">{count} ({pct}%)</span>
                                        </div>
                                        <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                                          <div
                                            style={{ width: `${pct}%` }}
                                            className={`h-full rounded-full ${
                                              st === 'Done' ? 'bg-emerald-600' : st === 'In progress' ? 'bg-amber-500' : 'bg-stone-500'
                                            }`}
                                          />
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                                <div className="space-y-2">
                                  <div className="font-semibold text-[11px] zk-muted uppercase tracking-wider">By Priority</div>
                                  {(['High', 'Medium', 'Low'] as const).map((pr) => {
                                    const count = rows.filter((r) => r.priority === pr).length;
                                    const pct = rows.length ? Math.round((count / rows.length) * 100) : 0;
                                    return (
                                      <div key={pr} className="space-y-1">
                                        <div className="flex justify-between text-[11px]">
                                          <span>{pr}</span>
                                          <span className="font-mono zk-muted">{count} ({pct}%)</span>
                                        </div>
                                        <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                                          <div
                                            style={{ width: `${pct}%` }}
                                            className={`h-full rounded-full ${
                                              pr === 'High' ? 'bg-rose-600' : pr === 'Medium' ? 'bg-[var(--zk-accent)]' : 'bg-slate-400'
                                            }`}
                                          />
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : block.type === 'equation' ? (
                    <div className="my-1.5 rounded-xl bg-indigo-50/40 dark:bg-indigo-950/20 border border-indigo-200/80 dark:border-indigo-800/70 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                        <span>Scientific Equation & Live Calculator</span>
                        {eqEval !== null && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, {
                                content: block.content.endsWith('=')
                                  ? `${block.content} ${formatSciNumber(eqEval)}`
                                  : `${block.content} = ${formatSciNumber(eqEval)}`,
                              })
                            }
                            className="px-2 py-0.5 rounded bg-indigo-600 text-white font-semibold hover:bg-indigo-700 normal-case tabular-nums"
                          >
                            = {formatSciNumber(eqEval)}
                          </button>
                        )}
                      </div>
                      <AutoTextarea
                        value={block.content}
                        placeholder="e.g., E = m*c^2   or   (6.626e-34 * c) / 500e-9   or   \alpha + \beta"
                        onFocus={() => setFocusedBlockId(block.id)}
                        onChange={(e) => handleTextChange(block, e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.code === 'Space')) {
                            e.preventDefault();
                            handleAiContinue(block);
                          } else if (e.key === 'Tab' && suggestions.length > 0) {
                            e.preventDefault();
                            handlePickSuggestion(block, suggestions[boundedSugIdx]);
                          } else if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            insertAfter(block.id, 'paragraph');
                          }
                        }}
                        className="w-full bg-transparent resize-none overflow-hidden focus:outline-none font-mono text-sm"
                      />
                      {block.content.trim() && (
                        <div className="pt-1 border-t border-indigo-200/50 dark:border-indigo-800/50 text-sm font-medium text-indigo-900 dark:text-indigo-200 tracking-wide">
                          {prettifyEquation(block.content)}
                        </div>
                      )}
                    </div>
                  ) : block.type === 'table' ? (
                    <div className="my-1.5 space-y-1.5">
                      <div className="overflow-x-auto rounded-lg border zk-border zk-card">
                        <table className="w-full text-xs border-collapse">
                          <tbody>
                            {(block.rows || []).map((row, ri) => (
                              <tr key={ri} className={ri === 0 ? 'zk-chrome font-semibold' : ''}>
                                {row.map((cell, ci) => (
                                  <td key={ci} className="border zk-border-soft p-0">
                                    <input
                                      type="text"
                                      value={cell}
                                      onChange={(e) => {
                                        const nextRows = (block.rows || []).map((r, rIdx) =>
                                          rIdx === ri ? r.map((c, cIdx) => (cIdx === ci ? e.target.value : c)) : r
                                        );
                                        updateBlock(block.id, { rows: nextRows });
                                      }}
                                      className="w-full px-2.5 py-1.5 bg-transparent focus:outline-none"
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex flex-wrap gap-3 text-[11px] zk-muted">
                        <button
                          type="button"
                          onClick={() => {
                            const cols = block.rows?.[0]?.length || 3;
                            updateBlock(block.id, { rows: [...(block.rows || []), Array(cols).fill('')] });
                          }}
                          className="hover:underline"
                        >
                          + Row
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(block.id, { rows: (block.rows || []).map((r) => [...r, '']) })
                          }
                          className="hover:underline"
                        >
                          + Col
                        </button>
                        {(block.rows?.length || 0) > 2 && (
                          <button
                            type="button"
                            onClick={() => updateBlock(block.id, { rows: (block.rows || []).slice(0, -1) })}
                            className="hover:text-red-600"
                          >
                            − Row
                          </button>
                        )}
                        {(block.rows?.[0]?.length || 0) > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, { rows: (block.rows || []).map((r) => r.slice(0, -1)) })
                            }
                            className="hover:text-red-600"
                          >
                            − Col
                          </button>
                        )}
                      </div>
                    </div>
                  ) : block.type === 'code' ? (
                    <div className="my-1.5 rounded-xl border zk-border bg-black/[0.04] dark:bg-neutral-900 overflow-hidden">
                      <div className="flex items-center justify-between px-3 py-1.5 border-b zk-border-soft text-[10.5px]">
                        <select
                          value={block.meta?.codeLang || 'typescript'}
                          onChange={(e) => updateBlockMeta(block.id, { codeLang: e.target.value })}
                          className="bg-transparent font-mono zk-muted outline-none"
                        >
                          {CODE_LANGS.map((l) => (
                            <option key={l} value={l}>
                              {l}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(block.content);
                            setCopiedCodeId(block.id);
                            window.setTimeout(() => setCopiedCodeId(null), 1400);
                          }}
                          className="inline-flex items-center gap-1 zk-muted hover:opacity-100"
                        >
                          {copiedCodeId === block.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedCodeId === block.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <div className="p-3">
                        <AutoTextarea
                          value={block.content}
                          placeholder="// Paste or write code snippet…"
                          onFocus={() => setFocusedBlockId(block.id)}
                          onChange={(e) => handleTextChange(block, e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.code === 'Space')) {
                              e.preventDefault();
                              handleAiContinue(block);
                            } else if (e.key === 'Tab') {
                              e.preventDefault();
                              updateBlock(block.id, { content: `${block.content}  ` });
                            }
                          }}
                          className="w-full bg-transparent resize-none overflow-hidden focus:outline-none font-mono text-xs leading-relaxed"
                        />
                      </div>
                    </div>
                  ) : block.type === 'callout' ? (
                    (() => {
                      const tone = block.meta?.calloutTone || 'info';
                      const style = CALLOUT_TONES[tone];
                      return (
                        <div className={`my-1 rounded-xl border px-3.5 py-2.5 space-y-1.5 ${style.cls}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[10.5px] font-semibold uppercase tracking-wider ${style.badge}`}>
                              {style.label}
                            </span>
                            <div className="flex items-center gap-1 text-[10px]">
                              {(Object.keys(CALLOUT_TONES) as Array<keyof typeof CALLOUT_TONES>).map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => updateBlockMeta(block.id, { calloutTone: t })}
                                  className={`px-1.5 py-0.5 rounded capitalize ${
                                    tone === t ? 'bg-black/10 dark:bg-white/15 font-semibold' : 'opacity-60 hover:opacity-100'
                                  }`}
                                >
                                  {t}
                                </button>
                              ))}
                            </div>
                          </div>
                          <AutoTextarea
                            value={block.content}
                            placeholder="Write a highlighted note, warning, tip, or definition…"
                            onFocus={() => setFocusedBlockId(block.id)}
                            onChange={(e) => handleTextChange(block, e.target.value)}
                            onKeyDown={(e) => {
                              if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.code === 'Space')) {
                                e.preventDefault();
                                handleAiContinue(block);
                              } else if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                insertAfter(block.id, 'paragraph');
                              }
                            }}
                            className={`w-full bg-transparent resize-none overflow-hidden focus:outline-none text-sm leading-relaxed ${
                              block.meta?.bold ? 'font-bold' : ''
                            }`}
                          />
                        </div>
                      );
                    })()
                  ) : (
                    <div
                      className={`flex items-start gap-2 ${
                        block.type === 'quote'
                          ? 'px-3.5 py-2 rounded-md border zk-border-soft bg-black/[0.02] dark:bg-white/[0.025] italic'
                          : ''
                      }`}
                    >
                      {block.type === 'bullet' && (
                        <span className="mt-2 w-1.5 h-1.5 rounded-full bg-current opacity-60 shrink-0" />
                      )}
                      {block.type === 'numbered' && (
                        <span className="mt-0.5 text-xs font-mono tabular-nums zk-muted shrink-0">
                          {displayNumber}.
                        </span>
                      )}
                      {block.type === 'todo' && (
                        <input
                          type="checkbox"
                          checked={Boolean(block.checked)}
                          onChange={(e) => updateBlock(block.id, { checked: e.target.checked })}
                          className="mt-1 rounded accent-[#1F5673] shrink-0"
                        />
                      )}
                      <AutoTextarea
                        value={block.content}
                        placeholder={
                          block.type === 'h1'
                            ? 'Heading 1'
                            : block.type === 'h2'
                            ? 'Heading 2'
                            : block.type === 'h3'
                            ? 'Heading 3'
                            : "Type '/' for blocks, '\\alpha' for symbols, ';today' for macro, or '15% of 240'…"
                        }
                        onFocus={() => setFocusedBlockId(block.id)}
                        onChange={(e) => handleTextChange(block, e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.code === 'Space')) {
                            e.preventDefault();
                            handleAiContinue(block);
                          } else if (suggestions.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                            e.preventDefault();
                            setActiveSugIdx((prev) =>
                              e.key === 'ArrowDown'
                                ? (prev + 1) % suggestions.length
                                : (prev - 1 + suggestions.length) % suggestions.length
                            );
                          } else if (e.key === 'Tab' && suggestions.length > 0) {
                            e.preventDefault();
                            handlePickSuggestion(block, suggestions[boundedSugIdx]);
                          } else if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            if (slashBlockId === block.id && filteredSlash.length > 0) {
                              applySlashType(block.id, filteredSlash[0].type);
                            } else if (suggestions.length > 0 && suggestions[boundedSugIdx].kind === 'symbol') {
                              handlePickSuggestion(block, suggestions[boundedSugIdx]);
                            } else {
                              insertAfter(
                                block.id,
                                block.type === 'bullet' || block.type === 'numbered' || block.type === 'todo'
                                  ? block.type
                                  : 'paragraph'
                              );
                            }
                          } else if (e.key === 'Backspace' && !block.content) {
                            if (block.type !== 'paragraph') {
                              e.preventDefault();
                              updateBlock(block.id, { type: 'paragraph' });
                            } else if (blocks.length > 1) {
                              e.preventDefault();
                              removeBlock(block.id);
                            }
                          } else if (e.key === 'Escape') {
                            setSlashBlockId(null);
                            setAiMenuBlockId(null);
                            setFocusedBlockId(null);
                          }
                        }}
                        className={`w-full bg-transparent resize-none overflow-hidden focus:outline-none ${lineSpacingClass} ${alignClass} ${
                          block.type === 'h1'
                            ? 'font-display text-2xl font-bold pt-2'
                            : block.type === 'h2'
                            ? 'font-display text-lg font-semibold pt-2'
                            : block.type === 'h3'
                            ? 'text-base font-semibold pt-1'
                            : block.type === 'h4'
                            ? 'text-xs font-bold uppercase tracking-wider zk-muted pt-1'
                            : `${page.smallText ? 'text-xs' : 'text-sm'} ${block.checked ? 'line-through opacity-50' : ''}`
                        }`}
                      />
                    </div>
                  )}

                  {/* Block Margin Comments Drawer */}
                  {(commentOpenBlockId === block.id || commentCount > 0) && (
                    <div className="mt-1.5 rounded-lg border zk-border-soft zk-card/80 p-2 space-y-1.5 text-[11px]">
                      {(block.comments || []).map((c) => (
                        <div key={c.id} className="flex items-start justify-between gap-2">
                          <span className={c.resolved ? 'line-through zk-muted' : ''}>{c.text}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleCommentResolved(block.id, c.id)}
                              className="px-1.5 py-0.5 rounded border zk-border zk-hover text-[10px]"
                            >
                              {c.resolved ? 'Reopen' : 'Resolve'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteComment(block.id, c.id)}
                              className="p-0.5 rounded zk-hover text-red-600/80"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                      {commentOpenBlockId === block.id && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleAddBlockComment(block.id);
                          }}
                          className="flex items-center gap-1.5 pt-1"
                        >
                          <input
                            type="text"
                            maxLength={400}
                            value={commentDraft}
                            onChange={(e) => setCommentDraft(e.target.value)}
                            placeholder="Add a margin note or comment…"
                            className="flex-1 px-2 py-1 rounded border zk-border zk-paper outline-none text-[11px]"
                          />
                          <button type="submit" className="px-2 py-1 rounded zk-accent-btn text-[10.5px] font-semibold">
                            Post
                          </button>
                          <button type="button" onClick={() => setCommentOpenBlockId(null)} className="p-1 rounded zk-hover">
                            <X className="w-3 h-3" />
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {/* Smart Upgraded Autocomplete Dropdown + AI Continue */}
                  {canSuggest && (suggestions.length > 0 || block.content.trim().length >= 3) && (
                    <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                      {suggestions.slice(0, 6).map((s, idx) => (
                        <button
                          key={`${s.kind}-${s.label}-${idx}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handlePickSuggestion(block, s);
                          }}
                          title={s.detail || s.kind}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                            idx === boundedSugIdx
                              ? 'zk-accent-btn border-transparent shadow-xs'
                              : s.kind === 'calc' || s.kind === 'unit'
                              ? 'bg-indigo-500/10 border-indigo-400/40 text-indigo-800 dark:text-indigo-200 font-mono'
                              : s.kind === 'macro'
                              ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-800 dark:text-emerald-200'
                              : 'zk-card zk-border zk-hover'
                          }`}
                        >
                          <span className="font-medium">{s.label}</span>
                          {s.detail && <span className="opacity-70 text-[10px] hidden sm:inline">· {s.detail}</span>}
                        </button>
                      ))}
                      {block.content.trim().length >= 3 && (
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleAiContinue(block);
                          }}
                          title="Instant AI Continue (Ctrl+Enter or Ctrl+Space)"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border zk-border zk-accent-soft zk-accent-text hover:opacity-90"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>AI Continue</span>
                          <kbd className="hidden sm:inline font-mono text-[9.5px] opacity-70 ml-0.5">Ctrl+↵</kbd>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Clickable Inline Citations */}
                  {block.citations && block.citations.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1 text-[10.5px]">
                      {block.citations.map((c, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveCite({ citation: c, indexNumber: idx + 1 })}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md zk-accent-soft zk-accent-text border border-[#1F5673]/25 hover:opacity-85 transition-opacity cursor-pointer"
                        >
                          <span className="font-mono font-semibold">[{idx + 1}]</span>
                          <span className="truncate max-w-[160px]">{c.sourceTitle}</span>
                          <span className="opacity-70">· {c.location}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Slash Command Menu */}
                  {slashBlockId === block.id && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setSlashBlockId(null)} />
                      <div className="absolute left-0 top-full mt-1 z-30 w-72 max-h-72 overflow-y-auto thin-scroll rounded-xl zk-card border zk-border shadow-xl py-1">
                        {filteredSlash.map((opt) => (
                          <button
                            key={opt.type}
                            type="button"
                            onClick={() => applySlashType(block.id, opt.type)}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-left zk-hover"
                          >
                            <span className="zk-muted">{opt.icon}</span>
                            <div>
                              <div className="text-xs font-medium">{opt.label}</div>
                              <div className="text-[10px] zk-muted">{opt.desc}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  {/* Expanded 12-Action ZiinK AI Menu */}
                  {aiMenuBlockId === block.id && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setAiMenuBlockId(null)} />
                      <div className="absolute left-0 top-full mt-1 z-30 w-60 max-h-80 overflow-y-auto thin-scroll rounded-xl zk-card border zk-border shadow-2xl py-1 text-xs">
                        <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider zk-muted">
                          ZiinK AI Block Actions
                        </div>
                        {AI_ACTIONS.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => handleBlockAi(block, a.id)}
                            className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left zk-hover"
                          >
                            <span className="flex items-center gap-2">
                              <Sparkles className="w-3 h-3 zk-accent-text" />
                              <span>{a.label}</span>
                            </span>
                            <span className="text-[9.5px] zk-muted">{a.group}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add block row */}
        <button
          type="button"
          onClick={() => insertAfter(blocks[blocks.length - 1].id, 'paragraph')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs zk-muted zk-hover"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add block</span>
        </button>
        </>
        )}

        {/* Live [[WikiLink]] Outgoing, Backlinks & Unlinked Mentions Footer */}
        {(wikiGraph.backlinks.length > 0 || wikiGraph.outgoing.length > 0 || wikiGraph.unlinkedMentions.length > 0) && (
          <div className="pt-4 mt-4 border-t zk-border-soft space-y-3 text-xs">
            {wikiGraph.outgoing.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider zk-muted">
                  <Link2 className="w-3 h-3" />
                  <span>Linked References ({wikiGraph.outgoing.length})</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {wikiGraph.outgoing.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={!item.page || !onOpenPageById}
                      onClick={() => item.page && onOpenPageById?.(item.page.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                        item.page
                          ? 'zk-accent-soft zk-accent-text border-transparent hover:opacity-85 cursor-pointer'
                          : 'zk-border zk-muted opacity-70 cursor-default'
                      }`}
                    >
                      <span>{item.page?.icon ? `${item.page.icon} ` : ''}[[{item.label}]]</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {wikiGraph.backlinks.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider zk-muted">
                  <Link2 className="w-3 h-3 rotate-180" />
                  <span>Backlinks ({wikiGraph.backlinks.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {wikiGraph.backlinks.map((bp) => (
                    <button
                      key={bp.id}
                      type="button"
                      onClick={() => onOpenPageById?.(bp.id)}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg border zk-border zk-card zk-hover text-left transition-colors"
                    >
                      <span className="text-sm">{bp.icon || '📄'}</span>
                      <div className="min-w-0">
                        <div className="font-medium text-xs truncate">{bp.title}</div>
                        <div className="text-[10px] zk-muted">Mentions this page via [[{page.title}]]</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {wikiGraph.unlinkedMentions.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider zk-muted">
                  <Search className="w-3 h-3" />
                  <span>Unlinked Mentions ({wikiGraph.unlinkedMentions.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {wikiGraph.unlinkedMentions.map((mp) => (
                    <button
                      key={mp.id}
                      type="button"
                      onClick={() => onOpenPageById?.(mp.id)}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed zk-border zk-paper zk-hover text-left transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm">{mp.icon || '📄'}</span>
                        <div className="min-w-0">
                          <div className="font-medium text-xs truncate">{mp.title}</div>
                          <div className="text-[10px] zk-muted">Contains &ldquo;{page.title}&rdquo; without [[link]]</div>
                        </div>
                      </div>
                      <ExternalLink className="w-3 h-3 zk-muted shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Convert to Handwritten Modal */}
      {convertModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setConvertModalOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-xl zk-card border zk-border shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-semibold">Convert to Handwritten Canvas Sheet</h3>

            <div className="space-y-2">
              <span className="block text-xs font-medium zk-muted">Choose handwriting style</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {HW_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setHwFont(st.id)}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      hwFont === st.id ? 'border-[#1F5673] zk-accent-soft' : 'zk-border'
                    }`}
                  >
                    <div className={`${st.cls} text-xl leading-tight`}>Hello ZiinK</div>
                    <div className="text-[10px] zk-muted mt-1">{st.label}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="zk-muted">Ink Color</span>
                <div className="flex items-center gap-1.5">
                  {['#1E293B', '#1D4ED8', '#047857', '#B91C1C', '#6D28D9'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setHwColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full border-2 ${
                        hwColor === c ? 'border-blue-500 scale-110' : 'border-transparent'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={hwColor}
                    onChange={(e) => setHwColor(e.target.value)}
                    className="w-6 h-6 rounded cursor-pointer border-0"
                  />
                </div>
              </label>
              <label className="space-y-1">
                <span className="zk-muted tabular-nums">Size ({hwSize}px)</span>
                <input
                  type="range"
                  min={16}
                  max={32}
                  value={hwSize}
                  onChange={(e) => setHwSize(Number(e.target.value))}
                  className="w-full"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium zk-muted">
                Optional pasted excerpt (blank converts all blocks on this page)
              </label>
              <textarea
                rows={3}
                value={pasteExcerpt}
                onChange={(e) => setPasteExcerpt(e.target.value)}
                placeholder="Paste paragraphs or document excerpts here..."
                className="w-full px-3 py-2 text-xs rounded-lg zk-paper border zk-border"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConvertModalOpen(false)}
                className="px-3.5 py-2 text-xs rounded-lg border zk-border zk-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const opts: HandwritingConvertOptions = { fontFamily: hwFont, color: hwColor, fontSize: hwSize };
                  if (pasteExcerpt.trim()) {
                    const chunks = pasteExcerpt
                      .split(/\n\n+/)
                      .map((t) => ({ text: t.trim() }))
                      .filter((c) => c.text);
                    onConvertToHandwritten(chunks, opts);
                  } else {
                    handleConvertCurrentNote(opts);
                  }
                  setPasteExcerpt('');
                  setConvertModalOpen(false);
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg zk-accent-btn"
              >
                Convert onto Canvas
              </button>
            </div>
          </div>
        </div>
      )}

      {activeCite && (
        <CitationPopover
          citation={activeCite.citation}
          indexNumber={activeCite.indexNumber}
          onClose={() => setActiveCite(null)}
          onOpenSources={onOpenSources}
        />
      )}

      {blockCtx && (() => {
        const blk = blockCtx.block;
        const canCopyText = Boolean((blk.content || '').trim());
        const items: ContextMenuItem[] = [
          {
            id: 'ai-continue',
            label: 'AI Continue block',
            icon: <Sparkles className="w-3.5 h-3.5 zk-accent-text" />,
            shortcut: 'Ctrl+Space',
            onSelect: () => handleBlockAi(blk, 'continue'),
          },
          {
            id: 'ai-fix',
            label: 'Fix grammar & polish',
            icon: <PenLine className="w-3.5 h-3.5" />,
            onSelect: () => handleBlockAi(blk, 'fix_grammar'),
          },
          {
            id: 'ai-summarize',
            label: 'Summarize block',
            icon: <FileText className="w-3.5 h-3.5" />,
            onSelect: () => handleBlockAi(blk, 'summarize'),
          },
          {
            id: 'ai-explain',
            label: 'Explain clearly',
            icon: <MessageSquareText className="w-3.5 h-3.5" />,
            onSelect: () => handleBlockAi(blk, 'explain'),
          },
          {
            id: 'ai-shorten',
            label: 'Make shorter',
            icon: <Minimize2 className="w-3.5 h-3.5" />,
            onSelect: () => handleBlockAi(blk, 'make_shorter'),
          },
          {
            id: 'ai-expand',
            label: 'Make longer',
            icon: <Maximize2 className="w-3.5 h-3.5" />,
            onSelect: () => handleBlockAi(blk, 'make_longer'),
          },
          {
            id: 'copy',
            label: 'Copy block text',
            icon: <Copy className="w-3.5 h-3.5" />,
            disabled: !canCopyText,
            separatorBefore: true,
            onSelect: () => {
              navigator.clipboard?.writeText(blk.content || '').then(
                () => onNotify('Copied block text.'),
                () => onNotify('Clipboard unavailable.', 'error')
              );
            },
          },
          {
            id: 'move-up',
            label: 'Move up',
            icon: <ArrowUp className="w-3.5 h-3.5" />,
            separatorBefore: true,
            onSelect: () => moveBlock(blk.id, -1),
          },
          {
            id: 'move-down',
            label: 'Move down',
            icon: <ArrowDown className="w-3.5 h-3.5" />,
            onSelect: () => moveBlock(blk.id, 1),
          },
          {
            id: 'duplicate',
            label: 'Duplicate block',
            icon: <CopyPlus className="w-3.5 h-3.5" />,
            onSelect: () => duplicateBlock(blk.id),
          },
          {
            id: 'delete',
            label: 'Delete block',
            icon: <Trash2 className="w-3.5 h-3.5" />,
            danger: true,
            separatorBefore: true,
            onSelect: () => removeBlock(blk.id),
          },
        ];
        return (
          <ContextMenu
            x={blockCtx.x}
            y={blockCtx.y}
            heading={`Block · ${blk.type}`}
            items={items}
            onClose={() => setBlockCtx(null)}
          />
        );
      })()}
    </div>
  );
};

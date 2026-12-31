import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Database,
  FileText,
  Layers,
  Menu,
  Moon,
  PanelLeftOpen,
  PanelRight,
  PanelRightOpen,
  Search,
  Sparkles,
  Sun,
  Columns2,
  PenTool,
  X,
  Plus,
  HelpCircle,
  Info,
  Maximize2,
  Minimize2,
  History,
  BookOpen,
  BookMarked,
  ArrowLeftRight,
  LayoutTemplate,
  Mic,
  Network,
  Palette,
  Presentation,
  Trophy,
  Clock,
  Share2,
  BarChart3,
  Calendar,
  Inbox,
  Users,
  Volume2,
  Globe,
  FileUp,
  SquarePen,
  Undo2,
  Lock,
  Eye,
} from 'lucide-react';
import type {
  AudioOverview,
  Book,
  CanvasData,
  CanvasImageItem,
  CanvasTextItem,
  ChatMessage,
  CitationJumpTarget,
  CitationRef,
  FlashcardSet,
  GeneratedArtifact,
  HandwritingProfile,
  MindMap,
  Note,
  NoteBlock,
  Notebook,
  Page,
  PageViewMode,
  Quiz,
  SearchResultItem,
  SessionVersionDiff,
  SessionVersionEntry,
  Source,
  User,
  WorkspaceState,
} from './types/domain';
import {
  clearWorkspaceState,
  exportWorkspaceBackupSafe,
  loadWorkspaceState,
  saveWorkspaceState,
  uid,
  type SaveWorkspaceResult,
} from './services/storage';
import { createInitialWorkspace } from './services/seedData';
import { checkServerHealth } from './services/aiClient';
import { blocksToMarkdown, extractCanvasTextContext } from './services/canvasUtils';
import { extractPdfPages, openPdfFile, type ParsedPdfHandle } from './services/documentParser';
import { HierarchySidebar } from './components/HierarchySidebar';
import { InfiniteCanvas } from './components/InfiniteCanvas';
import { BlockNotesEditor, type HandwritingConvertOptions } from './components/BlockNotesEditor';
import { StudioPanel, type StudioTab } from './components/StudioPanel';
import { SearchModal } from './components/SearchModal';
import { HandwritingProfileModal } from './components/HandwritingProfileModal';
import { PdfPageRangeModal } from './components/PdfPageRangeModal';
import { BackupInfoModal } from './components/BackupInfoModal';
import { ZinkAiChat, type ZinkChatMode } from './components/ZinkAiChat';
import { ProfileModal, type ProfileEntry } from './components/ProfileModal';
import { HelpModal } from './components/HelpModal';
import { VersionHistoryModal } from './components/VersionHistoryModal';
import { DomainToolkitModal, type CanvasToolkitPayload } from './components/DomainToolkitModal';
import { WorkspaceTabBar } from './components/WorkspaceTabBar';
import { MediaPdfEditorModal } from './components/MediaPdfEditorModal';
import { TemplateGalleryModal } from './components/TemplateGalleryModal';
import { PresentationModeModal } from './components/PresentationModeModal';
import { KnowledgeGraphModal } from './components/KnowledgeGraphModal';
import { ExamSimulatorModal } from './components/ExamSimulatorModal';
import { VoiceLectureModal } from './components/VoiceLectureModal';
import { instantiateTemplateBlocks, type WorkspaceTemplate } from './services/templateGallery';
import type { DomainTemplate } from './services/scientific';
import { createHandbookBundle, HANDBOOK_BOOK_ID } from './services/handbookBook';
import { createDocsBookBundle, createTrainingGuidePage, DOCS_BOOK_ID, TRAINING_GUIDE_PAGE_ID } from './services/docsBook';
import { createShowcaseBookBundle, SHOWCASE_BOOK_ID } from './services/showcaseBook';
import { FacultyWhiteboardModal } from './components/FacultyWhiteboardModal';
import { DevPortal } from './components/DevPortal';
import { StudyHubModal } from './components/StudyHubModal';
import { ShareClassroomModal } from './components/ShareClassroomModal';
import { PWAInstallButton, OfflineIndicator } from './components/PWAInstallButton';
import { CrossBookSynthesisModal } from './components/CrossBookSynthesisModal';
import { QuickInboxModal } from './components/QuickInboxModal';
import { StudyCalendarModal } from './components/StudyCalendarModal';
import { StudyAnalyticsModal } from './components/StudyAnalyticsModal';
import { PageReaderBar } from './components/PageReaderBar';
import { CollabRoomModal } from './components/CollabRoomModal';
import { WebSearchBrowserModal } from './components/WebSearchBrowserModal';
import { CommandPaletteModal, type PaletteCommand } from './components/CommandPaletteModal';
import { ScratchpadDrawer } from './components/ScratchpadDrawer';
import { DocxEditorModal } from './components/DocxEditorModal';
import { PowerAddonsModal } from './components/PowerAddonsModal';
import { AboutModal } from './components/AboutModal';
import { formatFriendlyErrorLine } from './services/errorGuide';
import type { BibliographicRecord } from './services/citations';
import { testFirestoreConnection } from './services/firebase';
import {
  applyWorkspacePrefsToDom,
  CustomizationModal,
  loadWorkspacePrefs,
  PINNABLE_ACTION_META,
  PREFS_STORAGE_KEY,
  resolveIsDark,
  type PinnableToolbarActionId,
  type WorkspacePrefs,
} from './components/CustomizationModal';

const PROFILES_INDEX_KEY = 'zink_studio_profiles_v1';

function readProfilesIndex(): ProfileEntry[] {
  try {
    const raw = localStorage.getItem(PROFILES_INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProfileEntry[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return [
    {
      key: 'primary',
      user: {
        id: 'user_local_01',
        name: 'Guest',
        email: 'guest@ziink.studio',
        initials: 'G',
        isGuest: true,
        avatarColor: '#2563EB',
        createdAt: new Date().toISOString(),
      },
    },
  ];
}

export default function App() {
  const [activeProfileKey, setActiveProfileKey] = useState<string>('primary');
  const [profiles, setProfiles] = useState<ProfileEntry[]>(() => readProfilesIndex());
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'partial' | 'fallback' | 'error'>('saved');
  const [storageAlert, setStorageAlert] = useState<SaveWorkspaceResult | null>(null);
  const [storageBannerDismissed, setStorageBannerDismissed] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  // Default right Studio panel closed on landing so first-time users get maximum calm writing space
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('sources');
  const [chatMode, setChatMode] = useState<ZinkChatMode>('closed');
  const [allowWebSearch, setAllowWebSearch] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [focusNarrowMeasure, setFocusNarrowMeasure] = useState(true);
  const [focusInkOpacity, setFocusInkOpacity] = useState(100);
  const [docxEditorOpen, setDocxEditorOpen] = useState(false);
  const [powerAddonsOpen, setPowerAddonsOpen] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [handwritingOpen, setHandwritingOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [domainToolkitOpen, setDomainToolkitOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [presentationOpen, setPresentationOpen] = useState(false);
  const [graphModalMode, setGraphModalMode] = useState<'concepts' | 'citations' | null>(null);
  const [examOpen, setExamOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [studyHubOpen, setStudyHubOpen] = useState(false);
  const [studyHubMinimized, setStudyHubMinimized] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [crossSynthOpen, setCrossSynthOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  const [initialRoomCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const code = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
      if (code && /^[A-Z0-9-]{6,24}$/.test(code)) return code;
    } catch {
      // ignore invalid URL
    }
    return null;
  });
  const [collabOpen, setCollabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const code = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
      return Boolean(code && /^[A-Z0-9-]{6,24}$/.test(code));
    } catch {
      return false;
    }
  });
  const [browserOpen, setBrowserOpen] = useState(false);
  const [isDevRoute, setIsDevRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.pathname === '/dev' || window.location.hash === '#/dev';
  });
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [prefs, setPrefs] = useState<WorkspacePrefs>(() => loadWorkspacePrefs());
  const [citationJumpTarget, setCitationJumpTarget] = useState<CitationJumpTarget | null>(null);
  const [mediaEditorState, setMediaEditorState] = useState<{
    mode: 'pdf' | 'image';
    dataUrl?: string;
    title?: string;
    itemId?: string;
  } | null>(null);
  const [compareSurface, setCompareSurface] = useState<'notes' | 'canvas'>('notes');
  const [sessionVersions, setSessionVersions] = useState<SessionVersionEntry[]>([]);
  const lastCapturedRef = useRef<{ pages: Page[]; books: Book[]; notebooks: Notebook[]; notes: Note[]; at: number } | null>(null);
  const pendingVersionLabelRef = useRef<string | null>(null);

  const [paletteMode, setPaletteMode] = useState<'palette' | 'shortcuts' | null>(null);
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [closedTabsStack, setClosedTabsStack] = useState<string[]>([]);
  const [renameTabState, setRenameTabState] = useState<{ pageId: string; value: string } | null>(null);

  const [pendingPdf, setPendingPdf] = useState<{ handle: ParsedPdfHandle; mode: 'canvas' | 'source' } | null>(null);
  const canvasPdfInputRef = useRef<HTMLInputElement>(null);

  const [toast, setToast] = useState<{ message: string; kind: 'info' | 'error'; undoLabel?: string; onUndo?: () => void } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback(
    (message: string, kind: 'info' | 'error' = 'info', undo?: { label: string; onUndo: () => void }) => {
      setToast({ message, kind, undoLabel: undo?.label, onUndo: undo?.onUndo });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), undo ? 6500 : 3800);
    },
    []
  );

  // Load active profile workspace from IndexedDB / seed
  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await loadWorkspaceState(activeProfileKey);
      if (!active) return;
      if (saved) {
        let next = saved;
        const handbookFlag = 'zink_handbook_seeded_v1';
        const alreadySeeded = (() => {
          try { return localStorage.getItem(handbookFlag) === '1'; } catch { return false; }
        })();
        if (!alreadySeeded && !next.books.some((b) => b.id === HANDBOOK_BOOK_ID)) {
          const hb = createHandbookBundle(next.user.id);
          next = {
            ...next,
            books: [...next.books, hb.book],
            notebooks: [...next.notebooks, ...hb.notebooks],
            notes: [...next.notes, ...hb.notes],
            pages: [...next.pages, ...hb.pages],
            openTabIds: Array.from(new Set([...(next.openTabIds || (next.activePageId ? [next.activePageId] : [])), hb.pages[0].id])),
          };
          try { localStorage.setItem(handbookFlag, '1'); } catch { /* ignore */ }
        }
        const docsFlag = 'zink_docs_book_v1';
        const docsSeeded = (() => {
          try { return localStorage.getItem(docsFlag) === '1'; } catch { return false; }
        })();
        if (!docsSeeded && !next.books.some((b) => b.id === DOCS_BOOK_ID)) {
          const db = createDocsBookBundle(next.user.id);
          next = {
            ...next,
            books: [...next.books, db.book],
            notebooks: [...next.notebooks, ...db.notebooks],
            notes: [...next.notes, ...db.notes],
            pages: [...next.pages, ...db.pages],
          };
          try { localStorage.setItem(docsFlag, '1'); } catch { /* ignore */ }
        }
        const showFlag = 'zink_showcase_book_v1';
        const showSeeded = (() => {
          try { return localStorage.getItem(showFlag) === '1'; } catch { return false; }
        })();
        if (!showSeeded && !next.books.some((b) => b.id === SHOWCASE_BOOK_ID)) {
          const sb = createShowcaseBookBundle(next.user.id);
          next = {
            ...next,
            books: [...next.books, sb.book],
            notebooks: [...next.notebooks, ...sb.notebooks],
            notes: [...next.notes, ...sb.notes],
            pages: [...next.pages, ...sb.pages],
            sources: [...sb.sources, ...next.sources],
            flashcardSets: [...sb.flashcardSets, ...next.flashcardSets],
            quizzes: [...sb.quizzes, ...next.quizzes],
            mindMaps: [...sb.mindMaps, ...next.mindMaps],
            audioOverviews: [...sb.audioOverviews, ...next.audioOverviews],
          };
          try { localStorage.setItem(showFlag, '1'); } catch { /* ignore */ }
        }
        if (next.books.some((b) => b.id === DOCS_BOOK_ID) && !next.pages.some((p) => p.id === TRAINING_GUIDE_PAGE_ID)) {
          next = {
            ...next,
            pages: [...next.pages, createTrainingGuidePage(next.user.id)],
          };
        }
        if (!next.openTabIds || next.openTabIds.length === 0) {
          next = {
            ...next,
            openTabIds: next.activePageId ? [next.activePageId] : next.pages[0] ? [next.pages[0].id] : [],
          };
        }
        setWorkspace(next);
      } else {
        const entry = profiles.find((p) => p.key === activeProfileKey);
        const seed = createInitialWorkspace();
        if (entry) {
          seed.user = entry.user;
          seed.handwritingProfile = { ...seed.handwritingProfile, userId: entry.user.id };
        }
        if (!seed.books.some((b) => b.id === DOCS_BOOK_ID)) {
          const db = createDocsBookBundle(seed.user.id);
          seed.books.push(db.book);
          seed.notebooks.push(...db.notebooks);
          seed.notes.push(...db.notes);
          seed.pages.push(...db.pages);
        }
        if (!seed.books.some((b) => b.id === SHOWCASE_BOOK_ID)) {
          const sb = createShowcaseBookBundle(seed.user.id);
          seed.books.push(sb.book);
          seed.notebooks.push(...sb.notebooks);
          seed.notes.push(...sb.notes);
          seed.pages.push(...sb.pages);
          seed.sources.unshift(...sb.sources);
          seed.flashcardSets.unshift(...sb.flashcardSets);
          seed.quizzes.unshift(...sb.quizzes);
          seed.mindMaps.unshift(...sb.mindMaps);
          seed.audioOverviews.unshift(...sb.audioOverviews);
        }
        try {
          localStorage.setItem('zink_docs_book_v1', '1');
          localStorage.setItem('zink_showcase_book_v1', '1');
        } catch { /* ignore */ }
        setWorkspace(seed);
      }
    })();
    checkServerHealth()
      .then((res) => setGeminiConfigured(res.geminiConfigured))
      .catch(() => setGeminiConfigured(false));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfileKey]);

  // Persist profiles directory
  useEffect(() => {
    try {
      localStorage.setItem(PROFILES_INDEX_KEY, JSON.stringify(profiles));
    } catch {
      // ignore
    }
  }, [profiles]);

  // Listen for /dev or #/dev route changes, ?safe=1 layout recovery, and verify Firestore connectivity once on mount
  useEffect(() => {
    void testFirestoreConnection();
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('safe') === '1') {
        setZenMode(false);
        setSidebarOpen(true);
        setStudioOpen(false);
        setChatMode('closed');
        setPaletteMode(null);
        setScratchpadOpen(false);
        setMoreMenuOpen(false);
        setDocxEditorOpen(false);
        setPowerAddonsOpen(false);
        setAboutOpen(false);
        notify('Safe layout mode active — transient panels reset; your notes are untouched.');
      }
    } catch {
      // ignore invalid URL
    }
    const syncRoute = () => {
      setIsDevRoute(window.location.pathname === '/dev' || window.location.hash === '#/dev');
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, [notify]);

  // Sync Tailwind v4 .dark / .high-contrast classes & live customization CSS variables on <html>
  useEffect(() => {
    const apply = () => {
      const isDark = resolveIsDark(prefs.themePref);
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.classList.toggle('high-contrast', prefs.themePref === 'high-contrast');
      applyWorkspacePrefsToDom(prefs, isDark);
      if (workspace && workspace.theme !== (isDark ? 'dark' : 'light')) {
        setWorkspace((prev) => (prev ? { ...prev, theme: isDark ? 'dark' : 'light' } : prev));
      }
    };
    apply();
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
    if (prefs.themePref === 'system' && typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [prefs]);

  // Session Version History helpers (zero-copy structural sharing)
  const countWordsInPages = (pages: Page[]) => {
    let total = 0;
    for (const pg of pages) {
      for (const b of pg.blocks) {
        const txt = b.type === 'table' ? (b.rows || []).flat().join(' ') : b.content;
        if (txt.trim()) total += txt.trim().split(/\s+/).length;
      }
    }
    return total;
  };

  const computeDiff = (prevPages: Page[], nextPages: Page[]): SessionVersionDiff => {
    const prevMap = new Map(prevPages.map((p) => [p.id, p]));
    const nextMap = new Map(nextPages.map((p) => [p.id, p]));
    let pagesAdded = 0;
    let pagesRemoved = 0;
    let pagesChanged = 0;
    const changedPageIds: string[] = [];

    for (const [id, np] of nextMap) {
      const pp = prevMap.get(id);
      if (!pp) {
        pagesAdded += 1;
        changedPageIds.push(id);
      } else if (pp !== np && (pp.canvas.items !== np.canvas.items || pp.canvas.clouds !== np.canvas.clouds || pp.blocks !== np.blocks || pp.title !== np.title)) {
        pagesChanged += 1;
        changedPageIds.push(id);
      }
    }
    for (const id of prevMap.keys()) {
      if (!nextMap.has(id)) pagesRemoved += 1;
    }

    const prevItems = prevPages.reduce((s, p) => s + p.canvas.items.length, 0);
    const nextItems = nextPages.reduce((s, p) => s + p.canvas.items.length, 0);
    const prevBlocks = prevPages.reduce((s, p) => s + p.blocks.length, 0);
    const nextBlocks = nextPages.reduce((s, p) => s + p.blocks.length, 0);
    const wordsDelta = countWordsInPages(nextPages) - countWordsInPages(prevPages);

    return {
      pagesAdded,
      pagesRemoved,
      pagesChanged,
      canvasItemsDelta: nextItems - prevItems,
      blocksDelta: nextBlocks - prevBlocks,
      wordsDelta,
      changedPageIds,
    };
  };

  const recordVersionSnapshot = useCallback(
    (w: WorkspaceState, label: string, kind: 'auto' | 'checkpoint' | 'restore' = 'auto') => {
      const prev = lastCapturedRef.current;
      const diff = prev
        ? computeDiff(prev.pages, w.pages)
        : { pagesAdded: 0, pagesRemoved: 0, pagesChanged: 0, canvasItemsDelta: 0, blocksDelta: 0, wordsDelta: 0, changedPageIds: [] };
      const now = Date.now();
      const activePg = w.pages.find((p) => p.id === w.activePageId);
      const activeNt = w.notes.find((n) => n.id === w.activeNoteId);

      const entry: SessionVersionEntry = {
        id: uid('ver'),
        label,
        kind,
        createdAt: new Date(now).toISOString(),
        activeBookId: w.activeBookId,
        activeNoteId: w.activeNoteId,
        activePageId: w.activePageId,
        activePageTitle: activePg?.title,
        activeNoteTitle: activeNt?.title,
        diff,
        snapshot: {
          books: w.books,
          notebooks: w.notebooks,
          notes: w.notes,
          pages: w.pages,
          chatMessages: w.chatMessages,
        },
      };

      setSessionVersions((prevList) => {
        // Coalesce rapid auto-edits of same type on same page within 1.4s
        if (
          kind === 'auto' &&
          prevList.length > 0 &&
          prevList[0].kind === 'auto' &&
          prevList[0].activePageId === entry.activePageId &&
          prevList[0].label === label &&
          now - new Date(prevList[0].createdAt).getTime() < 1400
        ) {
          return [entry, ...prevList.slice(1)];
        }
        return [entry, ...prevList.slice(0, 119)];
      });
      lastCapturedRef.current = { pages: w.pages, books: w.books, notebooks: w.notebooks, notes: w.notes, at: now };
    },
    []
  );

  // Reset session history baseline when switching profiles
  useEffect(() => {
    lastCapturedRef.current = null;
    setSessionVersions([]);
  }, [activeProfileKey]);

  // Capture initial baseline & auto-save every structural/content change in session history
  useEffect(() => {
    if (!workspace) return;
    if (!lastCapturedRef.current) {
      recordVersionSnapshot(workspace, 'Session started', 'checkpoint');
      return;
    }
    const prev = lastCapturedRef.current;
    const structureChanged =
      prev.books !== workspace.books ||
      prev.notebooks !== workspace.notebooks ||
      prev.notes !== workspace.notes;
    const pagesChanged = prev.pages !== workspace.pages;

    if (!structureChanged && !pagesChanged) return;

    // Ignore pure viewport pan/zoom updates (compare item/block/cloud/pattern/title refs)
    let meaningfulPageDiff = prev.pages.length !== workspace.pages.length;
    let inferredLabel = pendingVersionLabelRef.current || 'Updated workspace';
    if (!meaningfulPageDiff && pagesChanged) {
      const prevMap = new Map(prev.pages.map((p) => [p.id, p]));
      for (const np of workspace.pages) {
        const pp = prevMap.get(np.id);
        if (!pp) {
          meaningfulPageDiff = true;
          inferredLabel = 'Added page';
          break;
        }
        if (pp.canvas.items !== np.canvas.items) {
          meaningfulPageDiff = true;
          inferredLabel =
            np.canvas.items.length > pp.canvas.items.length
              ? 'Added canvas item'
              : np.canvas.items.length < pp.canvas.items.length
              ? 'Removed canvas item'
              : 'Edited canvas';
          break;
        }
        if (pp.canvas.clouds !== np.canvas.clouds) {
          meaningfulPageDiff = true;
          inferredLabel = 'Updated ZiinK AI cloud';
          break;
        }
        if (pp.blocks !== np.blocks) {
          meaningfulPageDiff = true;
          inferredLabel =
            np.blocks.length > pp.blocks.length
              ? 'Added note block'
              : np.blocks.length < pp.blocks.length
              ? 'Removed note block'
              : 'Edited notes';
          break;
        }
        if (pp.title !== np.title || pp.canvas.pattern !== np.canvas.pattern || pp.viewMode !== np.viewMode) {
          meaningfulPageDiff = true;
          inferredLabel = pp.title !== np.title ? `Renamed page to "${np.title}"` : 'Changed page layout';
          break;
        }
      }
    }

    if (!structureChanged && !meaningfulPageDiff) return;
    const label = pendingVersionLabelRef.current || (structureChanged && !meaningfulPageDiff ? 'Updated library' : inferredLabel);
    pendingVersionLabelRef.current = null;
    recordVersionSnapshot(workspace, label, 'auto');
  }, [workspace, recordVersionSnapshot]);

  // Debounced autosave scoped to active profile key (500ms for smooth drawing/typing)
  const saveTimerRef = useRef<number | null>(null);
  const runWorkspaceSave = useCallback(async (ws: WorkspaceState, profileKey: string) => {
    setSaveState('saving');
    try {
      const res = await saveWorkspaceState(ws, profileKey);
      setSaveState(res.status);
      if (res.status === 'saved') {
        setStorageAlert(null);
        setStorageBannerDismissed(false);
      } else {
        setStorageAlert(res);
      }
    } catch (err) {
      setSaveState('error');
      setStorageAlert({
        status: 'error',
        errorCode: 'ZK-STG-QUOTA-04',
        message: err instanceof Error ? err.message : 'Browser storage could not save right now. Keep this tab open and export a JSON backup.',
        unsavedHeavyCount: 0,
        unsavedHeavyBytes: 0,
        storedNewBlobs: 0,
        savedAt: new Date().toISOString(),
      });
    }
  }, []);

  useEffect(() => {
    if (!workspace) return;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void runWorkspaceSave(workspace, activeProfileKey);
    }, 500);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [workspace, activeProfileKey, runWorkspaceSave]);

  const updateWorkspace = useCallback((updater: (prev: WorkspaceState) => WorkspaceState) => {
    setWorkspace((prev) => (prev ? updater(prev) : prev));
  }, []);

  // Global muscle-memory shortcuts: Cmd/Ctrl+K Palette, ?, Cmd/Ctrl+Shift+T reopen tab, Alt+S Scratchpad, Cmd/Ctrl+. / Shift+F Focus Mode, F2 Rename
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteMode((m) => (m === 'palette' ? null : 'palette'));
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setClosedTabsStack((stack) => {
          if (stack.length === 0) return stack;
          const next = [...stack];
          const restoreId = next.pop()!;
          updateWorkspace((w) => {
            if (!w.pages.some((p) => p.id === restoreId)) return w;
            return {
              ...w,
              activePageId: restoreId,
              openTabIds: Array.from(new Set([...(w.openTabIds || []), restoreId])),
            };
          });
          return next;
        });
      } else if ((e.metaKey || e.ctrlKey) && e.key === '.') {
        e.preventDefault();
        setZenMode((v) => !v);
      } else if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f' && !isTypingTarget(e.target)) {
        e.preventDefault();
        setZenMode((v) => !v);
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === '?' && !isTypingTarget(e.target)) {
        e.preventDefault();
        setPaletteMode((m) => (m === 'shortcuts' ? null : 'shortcuts'));
      } else if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setScratchpadOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setChatMode((m) => (m === 'closed' ? 'floating' : 'closed'));
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === '\\') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === '\\' || e.key === '|')) {
        e.preventDefault();
        setStudioOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        setDomainToolkitOpen((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        if (studyHubMinimized) {
          setStudyHubMinimized(false);
          setStudyHubOpen(true);
        } else {
          setStudyHubOpen((v) => !v);
        }
      } else if (e.key === 'Escape' && zenMode && !paletteMode && !mediaEditorState && !docxEditorOpen && !powerAddonsOpen && !aboutOpen && !customOpen && !searchOpen && !helpOpen && !historyOpen && !templatesOpen && !whiteboardOpen && !graphModalMode && !examOpen && !voiceOpen && !studyHubOpen && !shareOpen && !crossSynthOpen && !inboxOpen && !calendarOpen && !analyticsOpen && !collabOpen && !browserOpen && !backupOpen && !profileOpen && !handwritingOpen && !domainToolkitOpen && !renameTabState) {
        e.preventDefault();
        setZenMode(false);
      } else if (e.key === 'F2' && !isTypingTarget(e.target)) {
        if (workspace?.activePageId) {
          const pg = workspace.pages.find((p) => p.id === workspace.activePageId);
          if (pg) {
            e.preventDefault();
            setRenameTabState({ pageId: pg.id, value: pg.title });
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    analyticsOpen, backupOpen, browserOpen, calendarOpen, collabOpen, crossSynthOpen, customOpen,
    aboutOpen, docxEditorOpen, domainToolkitOpen, examOpen, graphModalMode, handwritingOpen, helpOpen,
    historyOpen, inboxOpen, mediaEditorState, paletteMode, powerAddonsOpen, profileOpen, renameTabState,
    searchOpen, shareOpen, studyHubMinimized, studyHubOpen, templatesOpen, updateWorkspace, voiceOpen, whiteboardOpen,
    workspace, zenMode,
  ]);

  // Active resolved hierarchy
  const activeBook = useMemo(() => {
    if (!workspace) return null;
    return workspace.books.find((b) => b.id === workspace.activeBookId) || workspace.books[0] || null;
  }, [workspace]);

  const activeNote = useMemo(() => {
    if (!workspace) return null;
    return workspace.notes.find((n) => n.id === workspace.activeNoteId) || workspace.notes[0] || null;
  }, [workspace]);

  const activeNotebook = useMemo(() => {
    if (!workspace || !activeNote) return null;
    return workspace.notebooks.find((nb) => nb.id === activeNote.notebookId) || null;
  }, [workspace, activeNote]);

  const activePage = useMemo(() => {
    if (!workspace) return null;
    return (
      workspace.pages.find((p) => p.id === workspace.activePageId) ||
      (activeNote ? workspace.pages.find((p) => p.noteId === activeNote.id) : undefined) ||
      workspace.pages[0] ||
      null
    );
  }, [workspace, activeNote]);

  const notePages = useMemo(() => {
    if (!workspace || !activeNote) return [];
    return workspace.pages.filter((p) => p.noteId === activeNote.id);
  }, [workspace, activeNote]);

  const bookSources = useMemo(() => {
    if (!workspace || !activeBook) return [];
    return workspace.sources.filter((s) => s.bookId === activeBook.id);
  }, [workspace, activeBook]);

  const bookArtifacts = useMemo(() => {
    if (!workspace || !activeBook) return [];
    return workspace.artifacts.filter((a) => a.bookId === activeBook.id);
  }, [workspace, activeBook]);

  const bookFlashcardSets = useMemo(() => {
    if (!workspace || !activeBook) return [];
    return workspace.flashcardSets.filter((f) => f.bookId === activeBook.id);
  }, [workspace, activeBook]);

  const bookQuizzes = useMemo(() => {
    if (!workspace || !activeBook) return [];
    return workspace.quizzes.filter((q) => q.bookId === activeBook.id);
  }, [workspace, activeBook]);

  const bookMindMaps = useMemo(() => {
    if (!workspace || !activeBook) return [];
    return workspace.mindMaps.filter((m) => m.bookId === activeBook.id);
  }, [workspace, activeBook]);

  const bookAudioOverviews = useMemo(() => {
    if (!workspace || !activeBook) return [];
    return workspace.audioOverviews.filter((a) => a.bookId === activeBook.id);
  }, [workspace, activeBook]);

  const noteTextContext = useMemo(() => {
    if (!activePage) return '';
    return blocksToMarkdown(activePage.blocks);
  }, [activePage]);

  const canvasTextContext = useMemo(() => {
    if (!activePage) return '';
    return extractCanvasTextContext(activePage.canvas.items);
  }, [activePage]);

  // Hierarchy CRUD & Multi-Tab Actions
  const appendOpenTab = (w: WorkspaceState, pageId: string | null | undefined): string[] => {
    const base = w.openTabIds && w.openTabIds.length > 0 ? w.openTabIds : w.activePageId ? [w.activePageId] : [];
    if (!pageId) return base;
    return base.includes(pageId) ? base : [...base, pageId];
  };

  const handleSelectBook = (bookId: string) => {
    updateWorkspace((w) => {
      const nb = w.notebooks.find((x) => x.bookId === bookId);
      const n = nb ? w.notes.find((x) => x.notebookId === nb.id) : w.notes.find((x) => x.bookId === bookId);
      const p = n ? w.pages.find((x) => x.noteId === n.id) : undefined;
      return {
        ...w,
        activeBookId: bookId,
        activeNotebookId: nb?.id || null,
        activeNoteId: n?.id || w.activeNoteId,
        activePageId: p?.id || w.activePageId,
        openTabIds: appendOpenTab(w, p?.id || w.activePageId),
      };
    });
  };

  const handleSelectNote = (noteId: string) => {
    const now = new Date().toISOString();
    updateWorkspace((w) => {
      const note = w.notes.find((n) => n.id === noteId);
      if (!note) return w;
      const page = w.pages.find((p) => p.noteId === noteId);
      return {
        ...w,
        notes: w.notes.map((n) => (n.id === noteId ? { ...n, lastOpenedAt: now } : n)),
        activeBookId: note.bookId,
        activeNotebookId: note.notebookId,
        activeNoteId: note.id,
        activePageId: page?.id || w.activePageId,
        openTabIds: appendOpenTab(w, page?.id || w.activePageId),
      };
    });
  };

  const handleSelectPage = (pageId: string) => {
    updateWorkspace((w) => {
      const page = w.pages.find((p) => p.id === pageId);
      if (!page) return w;
      return {
        ...w,
        activeBookId: page.bookId,
        activeNotebookId: page.notebookId,
        activeNoteId: page.noteId,
        activePageId: page.id,
        openTabIds: appendOpenTab(w, page.id),
      };
    });
  };

  const handleCloseTab = (pageId: string) => {
    setClosedTabsStack((prev) => [...prev.slice(-19), pageId]);
    updateWorkspace((w) => {
      const open = (w.openTabIds || []).filter((id) => w.pages.some((p) => p.id === id));
      if (open.length <= 1) return w;
      const idx = open.indexOf(pageId);
      const nextOpen = open.filter((id) => id !== pageId);
      let nextActiveId = w.activePageId;
      if (w.activePageId === pageId) {
        nextActiveId = nextOpen[Math.max(0, idx - 1)] || nextOpen[0];
      }
      const nextPage = w.pages.find((p) => p.id === nextActiveId);
      return {
        ...w,
        openTabIds: nextOpen,
        pinnedTabIds: (w.pinnedTabIds || []).filter((id) => id !== pageId),
        activeBookId: nextPage?.bookId || w.activeBookId,
        activeNotebookId: nextPage?.notebookId || w.activeNotebookId,
        activeNoteId: nextPage?.noteId || w.activeNoteId,
        activePageId: nextActiveId,
      };
    });
  };

  const handleCloseAllTabs = () => {
    if (!workspace) return;
    const pinnedSet = new Set(workspace.pinnedTabIds || []);
    const open = (workspace.openTabIds || []).filter((id) => workspace.pages.some((p) => p.id === id));
    const closable = open.filter((id) => !pinnedSet.has(id));
    if (closable.length === 0) return;
    const previousOpen = [...open];
    const previousActive = workspace.activePageId;
    const remaining = open.filter((id) => pinnedSet.has(id));
    const keepIds = remaining.length > 0 ? remaining : [open[0]];
    const actuallyClosed = open.filter((id) => !keepIds.includes(id));
    if (actuallyClosed.length === 0) return;

    setClosedTabsStack((prev) => [...prev, ...actuallyClosed].slice(-25));
    updateWorkspace((w) => {
      const nextActive = keepIds.includes(w.activePageId || '') ? w.activePageId : keepIds[0];
      const nextPage = w.pages.find((p) => p.id === nextActive);
      return {
        ...w,
        openTabIds: keepIds,
        activeBookId: nextPage?.bookId || w.activeBookId,
        activeNotebookId: nextPage?.notebookId || w.activeNotebookId,
        activeNoteId: nextPage?.noteId || w.activeNoteId,
        activePageId: nextActive,
      };
    });
    notify(`Closed ${actuallyClosed.length} unpinned tab(s).`, 'info', {
      label: 'Undo',
      onUndo: () => {
        updateWorkspace((w) => ({
          ...w,
          openTabIds: previousOpen.filter((id) => w.pages.some((p) => p.id === id)),
          activePageId: previousActive,
        }));
      },
    });
  };

  const handleReopenClosedTab = () => {
    if (!workspace || closedTabsStack.length === 0) return;
    const nextStack = [...closedTabsStack];
    while (nextStack.length > 0) {
      const candidate = nextStack.pop()!;
      if (workspace.pages.some((p) => p.id === candidate)) {
        setClosedTabsStack(nextStack);
        handleSelectPage(candidate);
        notify('Reopened closed tab.');
        return;
      }
    }
    setClosedTabsStack([]);
  };

  const handleRenameTab = (pageId: string) => {
    const pg = workspace?.pages.find((p) => p.id === pageId);
    if (!pg) return;
    setRenameTabState({ pageId: pg.id, value: pg.title });
  };

  const handleCopyTabLink = (pageId: string) => {
    const url = `${window.location.origin}/?page=${encodeURIComponent(pageId)}`;
    navigator.clipboard
      ?.writeText(url)
      .then(() => notify('Copied page link to clipboard.'))
      .catch(() => notify('Could not copy link.', 'error'));
  };

  const handleTogglePinTab = (pageId: string) => {
    updateWorkspace((w) => {
      const pinned = w.pinnedTabIds || [];
      return {
        ...w,
        pinnedTabIds: pinned.includes(pageId)
          ? pinned.filter((id) => id !== pageId)
          : [...pinned, pageId],
      };
    });
  };

  const createBook = (title: string, description: string, accentColor = '#2563EB') => {
    const now = new Date().toISOString();
    const bookId = uid('book');
    const nbId = uid('nb');
    const noteId = uid('note');
    const pageId = uid('page');
    pendingVersionLabelRef.current = `Created Book "${title}"`;
    updateWorkspace((w) => {
      const book: Book = {
        id: bookId,
        ownerId: w.user.id,
        title,
        description,
        accentColor,
        isFavorite: false,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
      };
      const nb: Notebook = {
        id: nbId,
        bookId,
        ownerId: w.user.id,
        title: 'General Notebook',
        description: '',
        isFavorite: false,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
      };
      const note: Note = {
        id: noteId,
        bookId,
        notebookId: nbId,
        ownerId: w.user.id,
        title: 'First Note',
        description: '',
        isFavorite: false,
        defaultViewMode: 'canvas',
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
      };
      const page: Page = {
        id: pageId,
        bookId,
        notebookId: nbId,
        noteId,
        ownerId: w.user.id,
        title: 'Page 1',
        viewMode: 'canvas',
        canvas: { pattern: 'dot', viewport: { x: 40, y: 40, zoom: 1 }, items: [], clouds: [] },
        blocks: [{ id: uid('blk'), type: 'paragraph', content: '' }],
        recognizedTextIndex: '',
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...w,
        books: [...w.books, book],
        notebooks: [...w.notebooks, nb],
        notes: [...w.notes, note],
        pages: [...w.pages, page],
        activeBookId: bookId,
        activeNotebookId: nbId,
        activeNoteId: noteId,
        activePageId: pageId,
      };
    });
    notify(`Created Book "${title}".`);
  };

  const createNotebook = (bookId: string, title: string) => {
    const now = new Date().toISOString();
    const nbId = uid('nb');
    const noteId = uid('note');
    const pageId = uid('page');
    updateWorkspace((w) => ({
      ...w,
      notebooks: [
        ...w.notebooks,
        { id: nbId, bookId, ownerId: w.user.id, title, description: '', isFavorite: false, createdAt: now, updatedAt: now, lastOpenedAt: now },
      ],
      notes: [
        ...w.notes,
        { id: noteId, bookId, notebookId: nbId, ownerId: w.user.id, title: 'Untitled Note', description: '', isFavorite: false, defaultViewMode: 'canvas', createdAt: now, updatedAt: now, lastOpenedAt: now },
      ],
      pages: [
        ...w.pages,
        {
          id: pageId,
          bookId,
          notebookId: nbId,
          noteId,
          ownerId: w.user.id,
          title: 'Page 1',
          viewMode: 'canvas',
          canvas: { pattern: 'dot', viewport: { x: 40, y: 40, zoom: 1 }, items: [], clouds: [] },
          blocks: [{ id: uid('blk'), type: 'paragraph', content: '' }],
          recognizedTextIndex: '',
          createdAt: now,
          updatedAt: now,
        },
      ],
      activeBookId: bookId,
      activeNotebookId: nbId,
      activeNoteId: noteId,
      activePageId: pageId,
    }));
  };

  const createNote = (bookId: string, notebookId: string, title: string) => {
    const now = new Date().toISOString();
    const noteId = uid('note');
    const pageId = uid('page');
    updateWorkspace((w) => ({
      ...w,
      notes: [
        ...w.notes,
        { id: noteId, bookId, notebookId, ownerId: w.user.id, title, description: '', isFavorite: false, defaultViewMode: 'canvas', createdAt: now, updatedAt: now, lastOpenedAt: now },
      ],
      pages: [
        ...w.pages,
        {
          id: pageId,
          bookId,
          notebookId,
          noteId,
          ownerId: w.user.id,
          title: 'Page 1',
          viewMode: 'canvas',
          canvas: { pattern: 'dot', viewport: { x: 40, y: 40, zoom: 1 }, items: [], clouds: [] },
          blocks: [{ id: uid('blk'), type: 'paragraph', content: '' }],
          recognizedTextIndex: '',
          createdAt: now,
          updatedAt: now,
        },
      ],
      activeBookId: bookId,
      activeNotebookId: notebookId,
      activeNoteId: noteId,
      activePageId: pageId,
    }));
  };

  const createPage = (noteId: string, title: string) => {
    const now = new Date().toISOString();
    const pageId = uid('page');
    updateWorkspace((w) => {
      const note = w.notes.find((n) => n.id === noteId);
      if (!note) return w;
      return {
        ...w,
        pages: [
          ...w.pages,
          {
            id: pageId,
            bookId: note.bookId,
            notebookId: note.notebookId,
            noteId,
            ownerId: w.user.id,
            title,
            viewMode: activePage?.viewMode || 'canvas',
            canvas: { pattern: 'dot', viewport: { x: 40, y: 40, zoom: 1 }, items: [], clouds: [] },
            blocks: [{ id: uid('blk'), type: 'paragraph', content: '' }],
            recognizedTextIndex: '',
            createdAt: now,
            updatedAt: now,
          },
        ],
        activePageId: pageId,
        openTabIds: appendOpenTab(w, pageId),
      };
    });
  };

  const renameEntity = (
    kind: 'book' | 'notebook' | 'note' | 'page',
    id: string,
    title: string,
    description?: string,
    accentColor?: string
  ) => {
    const now = new Date().toISOString();
    pendingVersionLabelRef.current = `Updated ${kind} "${title}"`;
    updateWorkspace((w) => {
      if (kind === 'book') {
        return {
          ...w,
          books: w.books.map((b) =>
            b.id === id
              ? {
                  ...b,
                  title,
                  description: description ?? b.description,
                  accentColor: accentColor ?? b.accentColor,
                  updatedAt: now,
                }
              : b
          ),
        };
      }
      if (kind === 'notebook') {
        return { ...w, notebooks: w.notebooks.map((b) => (b.id === id ? { ...b, title, description: description ?? b.description, updatedAt: now } : b)) };
      }
      if (kind === 'note') {
        return { ...w, notes: w.notes.map((b) => (b.id === id ? { ...b, title, description: description ?? b.description, updatedAt: now } : b)) };
      }
      return { ...w, pages: w.pages.map((p) => (p.id === id ? { ...p, title, updatedAt: now } : p)) };
    });
  };

  const duplicateEntity = (kind: 'book' | 'notebook' | 'note' | 'page', id: string) => {
    const now = new Date().toISOString();
    updateWorkspace((w) => {
      if (kind === 'page') {
        const orig = w.pages.find((p) => p.id === id);
        if (!orig) return w;
        const nid = uid('page');
        return {
          ...w,
          pages: [...w.pages, { ...JSON.parse(JSON.stringify(orig)), id: nid, title: `${orig.title} (Copy)`, createdAt: now, updatedAt: now }],
          activePageId: nid,
        };
      }
      if (kind === 'note') {
        const orig = w.notes.find((n) => n.id === id);
        if (!orig) return w;
        const nid = uid('note');
        const origPages = w.pages.filter((p) => p.noteId === id);
        const dupPages = origPages.map((p) => ({
          ...JSON.parse(JSON.stringify(p)),
          id: uid('page'),
          noteId: nid,
          createdAt: now,
          updatedAt: now,
        }));
        return {
          ...w,
          notes: [...w.notes, { ...orig, id: nid, title: `${orig.title} (Copy)`, createdAt: now, updatedAt: now }],
          pages: [...w.pages, ...dupPages],
          activeNoteId: nid,
          activePageId: dupPages[0]?.id || w.activePageId,
        };
      }
      if (kind === 'notebook') {
        const orig = w.notebooks.find((n) => n.id === id);
        if (!orig) return w;
        const nid = uid('nb');
        return {
          ...w,
          notebooks: [...w.notebooks, { ...orig, id: nid, title: `${orig.title} (Copy)`, createdAt: now, updatedAt: now }],
        };
      }
      const orig = w.books.find((b) => b.id === id);
      if (!orig) return w;
      return {
        ...w,
        books: [...w.books, { ...orig, id: uid('book'), title: `${orig.title} (Copy)`, createdAt: now, updatedAt: now }],
      };
    });
    notify(`Duplicated ${kind}.`);
  };

  const toggleFavorite = (kind: 'book' | 'notebook' | 'note', id: string) => {
    updateWorkspace((w) => {
      if (kind === 'book') return { ...w, books: w.books.map((b) => (b.id === id ? { ...b, isFavorite: !b.isFavorite } : b)) };
      if (kind === 'notebook') return { ...w, notebooks: w.notebooks.map((b) => (b.id === id ? { ...b, isFavorite: !b.isFavorite } : b)) };
      return { ...w, notes: w.notes.map((b) => (b.id === id ? { ...b, isFavorite: !b.isFavorite } : b)) };
    });
  };

  const deleteEntity = (kind: 'book' | 'notebook' | 'note' | 'page', id: string) => {
    updateWorkspace((w) => {
      let books = w.books;
      let notebooks = w.notebooks;
      let notes = w.notes;
      let pages = w.pages;
      let sources = w.sources;

      if (kind === 'book') {
        books = books.filter((b) => b.id !== id);
        notebooks = notebooks.filter((n) => n.bookId !== id);
        notes = notes.filter((n) => n.bookId !== id);
        pages = pages.filter((p) => p.bookId !== id);
        sources = sources.filter((s) => s.bookId !== id);
      } else if (kind === 'notebook') {
        notebooks = notebooks.filter((n) => n.id !== id);
        notes = notes.filter((n) => n.notebookId !== id);
        pages = pages.filter((p) => p.notebookId !== id);
      } else if (kind === 'note') {
        notes = notes.filter((n) => n.id !== id);
        pages = pages.filter((p) => p.noteId !== id);
      } else {
        pages = pages.filter((p) => p.id !== id);
      }

      const nextNote = notes.find((n) => n.id === w.activeNoteId) || notes[0] || null;
      const nextPage = pages.find((p) => p.id === w.activePageId) || (nextNote ? pages.find((p) => p.noteId === nextNote.id) : pages[0]) || null;

      return {
        ...w,
        books,
        notebooks,
        notes,
        pages,
        sources,
        activeBookId: nextNote?.bookId || books[0]?.id || null,
        activeNotebookId: nextNote?.notebookId || notebooks[0]?.id || null,
        activeNoteId: nextNote?.id || null,
        activePageId: nextPage?.id || null,
      };
    });
    notify(`Deleted ${kind}.`);
  };

  // Active Page Mutators
  const updateActiveCanvas = useCallback(
    (next: CanvasData, extraRecognizedText?: string) => {
      if (!activePage) return;
      const now = new Date().toISOString();
      updateWorkspace((w) => ({
        ...w,
        pages: w.pages.map((p) =>
          p.id === activePage.id
            ? {
                ...p,
                canvas: next,
                recognizedTextIndex: extraRecognizedText ?? p.recognizedTextIndex,
                updatedAt: now,
              }
            : p
        ),
      }));
    },
    [activePage, updateWorkspace]
  );

  const updateActiveBlocks = useCallback(
    (blocks: NoteBlock[]) => {
      if (!activePage) return;
      const now = new Date().toISOString();
      updateWorkspace((w) => ({
        ...w,
        pages: w.pages.map((p) => (p.id === activePage.id ? { ...p, blocks, updatedAt: now } : p)),
      }));
    },
    [activePage, updateWorkspace]
  );

  const setActiveViewMode = (mode: PageViewMode) => {
    if (!activePage) return;
    updateWorkspace((w) => ({
      ...w,
      comparePageId: null,
      pages: w.pages.map((p) => (p.id === activePage.id ? { ...p, viewMode: mode } : p)),
    }));
  };

  const updatePageCanvasById = useCallback(
    (pageId: string, next: CanvasData, extraRecognizedText?: string) => {
      const now = new Date().toISOString();
      updateWorkspace((w) => ({
        ...w,
        pages: w.pages.map((p) =>
          p.id === pageId
            ? { ...p, canvas: next, recognizedTextIndex: extraRecognizedText ?? p.recognizedTextIndex, updatedAt: now }
            : p
        ),
      }));
    },
    [updateWorkspace]
  );

  const updatePageBlocksById = useCallback(
    (pageId: string, blocks: NoteBlock[]) => {
      const now = new Date().toISOString();
      updateWorkspace((w) => ({
        ...w,
        pages: w.pages.map((p) => (p.id === pageId ? { ...p, blocks, updatedAt: now } : p)),
      }));
    },
    [updateWorkspace]
  );

  const updatePageMetaById = useCallback(
    (
      pageId: string,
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
    ) => {
      const now = new Date().toISOString();
      updateWorkspace((w) => ({
        ...w,
        pages: w.pages.map((p) => (p.id === pageId ? { ...p, ...patch, updatedAt: now } : p)),
      }));
    },
    [updateWorkspace]
  );

  const handleSetComparePageId = useCallback(
    (pageId: string | null) => {
      updateWorkspace((w) => ({ ...w, comparePageId: pageId }));
    },
    [updateWorkspace]
  );

  const handleSwapComparePages = useCallback(() => {
    if (!workspace || !activePage || !workspace.comparePageId) return;
    const targetId = workspace.comparePageId;
    updateWorkspace((w) => ({
      ...w,
      activePageId: targetId,
      comparePageId: activePage.id,
      openTabIds: Array.from(new Set([...(w.openTabIds || []), targetId])),
    }));
  }, [workspace, activePage, updateWorkspace]);

  // Convert Typed Notes / Excerpt -> Handwritten Canvas Items with selectable style
  const handleConvertToHandwritten = (
    textBlocks: Array<{ text: string; isHeading?: boolean }>,
    options?: HandwritingConvertOptions
  ) => {
    if (!activePage || !workspace) return;
    const profile = workspace.handwritingProfile;
    const chosenFont = options?.fontFamily || profile.fontFamily;
    const chosenColor =
      options?.color || (workspace.theme === 'dark' ? '#E2E8F0' : profile.preferredInkColor);
    const baseSize = options?.fontSize || 20;
    const startX = 64;
    let curY = 64;
    const maxZ = activePage.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
    if (activePage.canvas.items.length > 0) {
      let maxBottom = 0;
      for (const it of activePage.canvas.items) {
        if (it.kind !== 'stroke') maxBottom = Math.max(maxBottom, it.y + it.h);
      }
      if (maxBottom > 0) curY = Math.max(curY, maxBottom + 48);
    }

    const newItems: CanvasTextItem[] = textBlocks.map((tb, idx) => {
      const fontSize = tb.isHeading ? Math.round(baseSize * 1.35) : baseSize;
      const lines = Math.max(1, Math.ceil(tb.text.length / 54));
      const height = Math.max(38, lines * (fontSize * 1.42) + 12);
      const item: CanvasTextItem = {
        id: uid('hwtxt'),
        kind: 'text',
        x: startX,
        y: curY,
        w: 640,
        h: height,
        text: tb.text,
        color: chosenColor,
        bgColor: 'transparent',
        fontSize,
        isHandwritten: true,
        handwritingFont: chosenFont,
        zIndex: maxZ + idx + 1,
      };
      curY += height + 10;
      return item;
    });

    updateWorkspace((w) => ({
      ...w,
      pages: w.pages.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              viewMode: 'canvas',
              canvas: {
                ...p.canvas,
                pattern: p.canvas.pattern === 'blank' ? 'ruled' : p.canvas.pattern,
                items: [...p.canvas.items, ...newItems],
              },
              recognizedTextIndex: `${p.recognizedTextIndex} ${textBlocks.map((t) => t.text).join(' ')}`.trim(),
            }
          : p
      ),
    }));
    notify(`Converted ${newItems.length} block(s) to ${chosenFont} handwriting on Canvas.`);
  };

  const handleSendOcrToNotes = (text: string) => {
    if (!activePage) return;
    const newBlocks: NoteBlock[] = text
      .split(/\n+/)
      .filter((l) => l.trim())
      .map((line) => ({ id: uid('blk'), type: 'paragraph', content: line.trim(), isAI: true }));
    if (newBlocks.length === 0) return;
    updateWorkspace((w) => ({
      ...w,
      pages: w.pages.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
              blocks: [...p.blocks, ...newBlocks],
            }
          : p
      ),
    }));
  };

  const handlePinChatToCanvas = (text: string, citations?: CitationRef[]) => {
    if (!activePage) return;
    const maxZ = activePage.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
    const item: CanvasTextItem = {
      id: uid('chatpin'),
      kind: 'text',
      x: 120 - activePage.canvas.viewport.x,
      y: 120 - activePage.canvas.viewport.y,
      w: 320,
      h: 140,
      text,
      color: workspace?.theme === 'dark' ? '#E2E8F0' : '#0F172A',
      bgColor: workspace?.theme === 'dark' ? 'rgba(30,58,138,0.22)' : 'rgba(239,246,255,0.95)',
      fontSize: 13,
      isAI: true,
      citations,
      zIndex: maxZ + 1,
    };
    updateWorkspace((w) => ({
      ...w,
      pages: w.pages.map((p) =>
        p.id === activePage.id
          ? { ...p, viewMode: p.viewMode === 'notes' ? 'hybrid' : p.viewMode, canvas: { ...p.canvas, items: [...p.canvas.items, item] } }
          : p
      ),
    }));
    notify('Pinned ZiinK AI note to Canvas.');
  };

  // PDF Page-Range Import (Canvas or Source)
  const triggerCanvasPdfFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const handle = await openPdfFile(file);
      setPendingPdf({ handle, mode: 'canvas' });
    } catch (err) {
      notify(formatFriendlyErrorLine(err, 'pdf'), 'error');
    }
  };

  const handleOpenPdfSourceImport = async (file: File) => {
    try {
      const handle = await openPdfFile(file);
      setPendingPdf({ handle, mode: 'source' });
    } catch (err) {
      notify(formatFriendlyErrorLine(err, 'pdf'), 'error');
    }
  };

  const confirmPdfImport = async (selectedPages: number[], alsoAddAsSource: boolean) => {
    if (!pendingPdf || !workspace || !activeBook) return;
    const { handle, mode } = pendingPdf;
    setPendingPdf(null);
    notify(`Extracting ${selectedPages.length} PDF page(s)...`);

    try {
      const res = await extractPdfPages(handle.doc, selectedPages, mode === 'canvas', 920);
      const now = new Date().toISOString();
      const rangeLabel = selectedPages.length > 6 ? `${selectedPages[0]}–${selectedPages[selectedPages.length - 1]}` : selectedPages.join(', ');
      const sourceId = uid('src');

      if (mode === 'source' || alsoAddAsSource) {
        const newSrc: Source = {
          id: sourceId,
          ownerId: workspace.user.id,
          bookId: activeBook.id,
          title: handle.fileName,
          kind: 'pdf',
          origin: handle.fileName,
          status: 'ready',
          selected: true,
          chunks: res.chunks,
          rawText: res.rawText,
          pageCount: handle.pageCount,
          selectedPagesLabel: rangeLabel,
          createdAt: now,
          updatedAt: now,
        };
        updateWorkspace((w) => ({ ...w, sources: [newSrc, ...w.sources] }));
      }

      if (mode === 'canvas' && activePage) {
        const maxZ = activePage.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
        let curY = 48;
        const pdfItems = res.pages.map((pg, idx) => {
          const w = Math.min(680, pg.width);
          const h = Math.round((w / Math.max(1, pg.width)) * pg.height);
          const item = {
            id: uid('pdfimg'),
            kind: 'image' as const,
            x: 80,
            y: curY,
            w,
            h,
            dataUrl: pg.dataUrl,
            title: handle.fileName,
            pageNumber: pg.pageNumber,
            sourceId: alsoAddAsSource ? sourceId : undefined,
            zIndex: maxZ + idx + 1,
          };
          curY += h + 32;
          return item;
        });

        updateWorkspace((w) => ({
          ...w,
          pages: w.pages.map((p) =>
            p.id === activePage.id
              ? {
                  ...p,
                  canvas: {
                    ...p.canvas,
                    items: [...p.canvas.items, ...pdfItems],
                  },
                }
              : p
          ),
        }));
        notify(`Placed ${pdfItems.length} PDF page(s) on canvas.`);
      } else {
        notify(`Imported ${res.chunks.length} PDF page(s) as source.`);
      }
    } catch (err) {
      notify(formatFriendlyErrorLine(err, 'pdf'), 'error');
    }
  };

  // Search Navigation
  const handleSearchNavigate = (item: SearchResultItem) => {
    if (item.kind === 'source') {
      handleSelectBook(item.bookId);
      setStudioTab('sources');
      setStudioOpen(true);
      return;
    }
    if (item.pageId) {
      handleSelectPage(item.pageId);
      if (item.kind === 'block') setActiveViewMode('notes');
      if (item.kind === 'canvas') setActiveViewMode('canvas');
    } else if (item.noteId) {
      handleSelectNote(item.noteId);
    } else {
      handleSelectBook(item.bookId);
    }
  };

  const handleInsertArtifactToNote = (title: string, markdown: string, citations: CitationRef[]) => {
    if (!activePage) return;
    const newBlocks: NoteBlock[] = [
      { id: uid('blk'), type: 'h2', content: title, isAI: true },
      { id: uid('blk'), type: 'paragraph', content: markdown, isAI: true, citations },
    ];
    updateWorkspace((w) => ({
      ...w,
      pages: w.pages.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
              blocks: [...p.blocks, ...newBlocks],
            }
          : p
      ),
    }));
    notify('Inserted generated artifact into note.');
  };

  const handleLoadCuratedNotebook = (presetId: 'biology' | 'algorithms' | 'macro') => {
    const presets: Record<typeof presetId, { title: string; accent: string; desc: string; noteTitle: string; body: string }> = {
      biology: {
        title: 'Cellular Biology 101',
        accent: '#2F6F4E',
        desc: 'Curated starter notebook covering ATP synthesis, membranes, and gene expression.',
        noteTitle: 'ATP & Oxidative Phosphorylation',
        body: 'Oxidative phosphorylation couples electron transport (Complexes I–IV) to a proton gradient across the inner mitochondrial membrane. ATP synthase converts proton-motive force into ~26–28 ATP per glucose molecule.',
      },
      algorithms: {
        title: 'Algorithms & Complexity',
        accent: '#2563EB',
        desc: 'Curated starter notebook covering Big-O, graph traversal, and dynamic programming.',
        noteTitle: 'Dynamic Programming Fundamentals',
        body: 'Dynamic programming solves problems exhibiting optimal substructure and overlapping subproblems. Compare top-down memoization (recursive caching) with bottom-up tabulation (iterative DP tables).',
      },
      macro: {
        title: 'Macroeconomics Seminar',
        accent: '#9A5B13',
        desc: 'Curated starter notebook covering monetary policy, inflation, and GDP growth.',
        noteTitle: 'IS-LM & Monetary Transmission',
        body: 'Central banks influence aggregate demand via short-term policy rates, affecting real interest rates, investment, exchange rates, and expectations. Balance inflation targeting against employment stability.',
      },
    };
    const p = presets[presetId];
    const now = new Date().toISOString();
    const bookId = uid('book');
    const nbId = uid('nb');
    const noteId = uid('note');
    const pageId = uid('page');
    const srcId = uid('src');
    updateWorkspace((w) => ({
      ...w,
      books: [
        ...w.books,
        { id: bookId, ownerId: w.user.id, title: p.title, description: p.desc, accentColor: p.accent, isFavorite: false, createdAt: now, updatedAt: now, lastOpenedAt: now },
      ],
      notebooks: [
        ...w.notebooks,
        { id: nbId, bookId, ownerId: w.user.id, title: 'Core Lectures', description: '', isFavorite: false, createdAt: now, updatedAt: now, lastOpenedAt: now },
      ],
      notes: [
        ...w.notes,
        { id: noteId, bookId, notebookId: nbId, ownerId: w.user.id, title: p.noteTitle, description: '', isFavorite: false, defaultViewMode: 'notes', createdAt: now, updatedAt: now, lastOpenedAt: now },
      ],
      pages: [
        ...w.pages,
        {
          id: pageId,
          bookId,
          notebookId: nbId,
          noteId,
          ownerId: w.user.id,
          title: p.noteTitle,
          viewMode: 'notes',
          canvas: { pattern: 'dot', viewport: { x: 40, y: 40, zoom: 1 }, items: [], clouds: [] },
          blocks: [
            { id: uid('blk'), type: 'h2', content: p.noteTitle },
            { id: uid('blk'), type: 'callout', content: p.desc, meta: { calloutTone: 'info' } },
            { id: uid('blk'), type: 'paragraph', content: p.body },
          ],
          recognizedTextIndex: '',
          createdAt: now,
          updatedAt: now,
        },
      ],
      sources: [
        {
          id: srcId,
          ownerId: w.user.id,
          bookId,
          title: `${p.title} — Primer`,
          kind: 'txt',
          origin: 'Curated Library',
          status: 'ready',
          selected: true,
          rawText: p.body,
          chunks: [{ id: uid('ch'), label: 'Section 1', text: p.body }],
          createdAt: now,
          updatedAt: now,
        },
        ...w.sources,
      ],
      activeBookId: bookId,
      activeNotebookId: nbId,
      activeNoteId: noteId,
      activePageId: pageId,
      openTabIds: appendOpenTab(w, pageId),
    }));
    setShareOpen(false);
    notify(`Loaded curated notebook "${p.title}".`);
  };

  if (!workspace) {
    return (
      <div className="h-[100dvh] flex items-center justify-center bg-[#F7F8FA] dark:bg-[#0E1117] text-sm text-neutral-500">
        Loading ZiinK Studio...
      </div>
    );
  }

  // Standalone Developer & AI Admin Portal — completely isolated from end-user UI at /
  if (isDevRoute) {
    return (
      <DevPortal
        workspace={workspace}
        onExitDev={() => {
          window.history.pushState({}, '', '/');
          setIsDevRoute(false);
        }}
      />
    );
  }

  return (
    <div className="print-root h-[100dvh] w-full max-w-full flex flex-col overflow-hidden zk-app">
      <input ref={canvasPdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={triggerCanvasPdfFile} />

      {/* Clean, Spacious, Responsive Top Bar (hidden in True Focus Mode) */}
      {!zenMode && (
      <header className="h-12 shrink-0 flex items-center justify-between gap-2 px-2.5 sm:px-4 zk-chrome border-b no-print">
        {/* Left: Sidebar + Brand + Subtle Breadcrumb */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle Library sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => activeBook && handleSelectBook(activeBook.id)}
            className="font-display font-bold text-sm sm:text-[15px] tracking-tight text-neutral-900 dark:text-neutral-50 whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
          >
            ZiinK<span className="hidden sm:inline"> Studio</span>
          </button>

          {activeBook && (
            <button
              type="button"
              onClick={() => handleSelectBook(activeBook.id)}
              title={[activeBook.title, activeNotebook?.title, activeNote?.title, activePage?.title].filter(Boolean).join(' › ')}
              className="hidden lg:inline-flex items-center gap-1.5 text-[11px] zk-muted hover:text-current transition-colors max-w-[360px] xl:max-w-[440px] pl-2 ml-0.5 border-l zk-border-soft min-w-0"
            >
              <span
                style={{ backgroundColor: activeBook.accentColor || '#2563EB' }}
                className="w-1.5 h-1.5 rounded-full shrink-0"
              />
              <span className="truncate max-w-[110px]">{activeBook.title}</span>
              {activeNotebook && (
                <>
                  <span className="opacity-40 shrink-0">›</span>
                  <span className="hidden xl:inline truncate max-w-[110px]">{activeNotebook.title}</span>
                </>
              )}
              {activeNote && (
                <>
                  <span className="hidden xl:inline opacity-40 shrink-0">›</span>
                  <span className="truncate max-w-[130px] text-neutral-700 dark:text-neutral-200 font-medium">{activeNote.title}</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Right: Primary Controls + User-Pinned Toolbar Buttons */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {prefs.pinnedToolbarActions.map((actionId: PinnableToolbarActionId) => {
            const meta = PINNABLE_ACTION_META[actionId];
            if (!meta) return null;
            const iconMap: Record<PinnableToolbarActionId, React.ComponentType<{ className?: string }>> = {
              study_hub: Clock,
              toolkit: Sparkles,
              teach: Presentation,
              templates: LayoutTemplate,
              voice: Mic,
              graph: Network,
              exam: Trophy,
              share: Share2,
            };
            const runMap: Record<PinnableToolbarActionId, () => void> = {
              study_hub: () => {
                setStudyHubMinimized(false);
                setStudyHubOpen(true);
              },
              toolkit: () => setDomainToolkitOpen(true),
              teach: () => setWhiteboardOpen(true),
              templates: () => setTemplatesOpen(true),
              voice: () => setVoiceOpen(true),
              graph: () => setGraphModalMode('concepts'),
              exam: () => setExamOpen(true),
              share: () => setShareOpen(true),
            };
            const Icon = iconMap[actionId];
            return (
              <button
                key={actionId}
                type="button"
                onClick={runMap[actionId]}
                title={meta.label}
                aria-label={meta.label}
                className="hidden md:flex h-8 items-center gap-1.5 px-2.5 rounded-lg border zk-border zk-card zk-hover text-xs font-medium whitespace-nowrap"
              >
                <Icon className="w-3.5 h-3.5 zk-accent-text shrink-0" />
                <span className="hidden lg:inline">{meta.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search workspace"
            title="Search across Books, notes & PDFs (Cmd/Ctrl+K opens Command Palette)"
            className="flex h-8 items-center gap-2 px-2 sm:px-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50/80 dark:bg-neutral-900/80 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">Search</span>
          </button>

          <button
            type="button"
            onClick={() => setChatMode((m) => (m === 'closed' ? 'floating' : 'closed'))}
            aria-label="Toggle ZiinK AI Chat"
            title="ZiinK AI Chat (⌘J)"
            className={`flex h-8 items-center gap-1.5 px-2 sm:px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              chatMode !== 'closed'
                ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                : 'border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <span className="font-mono font-bold text-blue-600 dark:text-blue-400">⌘</span>
            <span className="hidden sm:inline">ZiinK AI</span>
          </button>

          <button
            type="button"
            onClick={() => setStudioOpen((v) => !v)}
            aria-label="Toggle Studio panel"
            title="Research Studio (Flashcards, Mind Map, Audio, Quiz)"
            className={`flex h-8 items-center gap-1.5 px-2 sm:px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              studioOpen
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            {studioOpen ? <PanelRight className="w-3.5 h-3.5 shrink-0" /> : <Sparkles className="w-3.5 h-3.5 shrink-0" />}
            <span className="hidden sm:inline">Studio</span>
          </button>

          <PWAInstallButton variant="header" />

          {/* Categorized Tools & Settings Menu (All Screen Sizes) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              aria-label="Open Tool Deck"
              title="ZiinK Tool Deck — all tools, teaching & settings"
              className={`group flex h-8 items-center gap-1.5 rounded-lg border px-2 transition-all ${
                moreMenuOpen
                  ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]/40 shadow-xs'
                  : 'zk-border zk-hover'
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid grid-cols-2 gap-[2.5px] transition-transform duration-200 ${
                  moreMenuOpen ? 'rotate-45 scale-105' : 'group-hover:rotate-12'
                }`}
              >
                <span className="h-[5px] w-[5px] rounded-[1.5px] bg-current opacity-85" />
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--zk-accent)]" />
                <span className="h-[5px] w-[5px] rounded-[1.5px] bg-current opacity-55" />
                <span className="h-[5px] w-[5px] rounded-[1.5px] bg-current opacity-85" />
              </span>
              <span className="hidden md:inline text-[11px] font-medium tracking-tight">Deck</span>
            </button>
            {moreMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMoreMenuOpen(false)} />
                <div className="fixed right-2 top-13 sm:absolute sm:right-0 sm:top-10 z-50 w-64 max-w-[calc(100vw-1rem)] max-h-[82dvh] overflow-y-auto thin-scroll rounded-xl border zk-border zk-card shadow-2xl p-1.5 text-xs">
                  {[
                    {
                      heading: 'Write & Capture',
                      items: [
                        { label: 'Quick-Capture Inbox', icon: Inbox, run: () => setInboxOpen(true) },
                        { label: 'Voice Lecture Mode', icon: Mic, run: () => setVoiceOpen(true) },
                        { label: 'Templates Gallery', icon: LayoutTemplate, run: () => setTemplatesOpen(true) },
                        { label: 'Formula Toolkit (Σ)', icon: Sparkles, run: () => setDomainToolkitOpen(true) },
                        {
                          label: readerOpen ? 'Hide Read-Aloud Reader' : 'Read Aloud (Audio Reader)',
                          icon: Volume2,
                          run: () => {
                            if (!activePage) {
                              notify('Open a page first to read it aloud.', 'error');
                              return;
                            }
                            setReaderOpen((v) => !v);
                          },
                        },
                      ],
                    },
                    {
                      heading: 'Documents & Media',
                      items: [
                        { label: 'PDF & Image Studio', icon: FileUp, run: () => setMediaEditorState({ mode: 'pdf', title: activePage?.title || 'Document' }) },
                        { label: 'Word (.docx) Editor', icon: FileText, run: () => setDocxEditorOpen(true) },
                        { label: 'Faculty Whiteboard (Teach)', icon: Presentation, run: () => setWhiteboardOpen(true) },
                        { label: 'Web & YouTube Browser', icon: Globe, run: () => setBrowserOpen(true) },
                      ],
                    },
                    {
                      heading: 'Study & Practice',
                      items: [
                        {
                          label: 'Study Hub (Timer & Music)',
                          icon: Clock,
                          run: () => {
                            setStudyHubMinimized(false);
                            setStudyHubOpen(true);
                          },
                        },
                        { label: 'Study Calendar & Queue', icon: Calendar, run: () => setCalendarOpen(true) },
                        { label: 'Study Analytics & Drills', icon: BarChart3, run: () => setAnalyticsOpen(true) },
                        { label: 'Exam Simulator', icon: Trophy, run: () => setExamOpen(true) },
                        { label: 'Knowledge Graph', icon: Network, run: () => setGraphModalMode('concepts') },
                        { label: 'Cross-Book Synthesis', icon: Layers, run: () => setCrossSynthOpen(true) },
                      ],
                    },
                    {
                      heading: 'Share & Power Add-Ons',
                      items: [
                        { label: 'Study Rooms (Live)', icon: Users, run: () => setCollabOpen(true) },
                        { label: 'Share & Classroom LMS', icon: Share2, run: () => setShareOpen(true) },
                        { label: 'Power User Add-Ons (Locked)', icon: Lock, run: () => setPowerAddonsOpen(true) },
                      ],
                    },
                    {
                      heading: 'Workspace & System',
                      items: [
                        { label: `Version History${sessionVersions.length > 0 ? ` (${sessionVersions.length})` : ''}`, icon: History, run: () => setHistoryOpen(true) },
                        { label: 'Handwriting Profile', icon: PenTool, run: () => setHandwritingOpen(true) },
                        { label: 'Backup & Setup', icon: Database, run: () => setBackupOpen(true) },
                        { label: 'Customize Theme & Bar', icon: Palette, run: () => setCustomOpen(true) },
                        { label: zenMode ? 'Exit True Focus Mode' : 'True Focus Mode', icon: zenMode ? Minimize2 : Maximize2, run: () => setZenMode((z) => !z) },
                        {
                          label: resolveIsDark(prefs.themePref) ? 'Switch to Light Mode' : 'Switch to Dark Mode',
                          icon: resolveIsDark(prefs.themePref) ? Sun : Moon,
                          run: () =>
                            setPrefs((p) => ({
                              ...p,
                              themePref: resolveIsDark(p.themePref) ? 'light' : 'dark',
                            })),
                        },
                        { label: 'Help & Shortcuts', icon: HelpCircle, run: () => setHelpOpen(true) },
                        { label: 'About ZiinK Studio', icon: Info, run: () => setAboutOpen(true) },
                      ],
                    },
                  ].map((group, gi) => (
                    <div key={group.heading} className={gi > 0 ? 'mt-1.5 pt-1.5 border-t zk-border-soft' : ''}>
                      <div className="px-2.5 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider zk-muted">
                        {group.heading}
                      </div>
                      {group.items.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => { setMoreMenuOpen(false); item.run(); }}
                          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left zk-hover"
                        >
                          <item.icon className="w-3.5 h-3.5 zk-muted shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                  <div className="mt-1.5 pt-1.5 border-t zk-border-soft">
                    <PWAInstallButton variant="menu" />
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              setPrefs((p) => ({
                ...p,
                themePref: resolveIsDark(p.themePref) ? 'light' : 'dark',
              }))
            }
            aria-label="Toggle theme"
            title={resolveIsDark(prefs.themePref) ? 'Light mode' : 'Dark mode'}
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {resolveIsDark(prefs.themePref) ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            title={`${workspace.user.name} profile`}
            style={{ backgroundColor: workspace.user.avatarColor || '#2563EB' }}
            className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white ml-0.5 shrink-0 hover:opacity-90"
          >
            {workspace.user.initials}
          </button>
        </div>
      </header>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {!zenMode && (
          <div className="no-print contents">
            <HierarchySidebar
              workspace={workspace}
              isOpen={sidebarOpen}
              onCloseMobile={() => {
                if (window.innerWidth < 1024) setSidebarOpen(false);
              }}
              onCollapse={() => setSidebarOpen(false)}
              onSelectBook={handleSelectBook}
              onSelectNote={handleSelectNote}
              onSelectPage={handleSelectPage}
              onCreateBook={createBook}
              onCreateNotebook={createNotebook}
              onCreateNote={createNote}
              onCreatePage={createPage}
              onRenameEntity={renameEntity}
              onDuplicateEntity={duplicateEntity}
              onToggleFavorite={toggleFavorite}
              onDeleteEntity={deleteEntity}
              onOpenHandwritingProfile={() => setHandwritingOpen(true)}
              onOpenSourcesPanel={() => {
                setStudioTab('sources');
                setStudioOpen(true);
              }}
            />
          </div>
        )}

        {/* Slim edge pull-tabs for 1-click re-expanding collapsed sidebars */}
        {!zenMode && !sidebarOpen && (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Expand Library sidebar"
            title="Expand Library sidebar (Cmd/Ctrl+\)"
            className="no-print hidden lg:flex fixed left-0 top-1/2 -translate-y-1/2 z-30 items-center justify-center w-5 h-12 rounded-r-lg border border-l-0 zk-border zk-chrome/90 hover:w-7 hover:zk-accent-soft hover:zk-accent-text shadow-sm transition-all"
          >
            <PanelLeftOpen className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}

        {!zenMode && !studioOpen && activeBook && (
          <button
            type="button"
            onClick={() => setStudioOpen(true)}
            aria-label="Expand Studio panel"
            title="Expand Studio panel (Cmd/Ctrl+Shift+\)"
            className="no-print hidden lg:flex fixed right-0 top-1/2 -translate-y-1/2 z-30 items-center justify-center w-5 h-12 rounded-l-lg border border-r-0 zk-border zk-chrome/90 hover:w-7 hover:zk-accent-soft hover:zk-accent-text shadow-sm transition-all"
          >
            <PanelRightOpen className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}

        {/* Center Editor Region */}
        <main
          className="flex-1 flex flex-col min-w-0 min-h-0 zk-paper relative"
          style={{ ['--zk-ink-opacity' as string]: zenMode ? focusInkOpacity / 100 : 1 }}
        >
          {activePage ? (
            <>
              {!zenMode && (
                <WorkspaceTabBar
                  books={workspace.books}
                  notes={workspace.notes}
                  pages={workspace.pages}
                  openTabIds={workspace.openTabIds && workspace.openTabIds.length > 0 ? workspace.openTabIds : [activePage.id]}
                  pinnedTabIds={workspace.pinnedTabIds || []}
                  activePageId={activePage.id}
                  activeViewMode={activePage.viewMode}
                  comparePageId={workspace.comparePageId || null}
                  saveState={saveState}
                  onOpenStorage={() => setBackupOpen(true)}
                  onSelectTab={handleSelectPage}
                  onCloseTab={handleCloseTab}
                  onCloseAllTabs={handleCloseAllTabs}
                  onReopenClosedTab={handleReopenClosedTab}
                  closedTabCount={closedTabsStack.length}
                  onRenameTab={handleRenameTab}
                  onCopyTabLink={handleCopyTabLink}
                  onTogglePinTab={handleTogglePinTab}
                  onNewPageInActiveNote={() => {
                    if (activeNote) createPage(activeNote.id, `Page ${notePages.length + 1}`);
                  }}
                  onOpenPageInTab={handleSelectPage}
                  onChangeViewMode={setActiveViewMode}
                  onSetComparePageId={handleSetComparePageId}
                />
              )}

              {!zenMode && storageAlert && !storageBannerDismissed && (
                <div
                  role="alert"
                  className={`no-print px-3 sm:px-4 py-2 border-b text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                    storageAlert.status === 'error'
                      ? 'bg-red-500/10 border-red-400/50 text-red-800 dark:text-red-200'
                      : 'bg-amber-500/10 border-amber-400/50 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="min-w-0 flex-1 leading-snug">
                    <span className="font-mono font-semibold mr-1.5">{storageAlert.errorCode || 'ZK-STG-QUOTA-04'}</span>
                    <span>
                      {storageAlert.message || 'Local browser storage is full. Your typed notes remain safe in memory.'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const res = exportWorkspaceBackupSafe(workspace, 'full');
                        if (res.ok) {
                          notify(`Backup exported (${res.fileName}).`);
                        } else {
                          const notesRes = exportWorkspaceBackupSafe(workspace, 'notes-only');
                          if (notesRes.ok) {
                            notify('Full JSON was too large — exported Notes-Only JSON backup instead.');
                          } else {
                            notify(res.error || 'Could not export backup.', 'error');
                          }
                        }
                      }}
                      className="px-2.5 py-1 rounded-md bg-white/80 dark:bg-neutral-900/70 border border-current/25 font-semibold hover:opacity-90"
                    >
                      Export Backup
                    </button>
                    <button
                      type="button"
                      onClick={() => setBackupOpen(true)}
                      className="px-2.5 py-1 rounded-md bg-white/80 dark:bg-neutral-900/70 border border-current/25 font-medium hover:opacity-90"
                    >
                      Manage Storage
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStorageBannerDismissed(false);
                        void runWorkspaceSave(workspace, activeProfileKey);
                      }}
                      className="px-2.5 py-1 rounded-md bg-white/80 dark:bg-neutral-900/70 border border-current/25 font-medium hover:opacity-90"
                    >
                      Retry Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setStorageBannerDismissed(true)}
                      className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                      aria-label="Dismiss storage notice"
                      title="Dismiss notice"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {zenMode && (
                <div
                  className="no-print fixed top-3 right-3 z-[75] flex items-center gap-2 rounded-full border zk-border zk-card/95 backdrop-blur-md px-3 py-1.5 text-[11px] shadow-lg opacity-15 hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 motion-reduce:transition-none"
                  aria-label="Focus mode controls"
                >
                  <button
                    type="button"
                    onClick={() => setFocusNarrowMeasure((v) => !v)}
                    title="Toggle narrow editorial reading measure (72ch)"
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-colors ${
                      focusNarrowMeasure ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    {focusNarrowMeasure ? '72ch' : 'Full'}
                  </button>
                  <label className="hidden sm:inline-flex items-center gap-1.5 zk-muted" title="Dim canvas ink opacity without altering strokes">
                    <span>Ink</span>
                    <input
                      type="range"
                      min={25}
                      max={100}
                      step={5}
                      value={focusInkOpacity}
                      onChange={(e) => setFocusInkOpacity(Number(e.target.value))}
                      className="w-16 accent-[var(--zk-accent)]"
                    />
                    <span className="font-mono w-7 text-right">{focusInkOpacity}%</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setZenMode(false)}
                    className="inline-flex items-center gap-1 rounded-full zk-accent-btn px-2.5 py-0.5 font-semibold whitespace-nowrap"
                  >
                    <Minimize2 className="w-3 h-3" />
                    Exit Focus
                    <kbd className="hidden sm:inline font-mono text-[9.5px] opacity-80 ml-0.5">Esc</kbd>
                  </button>
                </div>
              )}

              {prefs.showGuides !== false && !zenMode && (
                <div className="no-print flex items-center justify-between gap-2 px-3 py-1.5 border-b zk-border-soft zk-chrome/60 text-xs overflow-x-auto thin-scroll">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => activeNote && createPage(activeNote.id, `Page ${notePages.length + 1}`)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border zk-border zk-card zk-hover whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 zk-accent-text" />
                      Blank Note
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocxEditorOpen(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border zk-border zk-card zk-hover whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 zk-accent-text" />
                      Word (.docx)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaEditorState({ mode: 'pdf', title: activePage?.title || 'Document' })}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border zk-border zk-card zk-hover whitespace-nowrap"
                    >
                      <FileUp className="w-3.5 h-3.5 zk-accent-text" />
                      PDF Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => setScratchpadOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border zk-border zk-card zk-hover whitespace-nowrap"
                    >
                      <SquarePen className="w-3.5 h-3.5 zk-accent-text" />
                      Scratchpad <kbd className="hidden sm:inline font-mono text-[10px] opacity-60">Alt+S</kbd>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBackupOpen(true)}
                      title="Personal Vault stays free, local (IndexedDB), offline-capable, and zero-login. Org & Cloud options live in Tool Deck."
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/15 whitespace-nowrap"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      Personal Vault · Local
                    </button>
                    <span className="hidden 2xl:inline text-[11px] zk-muted pl-1 whitespace-nowrap">
                      <kbd className="font-mono">⌘K</kbd> Commands · <kbd className="font-mono">?? /ask</kbd> Answer · <kbd className="font-mono">Ctrl+Enter</kbd> Continue
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, showGuides: false }))}
                    className="text-[11px] zk-muted hover:text-current whitespace-nowrap shrink-0"
                  >
                    Hide strip
                  </button>
                </div>
              )}

              {/* Active Surface (supports Dual-Note Side-by-Side Comparison Split!) */}
              {(() => {
                const comparePage =
                  workspace.comparePageId && workspace.comparePageId !== activePage.id
                    ? workspace.pages.find((p) => p.id === workspace.comparePageId) || null
                    : null;

                if (comparePage) {
                  const compareNote = workspace.notes.find((n) => n.id === comparePage.noteId);
                  return (
                    <div className="print-notes-container flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                      {/* Left Pane: Active Tab */}
                      <div className="flex-1 min-w-0 min-h-0 flex flex-col h-1/2 lg:h-full border-b lg:border-b-0 lg:border-r zk-border">
                        <div className="no-print flex items-center justify-between gap-2 px-3 py-1.5 border-b zk-border-soft zk-chrome text-[11px] shrink-0">
                          <span className="font-semibold truncate">
                            {activeNote?.title ? `${activeNote.title} / ` : ''}
                            {activePage.title}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setActiveViewMode(activePage.viewMode === 'canvas' ? 'notes' : 'canvas')
                              }
                              className="px-2 py-0.5 rounded border zk-border zk-card zk-hover"
                            >
                              {activePage.viewMode === 'canvas' ? 'Notes' : 'Canvas'}
                            </button>
                          </div>
                        </div>
                        <div className="flex-1 min-h-0">
                          {activePage.viewMode === 'canvas' ? (
                            <InfiniteCanvas
                              page={activePage}
                              sources={bookSources}
                              handwritingProfile={workspace.handwritingProfile}
                              noteTextContext={noteTextContext}
                              darkMode={workspace.theme === 'dark'}
                              onUpdateCanvas={updateActiveCanvas}
                              onSendOcrToNotes={handleSendOcrToNotes}
                              onOpenSources={(citation) => {
                                setStudioTab('sources');
                                setStudioOpen(true);
                                if (citation) {
                                  setCitationJumpTarget({
                                    sourceId: citation.sourceId,
                                    sourceTitle: citation.sourceTitle,
                                    location: citation.location,
                                    excerpt: citation.excerpt,
                                  });
                                }
                              }}
                              onOpenDomainToolkit={() => setDomainToolkitOpen(true)}
                              onOpenPdfImport={() => canvasPdfInputRef.current?.click()}
                              onOpenMediaEditor={(opts) => setMediaEditorState(opts)}
                              onNotify={notify}
                            />
                          ) : (
                            <BlockNotesEditor
                              page={activePage}
                              sources={bookSources}
                              handwritingProfile={workspace.handwritingProfile}
                              onUpdateBlocks={updateActiveBlocks}
                              onUpdatePageMeta={(patch) => updatePageMetaById(activePage.id, patch)}
                              onConvertToHandwritten={handleConvertToHandwritten}
                              onOpenSources={(citation) => {
                                setStudioTab('sources');
                                setStudioOpen(true);
                                if (citation) {
                                  setCitationJumpTarget({
                                    sourceId: citation.sourceId,
                                    sourceTitle: citation.sourceTitle,
                                    location: citation.location,
                                    excerpt: citation.excerpt,
                                  });
                                }
                              }}
                              onOpenDomainToolkit={() => setDomainToolkitOpen(true)}
                              onOpenTemplates={() => setTemplatesOpen(true)}
                              onOpenPresentation={() => setPresentationOpen(true)}
                              allPages={workspace.pages}
                              onOpenPageById={handleSelectPage}
                              onNotify={notify}
                            />
                          )}
                        </div>
                      </div>

                      {/* Right Pane: Comparison Page */}
                      <div className="no-print flex-1 min-w-0 min-h-0 flex flex-col h-1/2 lg:h-full">
                        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b zk-border-soft zk-chrome text-[11px] shrink-0">
                          <span className="font-semibold truncate zk-accent-text">
                            Comparing: {compareNote?.title ? `${compareNote.title} / ` : ''}
                            {comparePage.title}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setCompareSurface((s) => (s === 'notes' ? 'canvas' : 'notes'))}
                              className="px-2 py-0.5 rounded border zk-border zk-card zk-hover"
                            >
                              {compareSurface === 'canvas' ? 'Notes' : 'Canvas'}
                            </button>
                            <button
                              type="button"
                              onClick={handleSwapComparePages}
                              title="Swap left and right notes"
                              className="p-1 rounded border zk-border zk-card zk-hover"
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetComparePageId(null)}
                              title="Close comparison split"
                              className="p-1 rounded border zk-border zk-card zk-hover"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="flex-1 min-h-0">
                          {compareSurface === 'canvas' ? (
                            <InfiniteCanvas
                              page={comparePage}
                              sources={bookSources}
                              handwritingProfile={workspace.handwritingProfile}
                              noteTextContext={blocksToMarkdown(comparePage.blocks)}
                              darkMode={workspace.theme === 'dark'}
                              onUpdateCanvas={(next, extra) => updatePageCanvasById(comparePage.id, next, extra)}
                              onOpenDomainToolkit={() => setDomainToolkitOpen(true)}
                              onOpenPdfImport={() => canvasPdfInputRef.current?.click()}
                              onOpenMediaEditor={(opts) => setMediaEditorState(opts)}
                              onNotify={notify}
                            />
                          ) : (
                            <BlockNotesEditor
                              page={comparePage}
                              sources={bookSources}
                              handwritingProfile={workspace.handwritingProfile}
                              onUpdateBlocks={(b) => updatePageBlocksById(comparePage.id, b)}
                              onUpdatePageMeta={(patch) => updatePageMetaById(comparePage.id, patch)}
                              onConvertToHandwritten={handleConvertToHandwritten}
                              onOpenDomainToolkit={() => setDomainToolkitOpen(true)}
                              onOpenTemplates={() => setTemplatesOpen(true)}
                              onOpenPresentation={() => setPresentationOpen(true)}
                              allPages={workspace.pages}
                              onOpenPageById={handleSelectPage}
                              onNotify={notify}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="print-notes-container flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                    {(activePage.viewMode === 'canvas' || activePage.viewMode === 'hybrid') && (
                      <div
                        className={`min-w-0 min-h-0 ${
                          activePage.viewMode === 'hybrid'
                            ? 'no-print flex-1 h-1/2 lg:h-full border-b lg:border-b-0 lg:border-r border-neutral-200 dark:border-neutral-800'
                            : 'flex-1 h-full'
                        }`}
                      >
                        <InfiniteCanvas
                          page={activePage}
                          sources={bookSources}
                          handwritingProfile={workspace.handwritingProfile}
                          noteTextContext={noteTextContext}
                          darkMode={workspace.theme === 'dark'}
                          onUpdateCanvas={updateActiveCanvas}
                          onSendOcrToNotes={handleSendOcrToNotes}
                          onOpenSources={(citation) => {
                            setStudioTab('sources');
                            setStudioOpen(true);
                            if (citation) {
                              setCitationJumpTarget({
                                sourceId: citation.sourceId,
                                sourceTitle: citation.sourceTitle,
                                location: citation.location,
                                excerpt: citation.excerpt,
                              });
                            }
                          }}
                          onOpenDomainToolkit={() => setDomainToolkitOpen(true)}
                          onOpenPdfImport={() => canvasPdfInputRef.current?.click()}
                          onOpenMediaEditor={(opts) => setMediaEditorState(opts)}
                          onNotify={notify}
                        />
                      </div>
                    )}

                    {(activePage.viewMode === 'notes' || activePage.viewMode === 'hybrid') && (
                      <div
                        className={`min-w-0 min-h-0 ${
                          activePage.viewMode === 'hybrid'
                            ? 'flex-1 h-1/2 lg:h-full'
                            : zenMode && focusNarrowMeasure
                            ? 'flex-1 h-full w-full max-w-[74ch] mx-auto'
                            : 'flex-1 h-full'
                        }`}
                      >
                        <BlockNotesEditor
                          page={activePage}
                          sources={bookSources}
                          handwritingProfile={workspace.handwritingProfile}
                          onUpdateBlocks={updateActiveBlocks}
                          onUpdatePageMeta={(patch) => updatePageMetaById(activePage.id, patch)}
                          onConvertToHandwritten={handleConvertToHandwritten}
                          onOpenSources={(citation) => {
                            setStudioTab('sources');
                            setStudioOpen(true);
                            if (citation) {
                              setCitationJumpTarget({
                                sourceId: citation.sourceId,
                                sourceTitle: citation.sourceTitle,
                                location: citation.location,
                                excerpt: citation.excerpt,
                              });
                            }
                          }}
                          onOpenDomainToolkit={() => setDomainToolkitOpen(true)}
                          onOpenTemplates={() => setTemplatesOpen(true)}
                          onOpenPresentation={() => setPresentationOpen(true)}
                          allPages={workspace.pages}
                          onOpenPageById={handleSelectPage}
                          onNotify={notify}
                        />
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <p className="text-sm text-neutral-500">Select or create a Book and Note to start working.</p>
              <button
                type="button"
                onClick={() => createBook('New Research Book', '')}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Create Book
              </button>
            </div>
          )}
        </main>

        {/* Optional ZiinK AI Chat (Split View or Floating Window) */}
        <div className="no-print contents">
          <ZinkAiChat
            mode={chatMode}
            onChangeMode={setChatMode}
            messages={workspace.chatMessages || []}
            onUpdateMessages={(next: ChatMessage[]) =>
              updateWorkspace((w) => ({ ...w, chatMessages: next }))
            }
            sources={bookSources}
            noteContext={noteTextContext}
            canvasContext={canvasTextContext}
            allowWebSearch={allowWebSearch}
            onToggleWebSearch={setAllowWebSearch}
            onSendToNotes={(text, citations) =>
              handleInsertArtifactToNote('ZiinK AI Note', text, citations || [])
            }
            onSendToCanvas={handlePinChatToCanvas}
            onOpenSources={(citation) => {
              setStudioTab('sources');
              setStudioOpen(true);
              if (citation) {
                setCitationJumpTarget({
                  sourceId: citation.sourceId,
                  sourceTitle: citation.sourceTitle,
                  location: citation.location,
                  excerpt: citation.excerpt,
                });
              }
            }}
            defaultEngine={prefs.defaultAiEngine}
            activeNoteId={activePage?.id || 'workspace'}
            activeNoteTitle={activePage?.title || 'Active Note'}
            onNotify={notify}
          />
        </div>

        {/* Right Studio Panel */}
        {!zenMode && studioOpen && activeBook && (
          <div className="no-print fixed inset-y-0 right-0 z-40 w-full sm:w-auto xl:static xl:z-auto shadow-2xl xl:shadow-none">
            <StudioPanel
              activeTab={studioTab}
              onChangeTab={setStudioTab}
              bookId={activeBook.id}
              noteId={activeNote?.id}
              ownerId={workspace.user.id}
              noteContext={noteTextContext}
              sources={bookSources}
              artifacts={bookArtifacts}
              flashcardSets={bookFlashcardSets}
              quizzes={bookQuizzes}
              mindMaps={bookMindMaps}
              audioOverviews={bookAudioOverviews}
              onAddSource={(src: Source) => updateWorkspace((w) => ({ ...w, sources: [src, ...w.sources] }))}
              onUpdateSource={(id, patch) =>
                updateWorkspace((w) => ({
                  ...w,
                  sources: w.sources.map((s) => (s.id === id ? { ...s, ...patch } : s)),
                }))
              }
              onDeleteSource={(id) =>
                updateWorkspace((w) => ({ ...w, sources: w.sources.filter((s) => s.id !== id) }))
              }
              onOpenPdfSourceImport={handleOpenPdfSourceImport}
              onSaveArtifact={(a: GeneratedArtifact) =>
                updateWorkspace((w) => ({ ...w, artifacts: [a, ...w.artifacts] }))
              }
              onDeleteArtifact={(id) =>
                updateWorkspace((w) => ({ ...w, artifacts: w.artifacts.filter((a) => a.id !== id) }))
              }
              onInsertMarkdownToNote={handleInsertArtifactToNote}
              onSaveFlashcardSet={(fs: FlashcardSet) =>
                updateWorkspace((w) => ({ ...w, flashcardSets: [fs, ...w.flashcardSets] }))
              }
              onUpdateFlashcardSet={(fs: FlashcardSet) =>
                updateWorkspace((w) => ({
                  ...w,
                  flashcardSets: w.flashcardSets.map((x) => (x.id === fs.id ? fs : x)),
                }))
              }
              onSaveQuiz={(q: Quiz) => updateWorkspace((w) => ({ ...w, quizzes: [q, ...w.quizzes] }))}
              onUpdateQuiz={(q: Quiz) =>
                updateWorkspace((w) => ({ ...w, quizzes: w.quizzes.map((x) => (x.id === q.id ? q : x)) }))
              }
              onSaveMindMap={(m: MindMap) =>
                updateWorkspace((w) => ({ ...w, mindMaps: [m, ...w.mindMaps] }))
              }
              onSaveAudioOverview={(a: AudioOverview) =>
                updateWorkspace((w) => ({ ...w, audioOverviews: [a, ...w.audioOverviews] }))
              }
              citationJumpTarget={citationJumpTarget}
              onClearCitationJump={() => setCitationJumpTarget(null)}
              onOpenExamSimulator={() => setExamOpen(true)}
              onClose={() => setStudioOpen(false)}
              onNotify={notify}
            />
          </div>
        )}
      </div>

      {/* Modals */}
      {searchOpen && (
        <SearchModal
          workspace={workspace}
          onClose={() => setSearchOpen(false)}
          onNavigate={handleSearchNavigate}
          onInsertSynthesisToNotes={(title, markdown) => handleInsertArtifactToNote(title, markdown, [])}
          onOpenCitationGraph={() => setGraphModalMode('citations')}
        />
      )}

      {handwritingOpen && (
        <HandwritingProfileModal
          profile={workspace.handwritingProfile}
          userName={workspace.user.name}
          onSave={(next: HandwritingProfile) => {
            updateWorkspace((w) => ({ ...w, handwritingProfile: next }));
            notify('Handwriting profile saved.');
          }}
          onClose={() => setHandwritingOpen(false)}
          onNotify={notify}
        />
      )}

      {pendingPdf && (
        <PdfPageRangeModal
          pdf={pendingPdf.handle}
          mode={pendingPdf.mode}
          onConfirm={confirmPdfImport}
          onCancel={() => setPendingPdf(null)}
        />
      )}

      {backupOpen && (
        <BackupInfoModal
          workspace={workspace}
          geminiConfigured={geminiConfigured}
          onImportWorkspace={(next) => setWorkspace(next)}
          onUpdateWorkspace={updateWorkspace}
          onResetWorkspace={async () => {
            await clearWorkspaceState(activeProfileKey);
            const seed = createInitialWorkspace();
            seed.user = workspace.user;
            seed.handwritingProfile = { ...seed.handwritingProfile, userId: workspace.user.id };
            setWorkspace(seed);
            notify('Starter workspace restored.');
          }}
          onClose={() => setBackupOpen(false)}
          onNotify={notify}
        />
      )}

      {profileOpen && (
        <ProfileModal
          activeKey={activeProfileKey}
          activeUser={workspace.user}
          profiles={profiles}
          workspace={workspace}
          onSwitchProfile={(key) => {
            setActiveProfileKey(key);
            notify('Switched profile.');
          }}
          onCreateSignInProfile={(newUser: User, key: string) => {
            setProfiles((prev) => [...prev, { key, user: newUser }]);
            setActiveProfileKey(key);
            notify(`Signed in as ${newUser.name}.`);
          }}
          onUpdateActiveUser={(patch) => {
            updateWorkspace((w) => ({ ...w, user: { ...w.user, ...patch } }));
            setProfiles((prev) =>
              prev.map((p) => (p.key === activeProfileKey ? { ...p, user: { ...p.user, ...patch } } : p))
            );
          }}
          onSignOutToGuest={() => {
            setActiveProfileKey('primary');
            notify('Returned to Guest session.');
          }}
          onNotify={notify}
          onClose={() => setProfileOpen(false)}
        />
      )}

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
      {aboutOpen && <AboutModal onClose={() => setAboutOpen(false)} />}

      {historyOpen && (
        <VersionHistoryModal
          versions={sessionVersions}
          activePageId={activePage?.id || null}
          activeNoteId={activeNote?.id || null}
          currentPages={workspace.pages}
          onSaveCheckpoint={(label) => {
            recordVersionSnapshot(workspace, label, 'checkpoint');
            notify(`Saved checkpoint "${label}".`);
          }}
          onRestoreVersion={(entry) => {
            recordVersionSnapshot(workspace, 'Before restore backup', 'checkpoint');
            pendingVersionLabelRef.current = `Restored "${entry.label}"`;
            updateWorkspace((w) => ({
              ...w,
              books: entry.snapshot.books,
              notebooks: entry.snapshot.notebooks,
              notes: entry.snapshot.notes,
              pages: entry.snapshot.pages,
              chatMessages: entry.snapshot.chatMessages ?? w.chatMessages,
              activeBookId: entry.activeBookId || entry.snapshot.books[0]?.id || null,
              activeNoteId: entry.activeNoteId || entry.snapshot.notes[0]?.id || null,
              activePageId: entry.activePageId || entry.snapshot.pages[0]?.id || null,
            }));
            notify(`Restored version "${entry.label}".`);
          }}
          onRestoreSinglePage={(entry, pageId) => {
            const target = entry.snapshot.pages.find((p) => p.id === pageId);
            if (!target) return;
            recordVersionSnapshot(workspace, `Before restoring ${target.title}`, 'checkpoint');
            pendingVersionLabelRef.current = `Restored page "${target.title}"`;
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.some((p) => p.id === pageId)
                ? w.pages.map((p) => (p.id === pageId ? target : p))
                : [...w.pages, target],
              activePageId: pageId,
            }));
            notify(`Restored page "${target.title}".`);
          }}
          onClearHistory={() => {
            setSessionVersions((prev) => prev.slice(0, 1));
            notify('Cleared older session versions.');
          }}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      {domainToolkitOpen && (
        <DomainToolkitModal
          onInsertSymbol={(symbol) => {
            if (!activePage) return;
            if (activePage.viewMode === 'canvas') {
              const maxZ = activePage.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
              const item: CanvasTextItem = {
                id: uid('sym'),
                kind: 'text',
                x: Math.round(160 - activePage.canvas.viewport.x / Math.max(0.25, activePage.canvas.viewport.zoom)),
                y: Math.round(140 - activePage.canvas.viewport.y / Math.max(0.25, activePage.canvas.viewport.zoom)),
                w: 96,
                h: 52,
                text: symbol,
                color: workspace.theme === 'dark' ? '#E2E8F0' : '#0F172A',
                bgColor: 'transparent',
                fontSize: 28,
                zIndex: maxZ + 1,
              };
              updateWorkspace((w) => ({
                ...w,
                pages: w.pages.map((p) =>
                  p.id === activePage.id
                    ? { ...p, canvas: { ...p.canvas, items: [...p.canvas.items, item] } }
                    : p
                ),
              }));
              notify(`Placed "${symbol}" on Canvas.`);
            } else {
              updateWorkspace((w) => ({
                ...w,
                pages: w.pages.map((p) => {
                  if (p.id !== activePage.id) return p;
                  const idx = [...p.blocks].reverse().findIndex((b) => b.type !== 'divider' && b.type !== 'table');
                  if (idx === -1) {
                    return {
                      ...p,
                      blocks: [...p.blocks, { id: uid('blk'), type: 'paragraph', content: symbol }],
                    };
                  }
                  const targetIdx = p.blocks.length - 1 - idx;
                  const nextBlocks = p.blocks.map((b, i) =>
                    i === targetIdx ? { ...b, content: b.content ? `${b.content} ${symbol}` : symbol } : b
                  );
                  return { ...p, blocks: nextBlocks };
                }),
              }));
              notify(`Inserted "${symbol}" into Notes.`);
            }
          }}
          onInsertTemplateToNotes={(tpl: DomainTemplate) => {
            if (!activePage) return;
            const newBlock: NoteBlock = {
              id: uid('blk'),
              type: tpl.blockType || 'paragraph',
              content: tpl.content,
              rows: tpl.rows ? tpl.rows.map((r) => [...r]) : undefined,
            };
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
                      blocks: [...p.blocks, newBlock],
                    }
                  : p
              ),
            }));
            setDomainToolkitOpen(false);
            notify(`Added "${tpl.title}" to Notes.`);
          }}
          onInsertTemplateToCanvas={(payload: CanvasToolkitPayload) => {
            if (!activePage) return;
            const vp = activePage.canvas.viewport;
            const zoom = Math.max(0.25, vp.zoom || 1);
            const stagger = (activePage.canvas.items.length % 6) * 28;
            const textLines = payload.meta
              ? [payload.title, '', payload.content, '', `(${payload.meta})`]
              : [payload.title, '', payload.content];
            const fullText = payload.kind === 'formula' ? textLines.join('\n') : payload.content;
            const lineArr = fullText.split('\n');
            const longest = lineArr.reduce((m, l) => Math.max(m, l.length), 16);
            const cardW = Math.min(540, Math.max(290, longest * 8.2 + 52));
            const fontSize = payload.asHandwritten ? 19 : payload.kind === 'formula' ? 15 : 13.5;
            const cardH = Math.max(108, lineArr.length * (fontSize * 1.55) + 46);
            const centerX = Math.round((-vp.x + 420) / zoom - cardW / 2 + stagger);
            const centerY = Math.round((-vp.y + 260) / zoom - cardH / 2 + stagger);
            const maxZ = activePage.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);

            const item: CanvasTextItem = {
              id: uid('tpl'),
              kind: payload.kind === 'formula' ? 'sticky' : 'text',
              x: centerX,
              y: centerY,
              w: cardW,
              h: cardH,
              text: fullText,
              color:
                workspace.theme === 'dark'
                  ? payload.kind === 'formula'
                    ? '#F8FAFC'
                    : '#E2E8F0'
                  : payload.kind === 'formula'
                  ? '#102A43'
                  : '#1C1917',
              bgColor:
                payload.kind === 'formula'
                  ? workspace.theme === 'dark'
                    ? '#1E293B'
                    : '#FEF3C7'
                  : workspace.theme === 'dark'
                  ? 'rgba(15,23,42,0.9)'
                  : 'rgba(255,252,245,0.96)',
              fontSize,
              isHandwritten: Boolean(payload.asHandwritten),
              handwritingFont: payload.asHandwritten ? workspace.handwritingProfile.fontFamily : undefined,
              zIndex: maxZ + 1,
            };
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'notes' ? 'hybrid' : p.viewMode,
                      canvas: { ...p.canvas, items: [...p.canvas.items, item] },
                    }
                  : p
              ),
            }));
            setDomainToolkitOpen(false);
            notify(
              `Placed "${payload.title}" ${payload.asHandwritten ? '(handwritten) ' : ''}on Canvas center.`
            );
          }}
          onClose={() => setDomainToolkitOpen(false)}
        />
      )}

      {mediaEditorState && activePage && (
        <MediaPdfEditorModal
          initialMode={mediaEditorState.mode}
          initialImageDataUrl={mediaEditorState.dataUrl}
          initialImageTitle={mediaEditorState.title}
          initialCanvasItemId={mediaEditorState.itemId}
          onSaveImageToCanvas={(dataUrl, title, replaceItemId) => {
            const vp = activePage.canvas.viewport;
            const zoom = Math.max(0.25, vp.zoom || 1);
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) => {
                if (p.id !== activePage.id) return p;
                if (replaceItemId) {
                  return {
                    ...p,
                    canvas: {
                      ...p.canvas,
                      items: p.canvas.items.map((it) =>
                        it.id === replaceItemId && it.kind === 'image' ? { ...it, dataUrl, title } : it
                      ),
                    },
                  };
                }
                const maxZ = p.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
                const imgItem: CanvasImageItem = {
                  id: uid('img'),
                  kind: 'image',
                  x: Math.round((-vp.x + 220) / zoom),
                  y: Math.round((-vp.y + 120) / zoom),
                  w: 440,
                  h: 560,
                  dataUrl,
                  title,
                  zIndex: maxZ + 1,
                };
                return {
                  ...p,
                  viewMode: p.viewMode === 'notes' ? 'hybrid' : p.viewMode,
                  canvas: { ...p.canvas, items: [...p.canvas.items, imgItem] },
                };
              }),
            }));
          }}
          onInsertAiResultToNotes={(title, markdown, equations) => {
            const newBlocks: NoteBlock[] = [
              { id: uid('blk'), type: 'h2', content: title, isAI: true },
              { id: uid('blk'), type: 'paragraph', content: markdown, isAI: true },
              ...equations.map((eq) => ({
                id: uid('blk'),
                type: 'equation' as const,
                content: eq,
                isAI: true,
              })),
            ];
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
                      blocks: [...p.blocks, ...newBlocks],
                    }
                  : p
              ),
            }));
          }}
          onInsertAiResultToCanvas={(title, text) => {
            const vp = activePage.canvas.viewport;
            const zoom = Math.max(0.25, vp.zoom || 1);
            const maxZ = activePage.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
            const item: CanvasTextItem = {
              id: uid('aic'),
              kind: 'sticky',
              x: Math.round((-vp.x + 260) / zoom),
              y: Math.round((-vp.y + 160) / zoom),
              w: 360,
              h: Math.min(340, Math.max(130, text.split('\n').length * 22 + 54)),
              text: `${title}\n\n${text}`,
              color: workspace.theme === 'dark' ? '#F8FAFC' : '#0F172A',
              bgColor: workspace.theme === 'dark' ? '#1E3A5F' : '#E0F2FE',
              fontSize: 13,
              isAI: true,
              zIndex: maxZ + 1,
            };
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'notes' ? 'hybrid' : p.viewMode,
                      canvas: { ...p.canvas, items: [...p.canvas.items, item] },
                    }
                  : p
              ),
            }));
          }}
          onClose={() => setMediaEditorState(null)}
        />
      )}

      {templatesOpen && (
        <TemplateGalleryModal
          onApplyNewPage={(tpl: WorkspaceTemplate) => {
            if (!activeNote) {
              notify('Select or create a Note first.', 'error');
              return;
            }
            const now = new Date().toISOString();
            const newPageId = uid('pg');
            const newPage: Page = {
              id: newPageId,
              ownerId: workspace.user.id,
              bookId: activeNote.bookId,
              notebookId: activeNote.notebookId,
              noteId: activeNote.id,
              title: tpl.title,
              icon: tpl.icon,
              cover: tpl.cover,
              font: tpl.font || 'sans',
              width: tpl.width || 'normal',
              viewMode: 'notes',
              blocks: instantiateTemplateBlocks(tpl),
              canvas: {
                viewport: { x: 0, y: 0, zoom: 1 },
                pattern: tpl.pattern || 'dot',
                items: [],
                clouds: [],
              },
              recognizedTextIndex: '',
              createdAt: now,
              updatedAt: now,
            };
            updateWorkspace((w) => ({
              ...w,
              pages: [...w.pages, newPage],
              activePageId: newPageId,
              openTabIds: Array.from(new Set([...(w.openTabIds || []), newPageId])),
            }));
            setTemplatesOpen(false);
            notify(`Created "${tpl.title}" from template.`);
          }}
          onAppendToCurrentPage={(tpl: WorkspaceTemplate) => {
            if (!activePage) {
              notify('Open a Page first.', 'error');
              return;
            }
            const blocksToAdd = instantiateTemplateBlocks(tpl);
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
                      blocks: [...p.blocks, ...blocksToAdd],
                      updatedAt: new Date().toISOString(),
                    }
                  : p
              ),
            }));
            setTemplatesOpen(false);
            notify(`Inserted "${tpl.title}" into current page.`);
          }}
          onClose={() => setTemplatesOpen(false)}
        />
      )}

      {presentationOpen && activePage && (
        <PresentationModeModal
          page={activePage}
          onClose={() => setPresentationOpen(false)}
        />
      )}

      {graphModalMode && (
        <KnowledgeGraphModal
          workspace={workspace}
          initialMode={graphModalMode}
          onOpenPage={(pageId) => handleSelectPage(pageId)}
          onOpenSource={(sourceId) => {
            const src = workspace.sources.find((s) => s.id === sourceId);
            if (src) {
              handleSelectBook(src.bookId);
              setStudioTab('sources');
              setStudioOpen(true);
              setCitationJumpTarget({ sourceId: src.id, sourceTitle: src.title });
            }
          }}
          onClose={() => setGraphModalMode(null)}
        />
      )}

      {examOpen && activeBook && (
        <ExamSimulatorModal
          bookId={activeBook.id}
          bookTitle={activeBook.title}
          quizzes={bookQuizzes}
          flashcardSets={bookFlashcardSets}
          onSaveReviewToNotes={(title, markdown) => handleInsertArtifactToNote(title, markdown, [])}
          onClose={() => setExamOpen(false)}
        />
      )}

      {voiceOpen && (
        <VoiceLectureModal
          pageTitle={activePage?.title}
          onInsertNotes={(res) => {
            if (!activePage) return;
            const blocks: NoteBlock[] = [
              { id: uid('blk'), type: 'h2', content: res.title, isAI: true },
              { id: uid('blk'), type: 'callout', content: res.summary, isAI: true, meta: { calloutTone: 'info' } },
              ...res.sections.flatMap((sec) => [
                { id: uid('blk'), type: 'h3' as const, content: sec.heading, isAI: true },
                ...sec.bullets.map((b) => ({ id: uid('blk'), type: 'bullet' as const, content: b, isAI: true })),
              ]),
              ...res.equations.map((eq) => ({ id: uid('blk'), type: 'equation' as const, content: eq, isAI: true })),
              ...res.actionItems.map((a) => ({ id: uid('blk'), type: 'todo' as const, content: a, checked: false, isAI: true })),
            ];
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? { ...p, viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode, blocks: [...p.blocks, ...blocks] }
                  : p
              ),
            }));
            notify('Added structured lecture notes.');
          }}
          onInsertCanvas={(res) => {
            if (!activePage) return;
            const vp = activePage.canvas.viewport;
            const zoom = Math.max(0.25, vp.zoom || 1);
            const cx = Math.round((-vp.x + 420) / zoom);
            const cy = Math.round((-vp.y + 220) / zoom);
            const maxZ = activePage.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
            const nodes = res.conceptNodes.length > 0 ? res.conceptNodes.slice(0, 6) : res.sections.map((s) => s.heading).slice(0, 6);
            const created: CanvasTextItem[] = [
              {
                id: uid('vc'),
                kind: 'sticky',
                x: cx - 150,
                y: cy - 60,
                w: 300,
                h: 110,
                text: `${res.title}\n\n${res.summary}`,
                color: '#102A43',
                bgColor: '#FEF3C7',
                fontSize: 13,
                isAI: true,
                zIndex: maxZ + 1,
              },
              ...nodes.map((label, idx) => {
                const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2;
                return {
                  id: uid('vn'),
                  kind: 'sticky' as const,
                  x: Math.round(cx + Math.cos(angle) * 260 - 95),
                  y: Math.round(cy + Math.sin(angle) * 165 - 38),
                  w: 190,
                  h: 76,
                  text: label,
                  color: '#0F172A',
                  bgColor: '#E0F2FE',
                  fontSize: 12.5,
                  isAI: true,
                  zIndex: maxZ + idx + 2,
                };
              }),
            ];
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? { ...p, viewMode: p.viewMode === 'notes' ? 'hybrid' : p.viewMode, canvas: { ...p.canvas, items: [...p.canvas.items, ...created] } }
                  : p
              ),
            }));
            notify(`Dropped ${created.length} lecture concept cards onto Canvas.`);
          }}
          onClose={() => setVoiceOpen(false)}
          onNotify={notify}
        />
      )}

      {whiteboardOpen && (
        <FacultyWhiteboardModal
          pageTitle={activePage?.title}
          onExportSlideToCanvas={(title, dataUrl) => {
            if (!activePage) return;
            const vp = activePage.canvas.viewport;
            const zoom = Math.max(0.25, vp.zoom || 1);
            const maxZ = activePage.canvas.items.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
            const imgItem: CanvasImageItem = {
              id: uid('wbslide'),
              kind: 'image',
              x: Math.round((-vp.x + 120) / zoom),
              y: Math.round((-vp.y + 80) / zoom),
              w: 640,
              h: 360,
              dataUrl,
              title,
              zIndex: maxZ + 1,
            };
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'notes' ? 'hybrid' : p.viewMode,
                      canvas: { ...p.canvas, items: [...p.canvas.items, imgItem] },
                    }
                  : p
              ),
            }));
            notify(`Saved whiteboard slide "${title}" to Canvas.`);
          }}
          onClose={() => setWhiteboardOpen(false)}
        />
      )}

      {customOpen && (
        <CustomizationModal
          prefs={prefs}
          workspace={workspace}
          onUpdateWorkspace={updateWorkspace}
          onNotify={notify}
          onChange={setPrefs}
          onClose={() => setCustomOpen(false)}
        />
      )}

      {(studyHubOpen || studyHubMinimized) && (
        <StudyHubModal
          activeBookId={activeBook?.id || null}
          activeBookTitle={activeBook?.title}
          minimized={studyHubMinimized}
          onMinimizeChange={(min) => {
            setStudyHubMinimized(min);
            if (min) setStudyHubOpen(false);
            else setStudyHubOpen(true);
          }}
          onInsertTimestampNote={(text) => {
            if (!activePage) {
              notify('Open a page first to insert study timestamp.', 'error');
              return;
            }
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
                      blocks: [...p.blocks, { id: uid('blk'), type: 'paragraph', content: text }],
                    }
                  : p
              ),
            }));
            notify('Inserted study timestamp into note.');
          }}
          onClose={() => {
            setStudyHubOpen(false);
            setStudyHubMinimized(false);
          }}
        />
      )}

      {shareOpen && activeBook && (
        <ShareClassroomModal
          book={activeBook}
          notes={workspace.notes.filter((n) => n.bookId === activeBook.id)}
          pages={workspace.pages.filter((p) => p.bookId === activeBook.id)}
          sources={bookSources}
          quizzes={bookQuizzes}
          onLoadCuratedNotebook={handleLoadCuratedNotebook}
          onClose={() => setShareOpen(false)}
        />
      )}

      {crossSynthOpen && (
        <CrossBookSynthesisModal
          books={workspace.books}
          pages={workspace.pages}
          sources={workspace.sources}
          onInsertToNotes={(title, markdown) => {
            if (!activePage) {
              notify('Open a page first to insert synthesis.', 'error');
              return;
            }
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
                      blocks: [
                        ...p.blocks,
                        { id: uid('blk'), type: 'h2', content: title },
                        { id: uid('blk'), type: 'paragraph', content: markdown, isAI: true },
                      ],
                    }
                  : p
              ),
            }));
            notify('Inserted cross-book synthesis into active note.');
          }}
          onClose={() => setCrossSynthOpen(false)}
        />
      )}

      {inboxOpen && (
        <QuickInboxModal
          onSendToActiveNote={(text) => {
            if (!activePage) {
              notify('Open a page first to send inbox item.', 'error');
              return;
            }
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
                      blocks: [...p.blocks, { id: uid('blk'), type: 'paragraph', content: text }],
                    }
                  : p
              ),
            }));
            notify('Moved inbox item to active note.');
          }}
          onAddAsSource={(title, text, kind, url) => {
            if (!activeBook) {
              notify('Create or open a Book first.', 'error');
              return;
            }
            const now = new Date().toISOString();
            const src: Source = {
              id: uid('src'),
              ownerId: workspace.user.id,
              bookId: activeBook.id,
              notebookId: activeNotebook?.id,
              noteId: activeNote?.id,
              title: title.slice(0, 120) || 'Inbox Clip',
              kind,
              origin: url || 'Quick Inbox',
              status: 'ready',
              selected: true,
              rawText: text,
              chunks: [{ id: uid('chk'), label: 'Inbox Clip', text: text.slice(0, 4000) }],
              createdAt: now,
              updatedAt: now,
            };
            updateWorkspace((w) => ({ ...w, sources: [src, ...w.sources] }));
            notify(`Saved "${src.title}" to Sources.`);
          }}
          onClose={() => setInboxOpen(false)}
        />
      )}

      {calendarOpen && (
        <StudyCalendarModal
          books={workspace.books}
          flashcardSets={workspace.flashcardSets}
          onOpenBookFlashcards={(bookId) => {
            handleSelectBook(bookId);
            setStudioTab('learn');
            setStudioOpen(true);
            notify('Opened book flashcards for review.');
          }}
          onClose={() => setCalendarOpen(false)}
        />
      )}

      {analyticsOpen && (
        <StudyAnalyticsModal
          books={workspace.books}
          flashcardSets={workspace.flashcardSets}
          quizzes={workspace.quizzes}
          onGenerateDrillDeck={(bookId, topicSummary, missedTerms) => {
            const now = new Date().toISOString();
            const cards = missedTerms.map((term) => {
              const splitIdx = term.indexOf(': ');
              const front = splitIdx > 0 ? term.slice(0, splitIdx) : `Review: ${term.slice(0, 140)}`;
              const back = splitIdx > 0 ? term.slice(splitIdx + 2) : 'Revisit your source passages and write a concise summary from memory.';
              return {
                id: uid('card'),
                front,
                back,
                difficulty: 'medium' as const,
                mastery: 'learning' as const,
                interval: 1,
                easeFactor: 2.3,
                repetitions: 0,
                dueAt: now,
              };
            });
            const deck: FlashcardSet = {
              id: uid('fcset'),
              ownerId: workspace.user.id,
              bookId,
              title: `${topicSummary} (${new Date().toLocaleDateString()})`,
              cards,
              sourceIds: [],
              createdAt: now,
              updatedAt: now,
            };
            updateWorkspace((w) => ({ ...w, flashcardSets: [deck, ...w.flashcardSets] }));
            handleSelectBook(bookId);
            setStudioTab('learn');
            setStudioOpen(true);
            notify(`Created targeted drill deck with ${cards.length} cards.`);
          }}
          onClose={() => setAnalyticsOpen(false)}
        />
      )}

      {collabOpen && (
        <CollabRoomModal
          activePageTitle={activePage?.title}
          initialRoomCode={initialRoomCode}
          onImportNote={(title, text) => {
            if (!activePage) {
              notify('Open a page first to save room notes.', 'error');
              return;
            }
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
                      blocks: [
                        ...p.blocks,
                        { id: uid('blk'), type: 'h2', content: title },
                        { id: uid('blk'), type: 'paragraph', content: text },
                      ],
                    }
                  : p
              ),
            }));
            notify('Saved study room scratchpad to active note.');
          }}
          onClose={() => setCollabOpen(false)}
        />
      )}

      {browserOpen && (
        <WebSearchBrowserModal
          onClipToNote={(text) => {
            if (!activePage) {
              notify('Open a page first to clip content.', 'error');
              return;
            }
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      viewMode: p.viewMode === 'canvas' ? 'hybrid' : p.viewMode,
                      blocks: [...p.blocks, { id: uid('blk'), type: 'callout', content: text, meta: { calloutTone: 'info' } }],
                    }
                  : p
              ),
            }));
            notify('Clipped web/YouTube excerpt to active note.');
          }}
          onAddAsSource={(title, text, kind, url) => {
            if (!activeBook) {
              notify('Create or open a Book first.', 'error');
              return;
            }
            const now = new Date().toISOString();
            const src: Source = {
              id: uid('src'),
              ownerId: workspace.user.id,
              bookId: activeBook.id,
              notebookId: activeNotebook?.id,
              noteId: activeNote?.id,
              title: title.slice(0, 120) || (kind === 'youtube' ? 'YouTube Video' : 'Web Page'),
              kind,
              origin: url,
              status: 'ready',
              selected: true,
              rawText: text,
              chunks: [{ id: uid('chk'), label: kind === 'youtube' ? 'YouTube' : 'Web Clip', text: text.slice(0, 4000) }],
              createdAt: now,
              updatedAt: now,
            };
            updateWorkspace((w) => ({ ...w, sources: [src, ...w.sources] }));
            notify(`Added "${src.title}" to Sources.`);
          }}
          onClose={() => setBrowserOpen(false)}
        />
      )}

      {readerOpen && activePage && (
        <PageReaderBar
          title={activePage.title}
          text={blocksToMarkdown(activePage.blocks)}
          onClose={() => setReaderOpen(false)}
        />
      )}

      {paletteMode && (
        <CommandPaletteModal
          mode={paletteMode}
          onSwitchMode={setPaletteMode}
          onClose={() => setPaletteMode(null)}
          commands={([
            { id: 'search', label: 'Search Books, Notes & PDFs', category: 'Navigation', shortcut: 'Search', onRun: () => setSearchOpen(true) },
            { id: 'new_page', label: 'New Blank Page', category: 'Workspace', onRun: () => activeNote && createPage(activeNote.id, `Page ${notePages.length + 1}`) },
            { id: 'focus', label: zenMode ? 'Exit True Focus Mode' : 'Enter True Focus Mode', category: 'View', shortcut: 'Cmd/Ctrl+.', onRun: () => setZenMode((v) => !v) },
            { id: 'scratchpad', label: scratchpadOpen ? 'Close Quick Scratchpad' : 'Open Quick Scratchpad', category: 'Capture', shortcut: 'Alt+S', onRun: () => setScratchpadOpen((v) => !v) },
            { id: 'reopen_tab', label: 'Reopen Last Closed Tab', category: 'Tabs', shortcut: 'Cmd/Ctrl+Shift+T', onRun: handleReopenClosedTab },
            { id: 'close_tabs', label: 'Close All Unpinned Tabs', category: 'Tabs', onRun: handleCloseAllTabs },
            { id: 'rename_tab', label: 'Rename Active Tab', category: 'Tabs', shortcut: 'F2', onRun: () => activePage && handleRenameTab(activePage.id) },
            { id: 'docx_editor', label: 'Open Word (.docx) Editor', category: 'Editors', onRun: () => setDocxEditorOpen(true) },
            { id: 'pdf_editor', label: 'Open PDF & Image Studio', category: 'Editors', onRun: () => setMediaEditorState({ mode: 'pdf', title: activePage?.title || 'Document' }) },
            { id: 'import_pdf', label: 'Import PDF to Canvas', category: 'Sources', onRun: () => canvasPdfInputRef.current?.click() },
            { id: 'power_addons', label: 'Power User Add-Ons (Locked — Coming Soon)', category: 'Account', onRun: () => setPowerAddonsOpen(true) },
            { id: 'zink_ai', label: 'Toggle ZiinK AI Chat', category: 'AI & Research', shortcut: 'Cmd/Ctrl+J', onRun: () => setChatMode((m) => (m === 'closed' ? 'floating' : 'closed')) },
            { id: 'graph', label: 'Open Knowledge Graph', category: 'Research', onRun: () => setGraphModalMode('concepts') },
            { id: 'whiteboard', label: 'Open Faculty Whiteboard', category: 'Teach', onRun: () => setWhiteboardOpen(true) },
            { id: 'templates', label: 'Open Template Gallery (492)', category: 'Workspace', onRun: () => setTemplatesOpen(true) },
            { id: 'settings', label: 'Customize Theme, Privacy & Storage', category: 'Workspace', onRun: () => setCustomOpen(true) },
            { id: 'shortcuts', label: 'Keyboard Shortcut Cheat Sheet', category: 'Help', shortcut: '?', onRun: () => setPaletteMode('shortcuts') },
            { id: 'dev', label: 'Open /dev Admin & Governance Console', category: 'Admin', onRun: () => { window.history.pushState({}, '', '/dev'); setIsDevRoute(true); } },
          ] as PaletteCommand[])}
        />
      )}

      {docxEditorOpen && (
        <DocxEditorModal
          initialTitle={activePage?.title || 'Untitled Document'}
          initialMarkdown={activePage ? blocksToMarkdown(activePage.blocks) : ''}
          citations={bookSources.map<BibliographicRecord>((s) => ({
            id: s.id,
            title: s.title,
            authors: [s.origin || 'Local Source'],
            year: new Date(s.createdAt).getFullYear(),
          }))}
          onInsertIntoNotes={(title, md) => {
            if (!activePage) return;
            const lines = md.split('\n').filter((l) => l.trim().length > 0);
            updateWorkspace((w) => ({
              ...w,
              pages: w.pages.map((p) =>
                p.id === activePage.id
                  ? {
                      ...p,
                      title: p.title || title,
                      blocks: [
                        ...p.blocks,
                        ...lines.map((line) => ({ id: uid('blk'), type: 'paragraph' as const, content: line })),
                      ],
                      updatedAt: new Date().toISOString(),
                    }
                  : p
              ),
            }));
          }}
          onNotify={notify}
          onClose={() => setDocxEditorOpen(false)}
        />
      )}

      {powerAddonsOpen && (
        <PowerAddonsModal
          onNotify={notify}
          onClose={() => setPowerAddonsOpen(false)}
        />
      )}

      {scratchpadOpen && (
        <ScratchpadDrawer
          onSaveToVault={(text) => {
            if (activePage) {
              updateWorkspace((w) => ({
                ...w,
                pages: w.pages.map((p) =>
                  p.id === activePage.id
                    ? { ...p, blocks: [...p.blocks, { id: uid('blk'), type: 'paragraph', content: text }], updatedAt: new Date().toISOString() }
                    : p
                ),
              }));
              notify('Saved scratchpad entry to Personal Vault.');
            } else if (activeNote) {
              createPage(activeNote.id, 'Scratchpad Note');
              notify('Created new note in Personal Vault.');
            }
          }}
          onClose={() => setScratchpadOpen(false)}
        />
      )}

      {renameTabState && (
        <div className="fixed inset-0 z-[96] flex items-center justify-center bg-black/40 p-4" onClick={() => setRenameTabState(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = renameTabState.value.trim();
              if (trimmed) renameEntity('page', renameTabState.pageId, trimmed);
              setRenameTabState(null);
            }}
            className="w-full max-w-sm rounded-xl border zk-border zk-card shadow-2xl p-4 space-y-3"
          >
            <div className="font-display text-sm font-semibold">Rename Tab</div>
            <input
              autoFocus
              value={renameTabState.value}
              onChange={(e) => setRenameTabState((s) => (s ? { ...s, value: e.target.value } : null))}
              className="w-full rounded-lg border zk-border bg-[var(--zk-paper)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--zk-accent)]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameTabState(null)} className="px-3 py-1.5 rounded-lg border zk-border text-xs zk-hover">
                Cancel
              </button>
              <button type="submit" className="px-3 py-1.5 rounded-lg zk-accent-btn text-xs font-medium">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {!zenMode && <OfflineIndicator />}

      {/* Subtle Toast Notification (suppressed in Focus Mode except Undo actions) */}
      {toast && (!zenMode || Boolean(toast.onUndo)) && (
        <div
          role="status"
          className={`no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 px-4 py-2 rounded-lg shadow-lg text-xs font-medium border ${
            toast.kind === 'error'
              ? 'bg-red-600 text-white border-red-700'
              : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border-neutral-800 dark:border-neutral-200'
          }`}
        >
          <span>{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.();
                setToast(null);
              }}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 bg-white/20 dark:bg-black/15 hover:bg-white/30 font-semibold"
            >
              <Undo2 className="w-3 h-3" />
              {toast.undoLabel || 'Undo'}
            </button>
          )}
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

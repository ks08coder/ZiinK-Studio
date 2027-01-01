import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  FolderPlus,
  Layers,
  PenTool,
  Plus,
  Star,
  Trash2,
  Edit3,
  BookMarked,
  PanelLeftClose,
} from 'lucide-react';
import type { Book, Note, Notebook, Page, WorkspaceState } from '../types/domain';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';

interface HierarchySidebarProps {
  workspace: WorkspaceState;
  isOpen: boolean;
  onCloseMobile: () => void;
  onCollapse?: () => void;
  onSelectBook: (bookId: string) => void;
  onSelectNote: (noteId: string) => void;
  onSelectPage: (pageId: string) => void;
  onCreateBook: (title: string, description: string, accentColor?: string) => void;
  onCreateNotebook: (bookId: string, title: string) => void;
  onCreateNote: (bookId: string, notebookId: string, title: string) => void;
  onCreatePage: (noteId: string, title: string) => void;
  onRenameEntity: (
    kind: 'book' | 'notebook' | 'note' | 'page',
    id: string,
    title: string,
    description?: string,
    accentColor?: string
  ) => void;
  onDuplicateEntity: (kind: 'book' | 'notebook' | 'note' | 'page', id: string) => void;
  onToggleFavorite: (kind: 'book' | 'notebook' | 'note', id: string) => void;
  onDeleteEntity: (kind: 'book' | 'notebook' | 'note' | 'page', id: string) => void;
  onOpenHandwritingProfile: () => void;
  onOpenSourcesPanel: () => void;
}

const BOOK_COLORS = ['#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0891B2'];

type SidebarFilter = 'all' | 'favorites' | 'recent';

export const HierarchySidebar: React.FC<HierarchySidebarProps> = React.memo(({
  workspace,
  isOpen,
  onCloseMobile,
  onCollapse,
  onSelectBook,
  onSelectNote,
  onSelectPage,
  onCreateBook,
  onCreateNotebook,
  onCreateNote,
  onCreatePage,
  onRenameEntity,
  onDuplicateEntity,
  onToggleFavorite,
  onDeleteEntity,
  onOpenHandwritingProfile,
  onOpenSourcesPanel,
}) => {
  const [filter, setFilter] = useState<SidebarFilter>('all');
  const [expandedBooks, setExpandedBooks] = useState<Record<string, boolean>>({});
  const [expandedNotebooks, setExpandedNotebooks] = useState<Record<string, boolean>>({});
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const prevActivePageRef = useRef<string | null>(workspace.activePageId);

  useEffect(() => {
    const currPageId = workspace.activePageId;
    if (!currPageId || prevActivePageRef.current === currPageId) return;
    prevActivePageRef.current = currPageId;
    const page = workspace.pages.find((p) => p.id === currPageId);
    if (!page) return;
    setExpandedBooks((prev) => ({ ...prev, [page.bookId]: true }));
    setExpandedNotebooks((prev) => ({ ...prev, [page.notebookId]: true }));
    setExpandedNotes((prev) => ({ ...prev, [page.noteId]: true }));
  }, [workspace.activePageId, workspace.pages]);

  const [menuId, setMenuId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    kind: 'book' | 'notebook' | 'note' | 'page';
    id: string;
    title: string;
    description: string;
    isFavorite?: boolean;
    accentColor?: string;
    bookId?: string;
    notebookId?: string;
    pageCount?: number;
  } | null>(null);
  const [editing, setEditing] = useState<{
    kind: 'book' | 'notebook' | 'note' | 'page';
    id: string;
    title: string;
    description: string;
    accentColor?: string;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'book' | 'notebook' | 'note' | 'page';
    id: string;
    title: string;
  } | null>(null);
  const [newBookModal, setNewBookModal] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookDesc, setNewBookDesc] = useState('');
  const [newBookColor, setNewBookColor] = useState(BOOK_COLORS[0]);

  const activeBookSourcesCount = useMemo(() => {
    if (!workspace.activeBookId) return workspace.sources.length;
    return workspace.sources.filter((s) => s.bookId === workspace.activeBookId).length;
  }, [workspace.sources, workspace.activeBookId]);

  const recentNotes = useMemo(() => {
    return [...workspace.notes]
      .sort((a, b) => new Date(b.lastOpenedAt || b.updatedAt).getTime() - new Date(a.lastOpenedAt || a.updatedAt).getTime())
      .slice(0, 10);
  }, [workspace.notes]);

  const favoriteItems = useMemo(() => {
    const books: Book[] = workspace.books.filter((b) => b.isFavorite);
    const notebooks: Notebook[] = workspace.notebooks.filter((n) => n.isFavorite);
    const notes: Note[] = workspace.notes.filter((n) => n.isFavorite);
    return { books, notebooks, notes };
  }, [workspace.books, workspace.notebooks, workspace.notes]);

  const toggleExpand = (setter: React.Dispatch<React.SetStateAction<Record<string, boolean>>>, id: string) => {
    setter((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const anyExpanded = useMemo(() => {
    const hasOpenBook = workspace.books.some((b) => Boolean(expandedBooks[b.id]));
    const hasOpenNb = workspace.notebooks.some((nb) => Boolean(expandedNotebooks[nb.id]));
    const hasOpenNote = workspace.notes.some((n) => Boolean(expandedNotes[n.id]));
    return hasOpenBook || hasOpenNb || hasOpenNote;
  }, [workspace.books, workspace.notebooks, workspace.notes, expandedBooks, expandedNotebooks, expandedNotes]);

  const handleCollapseOrExpandAll = () => {
    if (anyExpanded) {
      const bMap: Record<string, boolean> = {};
      workspace.books.forEach((b) => { bMap[b.id] = false; });
      const nbMap: Record<string, boolean> = {};
      workspace.notebooks.forEach((nb) => { nbMap[nb.id] = false; });
      setExpandedBooks(bMap);
      setExpandedNotebooks(nbMap);
      setExpandedNotes({});
    } else {
      const bMap: Record<string, boolean> = {};
      workspace.books.forEach((b) => { bMap[b.id] = true; });
      const nbMap: Record<string, boolean> = {};
      workspace.notebooks.forEach((nb) => { nbMap[nb.id] = true; });
      setExpandedBooks(bMap);
      setExpandedNotebooks(nbMap);
    }
  };

  const renderContextMenu = (
    kind: 'book' | 'notebook' | 'note' | 'page',
    id: string,
    title: string,
    description = '',
    isFavorite?: boolean,
    extraActions?: Array<{ label: string; icon: React.ReactNode; onClick: () => void }>,
    accentColor?: string
  ) => {
    const isThisOpen = menuId === `${kind}:${id}`;
    return (
      <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setMenuId(isThisOpen ? null : `${kind}:${id}`)}
          aria-label={`Actions for ${title}`}
          className="p-1 rounded hover:bg-neutral-200/80 dark:hover:bg-neutral-700/80 text-neutral-500 dark:text-neutral-400 opacity-60 group-hover:opacity-100 hover:opacity-100"
        >
          <span aria-hidden="true" className="grid grid-cols-2 gap-[2px] p-0.5">
            <span className="h-[3.5px] w-[3.5px] rounded-[1px] bg-current" />
            <span className="h-[3.5px] w-[3.5px] rounded-full bg-[var(--zk-accent)]" />
            <span className="h-[3.5px] w-[3.5px] rounded-[1px] bg-current opacity-60" />
            <span className="h-[3.5px] w-[3.5px] rounded-[1px] bg-current" />
          </span>
        </button>
        {isThisOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setMenuId(null)} />
            <div className="absolute right-0 top-6 z-40 w-44 rounded-lg zk-card border zk-border shadow-lg py-1 text-xs">
              {extraActions?.map((act) => (
                <button
                  key={act.label}
                  type="button"
                  onClick={() => {
                    setMenuId(null);
                    act.onClick();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  {act.icon}
                  <span>{act.label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMenuId(null);
                  setEditing({ kind, id, title, description, accentColor });
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Rename / describe</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuId(null);
                  onDuplicateEntity(kind, id);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Duplicate</span>
              </button>
              {kind !== 'page' && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuId(null);
                    onToggleFavorite(kind, id);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-amber-400 text-amber-500' : ''}`} />
                  <span>{isFavorite ? 'Remove favorite' : 'Add to favorites'}</span>
                </button>
              )}
              <div className="my-1 border-t border-neutral-100 dark:border-neutral-800" />
              <button
                type="button"
                onClick={() => {
                  setMenuId(null);
                  setConfirmDelete({ kind, id, title });
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const sidebarContent = (
    <aside className="flex flex-col h-full w-[min(288px,85vw)] lg:w-64 bg-[#F7F8FA] dark:bg-[#0E1117] border-r zk-border select-none">
      {/* Header row */}
      <div className="flex items-center justify-between px-3.5 py-3 border-b border-neutral-200/70 dark:border-neutral-800/80">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">Library</span>
          <span className="text-xs text-neutral-400 dark:text-neutral-500 tabular-nums">
            {workspace.books.length}B · {workspace.notes.length}N
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setNewBookModal(true)}
            title="New Book"
            className="p-1.5 rounded-md hover:bg-neutral-200/70 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => (onCollapse ? onCollapse() : onCloseMobile())}
            aria-label="Collapse Library sidebar"
            title="Collapse Library sidebar (Cmd/Ctrl+\)"
            className="p-1.5 rounded-md border border-transparent hover:border-neutral-300/70 dark:hover:border-neutral-700 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Segmented filter tabs */}
      <div className="px-3 pt-2.5 pb-1.5">
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-neutral-800/80 text-[11px] font-medium">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'favorites', label: 'Saved' },
              { id: 'recent', label: 'Recent' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`py-1 rounded-md transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'zk-card shadow-xs font-semibold'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tree / Filtered List */}
      <div className="flex-1 overflow-y-auto thin-scroll px-2 py-2 space-y-1">
        {filter === 'recent' && (
          <div className="space-y-0.5">
            {recentNotes.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-neutral-500">No recent notes yet.</p>
            ) : (
              recentNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onSelectNote(n.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left text-xs transition-colors ${
                    workspace.activeNoteId === n.id
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  <span className="truncate flex-1">{n.title}</span>
                </button>
              ))
            )}
          </div>
        )}

        {filter === 'favorites' && (
          <div className="space-y-2 px-1">
            {favoriteItems.books.length === 0 &&
            favoriteItems.notebooks.length === 0 &&
            favoriteItems.notes.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-neutral-500">
                No favorites yet. Use the menu on any Book, Notebook, or Note to save it.
              </p>
            ) : (
              <>
                {favoriteItems.books.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      onSelectBook(b.id);
                      setFilter('all');
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="truncate">{b.title}</span>
                  </button>
                ))}
                {favoriteItems.notes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onSelectNote(n.id);
                      onCloseMobile();
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
                  >
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                    <span className="truncate">{n.title}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {filter === 'all' && (
          <>
            {workspace.books.length === 0 ? (
              <div className="px-3 py-8 text-center space-y-2">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Your library is empty.</p>
                <button
                  type="button"
                  onClick={() => setNewBookModal(true)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
                >
                  Create First Book
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="px-2 flex items-center justify-between gap-2 text-[10px] font-medium uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                  <div className="flex items-center gap-1 min-w-0 truncate">
                    <span>Book</span>
                    <span>›</span>
                    <span>Notebook</span>
                    <span>›</span>
                    <span>Note</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCollapseOrExpandAll}
                    title={anyExpanded ? 'Collapse all books, notebooks & notes' : 'Expand all books & notebooks'}
                    className="shrink-0 normal-case tracking-normal text-[10.5px] font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 underline-offset-2 hover:underline"
                  >
                    {anyExpanded ? 'Collapse all' : 'Expand all'}
                  </button>
                </div>
                {workspace.books.map((book) => {
                  const isBookOpen = Boolean(expandedBooks[book.id]);
                  const bookNotebooks = workspace.notebooks.filter((nb) => nb.bookId === book.id);
                  const bookNotesCount = workspace.notes.filter((n) => n.bookId === book.id).length;
                  const bookAccent = book.accentColor || '#2563EB';
                  const isBookActive = workspace.activeBookId === book.id;
                  return (
                    <div
                      key={book.id}
                      className={`rounded-xl border transition-colors ${
                        isBookActive
                          ? 'zk-card zk-border shadow-2xs'
                          : 'bg-neutral-100/40 dark:bg-neutral-900/20 border-transparent hover:border-neutral-200/70 dark:hover:border-neutral-800'
                      }`}
                    >
                      {/* Level 1: Book Row */}
                      <div
                        onClick={() => {
                          onSelectBook(book.id);
                          toggleExpand(setExpandedBooks, book.id);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setCtxMenu({
                            x: e.clientX,
                            y: e.clientY,
                            kind: 'book',
                            id: book.id,
                            title: book.title,
                            description: book.description || '',
                            isFavorite: book.isFavorite,
                            accentColor: bookAccent,
                          });
                        }}
                        style={{ borderLeftColor: bookAccent }}
                        className="group flex items-center gap-1.5 pl-2 pr-1.5 py-2 rounded-t-xl border-l-[3px] cursor-pointer transition-colors"
                      >
                        {isBookOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
                        )}
                        <span
                          style={{ backgroundColor: `${bookAccent}1A`, color: bookAccent }}
                          className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                        >
                          <BookOpen className="w-3 h-3" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[12.5px] font-display font-semibold text-neutral-900 dark:text-neutral-50 truncate leading-tight">
                            {book.title}
                          </div>
                          <div className="text-[10px] text-neutral-400 dark:text-neutral-500 font-mono tabular-nums">
                            {bookNotebooks.length} nb · {bookNotesCount} note{bookNotesCount === 1 ? '' : 's'}
                          </div>
                        </div>
                        {book.isFavorite && <Star className="w-3 h-3 shrink-0 fill-amber-400 text-amber-500" />}
                        {renderContextMenu(
                          'book',
                          book.id,
                          book.title,
                          book.description,
                          book.isFavorite,
                          [
                            {
                              label: 'New notebook',
                              icon: <FolderPlus className="w-3.5 h-3.5" />,
                              onClick: () => {
                                onCreateNotebook(book.id, 'New Notebook');
                                setExpandedBooks((p) => ({ ...p, [book.id]: true }));
                              },
                            },
                          ],
                          bookAccent
                        )}
                      </div>

                      {/* Level 2: Notebooks inside Book */}
                      {isBookOpen && (
                        <div
                          style={{ borderLeftColor: `${bookAccent}38` }}
                          className="ml-3.5 pl-2.5 pr-1.5 pb-2 pt-0.5 border-l-2 space-y-1.5"
                        >
                          {bookNotebooks.map((nb) => {
                            const isNbOpen = Boolean(expandedNotebooks[nb.id]);
                            const nbNotes = workspace.notes.filter((n) => n.notebookId === nb.id);
                            const isNbActive = workspace.activeNotebookId === nb.id;
                            return (
                              <div key={nb.id} className="space-y-0.5">
                                <div
                                  onClick={() => toggleExpand(setExpandedNotebooks, nb.id)}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setCtxMenu({
                                      x: e.clientX,
                                      y: e.clientY,
                                      kind: 'notebook',
                                      id: nb.id,
                                      title: nb.title,
                                      description: nb.description || '',
                                      isFavorite: nb.isFavorite,
                                      bookId: book.id,
                                    });
                                  }}
                                  className={`group flex items-center gap-1.5 px-1.5 py-1.5 rounded-lg cursor-pointer text-[11.5px] font-semibold transition-colors ${
                                    isNbActive
                                      ? 'text-neutral-800 dark:text-neutral-100 bg-neutral-100 dark:bg-neutral-800/70'
                                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100/80 dark:hover:bg-neutral-800/40'
                                  }`}
                                >
                                  {isNbOpen ? (
                                    <ChevronDown className="w-3 h-3 shrink-0 text-neutral-400" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3 shrink-0 text-neutral-400" />
                                  )}
                                  <BookMarked className="w-3.5 h-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" />
                                  <span className="truncate flex-1">{nb.title}</span>
                                  <span className="text-[10px] font-mono tabular-nums text-neutral-400 shrink-0">
                                    {nbNotes.length}
                                  </span>
                                  {renderContextMenu('notebook', nb.id, nb.title, nb.description, nb.isFavorite, [
                                    {
                                      label: 'New note',
                                      icon: <Plus className="w-3.5 h-3.5" />,
                                      onClick: () => {
                                        onCreateNote(book.id, nb.id, 'Untitled Note');
                                        setExpandedNotebooks((p) => ({ ...p, [nb.id]: true }));
                                      },
                                    },
                                  ])}
                                </div>

                                {/* Level 3: Notes inside Notebook */}
                                {isNbOpen && (
                                  <div className="ml-3 pl-2 border-l border-neutral-200 dark:border-neutral-700/80 space-y-0.5 py-0.5">
                                    {nbNotes.map((note) => {
                                      const isNoteActive = workspace.activeNoteId === note.id;
                                      const isNoteOpen = Boolean(expandedNotes[note.id]);
                                      const notePages: Page[] = workspace.pages.filter((p) => p.noteId === note.id);
                                      return (
                                        <div key={note.id} className="space-y-0.5">
                                            <div
                                              onClick={() => {
                                                onSelectNote(note.id);
                                                setExpandedNotes((p) => ({ ...p, [note.id]: true }));
                                              }}
                                              onContextMenu={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setCtxMenu({
                                                  x: e.clientX,
                                                  y: e.clientY,
                                                  kind: 'note',
                                                  id: note.id,
                                                  title: note.title,
                                                  description: note.description || '',
                                                  isFavorite: note.isFavorite,
                                                  pageCount: notePages.length,
                                                });
                                              }}
                                              className={`group flex items-center gap-1 pl-1 pr-1 py-1 rounded-md cursor-pointer text-[11.5px] transition-colors border-l-2 ${
                                              isNoteActive
                                                ? 'border-blue-600 bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                                                : 'border-transparent text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800/50'
                                            }`}
                                          >
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                toggleExpand(setExpandedNotes, note.id);
                                              }}
                                              aria-label="Toggle pages"
                                              className="p-0.5"
                                            >
                                              {isNoteOpen ? (
                                                <ChevronDown className="w-2.5 h-2.5 text-neutral-400" />
                                              ) : (
                                                <ChevronRight className="w-2.5 h-2.5 text-neutral-400" />
                                              )}
                                            </button>
                                            <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" />
                                            <span className="truncate flex-1">{note.title}</span>
                                            {note.isFavorite && (
                                              <Star className="w-2.5 h-2.5 shrink-0 fill-amber-400 text-amber-500" />
                                            )}
                                            {notePages.length > 1 && (
                                              <span className="text-[9.5px] font-mono tabular-nums text-neutral-400">
                                                {notePages.length}p
                                              </span>
                                            )}
                                            {renderContextMenu('note', note.id, note.title, note.description, note.isFavorite, [
                                              {
                                                label: 'New page',
                                                icon: <Plus className="w-3.5 h-3.5" />,
                                                onClick: () => {
                                                  onCreatePage(note.id, `Page ${notePages.length + 1}`);
                                                  setExpandedNotes((p) => ({ ...p, [note.id]: true }));
                                                },
                                              },
                                            ])}
                                          </div>

                                          {/* Level 4: Pages inside Note */}
                                          {isNoteOpen && (
                                            <div className="ml-3.5 pl-2 border-l border-dashed border-neutral-200 dark:border-neutral-700/70 space-y-0.5 py-0.5">
                                              {notePages.map((pg) => {
                                                const modeBadge =
                                                  pg.viewMode === 'canvas'
                                                    ? 'C'
                                                    : pg.viewMode === 'notes'
                                                    ? 'N'
                                                    : 'S';
                                                return (
                                                    <div
                                                      key={pg.id}
                                                      onClick={() => {
                                                        onSelectPage(pg.id);
                                                        onCloseMobile();
                                                      }}
                                                      onContextMenu={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        setCtxMenu({
                                                          x: e.clientX,
                                                          y: e.clientY,
                                                          kind: 'page',
                                                          id: pg.id,
                                                          title: pg.title,
                                                          description: '',
                                                        });
                                                      }}
                                                      className={`group flex items-center gap-1.5 px-1.5 py-1 rounded-md cursor-pointer text-[11px] transition-colors ${
                                                      workspace.activePageId === pg.id
                                                        ? 'bg-neutral-200/85 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 font-medium'
                                                        : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800/40'
                                                    }`}
                                                  >
                                                    <Layers className="w-3 h-3 shrink-0 opacity-65" />
                                                    <span className="truncate flex-1">{pg.title}</span>
                                                    <span
                                                      title={`Mode: ${pg.viewMode}`}
                                                      className="px-1 rounded bg-neutral-200/70 dark:bg-neutral-700/70 text-[9px] font-mono text-neutral-500 dark:text-neutral-300 shrink-0"
                                                    >
                                                      {modeBadge}
                                                    </span>
                                                    {renderContextMenu('page', pg.id, pg.title)}
                                                  </div>
                                                );
                                              })}
                                              <button
                                                type="button"
                                                onClick={() => onCreatePage(note.id, `Page ${notePages.length + 1}`)}
                                                className="w-full flex items-center gap-1 px-1.5 py-1 rounded text-[10.5px] text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/40"
                                              >
                                                <Plus className="w-3 h-3" />
                                                <span>Add page</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                    <button
                                      type="button"
                                      onClick={() => onCreateNote(book.id, nb.id, 'Untitled Note')}
                                      className="w-full flex items-center gap-1 px-1.5 py-1 rounded text-[10.5px] text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/40"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>New note</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => onCreateNotebook(book.id, 'New Notebook')}
                            className="w-full flex items-center gap-1 px-1.5 py-1 rounded text-[10.5px] text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/40"
                          >
                            <FolderPlus className="w-3 h-3" />
                            <span>New notebook</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer Quick Access */}
      <div className="p-2 border-t zk-border space-y-1">
        <button
          type="button"
          onClick={() => {
            onOpenSourcesPanel();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-md text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
        >
          <span className="flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
            <span>Sources</span>
          </span>
          <span className="text-[11px] font-mono tabular-nums text-neutral-500">{activeBookSourcesCount}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenHandwritingProfile();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-md text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
        >
          <span className="flex items-center gap-2">
            <PenTool className="w-3.5 h-3.5 text-neutral-500" />
            <span>Handwriting profile</span>
          </span>
          <span className="text-[11px] font-mono tabular-nums text-neutral-500">
            {workspace.handwritingProfile.corrections.length}
          </span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden lg:block h-full shrink-0">{isOpen && sidebarContent}</div>

      {/* Mobile slide-over drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={onCloseMobile} />
          <div className="relative z-10 h-full shadow-xl">{sidebarContent}</div>
        </div>
      )}

      {/* New Book Modal */}
      {newBookModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl zk-card border zk-border shadow-xl p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-neutral-900 dark:text-neutral-50">
              Create new Book
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newBookTitle}
                  onChange={(e) => setNewBookTitle(e.target.value)}
                  placeholder="e.g., Neurobiology 301"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={newBookDesc}
                  onChange={(e) => setNewBookDesc(e.target.value)}
                  placeholder="Course goals, research scope, or project summary..."
                  className="w-full px-3 py-2 text-sm rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Accent color
                </label>
                <div className="flex items-center gap-2">
                  {BOOK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewBookColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full border-2 transition-transform ${
                        newBookColor === c ? 'border-neutral-900 dark:border-white scale-110' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewBookModal(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = newBookTitle.trim() || 'Untitled Book';
                  onCreateBook(t, newBookDesc.trim(), newBookColor);
                  setNewBookTitle('');
                  setNewBookDesc('');
                  setNewBookModal(false);
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Create Book
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename / Describe Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl zk-card border zk-border shadow-xl p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-neutral-900 dark:text-neutral-50 capitalize">
              Edit {editing.kind}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
                />
              </div>
              {editing.kind !== 'page' && (
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 resize-none"
                  />
                </div>
              )}
              {editing.kind === 'book' && (
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                    Accent color
                  </label>
                  <div className="flex items-center gap-2">
                    {BOOK_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setEditing({ ...editing, accentColor: c })}
                        style={{ backgroundColor: c }}
                        className={`w-6 h-6 rounded-full border-2 transition-transform ${
                          (editing.accentColor || BOOK_COLORS[0]) === c
                            ? 'border-neutral-900 dark:border-white scale-110'
                            : 'border-transparent'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onRenameEntity(
                    editing.kind,
                    editing.id,
                    editing.title.trim() || 'Untitled',
                    editing.description,
                    editing.accentColor
                  );
                  setEditing(null);
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Save changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl zk-card border zk-border shadow-xl p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-neutral-900 dark:text-neutral-50">
              Delete {confirmDelete.kind}?
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              This will permanently remove <strong>{confirmDelete.title}</strong>
              {confirmDelete.kind !== 'page' ? ' and all items nested inside it' : ''}. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteEntity(confirmDelete.kind, confirmDelete.id);
                  setConfirmDelete(null);
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {ctxMenu && (() => {
        const items: ContextMenuItem[] = [];
        if (ctxMenu.kind === 'book') {
          items.push({
            id: 'new-nb',
            label: 'New notebook',
            icon: <FolderPlus className="w-3.5 h-3.5" />,
            onSelect: () => {
              onCreateNotebook(ctxMenu.id, 'New Notebook');
              setExpandedBooks((p) => ({ ...p, [ctxMenu.id]: true }));
            },
          });
        } else if (ctxMenu.kind === 'notebook' && ctxMenu.bookId) {
          const bid = ctxMenu.bookId;
          items.push({
            id: 'new-note',
            label: 'New note',
            icon: <Plus className="w-3.5 h-3.5" />,
            onSelect: () => {
              onCreateNote(bid, ctxMenu.id, 'Untitled Note');
              setExpandedNotebooks((p) => ({ ...p, [ctxMenu.id]: true }));
            },
          });
        } else if (ctxMenu.kind === 'note') {
          items.push({
            id: 'new-page',
            label: 'New page',
            icon: <Plus className="w-3.5 h-3.5" />,
            onSelect: () => {
              onCreatePage(ctxMenu.id, `Page ${(ctxMenu.pageCount || 1) + 1}`);
              setExpandedNotes((p) => ({ ...p, [ctxMenu.id]: true }));
            },
          });
        }
        items.push(
          {
            id: 'rename',
            label: 'Rename / describe',
            icon: <Edit3 className="w-3.5 h-3.5" />,
            separatorBefore: items.length > 0,
            onSelect: () =>
              setEditing({
                kind: ctxMenu.kind,
                id: ctxMenu.id,
                title: ctxMenu.title,
                description: ctxMenu.description,
                accentColor: ctxMenu.accentColor,
              }),
          },
          {
            id: 'duplicate',
            label: 'Duplicate',
            icon: <Copy className="w-3.5 h-3.5" />,
            onSelect: () => onDuplicateEntity(ctxMenu.kind, ctxMenu.id),
          }
        );
        if (ctxMenu.kind !== 'page') {
          const favKind = ctxMenu.kind;
          items.push({
            id: 'favorite',
            label: ctxMenu.isFavorite ? 'Remove favorite' : 'Add to favorites',
            icon: <Star className={`w-3.5 h-3.5 ${ctxMenu.isFavorite ? 'fill-amber-400 text-amber-500' : ''}`} />,
            onSelect: () => onToggleFavorite(favKind, ctxMenu.id),
          });
        }
        items.push({
          id: 'delete',
          label: `Delete ${ctxMenu.kind}`,
          icon: <Trash2 className="w-3.5 h-3.5" />,
          danger: true,
          separatorBefore: true,
          onSelect: () => setConfirmDelete({ kind: ctxMenu.kind, id: ctxMenu.id, title: ctxMenu.title }),
        });
        return (
          <ContextMenu
            x={ctxMenu.x}
            y={ctxMenu.y}
            heading={ctxMenu.title}
            items={items}
            onClose={() => setCtxMenu(null)}
          />
        );
      })()}
    </>
  );
});

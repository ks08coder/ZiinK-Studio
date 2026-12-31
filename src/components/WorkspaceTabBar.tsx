import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, FileText, Layers, Pin, Plus, X, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Book, Note, Page, PageViewMode } from '../types/domain';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';

interface WorkspaceTabBarProps {
  books: Book[];
  notes: Note[];
  pages: Page[];
  openTabIds: string[];
  pinnedTabIds: string[];
  activePageId: string;
  activeViewMode: PageViewMode;
  comparePageId?: string | null;
  saveState: 'saved' | 'saving' | 'partial' | 'fallback' | 'error';
  onOpenStorage?: () => void;
  onSelectTab: (pageId: string) => void;
  onCloseTab: (pageId: string) => void;
  onCloseAllTabs?: () => void;
  onReopenClosedTab?: () => void;
  closedTabCount?: number;
  onRenameTab?: (pageId: string) => void;
  onCopyTabLink?: (pageId: string) => void;
  onTogglePinTab: (pageId: string) => void;
  onNewPageInActiveNote: () => void;
  onOpenPageInTab: (pageId: string) => void;
  onChangeViewMode: (mode: PageViewMode) => void;
  onSetComparePageId?: (pageId: string | null) => void;
}

export const WorkspaceTabBar: React.FC<WorkspaceTabBarProps> = ({
  books,
  notes,
  pages,
  openTabIds,
  pinnedTabIds,
  activePageId,
  activeViewMode,
  comparePageId,
  saveState,
  onOpenStorage,
  onSelectTab,
  onCloseTab,
  onCloseAllTabs,
  onReopenClosedTab,
  closedTabCount = 0,
  onRenameTab,
  onCopyTabLink,
  onTogglePinTab,
  onNewPageInActiveNote,
  onOpenPageInTab,
  onChangeViewMode,
  onSetComparePageId,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [comparePickerOpen, setComparePickerOpen] = useState(false);
  const [tabCtx, setTabCtx] = useState<{ x: number; y: number; page: Page; isPinned: boolean; canClose: boolean } | null>(null);
  const tabScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = tabScrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = tabScrollRef.current;
    if (!el) return;
    const onScroll = () => updateScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollState) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateScrollState);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [openTabIds.length, updateScrollState]);

  const scrollTabs = (dir: -1 | 1) => {
    tabScrollRef.current?.scrollBy({ left: dir * 190, behavior: 'smooth' });
  };

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const noteMap = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const pageMap = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);
  const pinnedSet = useMemo(() => new Set(pinnedTabIds), [pinnedTabIds]);

  const orderedTabs = useMemo(() => {
    const valid = openTabIds.map((id) => pageMap.get(id)).filter((p): p is Page => Boolean(p));
    const pinned = valid.filter((p) => pinnedSet.has(p.id));
    const unpinned = valid.filter((p) => !pinnedSet.has(p.id));
    return [...pinned, ...unpinned];
  }, [openTabIds, pageMap, pinnedSet]);

  const closedPages = useMemo(() => {
    const openSet = new Set(openTabIds);
    return pages.filter((p) => !openSet.has(p.id));
  }, [pages, openTabIds]);

  return (
    <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-1 sm:gap-2 px-2 pt-1.5 border-b zk-border zk-chrome shrink-0 select-none relative w-full min-w-0 max-w-full overflow-visible">
      {/* Row 1 (or Left on sm+): Slider-free Multi-Note & Multi-Page Tabs */}
      <div className="flex items-end min-w-0 w-full sm:w-auto sm:flex-1">
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollTabs(-1)}
            aria-label="Scroll tabs left"
            title="Scroll tabs left"
            className="mb-1 mr-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md zk-muted zk-hover"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}
        <div
          ref={tabScrollRef}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && tabScrollRef.current) {
              const el = tabScrollRef.current;
              if (el.scrollWidth > el.clientWidth + 4) {
                el.scrollLeft += e.deltaY;
              }
            }
          }}
          className="flex items-end gap-1 overflow-x-auto no-scrollbar scroll-smooth min-w-0 flex-1"
        >
        {orderedTabs.map((pg) => {
          const isActive = pg.id === activePageId;
          const isPinned = pinnedSet.has(pg.id);
          const note = noteMap.get(pg.noteId);
          const book = bookMap.get(pg.bookId);
          const canClose = orderedTabs.length > 1 && !isPinned;

          return (
            <div
              key={pg.id}
              onClick={() => onSelectTab(pg.id)}
              onMouseDown={(e) => {
                if (e.button === 1 && canClose) {
                  e.preventDefault();
                  onCloseTab(pg.id);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setTabCtx({ x: e.clientX, y: e.clientY, page: pg, isPinned, canClose });
              }}
              title={`${book?.title || 'Book'} › ${note?.title || 'Note'} › ${pg.title}`}
              className={`group flex items-center gap-1 pl-2 pr-1 sm:pl-2.5 sm:pr-1.5 py-1.5 rounded-t-lg text-xs cursor-pointer transition-colors shrink-0 max-w-[160px] sm:max-w-[185px] lg:max-w-[220px] border sm:border-b-0 ${
                isActive
                  ? 'zk-paper zk-border sm:-mb-px sm:pb-[7px] font-medium z-10'
                  : 'border-transparent zk-muted zk-hover pb-1.5'
              }`}
            >
              <span
                style={{ backgroundColor: book?.accentColor || '#1F5673' }}
                className="w-1.5 h-1.5 rounded-full shrink-0 opacity-85"
              />
              {isPinned && <Pin className="w-2.5 h-2.5 shrink-0 zk-accent-text rotate-45" />}
              <span className="truncate leading-none">
                {note && !isPinned && (
                  <span className="opacity-55 font-normal mr-1 hidden lg:inline">
                    {note.title.length > 12 ? `${note.title.slice(0, 12)}…` : note.title} /
                  </span>
                )}
                <span>{pg.title}</span>
              </span>

              <div className="flex items-center gap-0.5 ml-0.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePinTab(pg.id);
                  }}
                  title={isPinned ? 'Unpin tab' : 'Pin tab'}
                  className={`p-0.5 rounded transition-opacity ${
                    isPinned
                      ? 'opacity-75 hover:opacity-100'
                      : 'hidden sm:inline-flex opacity-0 group-hover:opacity-60 hover:!opacity-100'
                  }`}
                >
                  <Pin className="w-2.5 h-2.5" />
                </button>
                {canClose && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(pg.id);
                    }}
                    title="Close tab"
                    className={`p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 ${
                      isActive ? 'opacity-70 sm:opacity-60 sm:group-hover:opacity-100' : 'opacity-40 sm:opacity-0 sm:group-hover:opacity-80'
                    } hover:!opacity-100`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Close slider-free scrollable tabs container */}
        </div>
        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollTabs(1)}
            aria-label="Scroll tabs right"
            title="Scroll tabs right"
            className="mb-1 ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md zk-muted zk-hover"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Always-accessible Add Page / Open Another Tab */}
        <div className="flex items-center gap-0.5 pb-1 pl-0.5 shrink-0">
          <button
            type="button"
            onClick={onNewPageInActiveNote}
            title="New page in current note"
            aria-label="New page in current note"
            className="p-1.5 sm:p-1 rounded-md zk-muted zk-hover"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            title="Open another Note or Page in a tab"
            aria-label="Open another page in tab"
            className="p-1.5 sm:p-1 rounded-md zk-muted zk-hover"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2 (or Right on sm+): Save State, Compare Split & Surface Mode Switch */}
      <div className="flex items-center justify-between sm:justify-end gap-1.5 pb-1.5 shrink-0 border-t sm:border-t-0 zk-border-soft pt-1 sm:pt-0 w-full sm:w-auto min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenStorage}
            disabled={!onOpenStorage}
            title={
              saveState === 'saving'
                ? 'Saving…'
                : saveState === 'partial'
                ? 'Notes saved locally · Some heavy media stayed in memory (ZK-STG-QUOTA-04) — click to manage storage'
                : saveState === 'fallback'
                ? 'Emergency notes backup saved · IndexedDB full or unavailable (ZK-STG-QUOTA-04) — click to manage storage'
                : saveState === 'error'
                ? 'Storage full — click to export backup or inspect storage (ZK-STG-QUOTA-04)'
                : 'All changes saved locally in IndexedDB'
            }
            className={`text-[10.5px] sm:text-[11px] tabular-nums pr-0.5 whitespace-nowrap shrink-0 transition-colors ${
              saveState === 'saving'
                ? 'text-amber-600 dark:text-amber-400 font-medium'
                : saveState === 'partial' || saveState === 'fallback'
                ? 'text-amber-700 dark:text-amber-300 font-semibold underline decoration-dotted cursor-pointer'
                : saveState === 'error'
                ? 'text-red-600 dark:text-red-400 font-semibold underline cursor-pointer'
                : 'zk-muted hidden xl:inline'
            }`}
          >
            {saveState === 'saving'
              ? 'Saving…'
              : saveState === 'partial'
              ? 'Notes saved · Media full'
              : saveState === 'fallback'
              ? 'Fallback saved'
              : saveState === 'error'
              ? 'Storage full'
              : 'Saved'}
          </button>

          {onSetComparePageId && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setComparePickerOpen((v) => !v)}
                aria-label="Compare notes side-by-side"
                title="Open another note side-by-side to compare"
                className={`flex h-7 items-center gap-1 px-2 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  comparePageId
                    ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]/40'
                    : 'zk-border zk-card zk-hover zk-muted'
                }`}
              >
                <Columns2 className="w-3 h-3 shrink-0" />
                <span className="sm:hidden lg:inline">{comparePageId ? 'Comparing' : 'Compare'}</span>
              </button>

              {comparePickerOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setComparePickerOpen(false)} />
                  <div className="fixed left-2 right-2 top-24 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-72 max-h-72 overflow-y-auto thin-scroll rounded-xl zk-card border zk-border shadow-2xl p-1.5 z-40">
                    <div className="flex items-center justify-between px-2.5 py-1.5 text-[10.5px] font-semibold zk-muted">
                      <span>Compare Side-by-Side</span>
                      {comparePageId && (
                        <button
                          type="button"
                          onClick={() => {
                            onSetComparePageId(null);
                            setComparePickerOpen(false);
                          }}
                          className="text-red-600 hover:underline"
                        >
                          Close Split
                        </button>
                      )}
                    </div>
                    {pages
                      .filter((p) => p.id !== activePageId)
                      .map((pg) => {
                        const note = noteMap.get(pg.noteId);
                        const book = bookMap.get(pg.bookId);
                        const isPicked = pg.id === comparePageId;
                        return (
                          <button
                            key={pg.id}
                            type="button"
                            onClick={() => {
                              onSetComparePageId(pg.id);
                              setComparePickerOpen(false);
                            }}
                            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                              isPicked ? 'zk-accent-soft zk-accent-text' : 'zk-hover'
                            }`}
                          >
                            <span
                              style={{ backgroundColor: book?.accentColor || '#1F5673' }}
                              className="w-2 h-2 rounded-full shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium truncate">{pg.title}</div>
                              <div className="text-[10.5px] zk-muted truncate">
                                {book?.title} · {note?.title}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 p-0.5 rounded-lg border zk-border-soft bg-black/[0.04] dark:bg-white/[0.05] text-[11px] font-medium shrink-0">
          {(
            [
              { id: 'canvas', label: 'Canvas', icon: <Layers className="w-3 h-3 shrink-0" /> },
              { id: 'notes', label: 'Notes', icon: <FileText className="w-3 h-3 shrink-0" /> },
              { id: 'hybrid', label: 'Split', icon: <Columns2 className="w-3 h-3 shrink-0" /> },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeViewMode(m.id)}
              title={m.label}
              className={`flex items-center gap-1 px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                activeViewMode === m.id && !comparePageId ? 'zk-card shadow-xs font-semibold' : 'zk-muted'
              }`}
            >
              {m.icon}
              <span className="inline sm:hidden md:inline">{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Quick Open-Tab Picker Dropdown */}
      {pickerOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setPickerOpen(false)} />
          <div className="fixed left-2 right-2 top-24 sm:absolute sm:left-3 sm:right-auto sm:top-full sm:mt-1 sm:w-72 max-h-72 overflow-y-auto thin-scroll rounded-xl zk-card border zk-border shadow-2xl p-1.5 z-40">
            <div className="px-2.5 py-1.5 text-[10.5px] font-semibold zk-muted">
              Open Note or Page in New Tab
            </div>
            {(closedPages.length > 0 ? closedPages : pages).map((pg) => {
              const note = noteMap.get(pg.noteId);
              const book = bookMap.get(pg.bookId);
              return (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => {
                    onOpenPageInTab(pg.id);
                    setPickerOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left zk-hover transition-colors"
                >
                  <span
                    style={{ backgroundColor: book?.accentColor || '#1F5673' }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{pg.title}</div>
                    <div className="text-[10.5px] zk-muted truncate">
                      {book?.title} · {note?.title}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {tabCtx && (() => {
        const ctxItems: ContextMenuItem[] = [
          {
            id: 'pin',
            label: tabCtx.isPinned ? 'Unpin tab' : 'Pin tab',
            icon: <Pin className="w-3.5 h-3.5" />,
            onSelect: () => onTogglePinTab(tabCtx.page.id),
          },
          ...(onSetComparePageId && tabCtx.page.id !== activePageId
            ? [
                {
                  id: 'compare',
                  label: comparePageId === tabCtx.page.id ? 'Close side-by-side compare' : 'Compare side-by-side',
                  icon: <Columns2 className="w-3.5 h-3.5" />,
                  onSelect: () =>
                    onSetComparePageId(comparePageId === tabCtx.page.id ? null : tabCtx.page.id),
                },
              ]
            : []),
          ...(onRenameTab
            ? [
                {
                  id: 'rename',
                  label: 'Rename tab (F2)',
                  onSelect: () => onRenameTab(tabCtx.page.id),
                },
              ]
            : []),
          ...(onCopyTabLink
            ? [
                {
                  id: 'copy-link',
                  label: 'Copy link to block / page',
                  onSelect: () => onCopyTabLink(tabCtx.page.id),
                },
              ]
            : []),
          ...(onReopenClosedTab && closedTabCount > 0
            ? [
                {
                  id: 'reopen',
                  label: `Reopen closed tab (${closedTabCount})`,
                  onSelect: () => onReopenClosedTab(),
                },
              ]
            : []),
          {
            id: 'new-page',
            label: 'New page in active note',
            icon: <Plus className="w-3.5 h-3.5" />,
            separatorBefore: true,
            onSelect: () => onNewPageInActiveNote(),
          },
          {
            id: 'close',
            label: 'Close tab',
            icon: <X className="w-3.5 h-3.5" />,
            danger: true,
            disabled: !tabCtx.canClose,
            separatorBefore: true,
            onSelect: () => onCloseTab(tabCtx.page.id),
          },
          ...(onCloseAllTabs
            ? [
                {
                  id: 'close-all',
                  label: 'Close all unpinned tabs',
                  danger: true,
                  disabled: orderedTabs.filter((t) => !pinnedSet.has(t.id)).length <= 1,
                  onSelect: () => onCloseAllTabs(),
                },
              ]
            : []),
        ];
        return (
          <ContextMenu
            x={tabCtx.x}
            y={tabCtx.y}
            heading={tabCtx.page.title}
            items={ctxItems}
            onClose={() => setTabCtx(null)}
          />
        );
      })()}
    </div>
  );
};

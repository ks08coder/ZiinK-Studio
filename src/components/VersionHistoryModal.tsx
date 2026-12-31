import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Clock,
  FileText,
  History,
  Layers,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
  CheckCircle2,
} from 'lucide-react';
import type { Page, SessionVersionEntry } from '../types/domain';
import { blocksToMarkdown } from '../services/canvasUtils';

interface VersionHistoryModalProps {
  versions: SessionVersionEntry[];
  activePageId: string | null;
  activeNoteId: string | null;
  currentPages: Page[];
  onSaveCheckpoint: (label: string) => void;
  onRestoreVersion: (entry: SessionVersionEntry) => void;
  onRestoreSinglePage: (entry: SessionVersionEntry, pageId: string) => void;
  onClearHistory: () => void;
  onClose: () => void;
}

type HistoryFilter = 'all' | 'page' | 'note' | 'checkpoint';

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function relativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  return `${diffHr}h ago`;
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({
  versions,
  activePageId,
  activeNoteId,
  currentPages,
  onSaveCheckpoint,
  onRestoreVersion,
  onRestoreSinglePage,
  onClearHistory,
  onClose,
}) => {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [query, setQuery] = useState('');
  const [checkpointName, setCheckpointName] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(versions[0]?.id || null);
  const [previewTab, setPreviewTab] = useState<'summary' | 'notes' | 'canvas'>('summary');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return versions.filter((v) => {
      if (filter === 'checkpoint' && v.kind !== 'checkpoint') return false;
      if (filter === 'page' && activePageId) {
        const hitActive = v.activePageId === activePageId || v.diff.changedPageIds.includes(activePageId);
        if (!hitActive) return false;
      }
      if (filter === 'note' && activeNoteId && v.activeNoteId !== activeNoteId) return false;
      if (q) {
        const hay = `${v.label} ${v.activePageTitle || ''} ${v.activeNoteTitle || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [versions, filter, query, activePageId, activeNoteId]);

  const selected = useMemo(
    () => filtered.find((v) => v.id === selectedId) || filtered[0] || null,
    [filtered, selectedId]
  );

  const previewPage = useMemo(() => {
    if (!selected) return null;
    if (activePageId) {
      const exact = selected.snapshot.pages.find((p) => p.id === activePageId);
      if (exact) return exact;
    }
    if (selected.activePageId) {
      const snapActive = selected.snapshot.pages.find((p) => p.id === selected.activePageId);
      if (snapActive) return snapActive;
    }
    return selected.snapshot.pages[0] || null;
  }, [selected, activePageId]);

  const currentComparePage = useMemo(() => {
    if (!previewPage) return null;
    return currentPages.find((p) => p.id === previewPage.id) || null;
  }, [previewPage, currentPages]);

  const handleCreateCheckpoint = (e: React.FormEvent) => {
    e.preventDefault();
    const label = checkpointName.trim() || `Checkpoint ${versions.filter((v) => v.kind === 'checkpoint').length + 1}`;
    onSaveCheckpoint(label);
    setCheckpointName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Session Version History"
        className="w-full max-w-5xl h-[min(88dvh,720px)] rounded-2xl bg-white dark:bg-[#11161E] border border-neutral-200 dark:border-neutral-800 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0E1117] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-neutral-900 dark:text-neutral-50">
                Session Version History
              </h2>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                {versions.length} saved snapshot{versions.length === 1 ? '' : 's'} this session · zero-loss restore
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateCheckpoint} className="flex items-center gap-1.5 flex-1 sm:flex-initial max-w-sm">
            <input
              type="text"
              value={checkpointName}
              onChange={(e) => setCheckpointName(e.target.value)}
              placeholder="Name checkpoint (optional)..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#161B22] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close version history"
              className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Body Split */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
          {/* Left Timeline List */}
          <div className="w-full md:w-80 lg:w-96 border-b md:border-b-0 md:border-r border-neutral-200 dark:border-neutral-800 flex flex-col min-h-[200px] max-h-[42%] md:max-h-none bg-[#F9FAFB] dark:bg-[#0E1117]/60">
            <div className="p-2.5 space-y-2 border-b border-neutral-200/70 dark:border-neutral-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter versions..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#161B22] border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-neutral-200/70 dark:bg-neutral-800 text-[11px] font-medium">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'page', label: 'Page' },
                    { id: 'note', label: 'Note' },
                    { id: 'checkpoint', label: 'Saved' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilter(t.id)}
                    className={`py-1 rounded-md transition-colors ${
                      filter === t.id
                        ? 'bg-white dark:bg-[#1C2128] text-neutral-900 dark:text-neutral-100 shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto thin-scroll p-2 space-y-1">
              {filtered.length === 0 ? (
                <div className="px-3 py-10 text-center text-xs text-neutral-500">
                  No versions match this filter yet.
                </div>
              ) : (
                filtered.map((entry, idx) => {
                  const isSel = selected?.id === entry.id;
                  const isLatest = versions[0]?.id === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedId(entry.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all space-y-1 ${
                        isSel
                          ? 'bg-white dark:bg-[#161B22] border-blue-500 shadow-xs ring-1 ring-blue-500/20'
                          : 'bg-transparent border-transparent hover:bg-white/80 dark:hover:bg-[#161B22]/70 hover:border-neutral-200 dark:hover:border-neutral-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {entry.kind === 'checkpoint' ? (
                            <BookmarkPlus className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          ) : entry.kind === 'restore' ? (
                            <RotateCcw className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                          )}
                          <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                            {entry.label}
                          </span>
                        </div>
                        {isLatest && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium shrink-0">
                            Latest
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-neutral-500 dark:text-neutral-400">
                        <span className="truncate max-w-[170px]">
                          {entry.activeNoteTitle || 'Workspace'}
                          {entry.activePageTitle ? ` › ${entry.activePageTitle}` : ''}
                        </span>
                        <span className="font-mono tabular-nums shrink-0">
                          #{versions.length - versions.indexOf(entry)} · {formatTime(entry.createdAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono tabular-nums pt-0.5">
                        {entry.diff.canvasItemsDelta !== 0 && (
                          <span
                            className={`px-1.5 py-0.2 rounded ${
                              entry.diff.canvasItemsDelta > 0
                                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                                : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {entry.diff.canvasItemsDelta > 0 ? '+' : ''}
                            {entry.diff.canvasItemsDelta} canvas
                          </span>
                        )}
                        {entry.diff.blocksDelta !== 0 && (
                          <span
                            className={`px-1.5 py-0.2 rounded ${
                              entry.diff.blocksDelta > 0
                                ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                                : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {entry.diff.blocksDelta > 0 ? '+' : ''}
                            {entry.diff.blocksDelta} blocks
                          </span>
                        )}
                        {entry.diff.wordsDelta !== 0 && (
                          <span className="text-neutral-500">
                            {entry.diff.wordsDelta > 0 ? '+' : ''}
                            {entry.diff.wordsDelta} words
                          </span>
                        )}
                        {entry.diff.pagesAdded > 0 && (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            +{entry.diff.pagesAdded} pg
                          </span>
                        )}
                        {entry.diff.pagesRemoved > 0 && (
                          <span className="text-red-600 dark:text-red-400">
                            -{entry.diff.pagesRemoved} pg
                          </span>
                        )}
                        {idx === filtered.length - 1 &&
                          entry.diff.canvasItemsDelta === 0 &&
                          entry.diff.blocksDelta === 0 &&
                          entry.diff.wordsDelta === 0 &&
                          entry.diff.pagesAdded === 0 &&
                          entry.diff.pagesRemoved === 0 && (
                            <span className="text-neutral-400">Session baseline</span>
                          )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {versions.length > 1 && (
              <div className="p-2 border-t border-neutral-200/70 dark:border-neutral-800 flex items-center justify-between text-[11px] text-neutral-500">
                <span className="tabular-nums">{filtered.length} shown</span>
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="flex items-center gap-1 px-2 py-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear old</span>
                </button>
              </div>
            )}
          </div>

          {/* Right Live Inspector */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white dark:bg-[#161B22]">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-display font-semibold text-neutral-900 dark:text-neutral-50 truncate">
                        {selected.label}
                      </h3>
                      <span className="text-[11px] text-neutral-400 font-mono">
                        {relativeTime(selected.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Captured {formatTime(selected.createdAt)} · {selected.snapshot.books.length}B /{' '}
                      {selected.snapshot.notebooks.length}NB / {selected.snapshot.notes.length}N /{' '}
                      {selected.snapshot.pages.length}P
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {previewPage && (
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreSinglePage(selected, previewPage.id);
                          onClose();
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Restore page</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreVersion(selected);
                        onClose();
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium hover:opacity-90"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore full state</span>
                    </button>
                  </div>
                </div>

                {/* Inspector Tabs */}
                <div className="flex items-center gap-1 px-4 pt-2.5 pb-2 border-b border-neutral-100 dark:border-neutral-800/80 text-xs">
                  {(
                    [
                      { id: 'summary', label: 'Snapshot Diff', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
                      { id: 'notes', label: 'Notes Text', icon: <FileText className="w-3.5 h-3.5" /> },
                      { id: 'canvas', label: 'Canvas Preview', icon: <Sparkles className="w-3.5 h-3.5" /> },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPreviewTab(tab.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
                        previewTab === tab.id
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
                  {previewTab === 'summary' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0E1117] border border-neutral-200/70 dark:border-neutral-800">
                          <div className="text-[10px] uppercase tracking-wider text-neutral-500">Books</div>
                          <div className="text-lg font-display font-bold tabular-nums mt-0.5">
                            {selected.snapshot.books.length}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0E1117] border border-neutral-200/70 dark:border-neutral-800">
                          <div className="text-[10px] uppercase tracking-wider text-neutral-500">Notebooks</div>
                          <div className="text-lg font-display font-bold tabular-nums mt-0.5">
                            {selected.snapshot.notebooks.length}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0E1117] border border-neutral-200/70 dark:border-neutral-800">
                          <div className="text-[10px] uppercase tracking-wider text-neutral-500">Notes</div>
                          <div className="text-lg font-display font-bold tabular-nums mt-0.5">
                            {selected.snapshot.notes.length}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#0E1117] border border-neutral-200/70 dark:border-neutral-800">
                          <div className="text-[10px] uppercase tracking-wider text-neutral-500">Pages</div>
                          <div className="text-lg font-display font-bold tabular-nums mt-0.5">
                            {selected.snapshot.pages.length}
                          </div>
                        </div>
                      </div>

                      {previewPage && (
                        <div className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                              Previewing: {previewPage.title}
                            </span>
                            {currentComparePage && (
                              <span className="text-[11px] font-mono text-neutral-500">
                                vs live: {previewPage.canvas.items.length}→{currentComparePage.canvas.items.length} items ·{' '}
                                {previewPage.blocks.length}→{currentComparePage.blocks.length} blocks
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-[11px]">
                            <div className="p-2 rounded-lg bg-neutral-50 dark:bg-neutral-900">
                              <div className="text-neutral-500">Canvas items</div>
                              <div className="font-mono font-semibold tabular-nums">
                                {previewPage.canvas.items.length}
                              </div>
                            </div>
                            <div className="p-2 rounded-lg bg-neutral-50 dark:bg-neutral-900">
                              <div className="text-neutral-500">AI clouds</div>
                              <div className="font-mono font-semibold tabular-nums">
                                {previewPage.canvas.clouds.length}
                              </div>
                            </div>
                            <div className="p-2 rounded-lg bg-neutral-50 dark:bg-neutral-900">
                              <div className="text-neutral-500">Note blocks</div>
                              <div className="font-mono font-semibold tabular-nums">
                                {previewPage.blocks.length}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <p className="text-[11px] text-neutral-500 leading-relaxed">
                        Every restore automatically creates a safety checkpoint of your current state first, so you can jump forward or backward freely throughout your entire session.
                      </p>
                    </div>
                  )}

                  {previewTab === 'notes' && previewPage && (
                    <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#0E1117] border border-neutral-200 dark:border-neutral-800">
                      <pre className="text-xs font-mono whitespace-pre-wrap leading-relaxed text-neutral-800 dark:text-neutral-200">
                        {blocksToMarkdown(previewPage.blocks) || '(Empty notes page at this version)'}
                      </pre>
                    </div>
                  )}

                  {previewTab === 'canvas' && previewPage && (
                    <div className="space-y-2">
                      <div className="h-72 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0E1117] overflow-hidden relative">
                        {previewPage.canvas.items.length === 0 ? (
                          <div className="h-full flex items-center justify-center text-xs text-neutral-400">
                            No canvas items in this version
                          </div>
                        ) : (
                          <CanvasMiniSvg items={previewPage.canvas.items} />
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-500 tabular-nums">
                        Pattern: <span className="capitalize">{previewPage.canvas.pattern}</span> ·{' '}
                        {previewPage.canvas.items.length} item(s) · {previewPage.canvas.clouds.length} AI cloud(s)
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-neutral-400">
                Select a version on the left to inspect it.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const CanvasMiniSvg: React.FC<{ items: Page['canvas']['items'] }> = ({ items }) => {
  const bounds = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const it of items) {
      if (it.kind === 'stroke') {
        for (const p of it.points) {
          minX = Math.min(minX, p.x);
          minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x);
          maxY = Math.max(maxY, p.y);
        }
      } else {
        minX = Math.min(minX, it.x);
        minY = Math.min(minY, it.y);
        maxX = Math.max(maxX, it.x + Math.max(20, Math.abs(it.w)));
        maxY = Math.max(maxY, it.y + Math.max(20, Math.abs(it.h)));
      }
    }
    if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 400, h: 300 };
    const pad = 40;
    return {
      x: minX - pad,
      y: minY - pad,
      w: Math.max(160, maxX - minX + pad * 2),
      h: Math.max(120, maxY - minY + pad * 2),
    };
  }, [items]);

  return (
    <svg
      viewBox={`${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}`}
      className="w-full h-full"
      preserveAspectRatio="xMidYMid meet"
    >
      {items.map((it) => {
        if (it.kind === 'stroke') {
          const d = it.points
            .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' ');
          return (
            <path
              key={it.id}
              d={d}
              fill="none"
              stroke={it.color}
              strokeWidth={Math.max(2, it.size)}
              strokeOpacity={it.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        }
        if (it.kind === 'rect' || it.kind === 'sticky' || it.kind === 'text' || it.kind === 'tape') {
          const fill =
            it.kind === 'sticky'
              ? it.bgColor || '#FEF08A'
              : it.kind === 'tape'
              ? '#F59E0B'
              : it.kind === 'rect'
              ? it.fillColor || 'rgba(37,99,235,0.1)'
              : 'rgba(148,163,184,0.16)';
          return (
            <rect
              key={it.id}
              x={it.x}
              y={it.y}
              width={Math.max(16, it.w)}
              height={Math.max(12, it.h)}
              rx={6}
              fill={fill}
              stroke={it.kind === 'rect' ? it.strokeColor : '#64748B'}
              strokeWidth={2}
            />
          );
        }
        if (it.kind === 'ellipse') {
          return (
            <ellipse
              key={it.id}
              cx={it.x + it.w / 2}
              cy={it.y + it.h / 2}
              rx={Math.abs(it.w) / 2}
              ry={Math.abs(it.h) / 2}
              fill={it.fillColor || 'rgba(37,99,235,0.1)'}
              stroke={it.strokeColor}
              strokeWidth={2}
            />
          );
        }
        if (it.kind === 'image') {
          return (
            <rect
              key={it.id}
              x={it.x}
              y={it.y}
              width={it.w}
              height={it.h}
              rx={4}
              fill="rgba(59,130,246,0.15)"
              stroke="#3B82F6"
              strokeWidth={2}
            />
          );
        }
        return null;
      })}
    </svg>
  );
};

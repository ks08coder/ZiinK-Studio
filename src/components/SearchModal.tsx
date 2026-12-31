import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  CheckCircle2,
  FilePlus,
  FileText,
  Layers,
  Loader2,
  PenTool,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { SearchResultItem, WorkspaceState } from '../types/domain';
import { hybridSearchWorkspace, type HybridSearchFilters } from '../services/zinkCore';
import { callZinkCoreSynthesize, type ZinkCoreSynthesisResult } from '../services/aiClient';

interface SearchModalProps {
  workspace: WorkspaceState;
  onClose: () => void;
  onNavigate: (item: SearchResultItem) => void;
  onInsertSynthesisToNotes?: (title: string, markdown: string) => void;
  onOpenCitationGraph?: () => void;
}

const MATCH_BADGE: Record<NonNullable<SearchResultItem['matchType']>, { label: string; cls: string }> = {
  exact: { label: 'Exact', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  bm25: { label: 'BM25', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  semantic: { label: 'Semantic', cls: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' },
  expanded: { label: 'Expanded', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  formula: { label: 'Formula', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' },
};

export const SearchModal: React.FC<SearchModalProps> = ({
  workspace,
  onClose,
  onNavigate,
  onInsertSynthesisToNotes,
  onOpenCitationGraph,
}) => {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<HybridSearchFilters['scope']>('all');
  const [kindFilter, setKindFilter] = useState<HybridSearchFilters['kindFilter']>('all');
  const [dateRange, setDateRange] = useState<HybridSearchFilters['dateRange']>('any');
  const [formulaOnly, setFormulaOnly] = useState(false);
  const [sourceType, setSourceType] = useState<NonNullable<HybridSearchFilters['sourceType']>>('all');

  const [synthBusy, setSynthBusy] = useState(false);
  const [synthError, setSynthError] = useState<string | null>(null);
  const [synthesis, setSynthesis] = useState<ZinkCoreSynthesisResult | null>(null);

  const searchRes = useMemo(
    () =>
      hybridSearchWorkspace(workspace, query, {
        scope,
        kindFilter,
        dateRange,
        formulaOnly,
        sourceType,
      }),
    [workspace, query, scope, kindFilter, dateRange, formulaOnly, sourceType]
  );

  const results = searchRes.results;

  const handleSynthesize = async () => {
    if (!query.trim() || results.length === 0 || synthBusy) return;
    setSynthBusy(true);
    setSynthError(null);
    try {
      const passages = results.slice(0, 14).map((r) => ({
        sourceId: r.sourceId,
        title: r.title,
        location: r.location || r.subtitle,
        kind: r.kind,
        snippet: r.highlightText || r.snippet,
      }));
      const out = await callZinkCoreSynthesize({
        query: query.trim(),
        expandedTerms: searchRes.expandedTerms,
        passages,
      });
      setSynthesis(out);
    } catch (err) {
      setSynthError(err instanceof Error ? err.message : 'ZiinK Core synthesis failed.');
    } finally {
      setSynthBusy(false);
    }
  };

  const handleSaveSynthesis = () => {
    if (!synthesis || !onInsertSynthesisToNotes) return;
    const md = [
      `> **ZiinK Core v1 Synthesis** · Confidence: **${synthesis.confidence.toUpperCase()}**`,
      '',
      synthesis.overview,
      '',
      ...synthesis.clusters.map(
        (c) => `### ${c.topic}\n${c.synthesis}\n_Refs: ${c.refs.join(', ')}_`
      ),
      synthesis.agreements.length > 0
        ? `\n### Agreements Across Sources\n${synthesis.agreements.map((a) => `- ${a}`).join('\n')}`
        : '',
      synthesis.contradictions.length > 0
        ? `\n### Contradictions & Tensions\n${synthesis.contradictions
            .map((ct) => `- **[${ct.severity.toUpperCase()}]** ${ct.issue} (${ct.sources.join(' vs ')})`)
            .join('\n')}`
        : '',
      synthesis.gaps.length > 0
        ? `\n### Knowledge Gaps\n${synthesis.gaps.map((g) => `- ${g}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    onInsertSynthesisToNotes(`Synthesis: ${query.trim()}`, md);
    onClose();
  };

  const iconFor = (kind: SearchResultItem['kind']) => {
    switch (kind) {
      case 'book':
        return <BookOpen className="w-4 h-4 zk-accent-text" />;
      case 'notebook':
        return <BookMarked className="w-4 h-4 zk-muted" />;
      case 'note':
        return <FileText className="w-4 h-4 zk-muted" />;
      case 'page':
        return <Layers className="w-4 h-4 zk-accent-text" />;
      case 'canvas':
        return <PenTool className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'source':
        return <BookOpen className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      default:
        return <FileText className="w-4 h-4 zk-muted" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-[2px] pt-[5vh] p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Bar */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b zk-border zk-chrome">
          <Search className="w-4 h-4 zk-accent-text shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (synthesis) setSynthesis(null);
            }}
            placeholder="Hybrid BM25 + semantic search across PDFs, notes, handwriting OCR & formulas..."
            className="flex-1 bg-transparent text-sm focus:outline-none placeholder:opacity-55"
          />
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg border zk-border zk-card text-[11px] shrink-0">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-2 py-1 rounded-md ${scope === 'all' ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-muted'}`}
            >
              All Books
            </button>
            <button
              type="button"
              onClick={() => setScope('active-book')}
              className={`px-2 py-1 rounded-md ${scope === 'active-book' ? 'zk-accent-soft zk-accent-text font-semibold' : 'zk-muted'}`}
            >
              This Book
            </button>
          </div>
          <button type="button" onClick={onClose} aria-label="Close search" className="p-1.5 rounded-lg zk-hover">
            <X className="w-4 h-4 zk-muted" />
          </button>
        </div>

        {/* Scoped Filter Strip + Actions */}
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-b zk-border-soft zk-chrome text-[11px] flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'page', label: 'Pages' },
                { id: 'block', label: 'Notes' },
                { id: 'canvas', label: 'Handwriting' },
                { id: 'source', label: 'Sources' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setKindFilter(f.id)}
                className={`px-2 py-0.5 rounded-md font-medium ${
                  kindFilter === f.id ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'
                }`}
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFormulaOnly((v) => !v)}
              className={`px-2 py-0.5 rounded-md font-mono font-semibold border ${
                formulaOnly ? 'border-rose-400 bg-rose-500/15 text-rose-700 dark:text-rose-300' : 'zk-border zk-muted zk-hover'
              }`}
              title="Only show blocks & passages containing equations or formulas"
            >
              Σ Formulas
            </button>
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as HybridSearchFilters['dateRange'])}
              className="px-2 py-0.5 rounded-md zk-card border zk-border zk-muted"
            >
              <option value="any">Any date</option>
              <option value="today">Today</option>
              <option value="7d">Past 7 days</option>
              <option value="30d">Past 30 days</option>
            </select>
            {kindFilter === 'source' && (
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as NonNullable<HybridSearchFilters['sourceType']>)}
                className="px-2 py-0.5 rounded-md zk-card border zk-border zk-muted"
              >
                <option value="all">All types</option>
                <option value="pdf">PDF</option>
                <option value="url">Web URL</option>
                <option value="youtube">YouTube</option>
                <option value="txt">TXT</option>
                <option value="md">MD</option>
                <option value="docx">DOCX</option>
              </select>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {onOpenCitationGraph && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCitationGraph();
                }}
                className="px-2.5 py-1 rounded-md border zk-border zk-card zk-hover font-medium"
              >
                Citation Graph
              </button>
            )}
            <button
              type="button"
              disabled={!query.trim() || results.length === 0 || synthBusy}
              onClick={handleSynthesize}
              className="flex items-center gap-1.5 px-3 py-1 rounded-md zk-accent-btn font-medium disabled:opacity-45"
            >
              {synthBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Synthesize (ZiinK Core)</span>
            </button>
          </div>
        </div>

        {/* Expanded Query Terms & Retrieval Stats */}
        {query.trim() && (
          <div className="px-4 py-1.5 border-b zk-border-soft flex items-center justify-between gap-2 text-[10.5px] zk-muted flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold">Expanded:</span>
              {searchRes.expandedTerms.length > 0 ? (
                searchRes.expandedTerms.slice(0, 7).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setQuery((prev) => `${prev.trim()} ${t}`)}
                    className="px-1.5 py-0.5 rounded zk-card border zk-border-soft zk-hover"
                  >
                    + {t}
                  </button>
                ))
              ) : (
                <span className="opacity-70">No extra synonyms triggered</span>
              )}
            </div>
            <span className="font-mono tabular-nums shrink-0">
              {searchRes.stats.indexedDocs} indexed · {searchRes.stats.bm25Hits} BM25 · {searchRes.stats.semanticHits} semantic
            </span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
          {synthError && (
            <div className="p-3 rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {synthError}
            </div>
          )}

          {/* Cross-Source Synthesis & Contradiction Cards */}
          {synthesis && (
            <div className="rounded-2xl border zk-border zk-card p-4 space-y-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider">
                    <span className="zk-accent-text font-bold">ZiinK Core v1 · Cross-Source Synthesis</span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-semibold ${
                        synthesis.confidence === 'high'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : synthesis.confidence === 'medium'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-red-500/15 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {synthesis.confidence} confidence
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed mt-1.5">{synthesis.overview}</p>
                </div>
                {onInsertSynthesisToNotes && (
                  <button
                    type="button"
                    onClick={handleSaveSynthesis}
                    className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg zk-accent-btn text-[11px] font-medium"
                  >
                    <FilePlus className="w-3.5 h-3.5" />
                    <span>Save to Notes</span>
                  </button>
                )}
              </div>

              {synthesis.clusters.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {synthesis.clusters.map((cl, i) => (
                    <div key={i} className="p-3 rounded-xl zk-paper border zk-border-soft space-y-1">
                      <div className="text-xs font-display font-semibold">{cl.topic}</div>
                      <p className="text-[11.5px] zk-muted leading-relaxed">{cl.synthesis}</p>
                      {cl.refs.length > 0 && (
                        <div className="text-[10px] font-mono zk-accent-text pt-0.5">{cl.refs.join(' · ')}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11.5px]">
                {synthesis.agreements.length > 0 && (
                  <div className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Agreements</span>
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {synthesis.agreements.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {synthesis.contradictions.length > 0 && (
                  <div className="p-3 rounded-xl border border-amber-300/80 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/25 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Contradictions &amp; Tensions</span>
                    </div>
                    <ul className="space-y-1">
                      {synthesis.contradictions.map((c, i) => (
                        <li key={i} className="leading-snug">
                          <span className="font-mono text-[10px] uppercase font-bold mr-1">[{c.severity}]</span>
                          {c.issue}{' '}
                          <span className="opacity-70 text-[10.5px]">({c.sources.join(' vs ')})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {synthesis.gaps.length > 0 && (
                <div className="text-[11px] zk-muted pt-1 border-t zk-border-soft">
                  <span className="font-semibold">Knowledge Gaps:</span> {synthesis.gaps.join(' · ')}
                </div>
              )}

              {synthesis.followUpQueries.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  {synthesis.followUpQueries.map((fq, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setQuery(fq);
                        setSynthesis(null);
                      }}
                      className="px-2 py-0.5 rounded-md border zk-border zk-paper zk-hover text-[10.5px]"
                    >
                      ↳ {fq}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Hybrid Search Result List */}
          {results.length === 0 ? (
            <div className="py-14 text-center text-sm zk-muted">
              No matches found for “{query}”. Try toggling off filters or searching a related concept.
            </div>
          ) : (
            <div className="divide-y zk-border-soft rounded-xl border zk-border zk-card overflow-hidden">
              {results.map((item) => {
                const badge = item.matchType ? MATCH_BADGE[item.matchType] : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item);
                      onClose();
                    }}
                    className="w-full flex items-start gap-3 px-4 py-3 text-left zk-hover transition-colors"
                  >
                    <div className="mt-0.5 shrink-0">{iconFor(item.kind)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-medium truncate">{item.title}</span>
                          {badge && (
                            <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold shrink-0 ${badge.cls}`}>
                              {badge.label}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] zk-muted shrink-0">
                          {item.score !== undefined && query.trim() && (
                            <span className="font-mono tabular-nums">{item.score}%</span>
                          )}
                          <span className="whitespace-nowrap">{item.subtitle}</span>
                        </div>
                      </div>
                      {item.snippet && (
                        <p className="text-xs zk-muted line-clamp-2 mt-0.5 leading-relaxed">{item.snippet}</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

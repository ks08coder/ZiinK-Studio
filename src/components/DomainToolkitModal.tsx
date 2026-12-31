import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  Copy,
  Edit3,
  FilePlus,
  LayoutGrid,
  Layers,
  List,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  DOMAIN_META,
  DOMAIN_SYMBOLS,
  DOMAIN_TEMPLATES,
  FORMULA_CATALOG,
  SCIENTIFIC_CONSTANTS,
  formatSciNumber,
  safeEvaluateMath,
  type DomainId,
  type DomainTemplate,
} from '../services/scientific';

export interface CanvasToolkitPayload {
  title: string;
  content: string;
  meta?: string;
  kind: 'formula' | 'template' | 'symbol';
  domain: DomainId;
  asHandwritten?: boolean;
}

interface DomainToolkitModalProps {
  defaultDomain?: DomainId | 'all';
  onInsertSymbol: (symbol: string) => void;
  onInsertTemplateToNotes: (tpl: DomainTemplate) => void;
  onInsertTemplateToCanvas: (payload: CanvasToolkitPayload) => void;
  onClose: () => void;
}

type ToolkitKindFilter = 'all' | 'pinned' | 'custom' | 'formula' | 'template' | 'symbol';
type ToolkitMode = 'browse' | 'calculator';

interface CustomToolkitItem {
  id: string;
  title: string;
  content: string;
  note?: string;
  exampleExpr?: string;
  domain: DomainId;
  kind: 'formula' | 'template' | 'symbol';
}

interface UnifiedEntry {
  id: string;
  kind: 'formula' | 'template' | 'symbol';
  title: string;
  body: string;
  meta?: string;
  searchHay: string;
  domain: DomainId;
  exampleExpr?: string;
  templateRef?: DomainTemplate;
  isCustom?: boolean;
  customRef?: CustomToolkitItem;
}

const CUSTOM_ITEMS_KEY = 'zink_toolkit_custom_v1';
const PINNED_ITEMS_KEY = 'zink_toolkit_pinned_v1';
const LAYOUT_KEY = 'zink_toolkit_layout_v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const DomainToolkitModal: React.FC<DomainToolkitModalProps> = ({
  defaultDomain = 'all',
  onInsertSymbol,
  onInsertTemplateToNotes,
  onInsertTemplateToCanvas,
  onClose,
}) => {
  const [mode, setMode] = useState<ToolkitMode>('browse');
  const [kindFilter, setKindFilter] = useState<ToolkitKindFilter>('all');
  const [domain, setDomain] = useState<DomainId | 'all'>(defaultDomain);
  const [query, setQuery] = useState('');
  const [layout, setLayout] = useState<'list' | 'grid'>(() => readJson(LAYOUT_KEY, 'list'));
  const [canvasHandwritten, setCanvasHandwritten] = useState(false);
  const [calcExpr, setCalcExpr] = useState('sqrt(3^2 + 4^2)');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [customItems, setCustomItems] = useState<CustomToolkitItem[]>(() =>
    readJson<CustomToolkitItem[]>(CUSTOM_ITEMS_KEY, [])
  );
  const [pinnedIds, setPinnedIds] = useState<string[]>(() =>
    readJson<string[]>(PINNED_ITEMS_KEY, ['f_pythag', 'f_quad', 'f_gas', 'f_bmi'])
  );

  // Add/Edit custom entry form state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftExpr, setDraftExpr] = useState('');
  const [draftDomain, setDraftDomain] = useState<DomainId>('maths');
  const [draftKind, setDraftKind] = useState<'formula' | 'template' | 'symbol'>('formula');

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_ITEMS_KEY, JSON.stringify(customItems));
    } catch {
      // ignore
    }
  }, [customItems]);

  useEffect(() => {
    try {
      localStorage.setItem(PINNED_ITEMS_KEY, JSON.stringify(pinnedIds));
    } catch {
      // ignore
    }
  }, [pinnedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      // ignore
    }
  }, [layout]);

  const calcResult = useMemo(() => safeEvaluateMath(calcExpr), [calcExpr]);

  const allEntries = useMemo<UnifiedEntry[]>(() => {
    const customs: UnifiedEntry[] = customItems.map((c) => ({
      id: c.id,
      kind: c.kind,
      title: c.title,
      body: c.content,
      meta: c.note,
      domain: c.domain,
      exampleExpr: c.exampleExpr,
      isCustom: true,
      customRef: c,
      searchHay: `${c.title} ${c.content} ${c.note || ''} ${c.domain} custom`.toLowerCase(),
    }));

    const formulas: UnifiedEntry[] = FORMULA_CATALOG.map((f) => ({
      id: f.id,
      kind: 'formula',
      title: f.title,
      body: f.formula,
      meta: f.variables,
      domain: f.domain,
      exampleExpr: f.exampleExpr,
      searchHay: `${f.title} ${f.formula} ${f.variables || ''} ${f.aliases} ${f.domain} formula equation`.toLowerCase(),
    }));

    const templates: UnifiedEntry[] = DOMAIN_TEMPLATES.map((t) => {
      const text =
        t.blockType === 'table' && t.rows ? t.rows.map((r) => r.join(' | ')).join('\n') : t.content;
      return {
        id: t.id,
        kind: 'template',
        title: t.title,
        body: text,
        meta: t.summary,
        domain: t.domain,
        templateRef: t,
        searchHay: `${t.title} ${t.summary} ${text} ${t.domain} template`.toLowerCase(),
      };
    });

    const symbols: UnifiedEntry[] = DOMAIN_SYMBOLS.map((s) => ({
      id: `sym_${s.token}`,
      kind: 'symbol',
      title: `${s.symbol}  ${s.label}`,
      body: s.symbol,
      meta: s.token,
      domain: s.domain,
      searchHay: `${s.symbol} ${s.label} ${s.token} ${s.domain} symbol greek`.toLowerCase(),
    }));

    return [...customs, ...formulas, ...templates, ...symbols];
  }, [customItems]);

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const filteredEntries = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = allEntries.filter((e) => {
      if (kindFilter === 'pinned' && !pinnedSet.has(e.id)) return false;
      if (kindFilter === 'custom' && !e.isCustom) return false;
      if ((kindFilter === 'formula' || kindFilter === 'template' || kindFilter === 'symbol') && e.kind !== kindFilter) {
        return false;
      }
      if (domain !== 'all' && e.domain !== domain) return false;
      if (terms.length > 0 && !terms.every((t) => e.searchHay.includes(t))) return false;
      return true;
    });

    // Flat priority ordering: pinned first, then custom, then formulas/templates/symbols
    return list.sort((a, b) => {
      const ap = pinnedSet.has(a.id) ? 0 : 1;
      const bp = pinnedSet.has(b.id) ? 0 : 1;
      if (ap !== bp) return ap - bp;
      const ac = a.isCustom ? 0 : 1;
      const bc = b.isCustom ? 0 : 1;
      if (ac !== bc) return ac - bc;
      const rank = { formula: 0, template: 1, symbol: 2 };
      return rank[a.kind] - rank[b.kind];
    });
  }, [allEntries, kindFilter, domain, query, pinnedSet]);

  const togglePin = (id: string) => {
    setPinnedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]));
  };

  const openNewCustom = () => {
    setEditingId(null);
    setDraftTitle('');
    setDraftContent('');
    setDraftNote('');
    setDraftExpr('');
    setDraftDomain(domain === 'all' ? 'maths' : domain);
    setDraftKind('formula');
    setEditorOpen(true);
  };

  const openEditCustom = (c: CustomToolkitItem) => {
    setEditingId(c.id);
    setDraftTitle(c.title);
    setDraftContent(c.content);
    setDraftNote(c.note || '');
    setDraftExpr(c.exampleExpr || '');
    setDraftDomain(c.domain);
    setDraftKind(c.kind);
    setEditorOpen(true);
  };

  const saveCustom = () => {
    const title = draftTitle.trim();
    const content = draftContent.trim();
    if (!title || !content) return;
    if (editingId) {
      setCustomItems((prev) =>
        prev.map((x) =>
          x.id === editingId
            ? { ...x, title, content, note: draftNote.trim() || undefined, exampleExpr: draftExpr.trim() || undefined, domain: draftDomain, kind: draftKind }
            : x
        )
      );
    } else {
      const id = `custom_${Date.now()}`;
      setCustomItems((prev) => [
        { id, title, content, note: draftNote.trim() || undefined, exampleExpr: draftExpr.trim() || undefined, domain: draftDomain, kind: draftKind },
        ...prev,
      ]);
      setPinnedIds((prev) => [id, ...prev]);
    }
    setEditorOpen(false);
    setKindFilter('all');
  };

  const deleteCustom = (id: string) => {
    setCustomItems((prev) => prev.filter((x) => x.id !== id));
    setPinnedIds((prev) => prev.filter((x) => x !== id));
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1200);
    } catch {
      // ignore
    }
  };

  const handleInsertToNotes = (entry: UnifiedEntry) => {
    if (entry.kind === 'symbol') {
      onInsertSymbol(entry.body);
      copyText(entry.id, entry.body);
      return;
    }
    if (entry.templateRef) {
      onInsertTemplateToNotes(entry.templateRef);
      onClose();
      return;
    }
    onInsertTemplateToNotes({
      id: entry.id,
      domain: entry.domain,
      title: entry.title,
      summary: entry.meta || '',
      blockType: entry.kind === 'formula' ? 'equation' : 'paragraph',
      content: entry.body,
    });
    onClose();
  };

  const handleInsertToCanvas = (entry: UnifiedEntry) => {
    if (entry.kind === 'symbol') {
      onInsertSymbol(entry.body);
      return;
    }
    onInsertTemplateToCanvas({
      title: entry.title,
      content: entry.body,
      meta: entry.meta,
      kind: entry.kind,
      domain: entry.domain,
      asHandwritten: canvasHandwritten,
    });
    onClose();
  };

  const kindTabs: Array<{ id: ToolkitKindFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'pinned', label: `Pinned (${pinnedIds.length})` },
    { id: 'custom', label: `Custom (${customItems.length})` },
    { id: 'formula', label: 'Formulas' },
    { id: 'template', label: 'Templates' },
    { id: 'symbol', label: 'Symbols' },
  ];

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/40 backdrop-blur-[1px] p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Formula & Domain Toolkit"
        className="w-full max-w-4xl max-h-[90dvh] rounded-2xl zk-card border zk-border shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Clean Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b zk-border zk-chrome">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg zk-accent-btn flex items-center justify-center font-mono font-bold text-base shrink-0">
              Σ
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold">Formula & Domain Toolkit</h2>
              <p className="text-[11px] zk-muted">
                Search any formula, template, or symbol in one place · Pin favorites · Add your own · <kbd className="font-mono">⌘/</kbd>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openNewCustom}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg zk-accent-btn text-xs font-medium whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Custom</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close toolkit"
              className="p-1.5 rounded-lg zk-muted zk-hover"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Instant Search & Mode Bar */}
        <div className="px-5 py-3 border-b zk-border-soft space-y-2.5 zk-paper">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 zk-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (mode !== 'browse') setMode('browse');
                }}
                placeholder='Type anything: "energy", "bmi", "circle", "slope", "gas", "\\alpha", "SOAP"...'
                className="w-full pl-9 pr-8 py-2 text-xs rounded-lg zk-card border zk-border focus:outline-none focus:ring-2 focus:ring-[var(--zk-accent)]/25"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 zk-muted hover:opacity-80"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg border zk-border zk-chrome text-xs font-medium shrink-0">
              <button
                type="button"
                onClick={() => setMode('browse')}
                className={`px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                  mode === 'browse' ? 'zk-card shadow-xs font-semibold' : 'zk-muted'
                }`}
              >
                Library
              </button>
              <button
                type="button"
                onClick={() => setMode('calculator')}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                  mode === 'calculator' ? 'zk-card shadow-xs font-semibold' : 'zk-muted'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Calculator</span>
              </button>
            </div>

            {mode === 'browse' && (
              <div className="flex items-center gap-0.5 p-0.5 rounded-lg border zk-border zk-chrome shrink-0">
                <button
                  type="button"
                  onClick={() => setLayout('list')}
                  title="Compact list view"
                  className={`p-1.5 rounded ${layout === 'list' ? 'zk-card shadow-xs' : 'zk-muted'}`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('grid')}
                  title="Card grid view"
                  className={`p-1.5 rounded ${layout === 'grid' ? 'zk-card shadow-xs' : 'zk-muted'}`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {mode === 'browse' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {/* Primary flat type filters */}
              <div className="flex items-center gap-1 overflow-x-auto thin-scroll">
                {kindTabs.map((kt) => (
                  <button
                    key={kt.id}
                    type="button"
                    onClick={() => setKindFilter(kt.id)}
                    className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-colors font-medium ${
                      kindFilter === kt.id
                        ? 'zk-accent-soft'
                        : 'zk-muted zk-hover'
                    }`}
                  >
                    {kt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <label
                  title="Place Canvas cards using your handwriting font"
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border zk-border zk-card text-[11px] cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={canvasHandwritten}
                    onChange={(e) => setCanvasHandwritten(e.target.checked)}
                    className="accent-[#1F5673]"
                  />
                  <span>Handwritten</span>
                </label>

                {/* Optional domain narrow dropdown (never forced grouping) */}
                <select
                  value={domain}
                  onChange={(e) => setDomain(e.target.value as DomainId | 'all')}
                  aria-label="Filter by subject"
                  className="px-2.5 py-1 rounded-md border zk-border zk-card text-[11px] font-medium focus:outline-none"
                >
                  <option value="all">All subjects</option>
                  {(Object.keys(DOMAIN_META) as DomainId[]).map((d) => (
                    <option key={d} value={d}>
                      {DOMAIN_META[d].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Custom Item Editor Drawer */}
        {editorOpen && (
          <div className="px-5 py-3.5 border-b zk-border zk-chrome space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                {editingId ? 'Edit custom entry' : 'Create custom formula, template, or symbol'}
              </span>
              <button type="button" onClick={() => setEditorOpen(false)} className="text-xs zk-muted hover:underline">
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Title (e.g. Projectile Range)"
                className="px-2.5 py-1.5 rounded-lg zk-card border zk-border text-xs focus:outline-none"
              />
              <select
                value={draftKind}
                onChange={(e) => setDraftKind(e.target.value as 'formula' | 'template' | 'symbol')}
                className="px-2.5 py-1.5 rounded-lg zk-card border zk-border text-xs focus:outline-none"
              >
                <option value="formula">Formula / Equation</option>
                <option value="template">Note Template / Snippet</option>
                <option value="symbol">Quick Symbol</option>
              </select>
              <select
                value={draftDomain}
                onChange={(e) => setDraftDomain(e.target.value as DomainId)}
                className="px-2.5 py-1.5 rounded-lg zk-card border zk-border text-xs focus:outline-none"
              >
                {(Object.keys(DOMAIN_META) as DomainId[]).map((d) => (
                  <option key={d} value={d}>
                    {DOMAIN_META[d].label}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={draftKind === 'template' ? 3 : 2}
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              placeholder={draftKind === 'symbol' ? 'Symbol (e.g. ≈ or ℏ)' : 'Formula or template text...'}
              className="w-full px-2.5 py-1.5 rounded-lg zk-card border zk-border font-mono text-xs focus:outline-none"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="Variables or short hint (optional)"
                className="px-2.5 py-1.5 rounded-lg zk-card border zk-border text-xs focus:outline-none"
              />
              <input
                type="text"
                value={draftExpr}
                onChange={(e) => setDraftExpr(e.target.value)}
                placeholder="Calculator expression (optional, e.g. 20^2/g)"
                className="px-2.5 py-1.5 rounded-lg zk-card border zk-border font-mono text-xs focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!draftTitle.trim() || !draftContent.trim()}
                onClick={saveCustom}
                className="px-3.5 py-1.5 rounded-lg zk-accent-btn text-xs font-medium disabled:opacity-40"
              >
                {editingId ? 'Save Changes' : 'Save & Pin'}
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-5 zk-paper">
          {mode === 'browse' ? (
            filteredEntries.length === 0 ? (
              <div className="py-12 text-center space-y-2.5">
                <p className="text-sm zk-muted">No matching formulas, templates, or symbols found.</p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setKindFilter('all');
                      setDomain('all');
                    }}
                    className="px-3 py-1.5 rounded-lg border zk-border text-xs font-medium zk-hover"
                  >
                    Reset filters
                  </button>
                  <button
                    type="button"
                    onClick={openNewCustom}
                    className="px-3 py-1.5 rounded-lg zk-accent-btn text-xs font-medium"
                  >
                    Create custom formula
                  </button>
                </div>
              </div>
            ) : layout === 'list' ? (
              <div className="divide-y zk-border-soft border zk-border rounded-xl overflow-hidden zk-card">
                {filteredEntries.map((entry) => {
                  const isPinned = pinnedSet.has(entry.id);
                  return (
                    <div
                      key={entry.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 zk-hover transition-colors"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => togglePin(entry.id)}
                          title={isPinned ? 'Unpin favorite' : 'Pin to top'}
                          className={`mt-0.5 p-1 rounded shrink-0 ${
                            isPinned ? 'text-amber-500' : 'zk-muted opacity-50 hover:opacity-100'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-xs font-semibold truncate">{entry.title}</span>
                            <span className="text-[10.5px] zk-muted">
                              {entry.isCustom ? 'Custom' : entry.kind} · {DOMAIN_META[entry.domain].label}
                            </span>
                          </div>
                          {entry.kind !== 'symbol' && (
                            <div className="font-mono text-xs mt-0.5 truncate opacity-90">
                              {entry.body.replace(/\n+/g, '  ·  ')}
                            </div>
                          )}
                          {entry.meta && (
                            <div className="text-[10.5px] zk-muted truncate">{entry.meta}</div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 pl-7 sm:pl-0">
                        {entry.exampleExpr && (
                          <button
                            type="button"
                            onClick={() => {
                              setCalcExpr(entry.exampleExpr!);
                              setMode('calculator');
                            }}
                            title="Open example in calculator"
                            className="p-1.5 rounded-md border zk-border zk-muted hover:opacity-100"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleInsertToNotes(entry)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-md zk-accent-btn text-[11px] font-medium whitespace-nowrap"
                        >
                          <FilePlus className="w-3 h-3" />
                          <span>{entry.kind === 'symbol' ? 'Insert' : 'Notes'}</span>
                        </button>
                        {entry.kind !== 'symbol' && (
                          <button
                            type="button"
                            onClick={() => handleInsertToCanvas(entry)}
                            className="flex items-center gap-1 px-2 py-1 rounded-md border zk-border text-[11px] font-medium whitespace-nowrap zk-card"
                          >
                            <Layers className="w-3 h-3" />
                            <span>Canvas</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => copyText(entry.id, entry.body)}
                          title="Copy"
                          className="p-1.5 rounded-md border zk-border zk-muted"
                        >
                          {copiedId === entry.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {entry.customRef && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditCustom(entry.customRef!)}
                              title="Edit"
                              className="p-1.5 rounded-md border zk-border zk-muted"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteCustom(entry.id)}
                              title="Delete"
                              className="p-1.5 rounded-md border zk-border text-red-600/80 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredEntries.map((entry) => {
                  const isPinned = pinnedSet.has(entry.id);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border zk-border zk-card p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{entry.title}</div>
                            <div className="text-[10.5px] zk-muted">
                              {entry.isCustom ? 'Custom' : entry.kind} · {DOMAIN_META[entry.domain].label}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => togglePin(entry.id)}
                            className={`p-1 rounded shrink-0 ${
                              isPinned ? 'text-amber-500' : 'zk-muted opacity-50 hover:opacity-100'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                        {entry.kind === 'symbol' ? (
                          <div className="text-2xl font-medium py-2 text-center zk-paper rounded-lg border zk-border-soft">
                            {entry.body}
                          </div>
                        ) : (
                          <pre className="p-2 rounded-lg zk-paper border zk-border-soft font-mono text-[11px] whitespace-pre-wrap max-h-24 overflow-y-auto thin-scroll">
                            {entry.body}
                          </pre>
                        )}
                        {entry.meta && <p className="text-[10.5px] zk-muted line-clamp-2">{entry.meta}</p>}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleInsertToNotes(entry)}
                          className="flex-1 py-1.5 rounded-md zk-accent-btn text-[11px] font-medium"
                        >
                          {entry.kind === 'symbol' ? 'Insert' : 'Add to Notes'}
                        </button>
                        {entry.kind !== 'symbol' && (
                          <button
                            type="button"
                            onClick={() => handleInsertToCanvas(entry)}
                            className="px-2 py-1.5 rounded-md border zk-border text-[11px] font-medium zk-hover"
                          >
                            Canvas
                          </button>
                        )}
                        {entry.exampleExpr && (
                          <button
                            type="button"
                            onClick={() => {
                              setCalcExpr(entry.exampleExpr!);
                              setMode('calculator');
                            }}
                            title="Calculate"
                            className="p-1.5 rounded-md border zk-border zk-muted zk-hover"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => copyText(entry.id, entry.body)}
                          title="Copy"
                          className="p-1.5 rounded-md border zk-border zk-muted zk-hover"
                        >
                          {copiedId === entry.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl zk-card border zk-border space-y-3">
                <label className="block text-xs zk-muted">
                  Scientific Expression · Supports <code className="font-mono">6.02e23</code>, <code className="font-mono">sqrt()</code>, <code className="font-mono">sind()</code>, <code className="font-mono">ln()</code>, <code className="font-mono">fact()</code>, and constants <code className="font-mono">c h g NA kB R pi e</code>
                </label>
                <input
                  type="text"
                  autoFocus
                  value={calcExpr}
                  onChange={(e) => setCalcExpr(e.target.value)}
                  placeholder="e.g., (h * c) / 500e-9"
                  className="w-full px-3.5 py-2.5 rounded-lg zk-paper border zk-border font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[var(--zk-accent)]/25"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-xl font-bold zk-accent-text tabular-nums">
                    = {calcResult !== null ? formatSciNumber(calcResult) : '—'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={calcResult === null}
                      onClick={() => {
                        if (calcResult === null) return;
                        onInsertTemplateToNotes({
                          id: 'calc',
                          domain: 'maths',
                          title: 'Calculation',
                          summary: '',
                          blockType: 'equation',
                          content: `${calcExpr.trim()} = ${formatSciNumber(calcResult)}`,
                        });
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg zk-accent-btn text-xs font-medium disabled:opacity-40"
                    >
                      Insert to Notes
                    </button>
                    <button
                      type="button"
                      disabled={calcResult === null}
                      onClick={() => {
                        if (calcResult === null) return;
                        onInsertTemplateToCanvas({
                          title: 'Calculation',
                          content: `${calcExpr.trim()} = ${formatSciNumber(calcResult)}`,
                          kind: 'formula',
                          domain: 'maths',
                          asHandwritten: canvasHandwritten,
                        });
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg border zk-border text-xs font-medium zk-hover disabled:opacity-40"
                    >
                      Pin to Canvas
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium zk-muted">Quick constants (click to insert)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SCIENTIFIC_CONSTANTS.map((c) => (
                    <button
                      key={c.symbol}
                      type="button"
                      onClick={() => setCalcExpr((prev) => `${prev}${prev.endsWith(' ') || !prev ? '' : ' * '}${c.symbol}`)}
                      className="p-2.5 rounded-lg border zk-border zk-card zk-hover text-left transition-colors"
                    >
                      <div className="font-mono text-xs font-bold zk-accent-text">
                        {c.symbol} <span className="font-sans font-normal zk-muted">· {c.name}</span>
                      </div>
                      <div className="font-mono text-[10.5px] zk-muted mt-0.5 tabular-nums">
                        {formatSciNumber(c.value)} {c.unit}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { ArrowLeft, Eye, FilePlus2, LayoutTemplate, Plus, Search, X } from 'lucide-react';
import {
  TEMPLATE_CATEGORIES,
  WORKSPACE_TEMPLATES,
  type TemplateCategory,
  type WorkspaceTemplate,
} from '../services/templateGallery';

interface TemplateGalleryModalProps {
  onApplyNewPage: (tpl: WorkspaceTemplate) => void;
  onAppendToCurrentPage: (tpl: WorkspaceTemplate) => void;
  onClose: () => void;
}

export const TemplateGalleryModal: React.FC<TemplateGalleryModalProps> = ({
  onApplyNewPage,
  onAppendToCurrentPage,
  onClose,
}) => {
  const [category, setCategory] = useState<TemplateCategory>('all');
  const [query, setQuery] = useState('');
  const [displayLimit, setDisplayLimit] = useState(36);
  const [previewTpl, setPreviewTpl] = useState<WorkspaceTemplate | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WORKSPACE_TEMPLATES.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (!q) return true;
      return `${t.title} ${t.description} ${t.category}`.toLowerCase().includes(q);
    });
  }, [category, query]);

  const visibleTemplates = useMemo(() => filtered.slice(0, displayLimit), [filtered, displayLimit]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[90dvh] rounded-2xl zk-card border zk-border shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b zk-border zk-chrome">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg zk-accent-soft zk-accent-text flex items-center justify-center">
              <LayoutTemplate className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold">
                Template Gallery <span className="text-[11px] font-mono zk-muted font-normal">({WORKSPACE_TEMPLATES.length})</span>
              </h2>
              <p className="text-[11px] zk-muted">
                Ready-to-use student, faculty, research, coding, science, law & clinical layouts
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-muted zk-hover">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Category Tabs */}
        <div className="px-5 py-3 border-b zk-border-soft zk-paper space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 zk-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setDisplayLimit(36);
              }}
              placeholder={`Search ${WORKSPACE_TEMPLATES.length} templates (e.g., Cornell, Lesson Plan, SOAP, Lab, RFC, Grant)…`}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg zk-card border zk-border outline-none"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto thin-scroll text-[11px]">
            {TEMPLATE_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCategory(c.id);
                  setDisplayLimit(36);
                }}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap font-medium transition-colors ${
                  category === c.id ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* Template Preview vs Grid */}
        {previewTpl ? (
          <div className="flex-1 flex flex-col overflow-hidden zk-app">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b zk-border-soft zk-paper">
              <button
                type="button"
                onClick={() => setPreviewTpl(null)}
                className="inline-flex items-center gap-1.5 text-xs font-medium zk-muted zk-hover px-2 py-1 rounded-lg"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Gallery
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onAppendToCurrentPage(previewTpl);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border zk-border zk-card zk-hover"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Insert Here
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyNewPage(previewTpl);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold zk-accent-btn"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Use Template (New Page)
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-6">
              <div className="max-w-3xl mx-auto rounded-2xl border zk-border zk-card shadow-sm overflow-hidden">
                <div
                  style={{ background: previewTpl.cover || 'linear-gradient(120deg, #EFE9DC 0%, #DFD6C3 100%)' }}
                  className="h-24 px-6 flex items-end pb-3 gap-3"
                >
                  <span className="text-4xl drop-shadow-xs">{previewTpl.icon}</span>
                  <div className="min-w-0 bg-black/25 backdrop-blur-xs text-white px-2.5 py-1 rounded-lg">
                    <div className="text-sm font-semibold truncate">{previewTpl.title}</div>
                    <div className="text-[10px] opacity-90 capitalize">
                      {previewTpl.category} · {previewTpl.blocks.length} blocks
                      {previewTpl.pattern ? ` · ${previewTpl.pattern} paper` : ''}
                      {previewTpl.font ? ` · ${previewTpl.font} font` : ''}
                    </div>
                  </div>
                </div>
                <div className="p-5 sm:p-6 space-y-3 text-xs leading-relaxed">
                  <p className="zk-muted italic pb-2 border-b zk-border-soft">{previewTpl.description}</p>
                  {previewTpl.blocks.map((b, idx) => {
                    if (b.type === 'h1') return <h1 key={idx} className="font-display text-xl font-bold pt-1">{b.content}</h1>;
                    if (b.type === 'h2') return <h2 key={idx} className="font-display text-base font-semibold pt-2 border-b zk-border-soft pb-0.5">{b.content}</h2>;
                    if (b.type === 'h3') return <h3 key={idx} className="text-sm font-semibold pt-1">{b.content}</h3>;
                    if (b.type === 'divider') return <hr key={idx} className="zk-border my-2" />;
                    if (b.type === 'callout') return <div key={idx} className="p-2.5 rounded-lg border zk-border zk-paper">{b.content}</div>;
                    if (b.type === 'quote') return <blockquote key={idx} className="px-3 py-1.5 rounded-md border zk-border-soft italic zk-muted">{b.content}</blockquote>;
                    if (b.type === 'todo') return <div key={idx} className="flex items-center gap-2"><span className="font-mono">{b.checked ? '☑' : '☐'}</span><span>{b.content}</span></div>;
                    if (b.type === 'bullet') return <div key={idx} className="flex gap-2 pl-2"><span>•</span><span>{b.content}</span></div>;
                    if (b.type === 'numbered') return <div key={idx} className="pl-2 font-medium">{b.content}</div>;
                    if (b.type === 'toggle') return (
                      <div key={idx} className="p-2.5 rounded-lg border zk-border-soft zk-paper">
                        <div className="font-semibold">▸ {b.content}</div>
                        {b.meta?.toggleBody && <div className="text-[11px] zk-muted mt-1 pl-3">{b.meta.toggleBody}</div>}
                      </div>
                    );
                    if (b.type === 'columns') return (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded-lg border zk-border-soft zk-paper whitespace-pre-wrap text-[11px]">{b.meta?.leftCol}</div>
                        <div className="p-2.5 rounded-lg border zk-border-soft zk-paper whitespace-pre-wrap text-[11px]">{b.meta?.rightCol}</div>
                      </div>
                    );
                    if (b.type === 'kpi' && b.meta?.kpis) return (
                      <div key={idx} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {b.meta.kpis.map((k, ki) => (
                          <div key={ki} className="p-2.5 rounded-lg border zk-border-soft zk-paper">
                            <div className="text-[10px] zk-muted">{k.label}</div>
                            <div className="text-sm font-bold">{k.value}</div>
                            {k.note && <div className="text-[10px] zk-muted">{k.note}</div>}
                          </div>
                        ))}
                      </div>
                    );
                    if (b.type === 'progress') return (
                      <div key={idx} className="space-y-1">
                        <div className="flex justify-between text-[11px]"><span>{b.content}</span><span className="font-mono">{b.meta?.progress ?? 0}%</span></div>
                        <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden"><div className="h-full bg-[var(--zk-accent)]" style={{ width: `${b.meta?.progress ?? 0}%` }} /></div>
                      </div>
                    );
                    if (b.type === 'equation') return <div key={idx} className="p-2 rounded-lg border border-dashed zk-border font-mono text-center zk-paper">{b.content}</div>;
                    if (b.type === 'code') return <pre key={idx} className="p-2.5 rounded-lg bg-neutral-900 text-neutral-100 font-mono text-[11px] overflow-x-auto"><code>{b.content}</code></pre>;
                    if (b.type === 'table' && b.rows) return (
                      <div key={idx} className="overflow-x-auto">
                        <table className="w-full border-collapse text-[11px]">
                          <tbody>
                            {b.rows.map((r, ri) => (
                              <tr key={ri} className={ri === 0 ? 'font-semibold zk-chrome' : ''}>
                                {r.map((c, ci) => <td key={ci} className="border zk-border px-2 py-1">{c}</td>)}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                    return <p key={idx} className="whitespace-pre-wrap">{b.content}</p>;
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
        <div className="flex-1 overflow-y-auto thin-scroll p-5 zk-app">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs zk-muted">No templates match your search.</div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 mb-3 text-[11px] zk-muted">
                <span>
                  Showing <strong className="text-current">{visibleTemplates.length}</strong> of{' '}
                  <strong className="text-current">{filtered.length}</strong> matching templates
                </span>
                {filtered.length > visibleTemplates.length && (
                  <button
                    type="button"
                    onClick={() => setDisplayLimit(filtered.length)}
                    className="zk-accent-text hover:underline font-medium"
                  >
                    Show all {filtered.length}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {visibleTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-xl border zk-border zk-card overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewTpl(tpl)}
                      className="text-left group"
                    >
                      <div
                        style={{ background: tpl.cover || 'linear-gradient(120deg, #EFE9DC 0%, #DFD6C3 100%)' }}
                        className="h-14 px-3.5 flex items-end pb-2 justify-between"
                      >
                        <span className="text-2xl leading-none drop-shadow-xs">{tpl.icon}</span>
                        <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 text-[10px] font-medium bg-black/45 text-white px-2 py-0.5 rounded-md">
                          <Eye className="w-3 h-3" /> Preview
                        </span>
                      </div>
                      <div className="p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold truncate">{tpl.title}</h3>
                          <span className="text-[10px] capitalize zk-muted shrink-0">{tpl.category}</span>
                        </div>
                        <p className="text-[11px] zk-muted leading-relaxed line-clamp-2">{tpl.description}</p>
                        <div className="text-[10px] font-mono zk-muted pt-0.5">
                          {tpl.blocks.length} structured blocks{tpl.pattern ? ` · ${tpl.pattern} paper` : ''}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 px-3.5 pb-3.5">
                      <button
                        type="button"
                        onClick={() => setPreviewTpl(tpl)}
                        title="Preview template before using"
                        className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border zk-border zk-hover"
                      >
                        <Eye className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyNewPage(tpl);
                          onClose();
                        }}
                        className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold zk-accent-btn"
                      >
                        <FilePlus2 className="w-3 h-3" />
                        New Page
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAppendToCurrentPage(tpl);
                          onClose();
                        }}
                        className="flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border zk-border zk-hover"
                      >
                        <Plus className="w-3 h-3" />
                        Insert
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {filtered.length > visibleTemplates.length && (
                <div className="flex justify-center pt-5">
                  <button
                    type="button"
                    onClick={() => setDisplayLimit((n) => n + 36)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold border zk-border zk-card zk-hover"
                  >
                    Load {Math.min(36, filtered.length - visibleTemplates.length)} more templates
                  </button>
                </div>
              )}
            </>
          )}
        </div>
        )}
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, Check, FilePlus2, Layers, Sparkles, X } from 'lucide-react';
import { getZinkCoreV2 } from '../services/zinkCoreV2Client';
import { MarkdownView } from './MarkdownView';
import type { Book, Page, Source } from '../types/domain';

interface CrossBookSynthesisModalProps {
  books: Book[];
  pages: Page[];
  sources: Source[];
  onInsertToNotes: (title: string, markdown: string) => void;
  onClose: () => void;
}

export const CrossBookSynthesisModal: React.FC<CrossBookSynthesisModalProps> = ({
  books,
  pages,
  sources,
  onInsertToNotes,
  onClose,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => books.slice(0, 2).map((b) => b.id));
  const [prompt, setPrompt] = useState('Compare the core ideas, highlight overlapping themes, and build a unified study guide.');
  const [mode, setMode] = useState<'synthesize' | 'contradictions' | 'exam_guide'>('synthesize');
  const [result, setResult] = useState<{ title: string; markdown: string; contradictions?: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleBook = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedStats = useMemo(() => {
    const selPages = pages.filter((p) => selectedIds.includes(p.bookId));
    const selSources = sources.filter((s) => selectedIds.includes(s.bookId) && s.selected);
    return { pages: selPages.length, sources: selSources.length };
  }, [selectedIds, pages, sources]);

  const handleRun = () => {
    if (selectedIds.length < 2) return;
    setBusy(true);
    try {
      const brain = getZinkCoreV2();
      const selBooks = books.filter((b) => selectedIds.includes(b.id));
      const chunks = [
        ...sources
          .filter((s) => selectedIds.includes(s.bookId) && s.selected && s.rawText?.trim())
          .flatMap((s) =>
            (s.chunks && s.chunks.length > 0
              ? s.chunks.slice(0, 6).map((c) => ({
                  sourceId: s.id,
                  sourceTitle: `${books.find((b) => b.id === s.bookId)?.title || 'Book'} · ${s.title}`,
                  location: c.label,
                  text: c.text,
                }))
              : [
                  {
                    sourceId: s.id,
                    sourceTitle: `${books.find((b) => b.id === s.bookId)?.title || 'Book'} · ${s.title}`,
                    location: 'Excerpt',
                    text: s.rawText.slice(0, 4000),
                  },
                ])
          ),
        ...pages
          .filter((p) => selectedIds.includes(p.bookId))
          .slice(0, 12)
          .map((p) => ({
            sourceId: p.id,
            sourceTitle: `${books.find((b) => b.id === p.bookId)?.title || 'Book'} · ${p.title}`,
            location: 'Note Page',
            text: p.blocks.map((bl) => bl.content).join('\n').trim().slice(0, 3000),
          }))
          .filter((c) => c.text.length > 20),
      ];

      const names = selBooks.map((b) => b.title).join(' × ');
      if (mode === 'contradictions') {
        const audit = brain.auditContradictions(prompt, chunks);
        const sections: string[] = [
          `### Cross-Notebook Audit (${chunks.length} passages scanned)`,
          audit.overview,
        ];
        if (audit.contradictions.length > 0) {
          sections.push(
            '#### Potential Contradictions',
            audit.contradictions
              .map(
                (c, i) =>
                  `${i + 1}. **[${c.severity.toUpperCase()}]** ${c.issue} (${c.sources.join(' vs ')})`
              )
              .join('\n')
          );
        } else {
          sections.push('No direct numerical or polar contradictions were detected across the selected books.');
        }
        if (audit.agreements.length > 0) {
          sections.push('#### Agreements', audit.agreements.map((a) => `- ${a}`).join('\n'));
        }
        if (audit.gaps.length > 0) {
          sections.push('#### Knowledge Gaps', audit.gaps.map((g) => `- ${g}`).join('\n'));
        }
        setResult({
          title: `Contradiction Audit: ${names}`,
          markdown: sections.join('\n\n'),
          contradictions: audit.contradictions.length,
        });
      } else {
        const combined = chunks.map((c) => c.text).join('\n\n');
        const askRes = brain.ask({
          question:
            mode === 'exam_guide'
              ? `Create a master exam review guide connecting these books: ${names}. Focus: ${prompt}`
              : prompt,
          sources: chunks,
          noteContext: combined.slice(0, 8000),
        });
        const cardPreview = brain.flashcards(chunks, combined.slice(0, 6000), 4);
        const deckSection =
          mode === 'exam_guide' && cardPreview.cards.length > 0
            ? `\n\n### Cross-Book Key Recall Prompts\n${cardPreview.cards.map((fc, i) => `${i + 1}. **${fc.front}** — ${fc.back}`).join('\n')}`
            : '';
        setResult({
          title: `${mode === 'exam_guide' ? 'Master Exam Guide' : 'Cross-Book Synthesis'}: ${names}`,
          markdown: `${askRes.answer}${deckSection}`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b zk-border zk-chrome shrink-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 zk-accent-text" />
            <h2 className="font-display font-bold text-sm sm:text-base">Cross-Notebook AI Synthesis</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-5 space-y-4 text-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Select 2 or more books to synthesize</span>
              <span className="zk-muted">
                {selectedIds.length} books · {selectedStats.pages} pages · {selectedStats.sources} sources
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {books.map((b) => {
                const active = selectedIds.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => toggleBook(b.id)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                      active ? 'border-[var(--zk-accent)] zk-accent-soft' : 'zk-border zk-card zk-hover'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: b.accentColor || '#1F5673' }}
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                    />
                    <span className="flex-1 truncate font-medium">{b.title}</span>
                    {active ? <Check className="w-3.5 h-3.5 zk-accent-text shrink-0" /> : <BookOpen className="w-3.5 h-3.5 zk-muted shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'synthesize', label: 'Compare & Synthesize', icon: Sparkles },
                { id: 'contradictions', label: 'Spot Contradictions', icon: AlertTriangle },
                { id: 'exam_guide', label: 'Master Exam Guide', icon: BookOpen },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${
                  mode === m.id ? 'zk-accent-btn border-transparent' : 'zk-border zk-card zk-hover'
                }`}
              >
                <m.icon className="w-3.5 h-3.5" />
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          {mode !== 'contradictions' && (
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={2}
              placeholder="What question or theme should connect these books?"
              className="w-full rounded-xl border zk-border zk-card p-3 outline-none resize-none"
            />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.length < 2 || busy}
              onClick={handleRun}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl zk-accent-btn text-xs font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{busy ? 'Synthesizing…' : 'Run Cross-Book Analysis'}</span>
            </button>
            {selectedIds.length < 2 && <span className="zk-muted">Pick at least 2 books.</span>}
          </div>

          {result && (
            <div className="rounded-2xl border zk-border zk-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm truncate">{result.title}</h3>
                <button
                  type="button"
                  onClick={() => {
                    onInsertToNotes(result.title, result.markdown);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg zk-accent-btn text-[11px] font-semibold shrink-0"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Insert into Note</span>
                </button>
              </div>
              <div className="text-xs leading-relaxed">
                <MarkdownView content={result.markdown} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

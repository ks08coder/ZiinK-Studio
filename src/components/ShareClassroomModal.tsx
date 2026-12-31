import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileDown,
  GraduationCap,
  Share2,
  X,
} from 'lucide-react';
import { auth } from '../services/firebase';
import { createShareLinkCloud } from '../services/cloudSync';
import { exportBookToPptx } from '../services/pptxExport';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type { Book, Note, Page, Quiz, Source } from '../types/domain';

interface ShareClassroomModalProps {
  book: Book;
  notes: Note[];
  pages: Page[];
  sources: Source[];
  quizzes: Quiz[];
  onLoadCuratedNotebook?: (presetId: 'biology' | 'algorithms' | 'macro') => void;
  onClose: () => void;
}

export const ShareClassroomModal: React.FC<ShareClassroomModalProps> = ({
  book,
  notes,
  pages,
  sources,
  quizzes,
  onLoadCuratedNotebook,
  onClose,
}) => {
  const [platform, setPlatform] = useState<'web' | 'classroom' | 'canvas' | 'schoology'>('classroom');
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const handleGenerateShare = async () => {
    if (!isOnline) {
      setError('You are offline. Cloud share codes need an internet connection, while local PPTX and CSV exports continue to work offline.');
      return;
    }
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const res = await createShareLinkCloud({
        bookId: book.id,
        title: book.title,
        description: book.description,
        accentColor: book.accentColor,
        isFavorite: book.isFavorite,
        pageCount: pages.filter((p) => p.bookId === book.id).length,
        sourceCount: sources.filter((s) => s.bookId === book.id).length,
        platform,
      });
      setShareUrl(res.url);
      setShareCode(res.shareCode);
      setStatus(`Share code ${res.shareCode} saved to Cloud Firestore.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in with Google first (Profile → Cloud Account) to generate cloud share codes.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportQuizCsv = () => {
    const qs = quizzes.flatMap((q) => q.questions);
    if (qs.length === 0) {
      setError('Generate a quiz in Studio first to export CSV for Canvas/Schoology/Classroom.');
      return;
    }
    const header = 'Question,Type,Difficulty,Answer,Explanation\n';
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const body = qs
      .map((q) => [esc(q.question), esc(q.type), esc(q.difficulty), esc(q.correctAnswer), esc(q.explanation)].join(','))
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${book.title.replace(/[^a-z0-9-_]+/gi, '_')}_quiz.csv`;
    a.click();
    setStatus(`Exported ${qs.length} quiz questions as LMS CSV.`);
  };

  const handleExportPptx = async () => {
    setBusy(true);
    setError(null);
    try {
      const count = await exportBookToPptx({ book, notes, pages, sources });
      setStatus(`Downloaded PowerPoint deck (${count} slides).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PPTX export failed.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setError('Clipboard unavailable.');
    }
  };

  const assignmentSnippet = `📚 ZiinK Studio Assignment: ${book.title}
Platform: ${platform.toUpperCase()}
Included: ${pages.length} study pages, ${sources.filter((s) => s.selected).length} grounded sources
Access link: ${shareUrl || `${window.location.origin}/?book=${encodeURIComponent(book.id)}`}
Share code: ${shareCode || 'Generate above after signing in'}
Instructions: Review the linked notes, complete the Studio Flashcards & Quiz, and bring 2 discussion questions to class.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="zink-share-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b zk-border zk-chrome shrink-0">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 zk-accent-text" />
            <h3 id="zink-share-modal-title" className="font-display text-sm font-bold">Share, Classroom LMS & Slide Export</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Share modal" title="Close (Esc)" className="p-1.5 rounded-lg zk-hover">
            <X className="w-4 h-4 zk-muted" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-5 text-xs">
          {/* Solo Vault vs Cloud Share Scope Clarity */}
          <div className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap ${
            !isOnline
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
          }`}>
            <span>
              {!isOnline ? (
                <><strong>Offline:</strong> Local Personal Vault, PPTX, and Quiz CSV exports still work. Cloud share codes require internet.</>
              ) : (
                <><strong>Scope:</strong> Your Personal Vault stays private &amp; local. Only generating a share code syncs this book&apos;s summary to Cloud Firestore.</>
              )}
            </span>
          </div>

          {status && <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-emerald-800 dark:text-emerald-300">{status}</div>}
          {error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-red-700 dark:text-red-300">{error}</div>}

          {/* Share & LMS Platform */}
          <div className="rounded-xl border zk-border zk-card p-4 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <GraduationCap className="w-4 h-4 zk-accent-text" />
              Share “{book.title}”
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['classroom', 'canvas', 'schoology', 'web'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatform(p)}
                  className={`px-3 py-1.5 rounded-lg border capitalize ${
                    platform === p ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)] font-semibold' : 'zk-border zk-paper zk-hover'
                  }`}
                >
                  {p === 'classroom' ? 'Google Classroom' : p === 'web' ? 'Web Link' : p}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || !isOnline}
                onClick={handleGenerateShare}
                className="px-4 py-2 rounded-xl zk-accent-btn font-semibold disabled:opacity-60"
              >
                {!isOnline
                  ? 'Cloud Share Unavailable Offline'
                  : auth.currentUser
                    ? 'Generate Cloud Share Code'
                    : 'Generate Share Code (Sign in Required)'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleExportPptx}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border zk-border zk-paper zk-hover font-medium"
              >
                <FileDown className="w-3.5 h-3.5" /> Export PPTX Deck
              </button>
              <button
                type="button"
                onClick={handleExportQuizCsv}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border zk-border zk-paper zk-hover font-medium"
              >
                <FileDown className="w-3.5 h-3.5" /> Export Quiz CSV
              </button>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="font-medium zk-muted">Ready-to-paste LMS assignment card</span>
                <button
                  type="button"
                  onClick={() => copy('lms', assignmentSnippet)}
                  className="flex items-center gap-1 zk-accent-text hover:underline"
                >
                  {copiedId === 'lms' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} Copy
                </button>
              </div>
              <pre className="rounded-lg border zk-border zk-paper p-3 whitespace-pre-wrap font-mono text-[11px]">{assignmentSnippet}</pre>
            </div>
          </div>

          {/* Curated Academic Notebooks */}
          {onLoadCuratedNotebook && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <BookOpen className="w-4 h-4 zk-accent-text" />
                Curated Academic Starter Notebooks
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { id: 'biology' as const, title: 'Cell Bio & ATP', desc: 'Mitosis, respiration & flashcards' },
                  { id: 'algorithms' as const, title: 'CS Algorithms', desc: 'Big-O, graphs & DP cheat sheets' },
                  { id: 'macro' as const, title: 'Macroeconomics', desc: 'Fiscal/monetary policy & debates' },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onLoadCuratedNotebook(c.id);
                      setStatus(`Added curated notebook: ${c.title}`);
                    }}
                    className="rounded-xl border zk-border zk-card zk-hover p-3.5 text-left space-y-1"
                  >
                    <div className="font-semibold">{c.title}</div>
                    <div className="text-[11px] zk-muted">{c.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

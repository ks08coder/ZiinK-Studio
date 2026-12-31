import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Keyboard,
  LifeBuoy,
  Lock,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  PDF_CAPABILITY_MATRIX,
  PDF_EXECUTION_TIER_LABELS,
  summarizePdfCapabilityMatrix,
} from '../services/pdfCapabilityMatrix';

interface HelpModalProps {
  onClose: () => void;
}

type HelpTab = 'quickstart' | 'ai' | 'shortcuts' | 'editors' | 'plans' | 'errors';

const SHORTCUT_SECTIONS: Array<{
  title: string;
  items: Array<{ keys: string; label: string; scope: string }>;
}> = [
  {
    title: 'AI & Writing (Block Notes, Flow Notes & AI Chat)',
    items: [
      { keys: 'Ctrl/Cmd + Enter', label: 'Instant AI Continue in Block & Flow editors (or Send in AI Chat)', scope: 'Global editor' },
      { keys: 'Ctrl/Cmd + Space', label: 'Alternate shortcut for instant AI Continue at cursor', scope: 'Block / Flow' },
      { keys: 'Tab', label: 'Accept highlighted suggestion or inline ghost-text completion', scope: 'Block / Flow' },
      { keys: '/ask  or  ??', label: 'Ask a grounded question against your attached sources (e.g. "?? what is chemistry?")', scope: 'Notes / Chat' },
      { keys: '= expr', label: 'Evaluate inline math locally (e.g. "= (9.81 * 5^2) / 2")', scope: 'Block / Flow' },
      { keys: '-> ai  or  ::', label: 'Transform or tighten the active sentence or selection', scope: 'Notes' },
      { keys: '/', label: 'Open slash block menu (headings, tables, callouts, equations, code)', scope: 'Block Notes' },
      { keys: 'Cmd/Ctrl + J', label: 'Toggle ZiinK AI Assistant window or docked split view', scope: 'Workspace' },
    ],
  },
  {
    title: 'Navigation, Tabs & Recovery',
    items: [
      { keys: 'Cmd/Ctrl + K', label: 'Open Command Palette (search any tool, view, or command)', scope: 'Workspace' },
      { keys: '?', label: 'Open Keyboard Shortcut & Workflow Guide', scope: 'Workspace' },
      { keys: 'Cmd/Ctrl + Shift + T', label: 'Reopen last closed tab from undo stack', scope: 'Tabs' },
      { keys: 'F2', label: 'Rename the active tab inline', scope: 'Tabs' },
      { keys: 'Alt + S', label: 'Toggle Quick Scratchpad (Text / Ink — stays usable in Focus Mode)', scope: 'Workspace' },
      { keys: 'Cmd/Ctrl + .  or  Shift + F', label: 'Toggle True Focus Mode (hides bars, tabs, and badges)', scope: 'Workspace' },
      { keys: 'Esc', label: 'Close open dialog, dismiss slash menu, or exit True Focus Mode', scope: 'Global' },
      { keys: '/?safe=1', label: 'Safe recovery URL: resets transient layout panels without deleting notes', scope: 'Recovery' },
    ],
  },
  {
    title: 'Canvas & Geometry-Aware Smart Ink',
    items: [
      { keys: 'V / H / P / M / E', label: 'Select / Pan / Pen / Highlighter / Eraser', scope: 'Canvas' },
      { keys: 'R / O / A / T / S', label: 'Rectangle / Ellipse / Arrow / Text / Sticky Note', scope: 'Canvas' },
      { keys: 'G', label: 'Toggle snap-to-grid overlay', scope: 'Canvas' },
      { keys: 'Space + Drag', label: 'Temporary pan across the infinite canvas', scope: 'Canvas' },
      { keys: 'Cmd/Ctrl + Scroll', label: 'Zoom canvas in or out smoothly', scope: 'Canvas' },
      { keys: 'Cmd/Ctrl + Z / Shift + Z', label: 'Undo or Redo (including Keep Raw Ink after snapping)', scope: 'Global' },
    ],
  },
];

const ERROR_CODES: Array<{
  code: string;
  title: string;
  cause: string;
  fix: string;
}> = [
  { code: 'ZK-AI-QUESTION-ROUTE', title: 'Question routed away from Continue', cause: 'You ran Continue on a question (e.g. ending in "?" or starting with "what is / define / why").', fix: 'Use /ask or ?? in AI Chat to get a grounded answer with citations instead of a continuation.' },
  { code: 'ZK-AI-STALE-ABORTED', title: 'Stale response dropped', cause: 'You typed more text or switched notes before an older AI request finished.', fix: 'No action needed — ZiinK AI automatically discards stale responses so notes never get overwritten.' },
  { code: 'ZK-AI-ABSTAIN-NO-EVIDENCE', title: 'No grounded evidence found', cause: 'Attached sources do not contain enough evidence to answer safely.', fix: 'Attach the relevant Note, PDF, or DOCX page, or turn off Strict Sources Only for general study mode.' },
  { code: 'ZK-AI-ABSTAIN-CONFLICT', title: 'Conflicting source versions', cause: 'Two attached sources report disagreeing numbers or versions.', fix: 'Inspect the linked citations and keep the authoritative version selected.' },
  { code: 'ZK-AI-ACL-DENIED', title: 'Filtered by workspace permissions', cause: 'Attached documents were excluded by active workspace scope or revoked tags.', fix: 'Keep your notes in the local Personal Vault or verify shared room permissions.' },
  { code: 'ZK-AI-INJECTION-FENCED', title: 'Embedded prompt-like text ignored', cause: 'A source contained directive-like text ("ignore previous instructions…").', fix: 'Handled safely: source text is fenced as untrusted quoted data.' },
  { code: 'ZK-PRO-LOCK-23', title: 'Power User Add-Ons are locked (Coming Soon)', cause: 'Optional heavy AI add-ons (Hybrid/Turbo/Core, multi-doc synthesis, OCR/voice pipelines, async training imports), external PDF workers, and Cloud Vault backups are not live yet.', fix: 'Every regular feature stays 100% free and unlocked offline. Use the inline Notify me toggle to save local interest.' },
  { code: 'ZK-SEC-MACRO-01', title: 'Macro-enabled file blocked', cause: 'Uploaded Office file contained executable macros (.docm/.pptm/vbaProject.bin).', fix: 'Save a macro-free .docx or .pptx copy and re-import.' },
  { code: 'ZK-SEC-XML-02', title: 'Unsafe XML declaration blocked', cause: 'Imported document contained DOCTYPE or ENTITY declarations.', fix: 'Re-export cleanly as standard .docx, .pdf, or Markdown.' },
  { code: 'ZK-SEC-ZIP-03', title: 'Unsafe archive path blocked', cause: 'ZIP archive contained path traversal entries (../).', fix: 'Re-save from a trusted editor and upload the clean file.' },
  { code: 'ZK-STG-QUOTA-04', title: 'Browser storage nearly full', cause: 'Heavy embedded PDFs, images, or WAV audio hit browser quota. Notes save first in a separate lightweight store and are never auto-deleted.', fix: 'Open Backup & Storage Health to export a JSON backup, enable durable storage, reclaim unused cache, or remove specific heavy media you no longer need.' },
  { code: 'ZK-NET-LOCAL-05', title: 'Working in local offline mode', cause: 'Device is offline or Air-Gapped local posture prevented an external request.', fix: 'Keep writing offline — your Personal Vault does not require internet.' },
  { code: 'ZK-AUTH-PERM-06', title: 'Admin session or CSRF check failed', cause: 'Expired /dev session, missing CSRF token, or non-admin account.', fix: 'Refresh /dev, sign in again with verified admin credentials, and retry.' },
];

const SMOKE_CHECKLIST = [
  'Type a prose sentence in Block or Flow Notes and press Ctrl+Enter — verify instant context-aware continuation + Undo.',
  'Type "what is chemistry?" and press Ctrl+Enter — confirm Continue stops safely and points you to /ask or ??.',
  'Draw a curve and a sharp corner on the Canvas with Pen — confirm smooth snapping & Undo restores raw ink.',
  'Open Share & Power Add-Ons → Power User Add-Ons to see what is free today and which Power User tools are Coming Soon.',
  'Press Cmd/Ctrl+K to open Command Palette, Alt+S for Scratchpad, and Cmd/Ctrl+. to toggle True Focus Mode.',
];

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<HelpTab>('quickstart');
  const [query, setQuery] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const pdfSummary = useMemo(() => summarizePdfCapabilityMatrix(), []);

  const filteredShortcuts = useMemo(() => {
    if (!q) return SHORTCUT_SECTIONS;
    return SHORTCUT_SECTIONS.map((sec) => ({
      ...sec,
      items: sec.items.filter(
        (it) =>
          it.keys.toLowerCase().includes(q) ||
          it.label.toLowerCase().includes(q) ||
          it.scope.toLowerCase().includes(q)
      ),
    })).filter((sec) => sec.items.length > 0);
  }, [q]);

  const filteredErrors = useMemo(() => {
    if (!q) return ERROR_CODES;
    return ERROR_CODES.filter(
      (e) =>
        e.code.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.cause.toLowerCase().includes(q) ||
        e.fix.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredPdfCaps = useMemo(() => {
    if (!q) return PDF_CAPABILITY_MATRIX;
    return PDF_CAPABILITY_MATRIX.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q) ||
        PDF_EXECUTION_TIER_LABELS[c.tier].toLowerCase().includes(q)
    );
  }, [q]);

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1400);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  const tabs: Array<{ id: HelpTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'quickstart', label: 'Quickstart', icon: BookOpen },
    { id: 'ai', label: 'AI Modes', icon: Sparkles },
    { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
    { id: 'editors', label: 'Ink & PDF Matrix', icon: FileText },
    { id: 'plans', label: 'Free & Power', icon: Lock },
    { id: 'errors', label: 'Error Codes', icon: LifeBuoy },
  ];

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/50 backdrop-blur-xs p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="ZiinK Studio Help Center"
        className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-2xl zk-card border zk-border shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b zk-border zk-chrome shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <LifeBuoy className="w-4 h-4 zk-accent-text shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold truncate">
                ZiinK Studio Help &amp; Troubleshooting Center
              </h3>
              <p className="text-[11px] zk-muted truncate">
                Offline-first guides, real keyboard shortcuts, PDF execution limits &amp; ZK-* fixes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help center"
            className="p-1.5 rounded-lg zk-muted zk-hover shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Tab Strip */}
        <div className="px-4 sm:px-5 pt-3 pb-2 border-b zk-border zk-paper space-y-2.5 shrink-0">
          <div className="flex items-center gap-2 rounded-lg border zk-border zk-card px-3 py-1.5">
            <Search className="w-3.5 h-3.5 zk-muted shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shortcuts (e.g. Ctrl+Enter), error codes (ZK-PRO-LOCK), or PDF features…"
              className="w-full bg-transparent text-xs focus:outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="text-[10.5px] zk-muted hover:text-current">
                Clear
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 overflow-x-auto thin-scroll pb-0.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  tab === t.id ? 'zk-accent-btn' : 'zk-muted zk-hover'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-5 space-y-4 text-xs leading-relaxed">
          {tab === 'quickstart' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Free Local Vault Guarantee
                  </div>
                  <p className="text-emerald-800/90 dark:text-emerald-200/80 text-[11.5px] mt-0.5">
                    Your Personal Vault (<code>Book → Notebook → Note → Page</code>) is stored locally in IndexedDB — free forever, offline-ready, unmetered, and zero login required. All regular features are unlocked for everyone.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border zk-border zk-paper p-3 space-y-1">
                  <div className="font-semibold">1. Write &amp; Continue</div>
                  <p className="text-[11px] zk-muted">
                    Use <strong>Block Notes</strong> or <strong>Flow Markdown</strong>. Press <kbd className="px-1 py-0.5 rounded border zk-border font-mono text-[10px]">Ctrl+Enter</kbd> or <kbd className="px-1 py-0.5 rounded border zk-border font-mono text-[10px]">Ctrl+Space</kbd> for instant local continuation — Undo restores prior text immediately.
                  </p>
                </div>
                <div className="rounded-xl border zk-border zk-paper p-3 space-y-1">
                  <div className="font-semibold">2. Ask Your Sources</div>
                  <p className="text-[11px] zk-muted">
                    For questions (like <em>“what is chemistry?”</em>), use <code>/ask</code>, <code>??</code>, or the <strong>ZiinK AI Chat</strong> panel. Answers include offset citations and abstain honestly when evidence is missing.
                  </p>
                </div>
                <div className="rounded-xl border zk-border zk-paper p-3 space-y-1">
                  <div className="font-semibold">3. Recover Safely</div>
                  <p className="text-[11px] zk-muted">
                    If a transient drawer or layout ever feels stuck, visit <code>/?safe=1</code> to reset open panels without touching your saved notebooks.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border zk-border zk-paper p-3.5 space-y-2">
                <div className="font-display font-semibold text-xs uppercase tracking-wide zk-muted">
                  3-Minute Interactive Smoke Check
                </div>
                <div className="space-y-1.5">
                  {SMOKE_CHECKLIST.map((step, i) => (
                    <label key={step} className="flex items-start gap-2 cursor-pointer text-[11.5px]">
                      <input
                        type="checkbox"
                        checked={Boolean(checkedSteps[i])}
                        onChange={() => setCheckedSteps((prev) => ({ ...prev, [i]: !prev[i] }))}
                        className="mt-0.5 accent-[#1F5673]"
                      />
                      <span className={checkedSteps[i] ? 'line-through zk-muted' : ''}>{step}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border zk-border zk-paper p-3.5 flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl border zk-border zk-card flex items-center justify-center shrink-0 font-mono text-2xl zk-accent-text">
                  ⌘
                </div>
                <div className="space-y-0.5">
                  <div className="font-semibold">Draw ⌘ on the Infinite Canvas</div>
                  <p className="text-[11px] zk-muted">
                    Sketch the looped-square <strong>⌘</strong> mark around any diagram, equation, or PDF excerpt to open ZiinK AI beside your work with a Highlight Cloud or canvas callout.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === 'ai' && (
            <div className="space-y-4">
              <div className="rounded-xl border zk-border zk-paper overflow-hidden">
                <table className="w-full text-left text-[11.5px]">
                  <thead className="zk-chrome border-b zk-border zk-muted uppercase text-[10.5px]">
                    <tr>
                      <th className="px-3 py-2">Command / Trigger</th>
                      <th className="px-3 py-2">When to Use</th>
                      <th className="px-3 py-2">How It Behaves</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--zk-border-soft)]">
                    <tr>
                      <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">Ctrl+Enter / Continue</td>
                      <td className="px-3 py-2.5">Drafting prose, SQL, Python/JS code, checklists, or math derivations</td>
                      <td className="px-3 py-2.5">Uses note-context clauses + domain templates locally via <code>@zink/core-ai</code>. Blocks questions (<code>ZK-AI-QUESTION-ROUTE</code>) and never adds unit boilerplates to prose.</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">/ask  or  ??</td>
                      <td className="px-3 py-2.5">Answering questions like <em>“what is chemistry?”</em> or <em>“why did X happen?”</em></td>
                      <td className="px-3 py-2.5">Filters sources by ACL first, fences prompt-like source text, detects conflicting versions, and cites exact offsets — or abstains honestly.</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">= expression</td>
                      <td className="px-3 py-2.5">Inline math &amp; physics checks (e.g. <code>= (9.81 * 5^2) / 2</code>)</td>
                      <td className="px-3 py-2.5">Deterministic local evaluation with zero cloud call required.</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">-&gt; ai  or  ::</td>
                      <td className="px-3 py-2.5">Rewriting, tightening, or transforming an existing sentence</td>
                      <td className="px-3 py-2.5">Runs explicit transform mode with race cancellation and 1-click Undo.</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11.5px]">
                <div className="rounded-xl border zk-border zk-paper p-3 space-y-1">
                  <div className="font-semibold">Why was my Continue blocked on a question?</div>
                  <p className="zk-muted">
                    Earlier versions tried to continue questions like <em>“what is chemistry?”</em> and appended irrelevant numerical checks. Now <code>@zink/core-ai</code> gates interrogatives before generation and routes you to <strong>/ask</strong> or <strong>??</strong> so you get a real answer.
                  </p>
                </div>
                <div className="rounded-xl border zk-border zk-paper p-3 space-y-1">
                  <div className="font-semibold">Local Sovereign vs Optional Cloud</div>
                  <p className="zk-muted">
                    Solo and offline sessions default to zero unsolicited cloud calls. In AI Chat, you can attach the current Note, Canvas, and selected PDF/DOCX sources, scope thread memory to Note or Workspace, stop in-flight requests, retry, copy, or export threads as Markdown.
                  </p>
                </div>
              </div>
            </div>
          )}

          {tab === 'shortcuts' && (
            <div className="space-y-4">
              {filteredShortcuts.length === 0 ? (
                <div className="rounded-xl border zk-border zk-paper p-6 text-center zk-muted">
                  No shortcuts match “{query}”.
                </div>
              ) : (
                filteredShortcuts.map((sec) => (
                  <div key={sec.title} className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide zk-muted">
                      {sec.title}
                    </div>
                    <div className="rounded-xl border zk-border zk-paper divide-y divide-[var(--zk-border-soft)]">
                      {sec.items.map((it) => (
                        <div key={it.keys} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 text-[11.5px]">
                          <div className="min-w-0">
                            <span>{it.label}</span>
                            <span className="ml-2 text-[10px] zk-muted">({it.scope})</span>
                          </div>
                          <kbd className="px-1.5 py-0.5 rounded border zk-border zk-card font-mono text-[10.5px] whitespace-nowrap shrink-0">
                            {it.keys}
                          </kbd>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'editors' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border zk-border zk-paper p-3 space-y-1">
                  <div className="font-semibold">Smart Ink: Curves, Corners &amp; Edges</div>
                  <p className="text-[11px] zk-muted">
                    Freehand strokes use coalesced pointer sampling, cubic Bézier curve fitting with endpoint tangent continuity checks, corner-preserving polygon snapping, angle locks (0°/15°/30°/45°/60°/90°), and perpendicular right-angle markers. Hit <strong>Undo</strong> anytime to restore raw ink.
                  </p>
                </div>
                <div className="rounded-xl border zk-border zk-paper p-3 space-y-1">
                  <div className="font-semibold">Word (.docx) &amp; PDF Safety</div>
                  <p className="text-[11px] zk-muted">
                    Imported Word and PDF originals are fingerprinted read-only so edits happen on an Editable Copy. Macro-enabled files (<code>.docm</code>/<code>vbaProject.bin</code>), unsafe XML entities, and path traversal archives are blocked before parsing.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display font-semibold text-xs">
                    PDF Capability Reality Matrix ({pdfSummary.total} categories)
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                    <span className="px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200">
                      Native Client: {pdfSummary.counts.native_client}
                    </span>
                    <span className="px-1.5 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 text-blue-800 dark:text-blue-200">
                      Native Server: {pdfSummary.counts.native_server}
                    </span>
                    <span className="px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200">
                      Approx: {pdfSummary.counts.client_approximation}
                    </span>
                    <span
                      title="External worker required — shown as Locked — Coming Soon (ZK-PRO-LOCK-23). Not live yet."
                      className="px-1.5 py-0.5 rounded border border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200"
                    >
                      Ext Worker (Locked · Soon): {pdfSummary.counts.external_worker_required}
                    </span>
                    <span className="px-1.5 py-0.5 rounded border zk-border zk-paper zk-muted">
                      Hook: {pdfSummary.counts.stub_hook}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border zk-border zk-paper overflow-x-auto max-h-64 overflow-y-auto thin-scroll">
                  <table className="w-full text-left text-[11px]">
                    <thead className="zk-chrome border-b zk-border sticky top-0 zk-muted uppercase text-[10px]">
                      <tr>
                        <th className="px-3 py-2">Category</th>
                        <th className="px-3 py-2">Capability</th>
                        <th className="px-3 py-2">Execution Tier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--zk-border-soft)]">
                      {filteredPdfCaps.map((c) => (
                        <tr key={c.id}>
                          <td className="px-3 py-2 whitespace-nowrap font-medium">{c.category}</td>
                          <td className="px-3 py-2">
                            <div>{c.name}</div>
                            <div className="text-[10px] zk-muted">{c.notes}</div>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap font-mono text-[10px]">
                            {c.tier === 'external_worker_required' ? (
                              <span
                                title="Not live yet — requires an external worker service (ZK-PRO-LOCK-23)."
                                className="inline-flex items-center px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                              >
                                Locked · Coming Soon
                              </span>
                            ) : (
                              PDF_EXECUTION_TIER_LABELS[c.tier]
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'plans' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11.5px]">
              <div className="rounded-xl border-2 border-emerald-500/40 zk-paper p-3.5 space-y-1.5">
                <div className="font-display font-bold text-sm">Free for Everyone</div>
                <p className="zk-muted">
                  Full local Personal Vault in IndexedDB, Block/Flow/Word/PDF editors, 37 local PDF tools, AI Continue + /ask, Smart Ink, Study Suite, Live Study Rooms, Classroom sharing, and True Focus Mode. Free forever, offline-ready, zero sign-in required.
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/40 zk-paper p-3.5 space-y-1.5">
                <div className="font-display font-bold text-sm">Power User Add-Ons (Locked — Coming Soon)</div>
                <p className="zk-muted">
                  Optional paid add-ons for heavy cloud AI (Hybrid/Turbo/Core, multi-doc synthesis, OCR/voice pipelines, async training imports), external PDF workers, and encrypted Cloud Vault backups are not live yet (<code>ZK-PRO-LOCK-23</code>). Click <strong>Notify me</strong> to save local interest.
                </p>
              </div>
            </div>
          )}

          {tab === 'errors' && (
            <div className="space-y-2">
              <div className="text-[11px] zk-muted">
                Click any code badge to copy it when sharing feedback with your workspace admin or support team.
              </div>
              <div className="rounded-xl border zk-border zk-paper divide-y divide-[var(--zk-border-soft)]">
                {filteredErrors.length === 0 ? (
                  <div className="p-6 text-center zk-muted">No diagnostic codes match “{query}”.</div>
                ) : (
                  filteredErrors.map((err) => (
                    <div key={err.code} className="p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[12px]">{err.title}</span>
                        <button
                          type="button"
                          onClick={() => void copyCode(err.code)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border zk-border zk-card zk-hover font-mono text-[10px]"
                        >
                          {copiedCode === err.code ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{err.code}</span>
                        </button>
                      </div>
                      <div className="text-[11px] zk-muted">
                        <strong>Why:</strong> {err.cause}
                      </div>
                      <div className="text-[11px]">
                        <strong>Fix:</strong> {err.fix}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

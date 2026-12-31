import React, { useEffect } from 'react';
import {
  BookOpen,
  Cpu,
  HardDrive,
  HeartHandshake,
  Lock,
  Sparkles,
  Users,
  X,
} from 'lucide-react';

interface AboutModalProps {
  onClose: () => void;
}

const HIGHLIGHTS: readonly { icon: React.ComponentType<{ className?: string }>; title: string; desc: string }[] = [
  {
    icon: HardDrive,
    title: 'Offline-First Personal Vault',
    desc: 'Notes, canvases, and files save directly to IndexedDB in your browser with no forced login or paywall.',
  },
  {
    icon: BookOpen,
    title: 'Unified Desk',
    desc: 'Block notes, Flow Markdown, Word (.docx), Infinite Canvas, Smart Ink, and 37 local PDF tools in one workspace.',
  },
  {
    icon: Cpu,
    title: 'ZiinK Core v2 Local AI',
    desc: 'Runs locally with zero mandatory API cost — math & unit engine, hybrid search, summaries, quizzes, and autocomplete.',
  },
  {
    icon: Sparkles,
    title: 'Study & Teaching Suite',
    desc: 'Study Hub timer & ambient mixer, Calendar, Analytics, Exam Simulator, Voice Lectures, and Faculty Whiteboard.',
  },
];

const PRINCIPLES: readonly string[] = [
  'Free core forever — no billing or org tier blocking regular use',
  'Offline-first ownership — notes stay saved locally and are never auto-deleted',
  'Zero mandatory API cost — cloud AI is optional and server-side only',
  'Open to ideas, feedback, and community contributions',
];

const AUDIENCE: readonly string[] = [
  'Students',
  'Educators & Faculty',
  'Researchers & Writers',
  'Engineers & Developers',
  'Self-Hosters',
];

export const AboutModal: React.FC<AboutModalProps> = ({ onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-ziink-title"
    >
      <div className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl border zk-border zk-card shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b zk-border shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="ZiinK Studio icon"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-xl border zk-border shrink-0 shadow-xs"
            />
            <div className="min-w-0">
              <h2 id="about-ziink-title" className="font-display font-bold text-lg tracking-tight truncate">
                ZiinK Studio
              </h2>
              <p className="text-xs zk-muted">
                Offline-first canvas &amp; AI research workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close About ZiinK Studio"
            className="p-1.5 rounded-lg border zk-border zk-hover shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto thin-scroll px-5 py-4 space-y-5 text-xs">
          {/* Creator Card */}
          <section className="rounded-xl border zk-border zk-paper p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[10.5px] uppercase tracking-wider font-semibold zk-muted">
                Created By
              </div>
              <div className="font-display font-bold text-base tracking-tight">
                Kshitiz Sinha
              </div>
              <p className="text-[11.5px] zk-muted leading-relaxed">
                Built to replace juggling five separate apps for notes, whiteboards, PDFs, flashcards, timers, and research synthesis.
              </p>
            </div>
          </section>

          {/* Key Highlights */}
          <section className="space-y-2.5">
            <h3 className="font-display font-bold text-sm">What&apos;s Inside</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {HIGHLIGHTS.map((item) => (
                <div key={item.title} className="rounded-xl border zk-border zk-paper p-3 space-y-1">
                  <div className="flex items-center gap-2 font-semibold">
                    <item.icon className="w-3.5 h-3.5 zk-accent-text shrink-0" />
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11px] zk-muted leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Guiding Principles */}
          <section className="space-y-2">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <HeartHandshake className="w-4 h-4 zk-accent-text shrink-0" />
              Guiding Principles
            </h3>
            <ul className="space-y-1.5 rounded-xl border zk-border zk-paper p-3.5">
              {PRINCIPLES.map((p) => (
                <li key={p} className="flex items-start gap-2 text-[11.5px] leading-snug">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[var(--zk-accent)] shrink-0" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Audience */}
          <section className="space-y-2">
            <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
              <Users className="w-4 h-4 zk-accent-text shrink-0" />
              Built For
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {AUDIENCE.map((label) => (
                <span
                  key={label}
                  className="px-2.5 py-1 rounded-lg border zk-border zk-paper text-[11px] font-medium"
                >
                  {label}
                </span>
              ))}
            </div>
          </section>

          {/* Power Add-Ons & Tech */}
          <section className="rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-3.5 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
            <p className="text-[11px] leading-relaxed">
              <strong>Power User Add-Ons:</strong> Optional heavy cloud-compute extras (cloud AI modes, dedicated PDF workers, automated encrypted backups) remain <strong>Locked — Coming Soon</strong> (<code className="font-mono">ZK-PRO-LOCK-23</code>). All regular features stay free and offline-ready.
            </p>
          </section>

          <section className="space-y-1 pt-0.5">
            <div className="text-[10.5px] uppercase tracking-wider font-semibold zk-muted">
              Tech Stack
            </div>
            <p className="text-[11px] zk-muted leading-relaxed">
              React 19 · TypeScript · Vite · Tailwind CSS · IndexedDB · PDF.js &amp; pdf-lib · docx &amp; mammoth · Express · Optional Firebase Auth &amp; Firestore
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t zk-border text-[11px] zk-muted shrink-0">
          <span>Ideas, feedback, and contributions are always welcome.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover text-xs font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

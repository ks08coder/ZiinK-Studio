import React, { useEffect } from 'react';
import { Check, HardDrive, Lock, ShieldCheck, X } from 'lucide-react';
import {
  ComingSoonBadge,
  PowerAddonsComingSoonGrid,
  PRO_LOCK_CODE,
} from './ComingSoonGate';

interface PowerAddonsModalProps {
  onClose: () => void;
  onNotify?: (msg: string, kind?: 'info' | 'error') => void;
}

const FREE_CORE_FEATURES: readonly string[] = [
  'Personal Vault (Book → Notebook → Note → Page) saved offline in IndexedDB v2',
  'Block notes, Flow Canvas, Smart Ink, Word (.docx) editor, and PDF reader',
  'All 37 local PDF tools (merge, split, compress, rotate, watermark, page editing)',
  'Sovereign Local AI (Local & Std modes), quizzes, flashcards, and Study Hub',
  'Floating Pomodoro timer, ambient mixer, Calendar, Analytics & Exam Simulator',
  'Voice Lecture notes, Faculty Whiteboard, Knowledge Graph & Cross-Book Synthesis',
  'Live Study Rooms, Share & Classroom LMS, and full local JSON backups',
];

export const PowerAddonsModal: React.FC<PowerAddonsModalProps> = ({ onClose, onNotify }) => {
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
      aria-labelledby="power-addons-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border zk-border zk-card shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b zk-border shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
              <h2 id="power-addons-modal-title" className="font-display font-bold text-base sm:text-lg tracking-tight">
                Free Core &amp; Power User Add-Ons
              </h2>
              <ComingSoonBadge compact code={PRO_LOCK_CODE} />
            </div>
            <p className="text-xs zk-muted leading-relaxed">
              Every core feature in ZiinK Studio is 100% free and offline-first. Only optional Power User compute add-ons will be paid when they launch.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Power User Add-Ons"
            className="p-1.5 rounded-lg border zk-border zk-hover shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Everything Free section */}
          <section className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                <h3 className="font-display font-bold text-sm">
                  Everything Regular is Free Forever
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-[10.5px] font-semibold">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                100% Unlocked · No Login Required
              </span>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
              {FREE_CORE_FEATURES.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs leading-snug">
                  <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Power User Add-Ons (Locked — Coming Soon) */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
                  Power User Add-Ons — Locked (Coming Soon)
                </h3>
                <p className="text-[11px] zk-muted">
                  Optional paid add-ons for heavy cloud AI, dedicated PDF workers, and encrypted cloud backups. Use <strong>Notify me</strong> to save interest locally on this device.
                </p>
              </div>
              <span className="font-mono text-[10px] zk-muted px-2 py-0.5 rounded border zk-border">
                {PRO_LOCK_CODE}
              </span>
            </div>
            <PowerAddonsComingSoonGrid onNotify={onNotify} />
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t zk-border text-[11px] zk-muted shrink-0">
          <span>Your local notes and files are never locked behind a paywall or sign-in.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover text-xs font-medium"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

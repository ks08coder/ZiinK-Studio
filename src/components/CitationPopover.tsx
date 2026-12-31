import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Copy, ExternalLink, X } from 'lucide-react';
import type { CitationRef } from '../types/domain';

interface CitationPopoverProps {
  citation: CitationRef;
  indexNumber?: number;
  onClose: () => void;
  onOpenSources?: (citation: CitationRef) => void;
}

export const CitationPopover: React.FC<CitationPopoverProps> = ({
  citation,
  indexNumber,
  onClose,
  onOpenSources,
}) => {
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      const text = `"${citation.excerpt || ''}" — ${citation.sourceTitle} (${citation.location})`;
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/25 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Citation details"
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161B22] border border-neutral-200 dark:border-neutral-700 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/80 dark:bg-[#0E1117]">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-mono text-[11px] font-semibold">
                {indexNumber ? `[${indexNumber}]` : 'SRC'}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {citation.location || 'Reference'}
              </span>
            </div>
            <h4 className="text-sm font-display font-semibold text-neutral-900 dark:text-neutral-50 truncate">
              {citation.sourceTitle}
            </h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close citation"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {citation.excerpt ? (
            <blockquote className="text-xs leading-relaxed text-neutral-700 dark:text-neutral-200 bg-blue-50/50 dark:bg-blue-950/20 border-l-2 border-blue-500 pl-3 pr-2 py-2.5 rounded-r-lg max-h-56 overflow-y-auto thin-scroll whitespace-pre-wrap">
              {citation.excerpt}
            </blockquote>
          ) : (
            <p className="text-xs text-neutral-500 italic">
              No verbatim excerpt captured for this reference.
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy quote</span>
                </>
              )}
            </button>

            {onOpenSources && (
              <button
                type="button"
                onClick={() => {
                  onOpenSources(citation);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Open in Sources</span>
                <ExternalLink className="w-3 h-3 opacity-80" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

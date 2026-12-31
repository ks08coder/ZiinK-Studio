import React, { useEffect, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import {
  parsePageRangeExpression,
  renderPdfThumbnail,
  type ParsedPdfHandle,
} from '../services/documentParser';

interface PdfPageRangeModalProps {
  pdf: ParsedPdfHandle;
  mode: 'canvas' | 'source';
  onConfirm: (selectedPages: number[], alsoAddAsSource: boolean) => void;
  onCancel: () => void;
}

export const PdfPageRangeModal: React.FC<PdfPageRangeModalProps> = ({
  pdf,
  mode,
  onConfirm,
  onCancel,
}) => {
  const defaultRange = pdf.pageCount > 8 ? '1-4' : `1-${pdf.pageCount}`;
  const [rangeText, setRangeText] = useState(defaultRange);
  const [selected, setSelected] = useState<number[]>(() =>
    parsePageRangeExpression(defaultRange, pdf.pageCount)
  );
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [loadingThumbs, setLoadingThumbs] = useState(true);
  const [alsoAddAsSource, setAlsoAddAsSource] = useState(true);
  const [previewLimit] = useState(Math.min(pdf.pageCount, 24));

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingThumbs(true);
      const map: Record<number, string> = {};
      for (let p = 1; p <= previewLimit; p++) {
        if (!active) break;
        try {
          map[p] = await renderPdfThumbnail(pdf.doc, p, 160);
          if (active) setThumbs({ ...map });
        } catch {
          // skip failed thumb
        }
      }
      if (active) setLoadingThumbs(false);
    })();
    return () => {
      active = false;
    };
  }, [pdf, previewLimit]);

  const applyRangeInput = (val: string) => {
    setRangeText(val);
    const parsed = parsePageRangeExpression(val, pdf.pageCount);
    setSelected(parsed);
  };

  const togglePage = (p: number) => {
    setSelected((prev) => {
      const next = prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p].sort((a, b) => a - b);
      setRangeText(compressRanges(next));
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-xl bg-white dark:bg-[#161B22] border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h3 className="font-display text-base font-semibold text-neutral-900 dark:text-neutral-50">
              Select PDF pages
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
              {pdf.fileName} · {pdf.pageCount} pages total
            </p>
          </div>
          <button type="button" onClick={onCancel} className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <X className="w-4 h-4 text-neutral-500" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-3 bg-neutral-50 dark:bg-[#0E1117]/60">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-medium text-neutral-500 mb-1">
              Page range (e.g., 1-4, 7, 10-12)
            </label>
            <input
              type="text"
              value={rangeText}
              onChange={(e) => applyRangeInput(e.target.value)}
              placeholder={`1-${pdf.pageCount}`}
              className="w-full px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
            />
          </div>
          <div className="flex items-end gap-2 pt-4">
            <button
              type="button"
              onClick={() => applyRangeInput(`1-${pdf.pageCount}`)}
              className="px-2.5 py-1.5 text-xs rounded-md border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              All ({pdf.pageCount})
            </button>
            <button
              type="button"
              onClick={() => applyRangeInput('')}
              className="px-2.5 py-1.5 text-xs rounded-md border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-5">
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
            {Array.from({ length: previewLimit }, (_, i) => i + 1).map((p) => {
              const isSelected = selected.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => togglePage(p)}
                  className={`relative group rounded-lg border-2 p-1.5 text-left transition-all ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                      : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400'
                  }`}
                >
                  <div className="aspect-[3/4] rounded bg-neutral-100 dark:bg-neutral-800 overflow-hidden flex items-center justify-center">
                    {thumbs[p] ? (
                      <img src={thumbs[p]} alt={`Page ${p}`} className="w-full h-full object-contain" />
                    ) : (
                      <Loader2 className="w-4 h-4 animate-spin text-neutral-400" />
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-1.5 px-0.5">
                    <span className="text-[11px] font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                      p. {p}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                  </div>
                </button>
              );
            })}
          </div>
          {pdf.pageCount > previewLimit && (
            <p className="mt-4 text-xs text-neutral-500 dark:text-neutral-400 text-center">
              Showing previews for pages 1–{previewLimit}. Type any page up to {pdf.pageCount} in the range input above.
            </p>
          )}
          {loadingThumbs && (
            <p className="mt-3 text-xs text-neutral-400 text-center">Rendering page previews...</p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          {mode === 'canvas' ? (
            <label className="flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoAddAsSource}
                onChange={(e) => setAlsoAddAsSource(e.target.checked)}
                className="rounded border-neutral-300 text-blue-600"
              />
              <span>Also index extracted text as a grounded source</span>
            </label>
          ) : (
            <span className="text-xs text-neutral-500 tabular-nums">
              {selected.length} {selected.length === 1 ? 'page' : 'pages'} selected
            </span>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={() => onConfirm(selected, alsoAddAsSource)}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
            >
              {mode === 'canvas' ? `Place ${selected.length} pages on canvas` : `Import ${selected.length} pages`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

function compressRanges(nums: number[]): string {
  if (nums.length === 0) return '';
  const sorted = [...nums].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? `${start}` : `${start}-${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? `${start}` : `${start}-${end}`);
  return ranges.join(', ');
}

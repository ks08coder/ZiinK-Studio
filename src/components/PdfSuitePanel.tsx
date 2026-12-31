import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Download,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  GitCompare,
  Layers,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildBookletImpositionPdf,
  buildDocxFromPdfTexts,
  buildNUpExtended,
  buildPdfFromTextOrMarkdown,
  comparePdfTexts,
  extractDocxToPdfBytes,
  flattenAcroFormsBytes,
  inspectPdfDiagnostics,
  isCanvasPageBlank,
  overlayOrUnderlayPdf,
  resizeAllPdfPages,
  reversePdfPages,
  runBatchPdfToZip,
  runPdfPipeline,
  sanitizePdfBytes,
  splitPdfToZipByCount,
  splitPdfToZipByRanges,
  stampBatesNumbersOnPdf,
  stampImageWatermarkOnPdf,
  unlockReadOnlyAcroForms,
  type PdfCompareResult,
  type PdfDiagnosticsReport,
  type PipelinePreset,
  type PipelineStepId,
} from '../services/pdfSuiteEngine';
import { openPdfFile } from '../services/documentParser';
import { ComingSoonAddonRow, PRO_LOCK_CODE } from './ComingSoonGate';

export type SuiteCategory = 'organize' | 'edit' | 'convert' | 'security' | 'inspector' | 'extras';

interface PdfSuitePanelProps {
  open: boolean;
  onClose: () => void;
  pdfBytes: Uint8Array | null;
  docTitle: string;
  allPageTexts: string[];
  detectedFonts: string[];
  onApplyBytesToEditor: (bytes: Uint8Array, label: string) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onJumpToEditTool: (tool: 'text' | 'edit_text' | 'signature' | 'stamp' | 'redact' | 'whiteout') => void;
  onOpenLegacyDrawer: (tab: 'edit' | 'forms' | 'pages' | 'convert' | 'dev') => void;
  onRemovePageIndices: (indices: number[]) => void;
}

const PRESET_STORAGE_KEY = 'zink_pdf_pipeline_presets_v1';

const DEFAULT_PRESETS: PipelinePreset[] = [
  { id: 'preset_clean', name: 'Clean & Share', steps: ['sanitize', 'flatten', 'compress'] },
  { id: 'preset_legal', name: 'Legal Bates Pack', steps: ['bates', 'flatten', 'sanitize'], batesPrefix: 'EXH-' },
  { id: 'preset_reverse', name: 'Reverse & Optimize', steps: ['reverse', 'compress'] },
];

function downloadBytes(bytes: Uint8Array, fileName: string, mime: string) {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([ab], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export const PdfSuitePanel: React.FC<PdfSuitePanelProps> = ({
  open,
  onClose,
  pdfBytes,
  docTitle,
  allPageTexts,
  detectedFonts,
  onApplyBytesToEditor,
  onNotify,
  onError,
  onJumpToEditTool,
  onOpenLegacyDrawer,
  onRemovePageIndices,
}) => {
  const [category, setCategory] = useState<SuiteCategory>('organize');
  const [busy, setBusy] = useState(false);

  // Organize state
  const [chunkSize, setChunkSize] = useState(2);
  const [rangeExpr, setRangeExpr] = useState('1-2');
  const [resizePreset, setResizePreset] = useState<'a4' | 'a5' | 'a3' | 'letter' | 'legal'>('a4');

  // Convert state
  const [textInput, setTextInput] = useState('');
  const [textKind, setTextKind] = useState<'txt' | 'md' | 'html'>('md');

  // Extras state
  const [batesPrefix, setBatesPrefix] = useState('ZK-');
  const [batesSuffix, setBatesSuffix] = useState('');
  const [batesStart, setBatesStart] = useState(1);
  const [batesPos, setBatesPos] = useState<'bottom_right' | 'bottom_left' | 'top_right' | 'top_left'>('bottom_right');
  const [overlayMode, setOverlayMode] = useState<'overlay' | 'underlay'>('underlay');
  const [overlayOpacity, setOverlayOpacity] = useState(0.5);
  const [blankCandidates, setBlankCandidates] = useState<number[] | null>(null);

  // Inspector & Pipeline state
  const [diag, setDiag] = useState<PdfDiagnosticsReport | null>(null);
  const [compareOut, setCompareOut] = useState<PdfCompareResult | null>(null);
  const [pipelineSteps, setPipelineSteps] = useState<PipelineStepId[]>(['sanitize', 'compress']);
  const [presets, setPresets] = useState<PipelinePreset[]>(() => {
    try {
      const raw = localStorage.getItem(PRESET_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {
      // ignore invalid localStorage
    }
    return DEFAULT_PRESETS;
  });
  const [presetName, setPresetName] = useState('');
  const [pipelineLog, setPipelineLog] = useState<string[]>([]);

  const docxImportRef = useRef<HTMLInputElement | null>(null);
  const overlayPdfRef = useRef<HTMLInputElement | null>(null);
  const comparePdfRef = useRef<HTMLInputElement | null>(null);
  const batchZipRef = useRef<HTMLInputElement | null>(null);
  const wmImageRef = useRef<HTMLInputElement | null>(null);

  const safeBase = useMemo(() => docTitle.replace(/[^a-z0-9-_ ]/gi, '_').trim() || 'document', [docTitle]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const requirePdf = () => {
    if (!pdfBytes) {
      onError('Open a PDF first to run this tool.');
      return false;
    }
    return true;
  };

  const runAsync = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const savePresets = (next: PipelinePreset[]) => {
    setPresets(next);
    try {
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const togglePipelineStep = (step: PipelineStepId) => {
    setPipelineSteps((prev) => (prev.includes(step) ? prev.filter((s) => s !== step) : [...prev, step]));
  };

  const CATEGORIES: Array<{ id: SuiteCategory; label: string; count: number }> = [
    { id: 'organize', label: 'Organize', count: 9 },
    { id: 'edit', label: 'Edit', count: 5 },
    { id: 'convert', label: 'Convert', count: 8 },
    { id: 'security', label: 'Security', count: 8 },
    { id: 'inspector', label: 'Inspector', count: 5 },
    { id: 'extras', label: 'Extras', count: 5 },
  ];

  const extractTextsFromPdfBytes = async (bytes: Uint8Array): Promise<string[]> => {
    const file = new File([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], 'compare.pdf', {
      type: 'application/pdf',
    });
    const { doc } = await openPdfFile(file);
    const out: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      const tc = await p.getTextContent();
      out.push(
        tc.items
          .map((it) => ('str' in it && typeof it.str === 'string' ? it.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
      );
    }
    return out;
  };

  const scanBlankPages = async () => {
    if (!requirePdf()) return;
    await runAsync(async () => {
      const bytes = pdfBytes!;
      const file = new File([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], 'scan.pdf', {
        type: 'application/pdf',
      });
      const { doc } = await openPdfFile(file);
      const blanks: number[] = [];
      const tmp = document.createElement('canvas');
      tmp.width = 160;
      tmp.height = 200;
      const ctx = tmp.getContext('2d');
      if (!ctx) return;
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const vp0 = page.getViewport({ scale: 1 });
        const sc = Math.min(tmp.width / vp0.width, tmp.height / vp0.height);
        const vp = page.getViewport({ scale: sc });
        tmp.width = Math.max(1, Math.floor(vp.width));
        tmp.height = Math.max(1, Math.floor(vp.height));
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, tmp.width, tmp.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas: tmp }).promise;
        const img = ctx.getImageData(0, 0, tmp.width, tmp.height);
        if (isCanvasPageBlank(img.data)) blanks.push(i - 1);
      }
      setBlankCandidates(blanks);
      onNotify(blanks.length ? `Found ${blanks.length} blank page candidate(s).` : 'No blank pages detected.');
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-2 sm:p-5"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="zink-pdf-suite-title"
    >
      <div className="w-full max-w-4xl max-h-[90dvh] rounded-2xl zk-card border zk-border shadow-2xl flex flex-col overflow-hidden">
        {/* Clean Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b zk-border zk-chrome shrink-0">
          <div>
            <h2 id="zink-pdf-suite-title" className="text-sm font-semibold">ZiinK PDF Suite</h2>
            <p className="text-[11px] zk-muted">
              37/40 local in browser · Zero uploads · 3 external-worker items flagged (AES-256, OCR, QR)
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close PDF Suite" title="Close (Esc)" className="p-1.5 rounded-lg zk-muted zk-hover">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Segmented Tabs */}
        <div
          role="tablist"
          aria-label="PDF Suite categories"
          className="flex items-center gap-1 px-4 py-2 border-b zk-border-soft zk-paper overflow-x-auto thin-scroll shrink-0"
          onKeyDown={(e) => {
            const idx = CATEGORIES.findIndex((c) => c.id === category);
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              setCategory(CATEGORIES[(idx + 1) % CATEGORIES.length].id);
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setCategory(CATEGORIES[(idx - 1 + CATEGORIES.length) % CATEGORIES.length].id);
            } else if (e.key === 'Home') {
              e.preventDefault();
              setCategory(CATEGORIES[0].id);
            } else if (e.key === 'End') {
              e.preventDefault();
              setCategory(CATEGORIES[CATEGORIES.length - 1].id);
            }
          }}
        >
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              tabIndex={category === cat.id ? 0 : -1}
              onClick={() => setCategory(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                category === cat.id ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'
              }`}
            >
              {cat.label} <span className="opacity-60 font-mono text-[10px] ml-0.5">{cat.count}</span>
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-4 text-xs">
          {/* 1. ORGANIZE (9) */}
          {category === 'organize' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Reverse Page Order</div>
                <p className="zk-muted">Flip all pages into reverse sequence in one click.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => requirePdf() && runAsync(async () => onApplyBytesToEditor(await reversePdfPages(pdfBytes!), 'Reversed PDF'))}
                  className="px-3 py-1.5 rounded-lg zk-accent-btn font-medium disabled:opacity-50"
                >
                  Reverse &amp; Apply
                </button>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">N-Up Layout (2 / 4 / 6 / 9 / 16)</div>
                <p className="zk-muted">Tile multiple pages onto each sheet safely (blank-page safe).</p>
                <div className="flex flex-wrap gap-1.5">
                  {([2, 4, 6, 9, 16] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        requirePdf() &&
                        runAsync(async () => {
                          const out = await buildNUpExtended(pdfBytes!, n);
                          downloadBytes(out, `${safeBase}_${n}up.pdf`, 'application/pdf');
                          onNotify(`Exported ${n}-Up PDF.`);
                        })
                      }
                      className="px-2.5 py-1 rounded-md border zk-border zk-card zk-hover font-medium"
                    >
                      {n}-Up
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Split by Page Count (ZIP)</div>
                <p className="zk-muted">Partition PDF into fixed-size chunks and download a ZIP archive.</p>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={chunkSize}
                    onChange={(e) => setChunkSize(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 px-2 py-1 rounded border zk-border zk-card"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      requirePdf() &&
                      runAsync(async () => {
                        const r = await splitPdfToZipByCount(pdfBytes!, chunkSize, safeBase);
                        downloadBytes(r.zipBytes, `${safeBase}_split_by_${chunkSize}.zip`, 'application/zip');
                        onNotify(`Exported ${r.fileCount} PDF chunks in ZIP.`);
                      })
                    }
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium"
                  >
                    <FolderArchive className="w-3.5 h-3.5" /> Split ZIP
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Split by Ranges (ZIP)</div>
                <p className="zk-muted">Custom ranges like 1-2, 3, 4-6 into separate PDFs.</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={rangeExpr}
                    onChange={(e) => setRangeExpr(e.target.value)}
                    placeholder="1-2, 3"
                    className="flex-1 px-2 py-1 rounded border zk-border zk-card font-mono"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      requirePdf() &&
                      runAsync(async () => {
                        const r = await splitPdfToZipByRanges(pdfBytes!, rangeExpr, safeBase);
                        downloadBytes(r.zipBytes, `${safeBase}_ranges.zip`, 'application/zip');
                        onNotify(`Exported ${r.fileCount} range PDFs in ZIP.`);
                      })
                    }
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium"
                  >
                    <Scissors className="w-3.5 h-3.5" /> Export ZIP
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Resize / Standardize Pages</div>
                <p className="zk-muted">Normalize mixed page sizes onto uniform paper dimensions.</p>
                <div className="flex items-center gap-2">
                  <select
                    value={resizePreset}
                    onChange={(e) => setResizePreset(e.target.value as typeof resizePreset)}
                    className="px-2 py-1 rounded border zk-border zk-card uppercase"
                  >
                    <option value="a4">A4</option>
                    <option value="letter">Letter</option>
                    <option value="legal">Legal</option>
                    <option value="a5">A5</option>
                    <option value="a3">A3</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      requirePdf() &&
                      runAsync(async () => {
                        const out = await resizeAllPdfPages(pdfBytes!, resizePreset);
                        onApplyBytesToEditor(out, `Resized (${resizePreset.toUpperCase()})`);
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium"
                  >
                    Normalize
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Booklet Imposition</div>
                <p className="zk-muted">Arrange spreads for fold-and-staple saddle-stitch printing.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    requirePdf() &&
                    runAsync(async () => {
                      const out = await buildBookletImpositionPdf(pdfBytes!);
                      downloadBytes(out, `${safeBase}_booklet.pdf`, 'application/pdf');
                      onNotify('Downloaded saddle-stitch booklet PDF.');
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium"
                >
                  Build Booklet PDF
                </button>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2 md:col-span-2">
                <div className="font-semibold">Page Organizer · Merge · Extract Images</div>
                <p className="zk-muted">Use the left thumbnail rail for drag/reorder/rotate/insert, or open the Merge/Mix &amp; Page Tools drawer.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { onClose(); onOpenLegacyDrawer('pages'); }} className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium">
                    Open Merge &amp; Split Drawer
                  </button>
                  <button type="button" onClick={() => { onClose(); onOpenLegacyDrawer('convert'); }} className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium">
                    Extract Page Images
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 2. EDIT (5) */}
          {category === 'edit' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { title: 'Edit PDF Content', desc: 'Click any PDF text line to edit inline directly on the page.', action: () => { onClose(); onJumpToEditTool('edit_text'); }, cta: 'Start Inline Edit' },
                { title: 'Add Text & Notes', desc: 'Place transparent direct text boxes anywhere without dialogs.', action: () => { onClose(); onJumpToEditTool('text'); }, cta: 'Open Text Tool' },
                { title: 'Sign Visually', desc: 'Draw, type, or upload/capture your signature.', action: () => { onClose(); onJumpToEditTool('signature'); }, cta: 'Open Signature' },
                { title: 'Stamps, Watermarks & Crop', desc: 'Rotate stamps, headers, footers, page numbers, and trim margins.', action: () => { onClose(); onOpenLegacyDrawer('pages'); }, cta: 'Open Margin / Crop' },
                { title: 'Image / Logo Watermark', desc: 'Stamp a PNG or JPEG logo across every page at custom opacity.', action: () => wmImageRef.current?.click(), cta: 'Upload Logo Image' },
              ].map((item) => (
                <div key={item.title} className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                  <div className="font-semibold">{item.title}</div>
                  <p className="zk-muted">{item.desc}</p>
                  <button type="button" onClick={item.action} className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium">
                    {item.cta}
                  </button>
                </div>
              ))}
              <input
                ref={wmImageRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f || !requirePdf()) return;
                  runAsync(async () => {
                    const imgBytes = new Uint8Array(await f.arrayBuffer());
                    const out = await stampImageWatermarkOnPdf(pdfBytes!, imgBytes, f.type || 'image/png', 0.28, 0);
                    onApplyBytesToEditor(out, 'Stamped image watermark');
                  });
                }}
              />
              <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-1 sm:col-span-2">
                <div className="font-semibold text-amber-800 dark:text-amber-200">Note on QR Watermarks</div>
                <p className="zk-muted">
                  Scannable QR matrix generation needs a dedicated QR encoder package not installed here. Use Image Watermark above for a real QR PNG exported from any generator, or use Text Watermark in the editor toolbar.
                </p>
              </div>
            </div>
          )}

          {/* 3. CONVERT (8) */}
          {category === 'convert' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                  <div className="font-semibold flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> Word (.docx) → PDF</div>
                  <p className="zk-muted">Extract text locally with mammoth and paginate cleanly into a PDF.</p>
                  <input
                    ref={docxImportRef}
                    type="file"
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      runAsync(async () => {
                        const bytes = new Uint8Array(await f.arrayBuffer());
                        const out = await extractDocxToPdfBytes(bytes, f.name.replace(/\.docx$/i, ''));
                        onApplyBytesToEditor(out, `Imported ${f.name}`);
                        onClose();
                      });
                    }}
                  />
                  <button type="button" disabled={busy} onClick={() => docxImportRef.current?.click()} className="flex items-center gap-1 px-3 py-1.5 rounded-lg zk-accent-btn font-medium">
                    <Upload className="w-3.5 h-3.5" /> Import .docx
                  </button>
                </div>

                <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                  <div className="font-semibold flex items-center gap-1.5"><FileDown className="w-3.5 h-3.5" /> PDF → Editable Word (.docx)</div>
                  <p className="zk-muted">Generate a real structured .docx file with page breaks from PDF text.</p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      requirePdf() &&
                      runAsync(async () => {
                        const texts = allPageTexts.length ? allPageTexts : await extractTextsFromPdfBytes(pdfBytes!);
                        const out = await buildDocxFromPdfTexts(texts, docTitle);
                        downloadBytes(
                          out,
                          `${safeBase}.docx`,
                          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                        );
                        onNotify('Downloaded editable .docx file.');
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium"
                  >
                    Download .docx
                  </button>
                </div>

                <div className="p-4 rounded-xl border zk-border zk-paper space-y-2 sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold flex items-center gap-1.5"><FileCode2 className="w-3.5 h-3.5" /> Text / Markdown / HTML → PDF</span>
                    <div className="flex items-center gap-1">
                      {(['txt', 'md', 'html'] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setTextKind(k)}
                          className={`px-2 py-0.5 rounded uppercase text-[10px] font-semibold ${textKind === k ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'}`}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder={textKind === 'md' ? '# Heading\nWrite notes to turn into a clean PDF...' : textKind === 'html' ? '<h1>Title</h1><p>Paragraph text</p>' : 'Paste plain text...'}
                    className="w-full p-2 rounded-lg border zk-border zk-card font-mono text-[11px] outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || !textInput.trim()}
                    onClick={() =>
                      runAsync(async () => {
                        const out = await buildPdfFromTextOrMarkdown(textInput, docTitle || 'Notes', textKind);
                        downloadBytes(out, `${safeBase}_${textKind}.pdf`, 'application/pdf');
                        onNotify(`Converted ${textKind.toUpperCase()} to PDF.`);
                      })
                    }
                    className="px-3 py-1.5 rounded-lg zk-accent-btn font-medium disabled:opacity-50"
                  >
                    Convert to PDF
                  </button>
                </div>

                <div className="p-4 rounded-xl border zk-border zk-paper space-y-2 sm:col-span-2">
                  <div className="font-semibold flex items-center gap-1.5"><FileSpreadsheet className="w-3.5 h-3.5" /> Images ↔ PDF · TXT · CSV · Compress</div>
                  <p className="zk-muted">Export PNG/JPG, plain .txt, clustered .csv tables, bundle images to PDF, or optimize streams.</p>
                  <button type="button" onClick={() => { onClose(); onOpenLegacyDrawer('convert'); }} className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium">
                    Open Export &amp; Conversion Controls
                  </button>
                </div>
              </div>
              <ComingSoonAddonRow
                featureId="pdf_standalone_ocr"
                title="Standalone Multi-Language OCR"
                description="Full-document searchable-text PDF rebuilds are not bundled locally. Use the AI Reader panel for single-page Vision OCR while all 37 local PDF tools remain unlocked."
                tooltip={`External OCR worker required — not live yet (${PRO_LOCK_CODE}).`}
                showDisabledAction
                disabledActionLabel="Worker Unavailable"
                onNotify={onNotify}
              />
            </div>
          )}

          {/* 4. SECURITY (8) */}
          {category === 'security' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Sanitize PDF</div>
                <p className="zk-muted">Strip metadata, /JS, /JavaScript, /OpenAction, /AA triggers, and embedded files.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    requirePdf() &&
                    runAsync(async () => {
                      const r = await sanitizePdfBytes(pdfBytes!);
                      onApplyBytesToEditor(r.bytes, `Sanitized (${r.removedItems.length} cleared)`);
                    })
                  }
                  className="px-3 py-1.5 rounded-lg zk-accent-btn font-medium"
                >
                  Sanitize Now
                </button>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Flatten AcroForm Fields</div>
                <p className="zk-muted">Bake interactive form fields into fixed static page content.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    requirePdf() &&
                    runAsync(async () => {
                      const r = await flattenAcroFormsBytes(pdfBytes!);
                      onApplyBytesToEditor(r.bytes, `Flattened ${r.fieldCount} form field(s)`);
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium"
                >
                  Flatten Forms
                </button>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Unlock Read-Only Forms</div>
                <p className="zk-muted">Clear ReadOnly flags on locked AcroForm fields so they can be edited again.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    requirePdf() &&
                    runAsync(async () => {
                      const r = await unlockReadOnlyAcroForms(pdfBytes!);
                      onApplyBytesToEditor(r.bytes, `Unlocked ${r.unlockedCount} field(s)`);
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium"
                >
                  Unlock Fields
                </button>
              </div>

              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Redact · Fill Forms · Metadata</div>
                <p className="zk-muted">Permanent 2× raster-burn redaction, AcroForm filling, and metadata editing.</p>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => { onClose(); onJumpToEditTool('redact'); }} className="px-2.5 py-1 rounded-md border zk-border zk-card zk-hover font-medium">Redact Tool</button>
                  <button type="button" onClick={() => { onClose(); onOpenLegacyDrawer('forms'); }} className="px-2.5 py-1 rounded-md border zk-border zk-card zk-hover font-medium">Fill Forms</button>
                  <button type="button" onClick={() => { onClose(); onOpenLegacyDrawer('edit'); }} className="px-2.5 py-1 rounded-md border zk-border zk-card zk-hover font-medium">Metadata</button>
                </div>
              </div>

              <div className="sm:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3">
                <ComingSoonAddonRow
                  featureId="pdf_aes_crypto"
                  title="AES-256 Encrypt & Password Unlock"
                  description="True PDF AES-256/RC4 encryption and password decryption require a WASM crypto worker (e.g. qpdf-wasm). ZiinK never fakes weak protection."
                  tooltip={`External PDF crypto worker required — not live yet (${PRO_LOCK_CODE}).`}
                  showDisabledAction
                  disabledActionLabel="Worker Unavailable"
                  onNotify={onNotify}
                />
                <ComingSoonAddonRow
                  featureId="pdf_pki_compliance"
                  title="PKI Signing, Deep Repair & PDF/A"
                  description="HSM/CA digital signatures, Ghostscript binary repair/unflatten, and formal PDF/A, X, UA validation require an external worker service."
                  tooltip={`External HSM/veraPDF/Ghostscript worker required — not live yet (${PRO_LOCK_CODE}).`}
                  showDisabledAction
                  disabledActionLabel="Worker Unavailable"
                  onNotify={onNotify}
                />
              </div>
            </div>
          )}

          {/* 5. INSPECTOR (5) — Diagnostics, Bookmarks, Pipeline, Compare, Batch ZIP */}
          {category === 'inspector' && (
            <div className="space-y-4">
              {/* Visual Multi-Step Pipeline */}
              <div className="p-4 rounded-xl border zk-border zk-paper space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="font-semibold flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5 zk-accent-text" /> Multi-Tool Pipeline &amp; Reusable Presets</div>
                    <p className="zk-muted text-[11px]">Chain steps locally in order and save reusable presets in your browser.</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || pipelineSteps.length === 0}
                    onClick={() =>
                      requirePdf() &&
                      runAsync(async () => {
                        const r = await runPdfPipeline(pdfBytes!, pipelineSteps, { batesPrefix, batesStart });
                        setPipelineLog(r.log);
                        onApplyBytesToEditor(r.bytes, `Pipeline (${pipelineSteps.length} steps)`);
                      })
                    }
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg zk-accent-btn font-semibold disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" /> Run Pipeline
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(['reverse', 'bates', 'sanitize', 'flatten', 'compress'] as PipelineStepId[]).map((st) => {
                    const active = pipelineSteps.includes(st);
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => togglePipelineStep(st)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize border transition-colors ${
                          active ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]/40' : 'zk-border zk-card zk-muted zk-hover'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}{st}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11px] zk-muted">Presets:</span>
                  {presets.map((p) => (
                    <span key={p.id} className="inline-flex items-center gap-1 border zk-border-soft rounded-md px-2 py-0.5 zk-card">
                      <button type="button" onClick={() => { setPipelineSteps(p.steps); if (p.batesPrefix) setBatesPrefix(p.batesPrefix); }} className="hover:underline font-medium">
                        {p.name}
                      </button>
                      {!DEFAULT_PRESETS.some((d) => d.id === p.id) && (
                        <button type="button" onClick={() => savePresets(presets.filter((x) => x.id !== p.id))} className="zk-muted hover:text-red-500">
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Save preset name"
                    className="px-2 py-0.5 rounded border zk-border zk-card w-32 text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!presetName.trim() || !pipelineSteps.length) return;
                      savePresets([...presets, { id: `preset_${Date.now()}`, name: presetName.trim(), steps: pipelineSteps, batesPrefix }]);
                      setPresetName('');
                      onNotify('Saved pipeline preset locally.');
                    }}
                    className="p-1 rounded border zk-border zk-card zk-hover"
                    title="Save current pipeline preset"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {pipelineLog.length > 0 && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" /> {pipelineLog.join(' → ')}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Diagnostics JSON */}
                <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                  <div className="font-semibold">PDF Info &amp; Diagnostics</div>
                  <p className="zk-muted">Inspect pages, dimensions, rotation, forms, metadata &amp; export JSON.</p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => requirePdf() && runAsync(async () => setDiag(await inspectPdfDiagnostics(pdfBytes!, docTitle, detectedFonts)))}
                      className="px-2.5 py-1 rounded border zk-border zk-card zk-hover font-medium"
                    >
                      Inspect
                    </button>
                    {diag && (
                      <button
                        type="button"
                        onClick={() => {
                          const bytes = new TextEncoder().encode(JSON.stringify(diag, null, 2));
                          downloadBytes(bytes, `${safeBase}_diagnostics.json`, 'application/json');
                        }}
                        className="px-2.5 py-1 rounded zk-accent-btn font-medium"
                      >
                        Export JSON
                      </button>
                    )}
                  </div>
                </div>

                {/* Compare PDFs */}
                <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                  <div className="font-semibold flex items-center gap-1.5"><GitCompare className="w-3.5 h-3.5" /> Compare Two PDFs</div>
                  <p className="zk-muted">Pick a second PDF to diff extracted text line by line.</p>
                  <input
                    ref={comparePdfRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f || !requirePdf()) return;
                      runAsync(async () => {
                        const bBytes = new Uint8Array(await f.arrayBuffer());
                        const textsA = allPageTexts.length ? allPageTexts : await extractTextsFromPdfBytes(pdfBytes!);
                        const textsB = await extractTextsFromPdfBytes(bBytes);
                        setCompareOut(comparePdfTexts(textsA, textsB, docTitle, f.name));
                      });
                    }}
                  />
                  <button type="button" disabled={busy} onClick={() => comparePdfRef.current?.click()} className="px-2.5 py-1 rounded border zk-border zk-card zk-hover font-medium">
                    Choose 2nd PDF
                  </button>
                </div>

                {/* Batch Process ZIP */}
                <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                  <div className="font-semibold flex items-center gap-1.5"><FolderArchive className="w-3.5 h-3.5" /> Batch Process → ZIP</div>
                  <p className="zk-muted">Run the active pipeline steps above across multiple PDFs at once.</p>
                  <input
                    ref={batchZipRef}
                    type="file"
                    multiple
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const list = e.target.files;
                      if (!list?.length) return;
                      const filesCopy = Array.from(list);
                      e.target.value = '';
                      runAsync(async () => {
                        const loaded = await Promise.all(
                          filesCopy.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))
                        );
                        const out = await runBatchPdfToZip(loaded, pipelineSteps, batesPrefix);
                        downloadBytes(out.zipBytes, `zink_batch_${out.processed}_pdfs.zip`, 'application/zip');
                        onNotify(`Batch-processed ${out.processed} PDFs into ZIP.`);
                      });
                    }}
                  />
                  <button type="button" disabled={busy || !pipelineSteps.length} onClick={() => batchZipRef.current?.click()} className="px-2.5 py-1 rounded border zk-border zk-card zk-hover font-medium">
                    Select PDFs &amp; Run
                  </button>
                </div>
              </div>

              {diag && (
                <div className="p-3 rounded-lg border zk-border-soft zk-card font-mono text-[11px] space-y-1">
                  <div>{diag.fileName} · {(diag.byteSize / 1024).toFixed(1)} KB · {diag.pageCount} pages · {diag.formFieldCount} form field(s)</div>
                  <div className="zk-muted">Fonts: {diag.detectedFonts.join(', ') || 'None detected'}</div>
                </div>
              )}

              {compareOut && (
                <div className="p-3 rounded-lg border zk-border-soft zk-card space-y-2 text-[11px]">
                  <div className="font-semibold">
                    Diff: {compareOut.nameA} ({compareOut.pagesA}p) vs {compareOut.nameB} ({compareOut.pagesB}p) · {compareOut.identicalCount} identical, {compareOut.changedPages.length} changed
                  </div>
                  {compareOut.changedPages.slice(0, 6).map((cp) => (
                    <div key={cp.page} className="border-t zk-border-soft pt-1.5 space-y-0.5">
                      <div className="font-medium">Page {cp.page}</div>
                      {cp.removedLines.slice(0, 2).map((l, idx) => <div key={`r-${idx}`} className="text-red-600 dark:text-red-400">− {l}</div>)}
                      {cp.addedLines.slice(0, 2).map((l, idx) => <div key={`a-${idx}`} className="text-emerald-700 dark:text-emerald-400">+ {l}</div>)}
                    </div>
                  ))}
                </div>
              )}

              <button type="button" onClick={() => { onClose(); onOpenLegacyDrawer('edit'); }} className="text-[11px] font-medium underline zk-accent-text">
                Manage Bookmarks &amp; Outline →
              </button>
            </div>
          )}

          {/* 6. EXTRAS (5) */}
          {category === 'extras' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Bates Numbering */}
              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Bates Numbering</div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input type="text" value={batesPrefix} onChange={(e) => setBatesPrefix(e.target.value)} placeholder="Prefix" className="px-2 py-1 rounded border zk-border zk-card font-mono" />
                  <input type="number" min={0} value={batesStart} onChange={(e) => setBatesStart(Number(e.target.value) || 0)} className="px-2 py-1 rounded border zk-border zk-card font-mono" />
                  <input type="text" value={batesSuffix} onChange={(e) => setBatesSuffix(e.target.value)} placeholder="Suffix" className="px-2 py-1 rounded border zk-border zk-card font-mono" />
                </div>
                <div className="flex items-center gap-2">
                  <select value={batesPos} onChange={(e) => setBatesPos(e.target.value as typeof batesPos)} className="px-2 py-1 rounded border zk-border zk-card">
                    <option value="bottom_right">Bottom Right</option>
                    <option value="bottom_left">Bottom Left</option>
                    <option value="top_right">Top Right</option>
                    <option value="top_left">Top Left</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      requirePdf() &&
                      runAsync(async () => {
                        const out = await stampBatesNumbersOnPdf(pdfBytes!, {
                          prefix: batesPrefix,
                          suffix: batesSuffix,
                          startNumber: batesStart,
                          padding: 4,
                          position: batesPos,
                        });
                        onApplyBytesToEditor(out, 'Applied Bates numbering');
                      })
                    }
                    className="px-3 py-1.5 rounded-lg zk-accent-btn font-medium"
                  >
                    Stamp Bates
                  </button>
                </div>
              </div>

              {/* Overlay / Underlay */}
              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold flex items-center gap-1.5"><Layers className="w-3.5 h-3.5" /> Overlay / Underlay PDF</div>
                <p className="zk-muted">Layer a letterhead or background PDF above or beneath each page.</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" onClick={() => setOverlayMode(overlayMode === 'overlay' ? 'underlay' : 'overlay')} className="flex items-center gap-1 px-2 py-1 rounded border zk-border zk-card uppercase text-[10px] font-semibold">
                    <ArrowLeftRight className="w-3 h-3" /> {overlayMode}
                  </button>
                  <input type="range" min={0.15} max={1} step={0.05} value={overlayOpacity} onChange={(e) => setOverlayOpacity(Number(e.target.value))} className="w-20" />
                  <span className="font-mono text-[10px] zk-muted">{Math.round(overlayOpacity * 100)}%</span>
                </div>
                <input
                  ref={overlayPdfRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f || !requirePdf()) return;
                    runAsync(async () => {
                      const layerBytes = new Uint8Array(await f.arrayBuffer());
                      const out = await overlayOrUnderlayPdf(pdfBytes!, layerBytes, overlayMode, overlayOpacity);
                      onApplyBytesToEditor(out, `Applied ${overlayMode} (${f.name})`);
                    });
                  }}
                />
                <button type="button" disabled={busy} onClick={() => overlayPdfRef.current?.click()} className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium">
                  Choose Layer PDF
                </button>
              </div>

              {/* Remove Blank Pages */}
              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Remove Blank Pages</div>
                <p className="zk-muted">Scan rendered pages for mostly white / empty sheets before removing.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy} onClick={scanBlankPages} className="flex items-center gap-1 px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium">
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Scan Blank Pages
                  </button>
                  {blankCandidates && blankCandidates.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onRemovePageIndices(blankCandidates);
                        setBlankCandidates([]);
                        onNotify(`Removed ${blankCandidates.length} blank page(s).`);
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 text-white font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove ({blankCandidates.map((i) => i + 1).join(', ')})
                    </button>
                  )}
                </div>
                {blankCandidates && blankCandidates.length === 0 && (
                  <p className="text-emerald-700 dark:text-emerald-400 text-[11px]">No blank pages found.</p>
                )}
              </div>

              {/* Grayscale & Deskew */}
              <div className="p-4 rounded-xl border zk-border zk-paper space-y-2">
                <div className="font-semibold">Grayscale &amp; Scan Deskew</div>
                <p className="zk-muted">Export monochrome pages or straighten tilted scans in the Page Controls drawer.</p>
                <button type="button" onClick={() => { onClose(); onOpenLegacyDrawer('pages'); }} className="px-3 py-1.5 rounded-lg border zk-border zk-card zk-hover font-medium">
                  Open Grayscale &amp; Deskew
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

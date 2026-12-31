import React, { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FileText,
  FlipHorizontal,
  FlipVertical,
  FormInput,
  Image as ImageIcon,
  Layers,
  Merge,
  Paperclip,
  RefreshCw,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import {
  buildDeveloperHtmlToPdfSpec,
  findTextMatchesAcrossPages,
  type PdfFormFieldKind,
  type PdfTabOrderMode,
} from '../services/pdfOperations';

export type ToolsDrawerTab = 'edit' | 'forms' | 'pages' | 'convert' | 'dev';

export interface PdfBookmarkDraft {
  id: string;
  title: string;
  pageIndex: number; // 0-based
}

export interface PdfAttachmentDraft {
  id: string;
  name: string;
  bytes: Uint8Array;
  mime: string;
}

export interface PdfFormFieldDraft {
  id: string;
  name: string;
  fieldType: PdfFormFieldKind;
  defaultValue: string;
  options: string[];
  pageIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfToolsDrawerProps {
  open: boolean;
  tab: ToolsDrawerTab;
  onTabChange: (tab: ToolsDrawerTab) => void;
  onClose: () => void;
  busy: boolean;
  pageCount: number;
  activePageIndex: number;
  allPageTexts: string[];
  // Metadata & rename
  docTitle: string;
  onDocTitleChange: (v: string) => void;
  metaAuthor: string;
  onMetaAuthorChange: (v: string) => void;
  metaSubject: string;
  onMetaSubjectChange: (v: string) => void;
  metaKeywords: string;
  onMetaKeywordsChange: (v: string) => void;
  onAutoRename: () => void;
  // Find & Replace + batch remove
  onJumpToPage: (idx: number) => void;
  onReplaceTextAcrossPdf: (find: string, replaceWith: string, caseSensitive: boolean) => void;
  onBatchRemoveAnnotations: (scope: 'highlights' | 'strikes' | 'markups' | 'all') => void;
  // Bookmarks & attachments
  bookmarks: PdfBookmarkDraft[];
  onAddBookmark: (title: string, pageIndex: number) => void;
  onDeleteBookmark: (id: string) => void;
  attachments: PdfAttachmentDraft[];
  onAddAttachmentFile: (file: File) => void;
  onDeleteAttachment: (id: string) => void;
  // Forms
  formFields: PdfFormFieldDraft[];
  tabOrderMode: PdfTabOrderMode;
  onTabOrderModeChange: (m: PdfTabOrderMode) => void;
  onAddFormFieldPreset: (kind: PdfFormFieldKind, name: string, defaultValue: string, optionsCsv: string) => void;
  onUpdateFormFieldValue: (id: string, value: string) => void;
  onDeleteFormField: (id: string) => void;
  onReorderFormField: (id: string, dir: 'up' | 'down') => void;
  onAutoDetectForms: () => void;
  flattenOnSave: boolean;
  onFlattenOnSaveChange: (v: boolean) => void;
  // Existing PDF AcroForm fields
  existingAcroFields: Array<{ name: string; type: string; value: string }>;
  onExistingAcroChange: (name: string, value: string) => void;
  // Page ops & export settings
  cropMarginPt: number;
  onCropMarginPtChange: (v: number) => void;
  resizePreset: 'keep' | 'letter' | 'a4' | 'legal' | 'a3';
  onResizePresetChange: (v: 'keep' | 'letter' | 'a4' | 'legal' | 'a3') => void;
  grayscaleExport: boolean;
  onGrayscaleExportChange: (v: boolean) => void;
  compressExport: boolean;
  onCompressExportChange: (v: boolean) => void;
  deskewDeg: number;
  onDeskewDegChange: (v: number) => void;
  onFlipActivePage: (axis: 'h' | 'v') => void;
  onMergeFiles: (files: FileList) => void;
  onAlternateMixFile: (file: File, reverseB: boolean) => void;
  onSplitByRanges: (expr: string) => void;
  onSplitInHalf: () => void;
  onBuildNUp: (perSheet: 2 | 4) => void;
  onRepairPdf: () => void;
  // Connected tasks
  lastExportedName: string | null;
  onReopenLastExport: () => void;
  // Conversions
  onExportText: () => void;
  onExportCsv: () => void;
  onExportImages: (format: 'png' | 'jpeg') => void;
  onImagesToPdf: (files: FileList) => void;
  onExtractPageAsImage: () => void;
}

export const PdfToolsDrawer: React.FC<PdfToolsDrawerProps> = (props) => {
  const { open, tab, onTabChange, onClose, busy, pageCount, activePageIndex, allPageTexts } = props;

  // Local transient form inputs
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [caseSens, setCaseSens] = useState(false);
  const [bmTitle, setBmTitle] = useState('');
  const [splitExpr, setSplitExpr] = useState('1-1');
  const [reverseMix, setReverseMix] = useState(false);
  const [newFieldKind, setNewFieldKind] = useState<PdfFormFieldKind>('text');
  const [newFieldName, setNewFieldName] = useState('full_name');
  const [newFieldDefault, setNewFieldDefault] = useState('');
  const [newFieldOptions, setNewFieldOptions] = useState('Option A, Option B, Option C');

  // Dev HTML-to-PDF spec builder state
  const [devUrl, setDevUrl] = useState('https://example.com');
  const [devHtml, setDevHtml] = useState('');
  const [devPageSize, setDevPageSize] = useState('letter');
  const [devOrientation, setDevOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [devViewportW, setDevViewportW] = useState(1440);
  const [devMargin, setDevMargin] = useState(12);
  const [devMarginUnits, setDevMarginUnits] = useState<'px' | 'cm' | 'mm' | 'in'>('mm');
  const [devDelay, setDevDelay] = useState(0);
  const [devScroll, setDevScroll] = useState(false);
  const [devHideNotices, setDevHideNotices] = useState(true);
  const [devPrintMedia, setDevPrintMedia] = useState(true);
  const [devWaitSelector, setDevWaitSelector] = useState('');
  const [devTimezone, setDevTimezone] = useState('UTC');
  const [devLang, setDevLang] = useState('en_US');
  const [devBasicAuthFlag, setDevBasicAuthFlag] = useState(false);
  const [copiedSpec, setCopiedSpec] = useState(false);

  const mergeInputRef = useRef<HTMLInputElement | null>(null);
  const mixInputRef = useRef<HTMLInputElement | null>(null);
  const imgToPdfRef = useRef<HTMLInputElement | null>(null);
  const attachRef = useRef<HTMLInputElement | null>(null);

  const matchSummary = useMemo(
    () => findTextMatchesAcrossPages(allPageTexts, findQuery, caseSens),
    [allPageTexts, findQuery, caseSens]
  );

  const devSpecOut = useMemo(
    () =>
      buildDeveloperHtmlToPdfSpec({
        url: devHtml.trim() ? undefined : devUrl,
        htmlCode: devHtml.trim() ? devHtml : undefined,
        pageSize: devPageSize,
        pageOrientation: devOrientation,
        viewportWidth: devViewportW,
        pageMargin: devMargin,
        pageMarginUnits: devMarginUnits,
        delay: devDelay,
        scrollPage: devScroll,
        hideNotices: devHideNotices,
        usePrintMedia: devPrintMedia,
        waitForSelector: devWaitSelector,
        timezone: devTimezone,
        lang: devLang,
        hasBasicAuth: devBasicAuthFlag,
      }),
    [devUrl, devHtml, devPageSize, devOrientation, devViewportW, devMargin, devMarginUnits, devDelay, devScroll, devHideNotices, devPrintMedia, devWaitSelector, devTimezone, devLang, devBasicAuthFlag]
  );

  if (!open) return null;

  const tabs: Array<{ id: ToolsDrawerTab; label: string; icon: React.ReactNode }> = [
    { id: 'edit', label: 'Edit', icon: <Search className="w-3.5 h-3.5" /> },
    { id: 'forms', label: 'Forms', icon: <FormInput className="w-3.5 h-3.5" /> },
    { id: 'pages', label: 'Pages', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'convert', label: 'Convert', icon: <FileDown className="w-3.5 h-3.5" /> },
    { id: 'dev', label: 'Dev API', icon: <FileCode2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <aside className="absolute inset-y-0 left-0 z-30 w-[min(320px,92vw)] shadow-2xl sm:static sm:w-[340px] sm:shadow-none shrink-0 border-r zk-border zk-card flex flex-col overflow-hidden text-xs">
      <div className="flex items-center justify-between px-3 py-2 border-b zk-border zk-chrome">
        <div className="flex items-center gap-1.5 font-semibold">
          <Wrench className="w-3.5 h-3.5 zk-accent-text" />
          <span>ZiinK PDF Toolbox</span>
        </div>
        <button type="button" onClick={onClose} className="p-1 rounded zk-muted zk-hover" title="Close Toolbox">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-0.5 p-1.5 border-b zk-border-soft zk-paper overflow-x-auto thin-scroll">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTabChange(t.id)}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
              tab === t.id ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Hidden file pickers */}
      <input
        ref={mergeInputRef}
        type="file"
        accept="application/pdf,.pdf,image/png,image/jpeg"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) props.onMergeFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={mixInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) props.onAlternateMixFile(f, reverseMix);
          e.target.value = '';
        }}
      />
      <input
        ref={imgToPdfRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) props.onImagesToPdf(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={attachRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) props.onAddAttachmentFile(f);
          e.target.value = '';
        }}
      />

      <div className="flex-1 overflow-y-auto thin-scroll p-3 space-y-4">
        {/* Connected Task Banner */}
        {props.lastExportedName && (
          <div className="p-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">Connected Task Ready</div>
              <div className="text-[10px] zk-muted truncate">{props.lastExportedName}</div>
            </div>
            <button
              type="button"
              onClick={props.onReopenLastExport}
              className="px-2 py-1 rounded text-[10.5px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
            >
              Chain Next
            </button>
          </div>
        )}

        {/* ── EDIT TAB ── */}
        {tab === 'edit' && (
          <>
            <section className="space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5" /> Find &amp; Replace Across PDF
              </div>
              <input
                type="text"
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="Find word or phrase..."
                className="w-full px-2 py-1.5 rounded-md border zk-border zk-paper outline-none"
              />
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                placeholder="Replace with..."
                className="w-full px-2 py-1.5 rounded-md border zk-border zk-paper outline-none"
              />
              <div className="flex items-center justify-between text-[11px]">
                <label className="flex items-center gap-1 cursor-pointer zk-muted">
                  <input type="checkbox" checked={caseSens} onChange={(e) => setCaseSens(e.target.checked)} />
                  Match case
                </label>
                <span className="zk-muted">{matchSummary.total} match{matchSummary.total === 1 ? '' : 'es'}</span>
              </div>
              <button
                type="button"
                disabled={!findQuery.trim() || busy}
                onClick={() => props.onReplaceTextAcrossPdf(findQuery, replaceQuery, caseSens)}
                className="w-full py-1.5 rounded-md font-semibold zk-accent-btn disabled:opacity-45"
              >
                Replace in Text Overlays &amp; Mark Source Spans
              </button>
              {matchSummary.matches.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto thin-scroll">
                  {matchSummary.matches.map((m) => (
                    <button
                      key={m.pageIndex}
                      type="button"
                      onClick={() => props.onJumpToPage(m.pageIndex)}
                      className="w-full text-left p-1.5 rounded border zk-border-soft zk-hover text-[10.5px]"
                    >
                      <span className="font-semibold">p.{m.pageIndex + 1}</span> ({m.count}): <span className="zk-muted">{m.snippet}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-1.5 pt-3 border-t zk-border-soft">
              <div className="font-semibold flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5" /> Batch-Remove Annotations
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" onClick={() => props.onBatchRemoveAnnotations('highlights')} className="py-1.5 px-2 rounded border zk-border zk-hover text-[11px]">Clear Highlights</button>
                <button type="button" onClick={() => props.onBatchRemoveAnnotations('strikes')} className="py-1.5 px-2 rounded border zk-border zk-hover text-[11px]">Clear Strikethroughs</button>
                <button type="button" onClick={() => props.onBatchRemoveAnnotations('markups')} className="py-1.5 px-2 rounded border zk-border zk-hover text-[11px]">Clear Ink &amp; Shapes</button>
                <button type="button" onClick={() => props.onBatchRemoveAnnotations('all')} className="py-1.5 px-2 rounded border border-red-500/30 text-red-600 dark:text-red-400 zk-hover text-[11px]">Wipe All Pages</button>
              </div>
            </section>

            <section className="space-y-2 pt-3 border-t zk-border-soft">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Metadata &amp; Auto-Rename</span>
                <button
                  type="button"
                  onClick={props.onAutoRename}
                  className="text-[10.5px] font-medium zk-accent-text hover:underline"
                >
                  Auto-rename from p.1
                </button>
              </div>
              <input value={props.docTitle} onChange={(e) => props.onDocTitleChange(e.target.value)} placeholder="Title" className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none" />
              <input value={props.metaAuthor} onChange={(e) => props.onMetaAuthorChange(e.target.value)} placeholder="Author" className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none" />
              <input value={props.metaSubject} onChange={(e) => props.onMetaSubjectChange(e.target.value)} placeholder="Subject" className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none" />
              <input value={props.metaKeywords} onChange={(e) => props.onMetaKeywordsChange(e.target.value)} placeholder="Keywords (comma separated)" className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none" />
            </section>

            <section className="space-y-2 pt-3 border-t zk-border-soft">
              <div className="font-semibold flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5" /> Outline Bookmarks ({props.bookmarks.length})
              </div>
              <div className="flex gap-1">
                <input
                  value={bmTitle}
                  onChange={(e) => setBmTitle(e.target.value)}
                  placeholder={`Bookmark for p.${activePageIndex + 1}`}
                  className="flex-1 min-w-0 px-2 py-1 rounded border zk-border zk-paper outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const label = bmTitle.trim() || `Page ${activePageIndex + 1}`;
                    props.onAddBookmark(label, activePageIndex);
                    setBmTitle('');
                  }}
                  className="px-2.5 py-1 rounded font-semibold zk-accent-btn"
                >
                  Add
                </button>
              </div>
              {props.bookmarks.map((bm) => (
                <div key={bm.id} className="flex items-center justify-between gap-2 px-2 py-1 rounded border zk-border-soft text-[11px]">
                  <button type="button" onClick={() => props.onJumpToPage(bm.pageIndex)} className="truncate text-left hover:underline">
                    {bm.title} <span className="zk-muted">p.{bm.pageIndex + 1}</span>
                  </button>
                  <button type="button" onClick={() => props.onDeleteBookmark(bm.id)} className="zk-muted hover:text-red-500">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </section>

            <section className="space-y-2 pt-3 border-t zk-border-soft">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5"><Paperclip className="w-3.5 h-3.5" /> Attachments ({props.attachments.length})</span>
                <button type="button" onClick={() => attachRef.current?.click()} className="text-[10.5px] font-medium zk-accent-text hover:underline">+ Attach file</button>
              </div>
              {props.attachments.map((att) => (
                <div key={att.id} className="flex items-center justify-between gap-2 px-2 py-1 rounded border zk-border-soft text-[10.5px]">
                  <span className="truncate">{att.name} ({Math.max(1, Math.round(att.bytes.byteLength / 1024))} KB)</span>
                  <button type="button" onClick={() => props.onDeleteAttachment(att.id)} className="zk-muted hover:text-red-500"><X className="w-3 h-3" /></button>
                </div>
              ))}
            </section>
          </>
        )}

        {/* ── FORMS TAB ── */}
        {tab === 'forms' && (
          <>
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Create AcroForm Field</span>
                <button
                  type="button"
                  onClick={props.onAutoDetectForms}
                  className="inline-flex items-center gap-1 text-[10.5px] font-medium zk-accent-text hover:underline"
                >
                  <Wand2 className="w-3 h-3" /> Auto-detect
                </button>
              </div>
              <select
                value={newFieldKind}
                onChange={(e) => setNewFieldKind(e.target.value as PdfFormFieldKind)}
                className="w-full px-2 py-1.5 rounded border zk-border zk-paper outline-none"
              >
                <option value="text">Single-line Text Field</option>
                <option value="multiline">Multiline Text Box</option>
                <option value="dropdown">Dropdown Choice List</option>
                <option value="checkbox">Checkbox</option>
                <option value="radio">Radio Group</option>
                <option value="signature">Signature Box</option>
              </select>
              <input value={newFieldName} onChange={(e) => setNewFieldName(e.target.value)} placeholder="Field name (e.g. email)" className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none font-mono text-[11px]" />
              <input value={newFieldDefault} onChange={(e) => setNewFieldDefault(e.target.value)} placeholder="Default value (optional)" className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none" />
              {(newFieldKind === 'dropdown' || newFieldKind === 'radio') && (
                <input value={newFieldOptions} onChange={(e) => setNewFieldOptions(e.target.value)} placeholder="Options comma-separated" className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none" />
              )}
              <button
                type="button"
                onClick={() => props.onAddFormFieldPreset(newFieldKind, newFieldName.trim() || `field_${props.formFields.length + 1}`, newFieldDefault, newFieldOptions)}
                className="w-full py-1.5 rounded font-semibold zk-accent-btn"
              >
                Place on Page {activePageIndex + 1}
              </button>
            </section>

            <section className="space-y-2 pt-3 border-t zk-border-soft">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Tab Order</span>
                <select
                  value={props.tabOrderMode}
                  onChange={(e) => props.onTabOrderModeChange(e.target.value as PdfTabOrderMode)}
                  className="px-1.5 py-0.5 rounded border zk-border zk-paper text-[10.5px]"
                >
                  <option value="original">Original</option>
                  <option value="rows">Rows (L→R)</option>
                  <option value="columns">Columns (T→B)</option>
                  <option value="custom">Custom order</option>
                </select>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input type="checkbox" checked={props.flattenOnSave} onChange={(e) => props.onFlattenOnSaveChange(e.target.checked)} />
                <span>Flatten interactive form fields on Save</span>
              </label>
              <div className="space-y-1.5 max-h-44 overflow-y-auto thin-scroll">
                {props.formFields.map((f, idx) => (
                  <div key={f.id} className="p-1.5 rounded border zk-border-soft space-y-1 text-[10.5px]">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono font-semibold truncate">{f.name} ({f.fieldType})</span>
                      <div className="flex items-center gap-0.5">
                        {props.tabOrderMode === 'custom' && (
                          <>
                            <button type="button" disabled={idx === 0} onClick={() => props.onReorderFormField(f.id, 'up')} className="px-1 zk-muted hover:text-current disabled:opacity-30">↑</button>
                            <button type="button" disabled={idx === props.formFields.length - 1} onClick={() => props.onReorderFormField(f.id, 'down')} className="px-1 zk-muted hover:text-current disabled:opacity-30">↓</button>
                          </>
                        )}
                        <button type="button" onClick={() => props.onDeleteFormField(f.id)} className="zk-muted hover:text-red-500"><X className="w-3 h-3" /></button>
                      </div>
                    </div>
                    <input
                      value={f.defaultValue}
                      onChange={(e) => props.onUpdateFormFieldValue(f.id, e.target.value)}
                      placeholder="Value..."
                      className="w-full px-1.5 py-0.5 rounded border zk-border zk-paper outline-none"
                    />
                  </div>
                ))}
                {props.formFields.length === 0 && (
                  <div className="text-[10.5px] zk-muted">No new fields added yet. Exported PDFs include real interactive AcroForm fields unless Flatten is checked.</div>
                )}
              </div>
            </section>

            {props.existingAcroFields.length > 0 && (
              <section className="space-y-1.5 pt-3 border-t zk-border-soft">
                <div className="font-semibold">Existing PDF Form Fields ({props.existingAcroFields.length})</div>
                {props.existingAcroFields.map((ef) => (
                  <label key={ef.name} className="block space-y-0.5 text-[10.5px]">
                    <span className="font-mono zk-muted">{ef.name} ({ef.type})</span>
                    <input
                      value={ef.value}
                      onChange={(e) => props.onExistingAcroChange(ef.name, e.target.value)}
                      className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none"
                    />
                  </label>
                ))}
              </section>
            )}

            <div className="p-2 rounded border zk-border-soft text-[10px] zk-muted leading-relaxed">
              Publish/share hosted form links requires an external server backend. Use <strong>Save Copy</strong> to export a real fillable PDF anyone can open locally.
            </div>
          </>
        )}

        {/* ── PAGES TAB ── */}
        {tab === 'pages' && (
          <>
            <section className="space-y-1.5">
              <div className="font-semibold flex items-center gap-1.5"><Merge className="w-3.5 h-3.5" /> Combine &amp; Weave</div>
              <button type="button" disabled={busy} onClick={() => mergeInputRef.current?.click()} className="w-full py-1.5 px-2 rounded border zk-border zk-hover text-left flex items-center justify-between">
                <span>Merge PDFs &amp; Images</span><span className="text-[10px] zk-accent-text">Local</span>
              </button>
              <div className="p-2 rounded border zk-border-soft space-y-1.5">
                <label className="flex items-center gap-1 text-[10.5px] zk-muted cursor-pointer">
                  <input type="checkbox" checked={reverseMix} onChange={(e) => setReverseMix(e.target.checked)} />
                  Reverse second PDF (duplex scans)
                </label>
                <button type="button" disabled={busy || pageCount === 0} onClick={() => mixInputRef.current?.click()} className="w-full py-1 rounded border zk-border zk-hover text-[11px] disabled:opacity-45">
                  Alternate &amp; Mix With Second PDF
                </button>
              </div>
            </section>

            <section className="space-y-1.5 pt-3 border-t zk-border-soft">
              <div className="font-semibold flex items-center gap-1.5"><Scissors className="w-3.5 h-3.5" /> Split &amp; Layout</div>
              <div className="flex gap-1">
                <input value={splitExpr} onChange={(e) => setSplitExpr(e.target.value)} placeholder="1-2, 4 or every" className="flex-1 min-w-0 px-2 py-1 rounded border zk-border zk-paper font-mono text-[11px]" />
                <button type="button" disabled={busy || pageCount === 0} onClick={() => props.onSplitByRanges(splitExpr)} className="px-2.5 py-1 rounded zk-accent-btn font-semibold disabled:opacity-45">Split</button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button type="button" disabled={busy || pageCount === 0} onClick={props.onSplitInHalf} className="py-1.5 px-1 rounded border zk-border zk-hover text-[10.5px] disabled:opacity-45">Split ½</button>
                <button type="button" disabled={busy || pageCount === 0} onClick={() => props.onBuildNUp(2)} className="py-1.5 px-1 rounded border zk-border zk-hover text-[10.5px] disabled:opacity-45">2-Up</button>
                <button type="button" disabled={busy || pageCount === 0} onClick={() => props.onBuildNUp(4)} className="py-1.5 px-1 rounded border zk-border zk-hover text-[10.5px] disabled:opacity-45">4-Up</button>
              </div>
              <div className="grid grid-cols-2 gap-1 pt-1">
                <button type="button" disabled={pageCount === 0} onClick={() => props.onFlipActivePage('h')} className="py-1 px-2 rounded border zk-border zk-hover flex items-center justify-center gap-1 text-[10.5px] disabled:opacity-45"><FlipHorizontal className="w-3 h-3" /> Flip H</button>
                <button type="button" disabled={pageCount === 0} onClick={() => props.onFlipActivePage('v')} className="py-1 px-2 rounded border zk-border zk-hover flex items-center justify-center gap-1 text-[10.5px] disabled:opacity-45"><FlipVertical className="w-3 h-3" /> Flip V</button>
              </div>
            </section>

            <section className="space-y-2 pt-3 border-t zk-border-soft">
              <div className="font-semibold">Crop, Resize, Deskew &amp; Export Mode</div>
              <label className="flex items-center justify-between text-[11px]">
                <span className="zk-muted">Crop margin trim (pt)</span>
                <input type="number" min={0} max={120} value={props.cropMarginPt} onChange={(e) => props.onCropMarginPtChange(Math.max(0, Number(e.target.value)))} className="w-16 px-1.5 py-0.5 rounded border zk-border zk-paper tabular-nums" />
              </label>
              <label className="flex items-center justify-between text-[11px]">
                <span className="zk-muted">Resize page</span>
                <select value={props.resizePreset} onChange={(e) => props.onResizePresetChange(e.target.value as 'keep' | 'letter' | 'a4' | 'legal' | 'a3')} className="px-1.5 py-0.5 rounded border zk-border zk-paper">
                  <option value="keep">Keep original</option>
                  <option value="letter">US Letter</option>
                  <option value="a4">A4</option>
                  <option value="legal">Legal</option>
                  <option value="a3">A3</option>
                </select>
              </label>
              <label className="flex items-center justify-between text-[11px]">
                <span className="zk-muted">Deskew angle (°)</span>
                <input type="number" step={0.5} min={-15} max={15} value={props.deskewDeg} onChange={(e) => props.onDeskewDegChange(Math.max(-15, Math.min(15, Number(e.target.value))))} className="w-16 px-1.5 py-0.5 rounded border zk-border zk-paper tabular-nums" />
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]"><input type="checkbox" checked={props.grayscaleExport} onChange={(e) => props.onGrayscaleExportChange(e.target.checked)} /> Grayscale export (B&amp;W)</label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]"><input type="checkbox" checked={props.compressExport} onChange={(e) => props.onCompressExportChange(e.target.checked)} /> Compress object streams</label>
              <button type="button" disabled={busy || pageCount === 0} onClick={props.onRepairPdf} className="w-full py-1.5 rounded border zk-border zk-hover flex items-center justify-center gap-1.5 text-[11px] disabled:opacity-45">
                <RefreshCw className="w-3 h-3" /> Repair &amp; Rebuild Clean PDF
              </button>
            </section>
          </>
        )}

        {/* ── CONVERT TAB ── */}
        {tab === 'convert' && (
          <section className="space-y-2">
            <div className="font-semibold">Local Browser Conversions</div>
            <button type="button" disabled={pageCount === 0} onClick={props.onExportText} className="w-full py-2 px-2.5 rounded border zk-border zk-hover flex items-center justify-between disabled:opacity-45">
              <span className="flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> PDF → Plain Text (.txt)</span><span className="text-[10px] zk-accent-text">Local</span>
            </button>
            <button type="button" disabled={pageCount === 0} onClick={props.onExportCsv} className="w-full py-2 px-2.5 rounded border zk-border zk-hover flex items-center justify-between disabled:opacity-45">
              <span className="flex items-center gap-1.5"><FileSpreadsheet className="w-3.5 h-3.5" /> PDF → CSV Table Extract</span><span className="text-[10px] zk-accent-text">Local</span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" disabled={pageCount === 0 || busy} onClick={() => props.onExportImages('png')} className="py-1.5 rounded border zk-border zk-hover text-[11px] disabled:opacity-45">PDF → PNGs</button>
              <button type="button" disabled={pageCount === 0 || busy} onClick={() => props.onExportImages('jpeg')} className="py-1.5 rounded border zk-border zk-hover text-[11px] disabled:opacity-45">PDF → JPGs</button>
            </div>
            <button type="button" disabled={pageCount === 0} onClick={props.onExtractPageAsImage} className="w-full py-2 px-2.5 rounded border zk-border zk-hover flex items-center justify-between disabled:opacity-45">
              <span className="flex items-center gap-1.5"><ImageIcon className="w-3.5 h-3.5" /> Extract Current Page PNG</span><span className="text-[10px] zk-accent-text">Local</span>
            </button>
            <button type="button" disabled={busy} onClick={() => imgToPdfRef.current?.click()} className="w-full py-2 px-2.5 rounded zk-accent-btn font-semibold flex items-center justify-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Images → New PDF
            </button>

            <div className="pt-3 mt-2 border-t zk-border-soft space-y-1 text-[10.5px] zk-muted leading-relaxed">
              <div className="font-semibold text-current">Requires External Worker / Service</div>
              <p>DOCX/PPTX/XLSX pixel-exact conversion, TIFF multi-page, server OCR (searchable PDF text layer), AES-256 Encrypt/Unlock, Split by Bookmarks/Size/Text, Google Drive/Dropbox cloud sync, and Desktop installers / Citrix volume licensing require dedicated server binaries (LibreOffice, qpdf, Tesseract, Ghostscript) and are intentionally never faked in the browser.</p>
            </div>
          </section>
        )}

        {/* ── DEV API TAB ── */}
        {tab === 'dev' && (
          <section className="space-y-2 text-[11px]">
            <div className="font-semibold">HTML-to-PDF Spec &amp; Save-Link Builder</div>
            <p className="text-[10px] zk-muted">Generates validated config for a headless Chromium PDF worker. Never embeds passwords in URLs or client code.</p>
            <input value={devUrl} onChange={(e) => setDevUrl(e.target.value)} placeholder="https://example.com" className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none" />
            <textarea value={devHtml} onChange={(e) => setDevHtml(e.target.value)} rows={2} placeholder="Or raw htmlCode (overrides URL)..." className="w-full px-2 py-1 rounded border zk-border zk-paper outline-none font-mono text-[10px]" />
            <div className="grid grid-cols-2 gap-1.5">
              <select value={devPageSize} onChange={(e) => setDevPageSize(e.target.value)} className="px-1.5 py-1 rounded border zk-border zk-paper">
                {['one_long_page', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'letter', 'legal', 'tabloid', 'ledger', '30x40mm'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select value={devOrientation} onChange={(e) => setDevOrientation(e.target.value as 'auto' | 'portrait' | 'landscape')} className="px-1.5 py-1 rounded border zk-border zk-paper">
                <option value="auto">auto</option>
                <option value="portrait">portrait</option>
                <option value="landscape">landscape</option>
              </select>
              <label className="flex items-center justify-between gap-1 px-1.5 py-1 rounded border zk-border zk-paper">
                <span className="zk-muted text-[10px]">VW</span>
                <input type="number" value={devViewportW} onChange={(e) => setDevViewportW(Number(e.target.value))} className="w-16 bg-transparent outline-none text-right tabular-nums" />
              </label>
              <div className="flex items-center gap-1 px-1.5 py-1 rounded border zk-border zk-paper">
                <input type="number" value={devMargin} onChange={(e) => setDevMargin(Number(e.target.value))} className="w-10 bg-transparent outline-none tabular-nums" />
                <select value={devMarginUnits} onChange={(e) => setDevMarginUnits(e.target.value as 'px' | 'cm' | 'mm' | 'in')} className="bg-transparent outline-none text-[10px]">
                  <option value="px">px</option><option value="cm">cm</option><option value="mm">mm</option><option value="in">in</option>
                </select>
              </div>
              <label className="flex items-center justify-between gap-1 px-1.5 py-1 rounded border zk-border zk-paper">
                <span className="zk-muted text-[10px]">Delay(s)</span>
                <input type="number" min={0} max={5} value={devDelay} onChange={(e) => setDevDelay(Number(e.target.value))} className="w-10 bg-transparent outline-none text-right tabular-nums" />
              </label>
              <input value={devLang} onChange={(e) => setDevLang(e.target.value)} placeholder="en_US" className="px-1.5 py-1 rounded border zk-border zk-paper font-mono text-[10px]" />
            </div>
            <input value={devWaitSelector} onChange={(e) => setDevWaitSelector(e.target.value)} placeholder="waitForSelector (e.g. #pageFullyLoaded)" className="w-full px-2 py-1 rounded border zk-border zk-paper font-mono text-[10px]" />
            <input value={devTimezone} onChange={(e) => setDevTimezone(e.target.value)} placeholder="timezone (e.g. America/New_York)" className="w-full px-2 py-1 rounded border zk-border zk-paper font-mono text-[10px]" />
            <div className="grid grid-cols-2 gap-1 text-[10.5px]">
              <label className="flex items-center gap-1"><input type="checkbox" checked={devScroll} onChange={(e) => setDevScroll(e.target.checked)} /> scrollPage</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={devHideNotices} onChange={(e) => setDevHideNotices(e.target.checked)} /> hideNotices</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={devPrintMedia} onChange={(e) => setDevPrintMedia(e.target.checked)} /> usePrintMedia</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={devBasicAuthFlag} onChange={(e) => setDevBasicAuthFlag(e.target.checked)} /> Basic Auth (env)</label>
            </div>
            {devSpecOut.warnings.map((w, i) => (
              <div key={i} className="p-1.5 rounded bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-700 dark:text-amber-300">{w}</div>
            ))}
            <pre className="p-2 rounded bg-black/80 text-emerald-300 text-[9.5px] font-mono overflow-x-auto thin-scroll whitespace-pre-wrap">
              {devSpecOut.cliCommand}
            </pre>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(JSON.stringify(devSpecOut.spec, null, 2));
                setCopiedSpec(true);
                window.setTimeout(() => setCopiedSpec(false), 1800);
              }}
              className="w-full py-1.5 rounded zk-accent-btn font-semibold flex items-center justify-center gap-1.5"
            >
              {copiedSpec ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSpec ? 'Copied JSON Spec' : 'Copy JSON Spec'}
            </button>
          </section>
        )}
      </div>
    </aside>
  );
};

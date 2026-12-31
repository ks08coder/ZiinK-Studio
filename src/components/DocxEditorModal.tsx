import React, { useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Columns2,
  Download,
  FileText,
  Lock,
  PanelRightClose,
  Plus,
  ShieldCheck,
  Table2,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { computeContentFingerprint } from '../services/docSecurity';
import { parseDocxFile } from '../services/documentParser';
import { formatBibliography, type BibliographicRecord, type CitationStyle } from '../services/citations';
import { formatFriendlyErrorLine } from '../services/errorGuide';
import { triggerFileDownload, uid } from '../services/storage';

type DocNodeKind = 'h1' | 'h2' | 'h3' | 'paragraph' | 'bullet' | 'numbered' | 'table';
type DocStylePreset = 'academic' | 'executive' | 'compact';

interface DocNode {
  id: string;
  kind: DocNodeKind;
  text: string;
  rows?: string[][];
}

interface DocxEditorModalProps {
  initialTitle?: string;
  initialMarkdown?: string;
  citations?: BibliographicRecord[];
  onInsertIntoNotes?: (title: string, markdown: string) => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
  onClose: () => void;
}

function markdownToDocNodes(md: string): DocNode[] {
  const lines = String(md || '').split('\n');
  const nodes: DocNode[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('### ')) nodes.push({ id: uid('dn'), kind: 'h3', text: line.slice(4) });
    else if (line.startsWith('## ')) nodes.push({ id: uid('dn'), kind: 'h2', text: line.slice(3) });
    else if (line.startsWith('# ')) nodes.push({ id: uid('dn'), kind: 'h1', text: line.slice(2) });
    else if (/^[-*]\s+/.test(line)) nodes.push({ id: uid('dn'), kind: 'bullet', text: line.replace(/^[-*]\s+/, '') });
    else if (/^\d+\.\s+/.test(line)) nodes.push({ id: uid('dn'), kind: 'numbered', text: line.replace(/^\d+\.\s+/, '') });
    else nodes.push({ id: uid('dn'), kind: 'paragraph', text: line });
  }
  return nodes.length > 0 ? nodes : [{ id: uid('dn'), kind: 'paragraph', text: '' }];
}

function docNodesToMarkdown(nodes: DocNode[], headerText: string, footerText: string, footnotes: string[]): string {
  const parts: string[] = [];
  if (headerText.trim()) parts.push(`> Header: ${headerText.trim()}\n`);
  let numIdx = 1;
  for (const n of nodes) {
    if (n.kind === 'h1') parts.push(`# ${n.text}`);
    else if (n.kind === 'h2') parts.push(`## ${n.text}`);
    else if (n.kind === 'h3') parts.push(`### ${n.text}`);
    else if (n.kind === 'bullet') parts.push(`- ${n.text}`);
    else if (n.kind === 'numbered') parts.push(`${numIdx++}. ${n.text}`);
    else if (n.kind === 'table' && n.rows && n.rows.length > 0) {
      const hdr = `| ${n.rows[0].join(' | ')} |`;
      const sep = `| ${n.rows[0].map(() => '---').join(' | ')} |`;
      const body = n.rows.slice(1).map((r) => `| ${r.join(' | ')} |`).join('\n');
      parts.push([hdr, sep, body].filter(Boolean).join('\n'));
    } else {
      parts.push(n.text);
    }
  }
  if (footnotes.filter((f) => f.trim()).length > 0) {
    parts.push('\n---\n**Footnotes**');
    footnotes.forEach((f, i) => {
      if (f.trim()) parts.push(`[${i + 1}] ${f.trim()}`);
    });
  }
  if (footerText.trim()) parts.push(`\n> Footer: ${footerText.trim()}`);
  return parts.join('\n\n');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const DocxEditorModal: React.FC<DocxEditorModalProps> = ({
  initialTitle = 'Untitled Word Document',
  initialMarkdown = '',
  citations = [],
  onInsertIntoNotes,
  onNotify,
  onClose,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(initialTitle);
  const [stylePreset, setStylePreset] = useState<DocStylePreset>('academic');
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('Prepared locally in ZiinK Studio');
  const [footnotes, setFootnotes] = useState<string[]>([]);
  const [nodes, setNodes] = useState<DocNode[]>(() => markdownToDocNodes(initialMarkdown));

  const [originalSnapshot, setOriginalSnapshot] = useState<string>(() =>
    docNodesToMarkdown(markdownToDocNodes(initialMarkdown), '', 'Prepared locally in ZiinK Studio', [])
  );
  const [originalHash, setOriginalHash] = useState<string>(() => computeContentFingerprint(initialMarkdown || initialTitle));
  const [viewMode, setViewMode] = useState<'editable' | 'original' | 'diff'>('editable');
  const [citationDrawerOpen, setCitationDrawerOpen] = useState(false);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('APA');

  const currentMarkdown = useMemo(
    () => docNodesToMarkdown(nodes, headerText, footerText, footnotes),
    [nodes, headerText, footerText, footnotes]
  );
  const editableHash = useMemo(() => computeContentFingerprint(currentMarkdown), [currentMarkdown]);
  const isDirtyFromOriginal = editableHash !== originalHash;

  const diffRows = useMemo(() => {
    const origLines = originalSnapshot.split('\n');
    const curLines = currentMarkdown.split('\n');
    const maxLen = Math.max(origLines.length, curLines.length);
    const out: Array<{ idx: number; before: string; after: string; changed: boolean }> = [];
    for (let i = 0; i < maxLen; i++) {
      const b = origLines[i] ?? '';
      const a = curLines[i] ?? '';
      out.push({ idx: i + 1, before: b, after: a, changed: b !== a });
    }
    return out;
  }, [originalSnapshot, currentMarkdown]);

  const handleImportDocx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const res = await parseDocxFile(file);
      const parsedNodes = markdownToDocNodes(res.rawText);
      const nextTitle = file.name.replace(/\.(docx|doc)$/i, '');
      setTitle(nextTitle);
      setNodes(parsedNodes);
      setOriginalSnapshot(res.rawText);
      setOriginalHash(res.originalHash || computeContentFingerprint(res.rawText));
      setViewMode('editable');
      onNotify(`Imported "${file.name}" into an Editable Copy (Original preserved read-only).`);
    } catch (err) {
      onNotify(formatFriendlyErrorLine(err, 'docx'), 'error');
    }
  };

  const addNode = (kind: DocNodeKind) => {
    setNodes((prev) => [
      ...prev,
      kind === 'table'
        ? { id: uid('dn'), kind, text: '', rows: [['Column A', 'Column B'], ['Value 1', 'Value 2']] }
        : { id: uid('dn'), kind, text: kind.startsWith('h') ? 'Section Heading' : '' },
    ]);
  };

  const updateNode = (id: string, patch: Partial<DocNode>) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  };

  const removeNode = (id: string) => {
    setNodes((prev) => (prev.length > 1 ? prev.filter((n) => n.id !== id) : prev));
  };

  const handleExportDocx = async () => {
    try {
      const font = stylePreset === 'academic' ? 'Georgia' : stylePreset === 'executive' ? 'Calibri' : 'Arial';
      const bodySize = stylePreset === 'compact' ? 20 : 22;
      const children: Array<Paragraph | Table> = [];

      children.push(
        new Paragraph({
          heading: HeadingLevel.TITLE,
          children: [new TextRun({ text: title || 'Document', font, bold: true })],
        })
      );

      let numIdx = 1;
      for (const n of nodes) {
        if (n.kind === 'h1') {
          children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: n.text, font })] }));
        } else if (n.kind === 'h2') {
          children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: n.text, font })] }));
        } else if (n.kind === 'h3') {
          children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: n.text, font })] }));
        } else if (n.kind === 'bullet') {
          children.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: n.text, font, size: bodySize })] }));
        } else if (n.kind === 'numbered') {
          children.push(new Paragraph({ children: [new TextRun({ text: `${numIdx++}. ${n.text}`, font, size: bodySize })] }));
        } else if (n.kind === 'table' && n.rows && n.rows.length > 0) {
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: n.rows.map(
                (row, rIdx) =>
                  new TableRow({
                    children: row.map(
                      (cell) =>
                        new TableCell({
                          children: [
                            new Paragraph({
                              children: [new TextRun({ text: cell, font, size: bodySize - 2, bold: rIdx === 0 })],
                            }),
                          ],
                        })
                    ),
                  })
              ),
            })
          );
        } else {
          children.push(new Paragraph({ children: [new TextRun({ text: n.text, font, size: bodySize })] }));
        }
      }

      const validFootnotes = footnotes.filter((f) => f.trim());
      if (validFootnotes.length > 0) {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: 'Footnotes', font })] }));
        validFootnotes.forEach((f, i) => {
          children.push(new Paragraph({ children: [new TextRun({ text: `[${i + 1}] ${f}`, font, size: 18 })] }));
        });
      }

      const doc = new Document({
        sections: [
          {
            headers: headerText.trim()
              ? { default: new Header({ children: [new Paragraph({ children: [new TextRun({ text: headerText, font, size: 18 })] })] }) }
              : undefined,
            footers: footerText.trim()
              ? { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ text: footerText, font, size: 18 })] })] }) }
              : undefined,
            children,
          },
        ],
      });

      const blob = await Packer.toBlob(doc);
      const safeName = (title || 'document').replace(/[^a-z0-9-_]+/gi, '_');
      triggerFileDownload(blob, `${safeName}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      onNotify(`Exported "${safeName}.docx" locally.`);
    } catch (err) {
      onNotify(formatFriendlyErrorLine(err, 'export'), 'error');
    }
  };

  const handleExportHtml = () => {
    const body = nodes
      .map((n) => {
        if (n.kind === 'h1') return `<h1>${escapeHtml(n.text)}</h1>`;
        if (n.kind === 'h2') return `<h2>${escapeHtml(n.text)}</h2>`;
        if (n.kind === 'h3') return `<h3>${escapeHtml(n.text)}</h3>`;
        if (n.kind === 'bullet') return `<li>${escapeHtml(n.text)}</li>`;
        if (n.kind === 'numbered') return `<li>${escapeHtml(n.text)}</li>`;
        if (n.kind === 'table' && n.rows) {
          return `<table>${n.rows.map((r, ri) => `<tr>${r.map((c) => (ri === 0 ? `<th>${escapeHtml(c)}</th>` : `<td>${escapeHtml(c)}</td>`)).join('')}</tr>`).join('')}</table>`;
        }
        return `<p>${escapeHtml(n.text)}</p>`;
      })
      .join('\n');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body style="font-family:${stylePreset === 'academic' ? 'Georgia,serif' : 'system-ui,sans-serif'};max-width:760px;margin:2rem auto;padding:0 1rem;">${headerText ? `<header style="font-size:12px;color:#64748b">${escapeHtml(headerText)}</header>` : ''}<h1>${escapeHtml(title)}</h1>${body}${footnotes.filter((f) => f.trim()).length ? `<footer><hr>${footnotes.filter((f) => f.trim()).map((f, i) => `<p><small>[${i + 1}] ${escapeHtml(f)}</small></p>`).join('')}</footer>` : ''}${footerText ? `<footer style="font-size:12px;color:#64748b;margin-top:2rem">${escapeHtml(footerText)}</footer>` : ''}</body></html>`;
    const safeName = (title || 'document').replace(/[^a-z0-9-_]+/gi, '_');
    triggerFileDownload(html, `${safeName}.html`, 'text/html');
    onNotify(`Exported "${safeName}.html".`);
  };

  return (
    <div className="fixed inset-0 z-[88] flex items-center justify-center bg-black/50 backdrop-blur-xs p-2 sm:p-4">
      <input ref={fileRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={handleImportDocx} />
      <div className="w-full max-w-6xl h-[92dvh] rounded-2xl border zk-border zk-card shadow-2xl flex flex-col overflow-hidden">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b zk-border bg-[var(--zk-chrome)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 zk-accent-text shrink-0" />
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={viewMode === 'original'}
              aria-label="Word document title"
              className="font-display font-semibold text-sm bg-transparent border-b border-transparent focus:border-[var(--zk-accent)] focus:outline-none truncate max-w-[220px] sm:max-w-[320px]"
            />
            <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded border zk-border zk-paper zk-muted" title={`Original: ${originalHash} / Editable: ${editableHash}`}>
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              {isDirtyFromOriginal ? 'Editable Copy (modified)' : 'Synced w/ Original'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border zk-border zk-card zk-hover text-xs">
              <Upload className="w-3.5 h-3.5" />
              Import .docx
            </button>
            <button
              type="button"
              onClick={() => setCitationDrawerOpen((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs ${citationDrawerOpen ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]/40' : 'zk-border zk-card zk-hover'}`}
            >
              <BookMarked className="w-3.5 h-3.5" />
              Citations
            </button>
            <button type="button" onClick={handleExportDocx} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg zk-accent-btn text-xs font-medium">
              <Download className="w-3.5 h-3.5" />
              Export .docx
            </button>
            <button type="button" onClick={handleExportHtml} className="px-2 py-1 rounded-lg border zk-border zk-card zk-hover text-xs">.html</button>
            <button
              type="button"
              onClick={() => {
                const safeName = (title || 'document').replace(/[^a-z0-9-_]+/gi, '_');
                triggerFileDownload(currentMarkdown, `${safeName}.md`, 'text/markdown');
                onNotify(`Exported "${safeName}.md".`);
              }}
              className="px-2 py-1 rounded-lg border zk-border zk-card zk-hover text-xs"
            >
              .md
            </button>
            {onInsertIntoNotes && (
              <button
                type="button"
                onClick={() => onInsertIntoNotes(title, currentMarkdown)}
                className="px-2.5 py-1 rounded-lg border zk-border zk-card zk-hover text-xs font-medium"
              >
                Send to Note
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Close Word Editor" className="p-1.5 rounded-lg zk-muted zk-hover">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-Toolbar: Original vs Editable Copy vs Diff + Insert Blocks */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5 border-b zk-border-soft zk-paper text-xs shrink-0">
          <div className="flex items-center gap-1">
            {([
              { id: 'editable', label: 'Editable Copy', icon: Unlock },
              { id: 'original', label: 'Original (Read-Only)', icon: Lock },
              { id: 'diff', label: 'Side-by-Side Diff', icon: Columns2 },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                  viewMode === tab.id ? 'zk-accent-soft zk-accent-text border-[var(--zk-accent)]/40' : 'zk-border zk-hover'
                }`}
              >
                <tab.icon className="w-3 h-3" />
                {tab.label}
              </button>
            ))}
          </div>

          {viewMode === 'editable' && (
            <div className="flex items-center gap-1 flex-wrap">
              {(['h1', 'h2', 'h3', 'paragraph', 'bullet', 'numbered'] as const).map((k) => (
                <button key={k} type="button" onClick={() => addNode(k)} className="px-2 py-0.5 rounded border zk-border zk-card zk-hover text-[11px] uppercase">
                  +{k === 'paragraph' ? 'Text' : k}
                </button>
              ))}
              <button type="button" onClick={() => addNode('table')} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border zk-border zk-card zk-hover text-[11px]">
                <Table2 className="w-3 h-3" />
                +Table
              </button>
              <select
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value as DocStylePreset)}
                aria-label="Document typography style"
                className="ml-1 rounded border zk-border zk-card px-1.5 py-0.5 text-[11px]"
              >
                <option value="academic">Academic Serif</option>
                <option value="executive">Executive Sans</option>
                <option value="compact">Compact Brief</option>
              </select>
            </div>
          )}
        </div>

        {/* Main Workspace Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-8 bg-[var(--zk-app)]">
            {viewMode === 'original' ? (
              <div className="mx-auto max-w-3xl rounded-xl border zk-border zk-card p-6 sm:p-8 space-y-3">
                <div className="flex items-center justify-between text-[11px] zk-muted border-b zk-border-soft pb-2">
                  <span>Locked Original Snapshot</span>
                  <span className="font-mono">{originalHash}</span>
                </div>
                <pre className="whitespace-pre-wrap text-sm leading-relaxed font-sans">{originalSnapshot || 'Empty document.'}</pre>
              </div>
            ) : viewMode === 'diff' ? (
              <div className="mx-auto max-w-5xl rounded-xl border zk-border zk-card overflow-hidden">
                <div className="grid grid-cols-2 text-[11px] font-semibold uppercase tracking-wide px-3 py-2 border-b zk-border bg-[var(--zk-chrome)]">
                  <span>Original ({originalHash})</span>
                  <span>Editable Copy ({editableHash})</span>
                </div>
                <div className="divide-y divide-[var(--zk-border-soft)] text-xs font-mono">
                  {diffRows.map((row) => (
                    <div key={row.idx} className={`grid grid-cols-2 ${row.changed ? 'bg-amber-50/70 dark:bg-amber-950/25' : ''}`}>
                      <div className="px-3 py-1.5 border-r zk-border-soft whitespace-pre-wrap break-words opacity-80">{row.before}</div>
                      <div className="px-3 py-1.5 whitespace-pre-wrap break-words">{row.after}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div
                className={`mx-auto max-w-3xl rounded-xl border zk-border zk-card shadow-sm p-6 sm:p-10 space-y-4 ${
                  stylePreset === 'academic' ? 'font-serif' : 'font-sans'
                } ${stylePreset === 'compact' ? 'text-[13px]' : 'text-[15px]'}`}
              >
                {/* Header Field */}
                <input
                  value={headerText}
                  onChange={(e) => setHeaderText(e.target.value)}
                  placeholder="Optional running header…"
                  className="w-full text-[11px] zk-muted border-b border-dashed zk-border-soft pb-1.5 bg-transparent focus:outline-none"
                />

                {nodes.map((node) => (
                  <div key={node.id} className="group relative flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      {node.kind === 'table' && node.rows ? (
                        <div className="overflow-x-auto rounded-lg border zk-border">
                          <table className="w-full border-collapse text-xs">
                            <tbody>
                              {node.rows.map((row, rIdx) => (
                                <tr key={rIdx} className={rIdx === 0 ? 'bg-[var(--zk-chrome)] font-semibold' : ''}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="border zk-border-soft p-1">
                                      <input
                                        value={cell}
                                        onChange={(e) => {
                                          const nextRows = node.rows!.map((rr, ri) =>
                                            ri === rIdx ? rr.map((cc, ci) => (ci === cIdx ? e.target.value : cc)) : rr
                                          );
                                          updateNode(node.id, { rows: nextRows });
                                        }}
                                        className="w-full bg-transparent px-1 py-0.5 focus:outline-none"
                                      />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <div className="flex items-center gap-2 px-2 py-1 border-t zk-border-soft text-[10px]">
                            <button
                              type="button"
                              onClick={() => updateNode(node.id, { rows: [...node.rows!, node.rows![0].map(() => '')] })}
                              className="zk-accent-text hover:underline"
                            >
                              + Row
                            </button>
                            <button
                              type="button"
                              onClick={() => updateNode(node.id, { rows: node.rows!.map((r) => [...r, '']) })}
                              className="zk-accent-text hover:underline"
                            >
                              + Column
                            </button>
                          </div>
                        </div>
                      ) : (
                        <textarea
                          rows={node.kind.startsWith('h') ? 1 : Math.max(1, Math.ceil(node.text.length / 80))}
                          value={node.text}
                          onChange={(e) => updateNode(node.id, { text: e.target.value })}
                          placeholder={
                            node.kind === 'h1'
                              ? 'Heading 1'
                              : node.kind === 'h2'
                              ? 'Heading 2'
                              : node.kind === 'h3'
                              ? 'Heading 3'
                              : node.kind === 'bullet'
                              ? '• List item'
                              : node.kind === 'numbered'
                              ? '1. Numbered step'
                              : 'Write paragraph text…'
                          }
                          className={`w-full resize-none bg-transparent focus:outline-none leading-relaxed ${
                            node.kind === 'h1'
                              ? 'text-2xl font-bold'
                              : node.kind === 'h2'
                              ? 'text-xl font-semibold'
                              : node.kind === 'h3'
                              ? 'text-base font-semibold'
                              : node.kind === 'bullet'
                              ? 'pl-4 border-l-2 border-[var(--zk-accent)]/35'
                              : ''
                          }`}
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeNode(node.id)}
                      aria-label="Remove block"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded zk-muted hover:text-rose-600 transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}

                {/* Footnotes */}
                <div className="pt-4 border-t border-dashed zk-border-soft space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] zk-muted">
                    <span>Footnotes</span>
                    <button
                      type="button"
                      onClick={() => setFootnotes((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-0.5 zk-accent-text hover:underline"
                    >
                      <Plus className="w-3 h-3" /> Add footnote
                    </button>
                  </div>
                  {footnotes.map((fn, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs">
                      <span className="font-mono zk-muted">[{idx + 1}]</span>
                      <input
                        value={fn}
                        onChange={(e) => setFootnotes((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))}
                        placeholder="Footnote text…"
                        className="flex-1 bg-transparent border-b zk-border-soft focus:outline-none"
                      />
                    </div>
                  ))}
                </div>

                {/* Footer Field */}
                <input
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="Optional running footer…"
                  className="w-full text-[11px] zk-muted border-t border-dashed zk-border-soft pt-2 bg-transparent focus:outline-none"
                />
              </div>
            )}
          </div>

          {citationDrawerOpen && (
            <aside className="w-72 border-l zk-border zk-card p-3 overflow-y-auto space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Bibliography Drawer</span>
                <div className="flex items-center gap-1">
                  <select
                    value={citationStyle}
                    onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
                    className="rounded border zk-border zk-paper px-1.5 py-0.5 text-[11px]"
                  >
                    <option value="APA">APA</option>
                    <option value="MLA">MLA</option>
                    <option value="IEEE">IEEE</option>
                    <option value="Chicago">Chicago</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setCitationDrawerOpen(false)}
                    aria-label="Collapse Bibliography Drawer"
                    title="Collapse Bibliography Drawer"
                    className="p-1 rounded zk-muted zk-hover hover:text-current"
                  >
                    <PanelRightClose className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {citations.length === 0 ? (
                <p className="text-[11px] zk-muted">
                  Attach sources in Studio to generate formatted {citationStyle} references directly inside this document.
                </p>
              ) : (
                <>
                  <div className="text-[11px] whitespace-pre-wrap rounded-lg border zk-border-soft zk-paper p-2.5">
                    {formatBibliography(citations, citationStyle)}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const bib = formatBibliography(citations, citationStyle);
                      setNodes((prev) => [
                        ...prev,
                        { id: uid('dn'), kind: 'h2', text: `References (${citationStyle})` },
                        { id: uid('dn'), kind: 'paragraph', text: bib },
                      ]);
                      onNotify(`Inserted ${citationStyle} bibliography.`);
                    }}
                    className="w-full py-1.5 rounded-lg zk-accent-btn text-xs font-medium"
                  >
                    Insert into Document
                  </button>
                </>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};

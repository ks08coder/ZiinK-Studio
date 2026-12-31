import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { NoteBlock, Page } from '../types/domain';

export type NoteExportFormat = 'docx' | 'html' | 'md' | 'txt' | 'rtf' | 'json';

function slugifyFileName(title: string): string {
  const clean = (title || 'untitled-note')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean.slice(0, 64) || 'untitled-note';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeRtf(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\line ');
}

function isSafeHttpUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    return null;
  } catch {
    return null;
  }
}

function buildYamlFrontmatter(page: Page): string {
  const lines = [
    '---',
    `title: "${(page.title || 'Untitled Page').replace(/"/g, '\\"')}"`,
    `status: ${page.status || 'draft'}`,
  ];
  if (page.course?.trim()) lines.push(`course: "${page.course.trim().replace(/"/g, '\\"')}"`);
  if (page.tags && page.tags.length > 0) {
    lines.push(`tags: [${page.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`);
  }
  lines.push(`updated: ${page.updatedAt || new Date().toISOString()}`);
  lines.push('---', '');
  return lines.join('\n');
}

export function serializePageToMarkdown(page: Page, includeFrontmatter = true): string {
  const parts: string[] = [];
  if (includeFrontmatter) parts.push(buildYamlFrontmatter(page));
  parts.push(`# ${page.title || 'Untitled Page'}`);

  for (const b of page.blocks) {
    switch (b.type) {
      case 'h1':
        parts.push(`# ${b.content}`);
        break;
      case 'h2':
        parts.push(`## ${b.content}`);
        break;
      case 'h3':
        parts.push(`### ${b.content}`);
        break;
      case 'h4':
        parts.push(`#### ${b.content}`);
        break;
      case 'bullet':
        parts.push(`- ${b.content}`);
        break;
      case 'numbered':
        parts.push(`1. ${b.content}`);
        break;
      case 'todo':
        parts.push(`- [${b.checked ? 'x' : ' '}] ${b.content}`);
        break;
      case 'quote':
        parts.push(
          b.content
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n')
        );
        break;
      case 'callout':
        parts.push(`> **[${(b.meta?.calloutTone || 'info').toUpperCase()}]** ${b.content}`);
        break;
      case 'code':
        parts.push(`\`\`\`${b.meta?.codeLang || ''}\n${b.content}\n\`\`\``);
        break;
      case 'equation':
        parts.push(`$$\n${b.content}\n$$`);
        break;
      case 'divider':
        parts.push('---');
        break;
      case 'toggle':
        parts.push(`<details>\n<summary>${b.content}</summary>\n\n${b.meta?.toggleBody || ''}\n</details>`);
        break;
      case 'tabs': {
        const tabs = b.meta?.tabs || [];
        parts.push(tabs.map((t) => `#### ${t.label}\n${t.body}`).join('\n\n'));
        break;
      }
      case 'columns':
        parts.push(`**Column 1**\n${b.meta?.leftCol || ''}\n\n**Column 2**\n${b.meta?.rightCol || ''}`);
        break;
      case 'kpi': {
        const kpis = b.meta?.kpis || [];
        parts.push(kpis.map((k) => `- **${k.label}:** ${k.value}${k.note ? ` (${k.note})` : ''}`).join('\n'));
        break;
      }
      case 'progress':
        parts.push(`**${b.content || 'Progress'}:** ${b.meta?.progress ?? 0}%`);
        break;
      case 'bookmark': {
        const safe = isSafeHttpUrl(b.meta?.url);
        parts.push(safe ? `[${b.content || safe}](${safe})${b.meta?.bookmarkDesc ? ` — ${b.meta.bookmarkDesc}` : ''}` : b.content);
        break;
      }
      case 'image':
        parts.push(`![${b.meta?.caption || b.content || 'Image'}](${b.meta?.url || ''})`);
        break;
      case 'table': {
        const rows = b.rows || [];
        if (rows.length > 0) {
          const header = `| ${rows[0].join(' | ')} |`;
          const sep = `| ${rows[0].map(() => '---').join(' | ')} |`;
          const body = rows.slice(1).map((r) => `| ${r.join(' | ')} |`).join('\n');
          parts.push([header, sep, body].filter(Boolean).join('\n'));
        }
        break;
      }
      case 'database': {
        const rows = b.meta?.dbRows || [];
        if (rows.length > 0) {
          const lines = ['| Title | Status | Priority | Tag | Due |', '| --- | --- | --- | --- | --- |'];
          for (const r of rows) {
            lines.push(`| ${r.title} | ${r.status} | ${r.priority} | ${r.tag} | ${r.due} |`);
          }
          parts.push(lines.join('\n'));
        }
        break;
      }
      default:
        parts.push(b.content);
    }

    if (b.comments && b.comments.length > 0) {
      const open = b.comments.filter((c) => !c.resolved);
      if (open.length > 0) {
        parts.push(open.map((c) => `<!-- comment: ${c.text.replace(/-->/g, '')} -->`).join('\n'));
      }
    }
  }

  return parts.filter((p) => p !== '').join('\n\n');
}

function serializePageToPlainText(page: Page): string {
  const lines: string[] = [page.title || 'Untitled Page', '='.repeat(Math.min(48, (page.title || 'Untitled Page').length))];
  if (page.course) lines.push(`Course: ${page.course}`);
  if (page.tags && page.tags.length > 0) lines.push(`Tags: ${page.tags.map((t) => `#${t}`).join(' ')}`);
  if (page.status) lines.push(`Status: ${page.status.toUpperCase()}`);
  lines.push('');

  for (const b of page.blocks) {
    if (b.type === 'divider') {
      lines.push('----------------------------------------');
    } else if (b.type === 'todo') {
      lines.push(`${b.checked ? '[x]' : '[ ]'} ${b.content}`);
    } else if (b.type === 'bullet') {
      lines.push(`• ${b.content}`);
    } else if (b.type === 'table' && b.rows) {
      lines.push(b.rows.map((r) => r.join('\t')).join('\n'));
    } else if (b.type === 'columns') {
      lines.push(b.meta?.leftCol || '', b.meta?.rightCol || '');
    } else if (b.type === 'toggle') {
      lines.push(b.content, b.meta?.toggleBody || '');
    } else if (b.type === 'tabs') {
      for (const t of b.meta?.tabs || []) {
        lines.push(`[${t.label}]`, t.body);
      }
    } else if (b.type === 'database') {
      for (const r of b.meta?.dbRows || []) {
        lines.push(`${r.title} — ${r.status} | ${r.priority} | ${r.tag} | ${r.due}`);
      }
    } else if (b.type === 'kpi') {
      for (const k of b.meta?.kpis || []) {
        lines.push(`${k.label}: ${k.value}`);
      }
    } else if (b.type === 'progress') {
      lines.push(`${b.content || 'Progress'}: ${b.meta?.progress ?? 0}%`);
    } else {
      lines.push(b.content);
    }
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}

function serializePageToHtml(page: Page): string {
  const fontStack =
    page.font === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : page.font === 'mono'
        ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
        : '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  const alignCss = (b: NoteBlock) => (b.align ? ` style="text-align:${b.align}"` : '');

  const metaChips: string[] = [];
  if (page.status) metaChips.push(`<span class="chip">${escapeHtml(page.status.toUpperCase())}</span>`);
  if (page.course) metaChips.push(`<span class="chip">${escapeHtml(page.course)}</span>`);
  for (const t of page.tags || []) metaChips.push(`<span class="chip">#${escapeHtml(t)}</span>`);

  const body = page.blocks
    .map((b) => {
      switch (b.type) {
        case 'h1':
          return `<h1${alignCss(b)}>${escapeHtml(b.content)}</h1>`;
        case 'h2':
          return `<h2${alignCss(b)}>${escapeHtml(b.content)}</h2>`;
        case 'h3':
          return `<h3${alignCss(b)}>${escapeHtml(b.content)}</h3>`;
        case 'h4':
          return `<h4${alignCss(b)}>${escapeHtml(b.content)}</h4>`;
        case 'bullet':
          return `<ul${alignCss(b)}><li>${escapeHtml(b.content)}</li></ul>`;
        case 'numbered':
          return `<ol${alignCss(b)}><li>${escapeHtml(b.content)}</li></ol>`;
        case 'todo':
          return `<p class="todo">${b.checked ? '☑' : '☐'} ${b.checked ? `<s>${escapeHtml(b.content)}</s>` : escapeHtml(b.content)}</p>`;
        case 'quote':
          return `<blockquote>${escapeHtml(b.content).replace(/\n/g, '<br/>')}</blockquote>`;
        case 'callout':
          return `<div class="callout"><strong>${escapeHtml((b.meta?.calloutTone || 'info').toUpperCase())}:</strong> ${escapeHtml(b.content).replace(/\n/g, '<br/>')}</div>`;
        case 'code':
          return `<pre><code>${escapeHtml(b.content)}</code></pre>`;
        case 'equation':
          return `<div class="equation">${escapeHtml(b.content)}</div>`;
        case 'divider':
          return '<hr/>';
        case 'toggle':
          return `<details open><summary>${escapeHtml(b.content)}</summary><p>${escapeHtml(b.meta?.toggleBody || '').replace(/\n/g, '<br/>')}</p></details>`;
        case 'columns':
          return `<div class="cols"><div>${escapeHtml(b.meta?.leftCol || '').replace(/\n/g, '<br/>')}</div><div>${escapeHtml(b.meta?.rightCol || '').replace(/\n/g, '<br/>')}</div></div>`;
        case 'bookmark': {
          const safe = isSafeHttpUrl(b.meta?.url);
          return safe
            ? `<p class="bookmark"><a href="${escapeHtml(safe)}">${escapeHtml(b.content || safe)}</a>${b.meta?.bookmarkDesc ? `<br/><small>${escapeHtml(b.meta.bookmarkDesc)}</small>` : ''}</p>`
            : `<p>${escapeHtml(b.content)}</p>`;
        }
        case 'progress':
          return `<p><strong>${escapeHtml(b.content || 'Progress')}</strong> — ${b.meta?.progress ?? 0}%</p><progress value="${b.meta?.progress ?? 0}" max="100"></progress>`;
        case 'kpi':
          return `<div class="kpis">${(b.meta?.kpis || []).map((k) => `<div class="kpi"><small>${escapeHtml(k.label)}</small><strong>${escapeHtml(k.value)}</strong></div>`).join('')}</div>`;
        case 'table': {
          const rows = b.rows || [];
          return `<table>${rows
            .map((r, ri) => `<tr>${r.map((c) => (ri === 0 ? `<th>${escapeHtml(c)}</th>` : `<td>${escapeHtml(c)}</td>`)).join('')}</tr>`)
            .join('')}</table>`;
        }
        case 'database': {
          const rows = b.meta?.dbRows || [];
          return `<table><tr><th>Title</th><th>Status</th><th>Priority</th><th>Tag</th><th>Due</th></tr>${rows
            .map(
              (r) =>
                `<tr><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.status)}</td><td>${escapeHtml(r.priority)}</td><td>${escapeHtml(r.tag)}</td><td>${escapeHtml(r.due)}</td></tr>`
            )
            .join('')}</table>`;
        }
        case 'tabs':
          return (b.meta?.tabs || [])
            .map((t) => `<section><h4>${escapeHtml(t.label)}</h4><p>${escapeHtml(t.body).replace(/\n/g, '<br/>')}</p></section>`)
            .join('');
        default:
          return `<p${alignCss(b)}>${escapeHtml(b.content).replace(/\n/g, '<br/>')}</p>`;
      }
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(page.title || 'Untitled Page')}</title>
<style>
  body { font-family: ${fontStack}; max-width: ${page.width === 'wide' ? '960px' : '740px'}; margin: 2.5rem auto; padding: 0 1.5rem; color: #1c1a17; background: #faf8f3; line-height: ${page.lineSpacing === 'tight' ? '1.4' : page.lineSpacing === 'relaxed' ? '1.9' : '1.65'}; }
  h1 { font-size: 2rem; margin-bottom: 0.5rem; }
  .meta { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 1.75rem; }
  .chip { font-size: 0.72rem; padding: 0.2rem 0.55rem; border: 1px solid #d4cfc3; border-radius: 999px; background: #f0ece2; }
  blockquote, .callout { border-left: 3px solid #6b4e31; padding: 0.65rem 1rem; margin: 1rem 0; background: #f3efe6; border-radius: 6px; }
  pre { background: #23201b; color: #f6f2e9; padding: 1rem; border-radius: 8px; overflow-x: auto; }
  .equation { font-family: ui-monospace, monospace; text-align: center; padding: 0.75rem; border: 1px dashed #c7bfa8; border-radius: 8px; margin: 1rem 0; }
  table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
  th, td { border: 1px solid #d4cfc3; padding: 0.5rem 0.65rem; text-align: left; }
  th { background: #efeae0; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin: 1rem 0; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 0.75rem; margin: 1rem 0; }
  .kpi { border: 1px solid #d4cfc3; border-radius: 8px; padding: 0.75rem; background: #fffdf8; }
  .kpi small { display: block; color: #6c6458; }
  .kpi strong { font-size: 1.3rem; }
  hr { border: none; border-top: 1px solid #d4cfc3; margin: 1.75rem 0; }
</style>
</head>
<body>
  <h1>${escapeHtml(page.title || 'Untitled Page')}</h1>
  ${metaChips.length ? `<div class="meta">${metaChips.join('')}</div>` : ''}
  ${body}
</body>
</html>`;
}

function serializePageToRtf(page: Page): string {
  const parts: string[] = [
    '{\\rtf1\\ansi\\deff0',
    '{\\fonttbl{\\f0 Calibri;}{\\f1 Georgia;}{\\f2 Courier New;}}',
    `\\f0\\fs36\\b ${escapeRtf(page.title || 'Untitled Page')}\\b0\\fs22\\par\\par`,
  ];
  if (page.course || page.status || (page.tags && page.tags.length > 0)) {
    const meta = [
      page.status ? `Status: ${page.status.toUpperCase()}` : '',
      page.course ? `Course: ${page.course}` : '',
      page.tags?.length ? `Tags: ${page.tags.map((t) => `#${t}`).join(' ')}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    parts.push(`\\fs18\\i ${escapeRtf(meta)}\\i0\\fs22\\par\\par`);
  }

  for (const b of page.blocks) {
    if (b.type === 'h1') parts.push(`\\fs32\\b ${escapeRtf(b.content)}\\b0\\fs22\\par\\par`);
    else if (b.type === 'h2') parts.push(`\\fs28\\b ${escapeRtf(b.content)}\\b0\\fs22\\par\\par`);
    else if (b.type === 'h3' || b.type === 'h4') parts.push(`\\fs24\\b ${escapeRtf(b.content)}\\b0\\fs22\\par`);
    else if (b.type === 'code' || b.type === 'equation') parts.push(`\\f2\\fs20 ${escapeRtf(b.content)}\\f0\\fs22\\par\\par`);
    else if (b.type === 'quote' || b.type === 'callout') parts.push(`\\li360\\i ${escapeRtf(b.content)}\\i0\\li0\\par\\par`);
    else if (b.type === 'bullet') parts.push(`\\bullet  ${escapeRtf(b.content)}\\par`);
    else if (b.type === 'todo') parts.push(`${b.checked ? '[x]' : '[ ]'} ${escapeRtf(b.content)}\\par`);
    else if (b.type === 'divider') parts.push('________________________________________\\par\\par');
    else if (b.type === 'table' && b.rows) {
      for (const r of b.rows) parts.push(`${r.map((c) => escapeRtf(c)).join('  |  ')}\\par`);
      parts.push('\\par');
    } else {
      parts.push(`${escapeRtf(b.content)}\\par\\par`);
    }
  }
  parts.push('}');
  return parts.join('\n');
}

/** Parses inline markdown (**bold**, *italic*, `code`, ~~strike~~) into docx TextRuns. */
function parseInlineRuns(text: string, opts?: { size?: number; color?: string; font?: string }): TextRun[] {
  const runs: TextRun[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|~~[^~]+~~|==[^=]+==)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push(
        new TextRun({
          text: text.slice(lastIndex, match.index),
          size: opts?.size,
          color: opts?.color,
          font: opts?.font,
        })
      );
    }
    const tok = match[0];
    if (tok.startsWith('**')) {
      runs.push(new TextRun({ text: tok.slice(2, -2), bold: true, size: opts?.size, color: opts?.color, font: opts?.font }));
    } else if (tok.startsWith('*')) {
      runs.push(new TextRun({ text: tok.slice(1, -1), italics: true, size: opts?.size, color: opts?.color, font: opts?.font }));
    } else if (tok.startsWith('`')) {
      runs.push(new TextRun({ text: tok.slice(1, -1), font: 'Courier New', shading: { type: ShadingType.CLEAR, fill: 'EFEAE0' }, size: opts?.size ? opts.size - 2 : 20 }));
    } else if (tok.startsWith('~~')) {
      runs.push(new TextRun({ text: tok.slice(2, -2), strike: true, size: opts?.size, color: opts?.color, font: opts?.font }));
    } else if (tok.startsWith('==')) {
      runs.push(new TextRun({ text: tok.slice(2, -2), highlight: 'yellow', size: opts?.size, color: opts?.color, font: opts?.font }));
    }
    lastIndex = match.index + tok.length;
  }
  if (lastIndex < text.length || runs.length === 0) {
    runs.push(
      new TextRun({
        text: text.slice(lastIndex),
        size: opts?.size,
        color: opts?.color,
        font: opts?.font,
      })
    );
  }
  return runs;
}

function mapAlignment(align?: NoteBlock['align']) {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  return AlignmentType.LEFT;
}

async function buildDocxBlob(page: Page): Promise<Blob> {
  const bodyFont = page.font === 'serif' ? 'Georgia' : page.font === 'mono' ? 'Courier New' : 'Calibri';
  const children: Array<Paragraph | Table> = [];

  children.push(
    new Paragraph({
      text: page.title || 'Untitled Page',
      heading: HeadingLevel.TITLE,
      spacing: { after: 140 },
    })
  );

  const metaParts: string[] = [];
  if (page.status) metaParts.push(`Status: ${page.status.toUpperCase()}`);
  if (page.course?.trim()) metaParts.push(`Course: ${page.course.trim()}`);
  if (page.tags && page.tags.length > 0) metaParts.push(`Tags: ${page.tags.map((t) => `#${t}`).join(' ')}`);
  if (metaParts.length > 0) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: metaParts.join('  •  '), italics: true, color: '6C6458', size: 19, font: bodyFont })],
        spacing: { after: 240 },
      })
    );
  }

  for (const b of page.blocks) {
    switch (b.type) {
      case 'h1':
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            alignment: mapAlignment(b.align),
            children: parseInlineRuns(b.content, { font: bodyFont }),
            spacing: { before: 240, after: 100 },
          })
        );
        break;
      case 'h2':
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            alignment: mapAlignment(b.align),
            children: parseInlineRuns(b.content, { font: bodyFont }),
            spacing: { before: 200, after: 80 },
          })
        );
        break;
      case 'h3':
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_3,
            alignment: mapAlignment(b.align),
            children: parseInlineRuns(b.content, { font: bodyFont }),
            spacing: { before: 160, after: 60 },
          })
        );
        break;
      case 'h4':
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_4,
            alignment: mapAlignment(b.align),
            children: parseInlineRuns(b.content, { font: bodyFont }),
            spacing: { before: 120, after: 40 },
          })
        );
        break;
      case 'bullet':
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            alignment: mapAlignment(b.align),
            children: parseInlineRuns(b.content, { font: bodyFont, size: 22 }),
            spacing: { after: 60 },
          })
        );
        break;
      case 'numbered':
        children.push(
          new Paragraph({
            alignment: mapAlignment(b.align),
            indent: { left: 360 },
            children: parseInlineRuns(`• ${b.content}`, { font: bodyFont, size: 22 }),
            spacing: { after: 60 },
          })
        );
        break;
      case 'todo':
        children.push(
          new Paragraph({
            alignment: mapAlignment(b.align),
            children: [
              new TextRun({ text: b.checked ? '☑ ' : '☐ ', size: 22, font: bodyFont }),
              new TextRun({ text: b.content, strike: Boolean(b.checked), size: 22, font: bodyFont }),
            ],
            spacing: { after: 60 },
          })
        );
        break;
      case 'quote':
      case 'callout':
        children.push(
          new Paragraph({
            alignment: mapAlignment(b.align),
            indent: { left: 320, right: 200 },
            shading: { type: ShadingType.CLEAR, fill: 'F3EFE6' },
            border: { left: { style: BorderStyle.SINGLE, size: 18, color: '6B4E31', space: 10 } },
            children:
              b.type === 'callout'
                ? [
                    new TextRun({ text: `[${(b.meta?.calloutTone || 'info').toUpperCase()}] `, bold: true, color: '6B4E31', size: 21, font: bodyFont }),
                    ...parseInlineRuns(b.content, { size: 21, font: bodyFont }),
                  ]
                : parseInlineRuns(b.content, { size: 21, font: bodyFont }),
            spacing: { before: 100, after: 120 },
          })
        );
        break;
      case 'code':
      case 'equation':
        for (const line of b.content.split('\n')) {
          children.push(
            new Paragraph({
              shading: { type: ShadingType.CLEAR, fill: 'EFEAE0' },
              children: [new TextRun({ text: line || ' ', font: 'Courier New', size: 19 })],
              spacing: { after: 20 },
            })
          );
        }
        children.push(new Paragraph({ text: '', spacing: { after: 80 } }));
        break;
      case 'divider':
        children.push(
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'C7BFA8', space: 4 } },
            text: '',
            spacing: { before: 140, after: 140 },
          })
        );
        break;
      case 'bookmark': {
        const safe = isSafeHttpUrl(b.meta?.url);
        children.push(
          new Paragraph({
            children: safe
              ? [
                  new ExternalHyperlink({
                    link: safe,
                    children: [new TextRun({ text: b.content || safe, style: 'Hyperlink', color: '1D4ED8', underline: {} })],
                  }),
                ]
              : [new TextRun({ text: b.content, font: bodyFont })],
            spacing: { after: 100 },
          })
        );
        break;
      }
      case 'table':
      case 'database': {
        const grid: string[][] =
          b.type === 'table'
            ? b.rows || []
            : [
                ['Title', 'Status', 'Priority', 'Tag', 'Due'],
                ...(b.meta?.dbRows || []).map((r) => [r.title, r.status, r.priority, r.tag, r.due]),
              ];
        if (grid.length > 0 && grid[0].length > 0) {
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: grid.map(
                (row, ri) =>
                  new TableRow({
                    children: row.map(
                      (cell) =>
                        new TableCell({
                          shading: ri === 0 ? { type: ShadingType.CLEAR, fill: 'EFEAE0' } : undefined,
                          children: [
                            new Paragraph({
                              children: [new TextRun({ text: cell, bold: ri === 0, font: bodyFont, size: 20 })],
                            }),
                          ],
                        })
                    ),
                  })
              ),
            })
          );
          children.push(new Paragraph({ text: '', spacing: { after: 100 } }));
        }
        break;
      }
      case 'columns':
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [b.meta?.leftCol || '', b.meta?.rightCol || ''].map(
                  (col) =>
                    new TableCell({
                      width: { size: 50, type: WidthType.PERCENTAGE },
                      children: col.split('\n').map(
                        (line) => new Paragraph({ children: parseInlineRuns(line, { font: bodyFont, size: 21 }) })
                      ),
                    })
                ),
              }),
            ],
          })
        );
        children.push(new Paragraph({ text: '', spacing: { after: 100 } }));
        break;
      case 'toggle':
        children.push(
          new Paragraph({
            children: [new TextRun({ text: `▸ ${b.content}`, bold: true, font: bodyFont, size: 22 })],
            spacing: { before: 100, after: 40 },
          })
        );
        if (b.meta?.toggleBody) {
          children.push(
            new Paragraph({
              indent: { left: 260 },
              children: parseInlineRuns(b.meta.toggleBody, { font: bodyFont, size: 21 }),
              spacing: { after: 100 },
            })
          );
        }
        break;
      case 'tabs':
        for (const t of b.meta?.tabs || []) {
          children.push(
            new Paragraph({
              children: [new TextRun({ text: t.label, bold: true, font: bodyFont, size: 21 })],
              spacing: { before: 80, after: 30 },
            })
          );
          children.push(
            new Paragraph({
              children: parseInlineRuns(t.body, { font: bodyFont, size: 21 }),
              spacing: { after: 80 },
            })
          );
        }
        break;
      case 'kpi':
        children.push(
          new Paragraph({
            children: (b.meta?.kpis || []).map(
              (k, i) =>
                new TextRun({
                  text: `${i > 0 ? '    |    ' : ''}${k.label}: ${k.value}`,
                  bold: true,
                  font: bodyFont,
                  size: 21,
                })
            ),
            spacing: { after: 100 },
          })
        );
        break;
      case 'progress':
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: `${b.content || 'Progress'}: ${b.meta?.progress ?? 0}%`, bold: true, font: bodyFont, size: 21 }),
            ],
            spacing: { after: 100 },
          })
        );
        break;
      default:
        children.push(
          new Paragraph({
            alignment: mapAlignment(b.align),
            children: parseInlineRuns(b.content, { font: bodyFont, size: 22 }),
            spacing: { after: 100 },
          })
        );
    }

    if (b.comments && b.comments.length > 0) {
      const open = b.comments.filter((c) => !c.resolved);
      for (const c of open) {
        children.push(
          new Paragraph({
            indent: { left: 280 },
            children: [new TextRun({ text: `Comment: ${c.text}`, italics: true, color: '6C6458', size: 18, font: bodyFont })],
            spacing: { after: 60 },
          })
        );
      }
    }
  }

  const doc = new Document({
    creator: 'ZiinK Studio',
    title: page.title || 'Untitled Page',
    description: page.course ? `Course: ${page.course}` : 'Exported from ZiinK Studio',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: page.pageMargins === 'narrow' ? 720 : page.pageMargins === 'wide' ? 1440 : 1080,
              bottom: page.pageMargins === 'narrow' ? 720 : page.pageMargins === 'wide' ? 1440 : 1080,
              left: page.pageMargins === 'narrow' ? 720 : page.pageMargins === 'wide' ? 1440 : 1080,
              right: page.pageMargins === 'narrow' ? 720 : page.pageMargins === 'wide' ? 1440 : 1080,
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function exportNotePage(page: Page, format: NoteExportFormat): Promise<void> {
  const base = slugifyFileName(page.title);
  if (format === 'docx') {
    const blob = await buildDocxBlob(page);
    triggerDownload(blob, `${base}.docx`);
    return;
  }
  if (format === 'html') {
    triggerDownload(new Blob([serializePageToHtml(page)], { type: 'text/html;charset=utf-8' }), `${base}.html`);
    return;
  }
  if (format === 'md') {
    triggerDownload(
      new Blob([serializePageToMarkdown(page, true)], { type: 'text/markdown;charset=utf-8' }),
      `${base}.md`
    );
    return;
  }
  if (format === 'txt') {
    triggerDownload(new Blob([serializePageToPlainText(page)], { type: 'text/plain;charset=utf-8' }), `${base}.txt`);
    return;
  }
  if (format === 'rtf') {
    triggerDownload(new Blob([serializePageToRtf(page)], { type: 'application/rtf;charset=utf-8' }), `${base}.rtf`);
    return;
  }
  if (format === 'json') {
    triggerDownload(
      new Blob([JSON.stringify(page, null, 2)], { type: 'application/json;charset=utf-8' }),
      `${base}.json`
    );
  }
}

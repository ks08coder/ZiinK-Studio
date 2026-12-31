import React, { useState } from 'react';
import type { CitationRef } from '../types/domain';
import { CitationPopover } from './CitationPopover';

interface MarkdownViewProps {
  content: string;
  citations?: CitationRef[];
  onCitationClick?: (citation: CitationRef, indexNumber?: number) => void;
  onWikiLinkClick?: (title: string) => void;
  onTagClick?: (tag: string) => void;
  onOpenSources?: (citation: CitationRef) => void;
}

function renderInline(
  text: string,
  citations: CitationRef[] | undefined,
  onCite: (citation: CitationRef, idxNum: number) => void,
  onWikiLinkClick?: (title: string) => void,
  onTagClick?: (tag: string) => void
): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\[[^\]]+\]\]|\[\d+\]|(?<=^|\s)#[a-zA-Z0-9_-]+)/g);
  return tokens.map((tok, i) => {
    if (!tok) return null;
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-neutral-900 dark:text-neutral-100">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={i} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 text-[11.5px] font-mono rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 border border-neutral-200/70 dark:border-neutral-700/70"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    const wikiMatch = tok.match(/^\[\[([^\]]+)\]\]$/);
    if (wikiMatch) {
      const target = wikiMatch[1].trim();
      return (
        <button
          key={i}
          type="button"
          onClick={() => onWikiLinkClick?.(target)}
          title={`Jump to "${target}"`}
          className="inline-flex items-center mx-0.5 px-1.5 py-0.2 rounded-md text-[12px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 active:scale-[0.97] transition-all cursor-pointer"
        >
          {target}
        </button>
      );
    }
    if (/^#[a-zA-Z0-9_-]+$/.test(tok) && onTagClick) {
      return (
        <button
          key={i}
          type="button"
          onClick={() => onTagClick(tok)}
          title={`Search ${tok}`}
          className="inline-flex items-center px-1 rounded text-[12px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer transition-colors"
        >
          {tok}
        </button>
      );
    }
    const citeMatch = tok.match(/^\[(\d+)\]$/);
    if (citeMatch && citations && citations.length > 0) {
      const idxNum = Number(citeMatch[1]);
      const ref = citations[idxNum - 1];
      if (ref) {
        return (
          <button
            key={i}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCite(ref, idxNum);
            }}
            title={`${ref.sourceTitle} · ${ref.location} — Click to preview excerpt`}
            className="inline-flex items-center justify-center min-w-[20px] h-[18px] mx-0.5 px-1 rounded-md text-[10.5px] font-mono tabular-nums font-semibold bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/80 hover:bg-blue-600 hover:text-white hover:border-blue-600 dark:hover:bg-blue-500 active:scale-95 transition-all cursor-pointer align-baseline shadow-2xs"
          >
            {idxNum}
          </button>
        );
      }
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

export const MarkdownView: React.FC<MarkdownViewProps> = ({
  content,
  citations,
  onCitationClick,
  onWikiLinkClick,
  onTagClick,
  onOpenSources,
}) => {
  const [activeCite, setActiveCite] = useState<{ citation: CitationRef; indexNumber: number } | null>(null);

  const handleCite = (citation: CitationRef, indexNumber: number) => {
    if (onCitationClick) {
      onCitationClick(citation, indexNumber);
    } else {
      setActiveCite({ citation, indexNumber });
    }
  };

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      elements.push(
        <pre
          key={`code-${i}`}
          className="my-2.5 p-3 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 overflow-x-auto text-xs font-mono text-neutral-800 dark:text-neutral-200"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      i++;
      continue;
    }

    // Markdown table
    if (line.trim().startsWith('|') && i + 1 < lines.length && lines[i + 1].includes('---')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i]);
        i++;
      }
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(tableLines[0]);
      const rows = tableLines.slice(2).map(parseRow);
      elements.push(
        <div key={`tbl-${i}`} className="my-3 overflow-x-auto border border-neutral-200 dark:border-neutral-800 rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-neutral-50 dark:bg-neutral-800/70">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3 py-2 font-semibold text-neutral-800 dark:text-neutral-100 border-b border-neutral-200 dark:border-neutral-700">
                    {renderInline(h, citations, handleCite, onWikiLinkClick, onTagClick)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b last:border-b-0 border-neutral-100 dark:border-neutral-800">
                  {r.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-neutral-700 dark:text-neutral-300 align-top">
                      {renderInline(cell, citations, handleCite, onWikiLinkClick, onTagClick)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2];
      const cls =
        level === 1
          ? 'text-base font-display font-semibold mt-4 mb-1.5 text-neutral-900 dark:text-neutral-50'
          : level === 2
          ? 'text-sm font-display font-semibold mt-3.5 mb-1 text-neutral-900 dark:text-neutral-100'
          : 'text-[13px] font-semibold mt-2.5 mb-1 text-neutral-800 dark:text-neutral-200';
      elements.push(
        <div key={`h-${i}`} className={cls}>
          {renderInline(text, citations, handleCite, onWikiLinkClick, onTagClick)}
        </div>
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(line.trim())) {
      elements.push(<hr key={`hr-${i}`} className="my-3 border-neutral-200 dark:border-neutral-800" />);
      i++;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const q = line.trim().replace(/^>\s?/, '');
      elements.push(
        <div
          key={`q-${i}`}
          className="my-2 px-3 py-2 rounded-md bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 text-[13px] text-neutral-700 dark:text-neutral-300"
        >
          {renderInline(q, citations, handleCite, onWikiLinkClick, onTagClick)}
        </div>
      );
      i++;
      continue;
    }

    // Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="my-1.5 pl-4 space-y-1 list-disc text-[13px] text-neutral-700 dark:text-neutral-300">
          {items.map((it, ii) => (
            <li key={ii}>{renderInline(it, citations, handleCite, onWikiLinkClick, onTagClick)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      elements.push(
        <ol key={`ol-${i}`} className="my-1.5 pl-4 space-y-1 list-decimal text-[13px] text-neutral-700 dark:text-neutral-300">
          {items.map((it, ii) => (
            <li key={ii}>{renderInline(it, citations, handleCite, onWikiLinkClick, onTagClick)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    elements.push(
      <p key={`p-${i}`} className="my-1.5 text-[13px] leading-relaxed text-neutral-700 dark:text-neutral-300">
        {renderInline(line, citations, handleCite, onWikiLinkClick, onTagClick)}
      </p>
    );
    i++;
  }

  return (
    <div className="space-y-0.5">
      {elements}
      {activeCite && (
        <CitationPopover
          citation={activeCite.citation}
          indexNumber={activeCite.indexNumber}
          onClose={() => setActiveCite(null)}
          onOpenSources={onOpenSources}
        />
      )}
    </div>
  );
};

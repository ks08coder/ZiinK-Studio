import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  ClipboardCopy,
  ClipboardPaste,
  Code2,
  Columns2,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  Minus,
  PenLine,
  Quote,
  Scissors,
  Sparkles,
  Strikethrough,
  Table2,
  TextSelect,
} from 'lucide-react';
import type { NoteBlock, Source } from '../types/domain';
import { uid } from '../services/storage';
import {
  applySmartSuggestionAtCursor,
  getSmartAutocomplete,
  type SmartSuggestion,
} from '../services/autocomplete';
import { appendContinuationSafely } from '../engine/zinkCoreV2/generators';
import { callZinkCoreV2Ask } from '../services/aiClient';
import { RequestRaceGuard, defaultZinkCoreAi } from '@zink/core-ai';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { EditorScopePill } from './EditorScopePill';

/** Convert existing NoteBlocks into clean editable Markdown for Flow mode. */
export function blocksToFlowMarkdown(blocks: NoteBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case 'h1': parts.push(`# ${b.content}`); break;
      case 'h2': parts.push(`## ${b.content}`); break;
      case 'h3': parts.push(`### ${b.content}`); break;
      case 'h4': parts.push(`#### ${b.content}`); break;
      case 'bullet': parts.push(`- ${b.content}`); break;
      case 'numbered': parts.push(`1. ${b.content}`); break;
      case 'todo': parts.push(`- [${b.checked ? 'x' : ' '}] ${b.content}`); break;
      case 'quote': parts.push(b.content.split('\n').map((l) => `> ${l}`).join('\n')); break;
      case 'callout': parts.push(`> [!${(b.meta?.calloutTone || 'info').toUpperCase()}] ${b.content}`); break;
      case 'code': parts.push(`\`\`\`${b.meta?.codeLang || ''}\n${b.content}\n\`\`\``); break;
      case 'equation': parts.push(`$$\n${b.content}\n$$`); break;
      case 'divider': parts.push('---'); break;
      case 'toggle': parts.push(`> ▸ ${b.content}\n${b.meta?.toggleBody || ''}`); break;
      case 'table':
        if (b.rows && b.rows.length > 0) {
          parts.push([
            `| ${b.rows[0].join(' | ')} |`,
            `| ${b.rows[0].map(() => '---').join(' | ')} |`,
            ...b.rows.slice(1).map((r) => `| ${r.join(' | ')} |`),
          ].join('\n'));
        }
        break;
      case 'columns':
        parts.push([b.meta?.leftCol, b.meta?.rightCol].filter(Boolean).join('\n\n'));
        break;
      case 'progress':
        parts.push(`**${b.content || 'Progress'}:** ${b.meta?.progress ?? 0}%`);
        break;
      default:
        parts.push(b.content);
    }
  }
  return parts.join('\n\n').replace(/\n{3,}/g, '\n\n');
}

/** Parse continuous Markdown text cleanly back into NoteBlock[] with zero data loss. */
export function flowMarkdownToBlocks(md: string): NoteBlock[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks: NoteBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ id: uid('blk'), type: 'code', content: codeLines.join('\n'), meta: { codeLang: lang || 'text' } });
      i += 1;
      continue;
    }

    // Display equation $$...$$
    if (trimmed === '$$') {
      const eqLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== '$$') {
        eqLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ id: uid('blk'), type: 'equation', content: eqLines.join('\n') });
      i += 1;
      continue;
    }

    // Divider
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ id: uid('blk'), type: 'divider', content: '' });
      i += 1;
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({ id: uid('blk'), type: `h${level}`, content: hMatch[2] });
      i += 1;
      continue;
    }

    // Table
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const rowStr = lines[i].trim();
        if (!/^\|[\s:|-]+\|$/.test(rowStr)) {
          rows.push(
            rowStr
              .slice(1, -1)
              .split('|')
              .map((c) => c.trim())
          );
        }
        i += 1;
      }
      if (rows.length > 0) {
        blocks.push({ id: uid('blk'), type: 'table', content: '', rows });
      }
      continue;
    }

    // Todo checkbox
    const todoMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s*(.*)$/);
    if (todoMatch) {
      blocks.push({ id: uid('blk'), type: 'todo', checked: todoMatch[1].toLowerCase() === 'x', content: todoMatch[2] });
      i += 1;
      continue;
    }

    // Bullet
    if (/^[-*+]\s+/.test(trimmed)) {
      blocks.push({ id: uid('blk'), type: 'bullet', content: trimmed.replace(/^[-*+]\s+/, '') });
      i += 1;
      continue;
    }

    // Numbered
    if (/^\d+\.\s+/.test(trimmed)) {
      blocks.push({ id: uid('blk'), type: 'numbered', content: trimmed.replace(/^\d+\.\s+/, '') });
      i += 1;
      continue;
    }

    // Callout / Quote
    if (trimmed.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const joined = qLines.join('\n');
      const calloutMatch = joined.match(/^\[!(INFO|TIP|WARNING|DEFINITION)\]\s*([\s\S]*)$/i);
      if (calloutMatch) {
        blocks.push({
          id: uid('blk'),
          type: 'callout',
          content: calloutMatch[2].trim(),
          meta: { calloutTone: calloutMatch[1].toLowerCase() as 'info' | 'tip' | 'warning' | 'definition' },
        });
      } else {
        blocks.push({ id: uid('blk'), type: 'quote', content: joined });
      }
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const paraLines: string[] = [raw];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s|[-*+]\s|\d+\.\s|>|```|\$\$|\|)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ id: uid('blk'), type: 'paragraph', content: paraLines.join('\n') });
  }

  return blocks.length > 0 ? blocks : [{ id: uid('blk'), type: 'paragraph', content: '' }];
}

/** Safe React inline formatter (zero dangerouslySetInnerHTML). */
function renderInline(text: string): React.ReactNode[] {
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|~~[^~]+~~|==[^=]+==|\[\[[^\]]+\]\])/g;
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) nodes.push(<strong key={key++} className="font-semibold">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('*')) nodes.push(<em key={key++}>{tok.slice(1, -1)}</em>);
    else if (tok.startsWith('`')) nodes.push(<code key={key++} className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono text-[0.9em]">{tok.slice(1, -1)}</code>);
    else if (tok.startsWith('~~')) nodes.push(<s key={key++} className="opacity-65">{tok.slice(2, -2)}</s>);
    else if (tok.startsWith('==')) nodes.push(<mark key={key++} className="bg-amber-300/45 dark:bg-amber-500/35 px-0.5 rounded">{tok.slice(2, -2)}</mark>);
    else if (tok.startsWith('[[')) nodes.push(<span key={key++} className="zk-accent-text underline decoration-dotted">{tok.slice(2, -2)}</span>);
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

interface FlowMarkdownEditorProps {
  value: string;
  onChange: (nextMd: string) => void;
  corpus?: string[];
  sources?: Source[];
  smallText?: boolean;
  lineSpacingClass?: string;
  onNotify?: (msg: string, tone?: 'info' | 'error') => void;
}

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement || null;
  while (node && node !== document.body && node !== document.documentElement) {
    const cs = window.getComputedStyle(node);
    const oy = cs.overflowY;
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && node.scrollHeight > node.clientHeight + 2) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export const FlowMarkdownEditor: React.FC<FlowMarkdownEditorProps> = ({
  value,
  onChange,
  corpus = [],
  sources = [],
  smallText = false,
  lineSpacingClass = 'leading-relaxed',
  onNotify,
}) => {
  const [pane, setPane] = useState<'write' | 'split' | 'preview'>('write');
  const [activeSugIdx, setActiveSugIdx] = useState(0);
  const [cursorPos, setCursorPos] = useState<number>(value.length);
  const [ghostDismissedKey, setGhostDismissedKey] = useState<string>('');
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [answeringInline, setAnsweringInline] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const raceGuardRef = useRef<RequestRaceGuard | null>(null);
  if (!raceGuardRef.current) raceGuardRef.current = new RequestRaceGuard();
  const pendingSelectionRef = useRef<{ start: number; end: number; scrollTop: number; winY: number } | null>(null);

  const captureScroll = useCallback(() => {
    const sp = findScrollParent(taRef.current);
    return {
      sp,
      scrollTop: sp ? sp.scrollTop : 0,
      winY: window.scrollY,
    };
  }, []);

  const restoreScroll = useCallback((scrollTop: number, winY: number) => {
    const sp = findScrollParent(taRef.current);
    if (sp && Math.abs(sp.scrollTop - scrollTop) > 1) {
      sp.scrollTop = scrollTop;
    }
    if (Math.abs(window.scrollY - winY) > 1) {
      window.scrollTo({ top: winY, behavior: 'auto' });
    }
  }, []);

  // Seamless auto-expanding sheet height with STRICT scroll-position preservation.
  // Never jumps or scrolls to the bottom when typing, deleting, or inserting text.
  useLayoutEffect(() => {
    const el = taRef.current;
    if (!el || pane === 'preview') return;

    const { sp, scrollTop, winY } = captureScroll();
    const prevHeight = el.getBoundingClientRect().height;

    el.style.height = 'auto';
    const nextHeight = Math.max(380, el.scrollHeight + 8);
    el.style.height = `${Math.abs(nextHeight - prevHeight) > 2 || !prevHeight ? nextHeight : prevHeight}px`;

    // Synchronously restore scroll position so the browser never clamps/jumps during resize
    if (sp && Math.abs(sp.scrollTop - scrollTop) > 1) {
      sp.scrollTop = scrollTop;
    }
    if (Math.abs(window.scrollY - winY) > 1) {
      window.scrollTo({ top: winY, behavior: 'auto' });
    }

    // Apply any queued cursor restoration without scrolling to the end
    const pending = pendingSelectionRef.current;
    if (pending) {
      pendingSelectionRef.current = null;
      el.focus({ preventScroll: true });
      el.setSelectionRange(pending.start, pending.end);
      restoreScroll(pending.scrollTop, pending.winY);
    }
  }, [value, pane, smallText, lineSpacingClass, captureScroll, restoreScroll]);

  const safeCursor = Math.max(0, Math.min(value.length, cursorPos));
  const beforeCursor = value.slice(0, safeCursor);

  // Merge live ordered tokens from the active Flow draft with cross-note corpus
  // so next-word bigram and frequency suggestions respond immediately as you write.
  const liveCorpus = useMemo(() => {
    const localTokens = value
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && t.length <= 40);
    return localTokens.length > 0 ? [...localTokens, ...corpus] : corpus;
  }, [value, corpus]);

  const suggestions = useMemo<SmartSuggestion[]>(
    () => getSmartAutocomplete(beforeCursor, liveCorpus),
    [beforeCursor, liveCorpus]
  );
  const boundedIdx = suggestions.length > 0 ? Math.min(activeSugIdx, suggestions.length - 1) : 0;

  // Compute subtle inline ghost-text preview when cursor sits at end of line (zero API latency)
  const ghostText = useMemo(() => {
    if (pane === 'preview') return '';
    const afterCursor = value.slice(safeCursor);
    // Only show ghost text at the end of the current line so it never collides with text to the right
    if (afterCursor.length > 0 && afterCursor[0] !== '\n') return '';
    const lineStart = beforeCursor.lastIndexOf('\n') + 1;
    const activeLine = beforeCursor.slice(lineStart);
    if (activeLine.trim().length < 5) return '';
    const dismissKey = `${safeCursor}:${activeLine}`;
    if (ghostDismissedKey === dismissKey) return '';
    const contRes = defaultZinkCoreAi.continueText({ text: beforeCursor, noteContext: value });
    const cont = contRes.routedToAsk ? '' : contRes.completion;
    if (!cont || cont.includes('\n')) return '';
    const needsSpace = beforeCursor.length > 0 && !/\s$/.test(beforeCursor) && !/^[.,!?;:—-]/.test(cont);
    const preview = `${needsSpace ? ' ' : ''}${cont}`;
    return preview.length <= 96 ? preview : '';
  }, [pane, value, safeCursor, beforeCursor, ghostDismissedKey]);

  const acceptGhostText = () => {
    if (!ghostText) return;
    const el = taRef.current;
    const livePos = el?.selectionEnd ?? safeCursor;
    const head = value.slice(0, livePos);
    const tail = value.slice(livePos);
    const contRes = defaultZinkCoreAi.continueText({ text: head, noteContext: value });
    const cont = contRes.routedToAsk ? '' : contRes.completion;
    if (!cont.trim()) return;
    const mergedBefore = appendContinuationSafely(head, cont);
    const next = tail ? `${mergedBefore}${/^\s/.test(tail) ? '' : ' '}${tail}` : mergedBefore;
    applyEdit(next, mergedBefore.length, mergedBefore.length);
  };

  const syncCursor = (target: HTMLTextAreaElement | null) => {
    if (!target) return;
    const pos = target.selectionEnd ?? target.value.length;
    setCursorPos((prev) => (prev === pos ? prev : pos));
  };

  const applyEdit = (nextText: string, selStart: number, selEnd = selStart) => {
    const { scrollTop, winY } = captureScroll();
    pendingSelectionRef.current = { start: selStart, end: selEnd, scrollTop, winY };
    setCursorPos(selEnd);
    setActiveSugIdx(0);
    onChange(nextText);
  };

  const wrapSelection = (before: string, after = before, placeholder = 'text') => {
    const el = taRef.current;
    if (!el) return;
    const start = el.selectionStart ?? safeCursor;
    const end = el.selectionEnd ?? safeCursor;
    const selected = value.slice(start, end) || placeholder;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    applyEdit(next, start + before.length, start + before.length + selected.length);
  };

  const insertLinePrefix = (prefix: string) => {
    const el = taRef.current;
    if (!el) return;
    const start = el.selectionStart ?? safeCursor;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const next = value.slice(0, lineStart) + prefix + value.slice(lineStart);
    applyEdit(next, start + prefix.length, start + prefix.length);
  };

  const insertSnippetAtCursor = (snippet: string) => {
    const el = taRef.current;
    const start = el?.selectionStart ?? safeCursor;
    const end = el?.selectionEnd ?? safeCursor;
    const next = value.slice(0, start) + snippet + value.slice(end);
    applyEdit(next, start + snippet.length, start + snippet.length);
  };

  const applySuggestion = (sug: SmartSuggestion) => {
    const el = taRef.current;
    const livePos = el?.selectionEnd ?? safeCursor;
    const { text: next, cursor } = applySmartSuggestionAtCursor(value, livePos, sug);
    applyEdit(next, cursor, cursor);
  };

  const handleInstantContinue = async () => {
    const el = taRef.current;
    const livePos = el?.selectionEnd ?? safeCursor;
    const head = value.slice(0, livePos);
    const tail = value.slice(livePos);

    if (!head.trim()) {
      onNotify?.('Type a few words first so ZiinK AI knows what to continue.', 'error');
      return;
    }

    const contRes = defaultZinkCoreAi.continueText({
      text: head,
      noteContext: value,
      noteId: 'flow',
      blockId: 'cursor',
      cursorOffset: livePos,
    });
    if (contRes.routedToAsk || !contRes.completion.trim()) {
      if (answeringInline) return;
      const lineStart = head.lastIndexOf('\n') + 1;
      const activeQuestion = head.slice(lineStart).replace(/^\s*(\/ask|\?\?|\/answer)\s*/i, '').trim() || head.trim();
      const handle = raceGuardRef.current!.begin({ noteId: 'flow', blockId: String(livePos) });
      setAnsweringInline(true);
      onNotify?.('Question detected — answering inline from your note & sources…');
      try {
        const askRes = await callZinkCoreV2Ask({
          question: activeQuestion,
          sources,
          noteContext: value,
          strictSourcesOnly: false,
          allowCloudEscalation: false,
          allowWebSearch: false,
          signal: handle.signal,
        });
        if (!handle.isCurrent({ noteId: 'flow', blockId: String(livePos) })) return;
        const formatted = `\n\n> **ZiinK AI:** ${askRes.answer.trim().replace(/\n/g, '\n> ')}\n`;
        const mergedHead = `${head.trimEnd()}${formatted}`;
        const next = tail ? `${mergedHead}\n${tail.replace(/^\n+/, '')}` : mergedHead;
        applyEdit(next, mergedHead.length, mergedHead.length);
        onNotify?.(
          askRes.citations.length > 0
            ? `Answered inline with ${askRes.citations.length} citation(s) (Ctrl+Z to undo).`
            : 'Inserted inline AI answer (Ctrl+Z to undo).'
        );
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) return;
        onNotify?.(err instanceof Error ? err.message : 'Could not answer question inline.', 'error');
      } finally {
        if (raceGuardRef.current?.getCurrentVersion() === handle.requestVersion) {
          setAnsweringInline(false);
        }
      }
      return;
    }

    const mergedBefore = appendContinuationSafely(head, contRes.completion);
    const next = tail
      ? `${mergedBefore}${/^\s/.test(tail) ? '' : ' '}${tail}`
      : mergedBefore;
    applyEdit(next, mergedBefore.length, mergedBefore.length);
    const metaParts = [contRes.winnerSource || 'local', `${contRes.latencyMs}ms`];
    if ((contRes.echoFilteredCount || 0) > 0) metaParts.push(`${contRes.echoFilteredCount} filtered`);
    if (contRes.escalatedTier === 'stronger') metaParts.push('review recommended');
    onNotify?.(`Continued (${metaParts.join(' · ')}) — Ctrl+Z to undo.`);
  };

  const handleCopy = async () => {
    const el = taRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selected = value.slice(start, end) || value;
    try {
      await navigator.clipboard.writeText(selected);
      onNotify?.(end > start ? 'Copied selection.' : 'Copied note text.');
    } catch {
      onNotify?.('Clipboard unavailable — use Ctrl+C / Cmd+C.', 'error');
    }
  };

  const handleCut = async () => {
    const el = taRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (end <= start) return;
    try {
      await navigator.clipboard.writeText(value.slice(start, end));
    } catch {
      // still remove selection if clipboard API is blocked
    }
    const next = value.slice(0, start) + value.slice(end);
    applyEdit(next, start, start);
  };

  const handlePaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) insertSnippetAtCursor(clip);
    } catch {
      onNotify?.('Paste blocked by browser — use Ctrl+V / Cmd+V.', 'error');
    }
  };

  const previewBlocks = useMemo(() => (pane === 'write' ? [] : flowMarkdownToBlocks(value)), [value, pane]);

  const contextMenuItems = useMemo<ContextMenuItem[]>(() => {
    const el = taRef.current;
    const hasSelection = el ? (el.selectionEnd ?? 0) > (el.selectionStart ?? 0) : false;
    return [
      {
        id: 'ai-continue',
        label: 'AI Continue at cursor',
        icon: <Sparkles className="w-3.5 h-3.5 zk-accent-text" />,
        shortcut: 'Ctrl+↵ / Space',
        onSelect: handleInstantContinue,
      },
      {
        id: 'bold',
        label: 'Bold',
        icon: <Bold className="w-3.5 h-3.5" />,
        separatorBefore: true,
        onSelect: () => wrapSelection('**', '**', 'bold'),
      },
      {
        id: 'italic',
        label: 'Italic',
        icon: <Italic className="w-3.5 h-3.5" />,
        onSelect: () => wrapSelection('*', '*', 'italic'),
      },
      {
        id: 'highlight',
        label: 'Highlight',
        icon: <Highlighter className="w-3.5 h-3.5" />,
        onSelect: () => wrapSelection('==', '==', 'highlight'),
      },
      {
        id: 'code',
        label: 'Inline code',
        icon: <Code2 className="w-3.5 h-3.5" />,
        onSelect: () => wrapSelection('`', '`', 'code'),
      },
      {
        id: 'wikilink',
        label: 'WikiLink',
        icon: <Link2 className="w-3.5 h-3.5" />,
        onSelect: () => wrapSelection('[[', ']]', 'Page Title'),
      },
      {
        id: 'h2',
        label: 'Heading 2',
        icon: <Heading2 className="w-3.5 h-3.5" />,
        separatorBefore: true,
        onSelect: () => insertLinePrefix('## '),
      },
      {
        id: 'bullet',
        label: 'Bullet item',
        icon: <List className="w-3.5 h-3.5" />,
        onSelect: () => insertLinePrefix('- '),
      },
      {
        id: 'todo',
        label: 'Checklist item',
        icon: <CheckSquare className="w-3.5 h-3.5" />,
        onSelect: () => insertLinePrefix('- [ ] '),
      },
      {
        id: 'quote',
        label: 'Quote / Callout',
        icon: <Quote className="w-3.5 h-3.5" />,
        onSelect: () => insertLinePrefix('> '),
      },
      {
        id: 'cut',
        label: 'Cut',
        icon: <Scissors className="w-3.5 h-3.5" />,
        shortcut: 'Ctrl+X',
        disabled: !hasSelection,
        separatorBefore: true,
        onSelect: handleCut,
      },
      {
        id: 'copy',
        label: hasSelection ? 'Copy selection' : 'Copy all text',
        icon: <ClipboardCopy className="w-3.5 h-3.5" />,
        shortcut: 'Ctrl+C',
        onSelect: handleCopy,
      },
      {
        id: 'paste',
        label: 'Paste',
        icon: <ClipboardPaste className="w-3.5 h-3.5" />,
        shortcut: 'Ctrl+V',
        onSelect: handlePaste,
      },
      {
        id: 'select-all',
        label: 'Select all',
        icon: <TextSelect className="w-3.5 h-3.5" />,
        shortcut: 'Ctrl+A',
        onSelect: () => {
          const t = taRef.current;
          if (!t) return;
          t.focus({ preventScroll: true });
          t.select();
        },
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, safeCursor, ctxMenu]);

  return (
    <div className="space-y-3">
      {/* Whisper-quiet sticky inline controls + live autocomplete strip */}
      <div className="sticky top-0 z-10 zk-paper/95 backdrop-blur-xs -mx-1 px-1 pt-1 space-y-1.5 border-b zk-border-soft pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar min-w-0">
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertLinePrefix('# ')} title="Heading 1" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Heading1 className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertLinePrefix('## ')} title="Heading 2" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Heading2 className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertLinePrefix('### ')} title="Heading 3" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Heading3 className="w-3.5 h-3.5" /></button>
            <span className="mx-1 h-3.5 w-px bg-current opacity-15 shrink-0" />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrapSelection('**', '**', 'bold')} title="Bold" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Bold className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrapSelection('*', '*', 'italic')} title="Italic" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Italic className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrapSelection('~~', '~~', 'strike')} title="Strikethrough" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Strikethrough className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrapSelection('==', '==', 'highlight')} title="Highlight" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Highlighter className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrapSelection('`', '`', 'code')} title="Inline code" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Code2 className="w-3.5 h-3.5" /></button>
            <span className="mx-1 h-3.5 w-px bg-current opacity-15 shrink-0" />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertLinePrefix('- ')} title="Bullet list" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><List className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertLinePrefix('- [ ] ')} title="Checklist" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><CheckSquare className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertLinePrefix('> ')} title="Quote / Callout" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Quote className="w-3.5 h-3.5" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrapSelection('[[', ']]', 'Page Title')} title="WikiLink" className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"><Link2 className="w-3.5 h-3.5" /></button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippetAtCursor('\n\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n')}
              title="Insert table"
              className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"
            >
              <Table2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippetAtCursor('\n\n---\n\n')}
              title="Insert divider"
              className="p-1.5 rounded-md zk-hover zk-muted hover:text-inherit shrink-0"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <EditorScopePill className="hidden sm:inline-flex" />
            {pane !== 'preview' && (
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleInstantContinue();
                }}
                title="Instant AI Continue at cursor (Ctrl+Enter or Ctrl+Space)"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md zk-accent-soft zk-accent-text hover:opacity-90 font-medium transition-opacity"
              >
                <Sparkles className="w-3 h-3" />
                <span>Continue</span>
              </button>
            )}
            <div className="flex items-center gap-1 text-[11px]">
              {(
                [
                  { id: 'write', label: 'Write', icon: PenLine },
                  { id: 'split', label: 'Split', icon: Columns2 },
                  { id: 'preview', label: 'Read', icon: Eye },
                ] as const
              ).map((p) => {
                const Icon = p.icon;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPane(p.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors ${
                      pane === p.id
                        ? 'font-semibold zk-accent-text border-b-2 border-[var(--zk-accent)] rounded-b-none'
                        : 'zk-muted zk-hover'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Always-visible, calm cursor-aware Autocomplete Strip (zero popup jumping) */}
        {pane !== 'preview' && suggestions.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px] pt-0.5">
            <span className="text-[10px] zk-muted pr-1 shrink-0 hidden sm:inline">Tab ↵</span>
            {suggestions.slice(0, 6).map((s, idx) => (
              <button
                key={`${s.kind}-${s.label}-${idx}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applySuggestion(s);
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md transition-colors shrink-0 ${
                  idx === boundedIdx ? 'zk-accent-soft zk-accent-text font-medium' : 'zk-hover zk-muted'
                }`}
              >
                <span>{s.label}</span>
                {s.detail && <span className="text-[10px] opacity-65 hidden sm:inline">· {s.detail}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Seamless Borderless Manuscript Surface — zero dialog box, zero scrollbar, zero scroll-jump */}
      <div className={pane === 'split' ? 'grid grid-cols-1 md:grid-cols-2 gap-8 items-start' : ''}>
        {pane !== 'preview' && (
          <div className="relative min-h-[380px]">
            {/* Mirrored inline ghost-text layer (exact typography & wrapping parity) */}
            {ghostText && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 whitespace-pre-wrap break-words font-sans overflow-hidden ${lineSpacingClass} ${
                  smallText ? 'text-[13px]' : 'text-[15.5px]'
                }`}
              >
                <span className="text-transparent">{beforeCursor}</span>
                <span className="opacity-35 italic">{ghostText}</span>
                <span className="text-transparent">{value.slice(safeCursor)}</span>
              </div>
            )}
            <textarea
              ref={taRef}
              value={value}
              spellCheck
              onChange={(e) => {
                const nextPos = e.target.selectionEnd ?? e.target.value.length;
                setActiveSugIdx(0);
                setCursorPos(nextPos);
                onChange(e.target.value);
              }}
              onSelect={(e) => syncCursor(e.currentTarget)}
              onClick={(e) => syncCursor(e.currentTarget)}
              onKeyUp={(e) => syncCursor(e.currentTarget)}
              onFocus={(e) => syncCursor(e.currentTarget)}
              onContextMenu={(e) => {
                e.preventDefault();
                syncCursor(e.currentTarget);
                setCtxMenu({ x: e.clientX, y: e.clientY });
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && (e.code === 'Space' || e.key === 'Enter')) {
                  e.preventDefault();
                  handleInstantContinue();
                  return;
                }
                if (e.key === 'Escape' && ghostText) {
                  e.preventDefault();
                  const lineStart = beforeCursor.lastIndexOf('\n') + 1;
                  setGhostDismissedKey(`${safeCursor}:${beforeCursor.slice(lineStart)}`);
                  return;
                }
                if (e.key === 'Tab') {
                  if (suggestions.length > 0 && activeSugIdx > 0) {
                    e.preventDefault();
                    applySuggestion(suggestions[boundedIdx]);
                    return;
                  }
                  if (ghostText) {
                    e.preventDefault();
                    acceptGhostText();
                    return;
                  }
                  if (suggestions.length > 0) {
                    e.preventDefault();
                    applySuggestion(suggestions[boundedIdx]);
                  }
                } else if (suggestions.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                  if (e.altKey) {
                    e.preventDefault();
                    setActiveSugIdx((prev) =>
                      e.key === 'ArrowDown'
                        ? (prev + 1) % suggestions.length
                        : (prev - 1 + suggestions.length) % suggestions.length
                    );
                  }
                }
              }}
              placeholder={`Begin writing freely…\n\nPress Tab to accept inline ghost completions, Ctrl+Enter / Ctrl+Space for AI Continue, or right-click for actions.\nSupports **bold**, *italic*, ==highlight==, [[WikiLinks]], checklists (- [ ]), tables, code blocks, math (15% of 240), and macros (;today, ;hi, ;email).`}
              className={`relative z-[1] w-full min-h-[380px] bg-transparent border-0 shadow-none p-0 outline-none focus:outline-none focus-visible:outline-none resize-none overflow-hidden ${lineSpacingClass} ${
                smallText ? 'text-[13px]' : 'text-[15.5px]'
              } font-sans placeholder:opacity-40`}
            />
          </div>
        )}

        {ctxMenu && (
          <ContextMenu
            x={ctxMenu.x}
            y={ctxMenu.y}
            heading="Flow Editor"
            items={contextMenuItems}
            onClose={() => setCtxMenu(null)}
          />
        )}

        {pane !== 'write' && (
          <div
            className={`${
              pane === 'split' ? 'md:border-l zk-border-soft md:pl-8' : ''
            } min-h-[380px] space-y-3 ${smallText ? 'text-[13px]' : 'text-[15px]'} ${lineSpacingClass}`}
          >
            {previewBlocks.length === 0 ? (
              <p className="zk-muted italic">Start writing to see live formatted text…</p>
            ) : (
              previewBlocks.map((b) => {
                if (b.type === 'h1') return <h1 key={b.id} className="font-display text-2xl font-bold pt-2">{renderInline(b.content)}</h1>;
                if (b.type === 'h2') return <h2 key={b.id} className="font-display text-xl font-semibold pt-2">{renderInline(b.content)}</h2>;
                if (b.type === 'h3') return <h3 key={b.id} className="text-base font-semibold pt-1">{renderInline(b.content)}</h3>;
                if (b.type === 'h4') return <h4 key={b.id} className="text-xs font-semibold tracking-wide zk-muted">{renderInline(b.content)}</h4>;
                if (b.type === 'divider') return <hr key={b.id} className="zk-border-soft my-4" />;
                if (b.type === 'bullet') return <div key={b.id} className="flex gap-2.5 pl-2"><span className="zk-accent-text">•</span><span>{renderInline(b.content)}</span></div>;
                if (b.type === 'numbered') return <div key={b.id} className="pl-2">{renderInline(b.content)}</div>;
                if (b.type === 'todo') return <div key={b.id} className="flex items-center gap-2"><span>{b.checked ? '☑' : '☐'}</span><span className={b.checked ? 'line-through opacity-55' : ''}>{renderInline(b.content)}</span></div>;
                if (b.type === 'quote' || b.type === 'callout') {
                  return <blockquote key={b.id} className="rounded-lg border zk-border-soft zk-card px-4 py-2.5 zk-muted italic whitespace-pre-wrap">{renderInline(b.content)}</blockquote>;
                }
                if (b.type === 'code') return <pre key={b.id} className="p-3.5 rounded-lg bg-neutral-900 text-neutral-100 font-mono text-xs overflow-x-auto no-scrollbar"><code>{b.content}</code></pre>;
                if (b.type === 'equation') return <div key={b.id} className="py-2 border-y border-dashed zk-border-soft font-mono text-center">{b.content}</div>;
                if (b.type === 'table' && b.rows) {
                  return (
                    <div key={b.id} className="overflow-x-auto no-scrollbar">
                      <table className="w-full border-collapse text-xs">
                        <tbody>
                          {b.rows.map((r, ri) => (
                            <tr key={ri} className={ri === 0 ? 'font-semibold border-b-2 zk-border' : 'border-b zk-border-soft'}>
                              {r.map((c, ci) => <td key={ci} className="px-2.5 py-1.5">{renderInline(c)}</td>)}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }
                return <p key={b.id} className="whitespace-pre-wrap">{renderInline(b.content)}</p>;
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

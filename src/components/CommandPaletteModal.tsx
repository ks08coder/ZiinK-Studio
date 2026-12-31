import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Keyboard, Search, X } from 'lucide-react';

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  onRun: () => void;
}

interface CommandPaletteModalProps {
  mode: 'palette' | 'shortcuts';
  commands: PaletteCommand[];
  onSwitchMode: (mode: 'palette' | 'shortcuts') => void;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{ title: string; items: Array<{ keys: string; desc: string }> }> = [
  {
    title: 'Navigation, Focus & Recovery',
    items: [
      { keys: 'Cmd/Ctrl + K', desc: 'Open Command Palette (search any tool, editor, or plan)' },
      { keys: '?', desc: 'Open this Shortcut & Workflow Guide' },
      { keys: 'Cmd/Ctrl + Shift + T', desc: 'Reopen last closed tab (undo stack)' },
      { keys: 'Alt + S', desc: 'Toggle Quick Scratchpad (Text / Ink — persists in Focus Mode)' },
      { keys: 'Cmd/Ctrl + .  /  Shift + F', desc: 'Toggle True Focus Mode (hides bars, tabs & badges)' },
      { keys: 'Esc', desc: 'Exit True Focus Mode (when no dialog is open) or close modal' },
      { keys: 'F2', desc: 'Rename active tab' },
      { keys: '/?safe=1', desc: 'Reset transient panels & layout without touching saved notes' },
    ],
  },
  {
    title: 'Editor & Grounded AI (Intent-Gated)',
    items: [
      { keys: 'Ctrl/Cmd + Enter', desc: 'Instant AI Continue in Block & Flow editors (or Send in AI Chat)' },
      { keys: 'Ctrl/Cmd + Space', desc: 'Alternate shortcut for instant AI Continue at cursor' },
      { keys: 'Tab', desc: 'Accept inline suggestion or ghost-text completion' },
      { keys: '/ask  or  ??', desc: 'Example: "?? what is chemistry?" → grounded answer from your sources' },
      { keys: '= expr', desc: 'Example: "= (9.81 * 5^2) / 2" → instant local math evaluation' },
      { keys: '-> ai  or  ::', desc: 'Transform or tighten the selected sentence or clause' },
    ],
  },
  {
    title: 'Canvas & Geometry-Aware Smart Ink',
    items: [
      { keys: 'V / H / P / M / E', desc: 'Select / Pan / Pen / Highlighter / Eraser' },
      { keys: 'R / O / A / T / S', desc: 'Rect / Ellipse / Arrow / Text / Sticky' },
      { keys: '0° / 15° / 30° / 45° / 60° / 90°', desc: 'Corner & angle snapping + parallel / perpendicular right-angle markers' },
      { keys: 'G', desc: 'Toggle Snap-to-Grid' },
      { keys: 'Cmd/Ctrl + Z / Shift + Z', desc: 'Undo / Redo stroke or Keep Raw Ink after any snap' },
    ],
  },
  {
    title: 'Editors & Power User Add-Ons',
    items: [
      { keys: 'Word (.docx) Editor', desc: 'Original (read-only) vs Editable Copy, Diff, Bibliography & .docx export' },
      { keys: 'PDF Editor', desc: 'Original fingerprint lock, safe single-page Extract, redaction & signatures' },
      { keys: 'Power User Add-Ons', desc: 'Every regular feature is free forever; optional heavy Power User add-ons are Locked — Coming Soon' },
    ],
  },
];

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  mode,
  commands,
  onSwitchMode,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode === 'palette') {
      inputRef.current?.focus();
    }
  }, [mode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (mode === 'palette' && e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (mode === 'palette' && e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (mode === 'palette' && e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onRun();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, filtered, mode, onClose]);

  return (
    <div
      className="fixed inset-0 z-[95] flex items-start justify-center bg-black/45 backdrop-blur-xs pt-[10vh] px-3 zk-safe-top"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border zk-border zk-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={mode === 'palette' ? 'Command Palette' : 'Keyboard Shortcuts'}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b zk-border bg-[var(--zk-chrome)]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSwitchMode('palette')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                mode === 'palette' ? 'zk-accent-btn' : 'zk-muted zk-hover'
              }`}
            >
              <Command className="w-3.5 h-3.5" />
              Commands
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('shortcuts')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                mode === 'shortcuts' ? 'zk-accent-btn' : 'zk-muted zk-hover'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              Shortcuts
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close palette"
            className="p-1.5 rounded-lg zk-muted zk-hover zk-touch-target flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === 'palette' ? (
          <div>
            <div className="flex items-center gap-2 px-3.5 py-2.5 border-b zk-border-soft">
              <Search className="w-4 h-4 zk-muted shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search commands, views, tools, exports…"
                className="w-full bg-transparent text-sm focus:outline-none"
              />
            </div>
            <div className="max-h-[52vh] overflow-y-auto py-1.5">
              {filtered.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs zk-muted">
                  No matching commands for “{query}”.
                </div>
              ) : (
                filtered.map((cmd, idx) => (
                  <button
                    key={cmd.id}
                    type="button"
                    onClick={() => {
                      cmd.onRun();
                      onClose();
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                      idx === activeIndex ? 'zk-accent-soft' : 'zk-hover'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{cmd.label}</div>
                      <div className="text-[11px] zk-muted">{cmd.category}</div>
                    </div>
                    {cmd.shortcut && (
                      <kbd className="shrink-0 px-1.5 py-0.5 rounded border zk-border bg-[var(--zk-paper)] font-mono text-[10.5px] zk-muted">
                        {cmd.shortcut}
                      </kbd>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto p-4 space-y-4">
            {SHORTCUT_GROUPS.map((group) => (
              <div key={group.title} className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider zk-muted">
                  {group.title}
                </div>
                <div className="divide-y divide-[var(--zk-border-soft)] rounded-xl border zk-border bg-[var(--zk-paper)]">
                  {group.items.map((item) => (
                    <div key={item.keys} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                      <span>{item.desc}</span>
                      <kbd className="shrink-0 px-1.5 py-0.5 rounded border zk-border zk-card font-mono text-[10.5px] zk-muted whitespace-nowrap">
                        {item.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

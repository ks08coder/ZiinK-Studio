import React, { useState } from 'react';
import { ArrowRight, Inbox, Link2, Plus, Trash2, X } from 'lucide-react';
import { uid } from '../services/storage';

const INBOX_KEY = 'zink_quick_inbox_v1';

export interface QuickInboxItem {
  id: string;
  kind: 'note' | 'link' | 'clip';
  content: string;
  url?: string;
  createdAt: string;
}

function loadInbox(): QuickInboxItem[] {
  try {
    const raw = localStorage.getItem(INBOX_KEY);
    return raw ? (JSON.parse(raw) as QuickInboxItem[]) : [];
  } catch {
    return [];
  }
}

function saveInbox(items: QuickInboxItem[]) {
  try {
    localStorage.setItem(INBOX_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // ignore storage errors
  }
}

interface QuickInboxModalProps {
  onSendToActiveNote: (text: string) => void;
  onAddAsSource: (title: string, text: string, kind: 'paste' | 'url', url?: string) => void;
  onClose: () => void;
}

export const QuickInboxModal: React.FC<QuickInboxModalProps> = ({
  onSendToActiveNote,
  onAddAsSource,
  onClose,
}) => {
  const [items, setItems] = useState<QuickInboxItem[]>(() => loadInbox());
  const [draft, setDraft] = useState('');
  const [draftUrl, setDraftUrl] = useState('');

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    const url = draftUrl.trim();
    if (!text && !url) return;
    const safeUrl = url && /^https?:\/\//i.test(url) ? url : undefined;
    const item: QuickInboxItem = {
      id: uid('inb'),
      kind: safeUrl ? 'link' : text.length > 140 ? 'clip' : 'note',
      content: text || safeUrl || '',
      url: safeUrl,
      createdAt: new Date().toISOString(),
    };
    const next = [item, ...items];
    setItems(next);
    saveInbox(next);
    setDraft('');
    setDraftUrl('');
  };

  const removeItem = (id: string) => {
    const next = items.filter((i) => i.id !== id);
    setItems(next);
    saveInbox(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-2xl zk-paper border zk-border shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b zk-border zk-chrome shrink-0">
          <div className="flex items-center gap-2">
            <Inbox className="w-4 h-4 zk-accent-text" />
            <h2 className="font-display font-bold text-sm sm:text-base">Quick-Capture Inbox & Web Clipper</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg zk-hover">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-5 space-y-4 text-xs">
          <form onSubmit={addItem} className="rounded-xl border zk-border zk-card p-3 space-y-2.5">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              placeholder="Dump a quick thought, quote, excerpt, or reminder to organize later…"
              className="w-full bg-transparent outline-none resize-none text-xs"
            />
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t zk-border-soft">
              <div className="flex-1 min-w-[160px] flex items-center gap-1.5 rounded-lg border zk-border zk-paper px-2.5 py-1.5">
                <Link2 className="w-3.5 h-3.5 zk-muted shrink-0" />
                <input
                  type="url"
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  placeholder="Optional https:// URL"
                  className="w-full bg-transparent outline-none text-[11px]"
                />
              </div>
              <button type="submit" className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg zk-accent-btn font-semibold">
                <Plus className="w-3.5 h-3.5" />
                <span>Capture</span>
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <div className="font-semibold zk-muted">
              Waiting to be filed ({items.length})
            </div>
            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed zk-border p-6 text-center zk-muted">
                Your inbox is clear. Capture links or snippets anytime and route them to any book later.
              </div>
            ) : (
              items.map((item) => (
                <div key={item.id} className="rounded-xl border zk-border zk-card p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide zk-accent-text">
                      {item.kind} · {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="p-1 rounded zk-hover zk-muted hover:text-red-600"
                      aria-label="Delete inbox item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed">{item.content}</p>
                  {item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] zk-accent-text hover:underline truncate max-w-full"
                    >
                      <Link2 className="w-3 h-3 shrink-0" />
                      <span className="truncate">{item.url}</span>
                    </a>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSendToActiveNote(item.url ? `${item.content}\n${item.url}` : item.content);
                        removeItem(item.id);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md zk-accent-soft zk-accent-text font-medium hover:opacity-90"
                    >
                      <ArrowRight className="w-3 h-3" />
                      <span>Move to Note</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onAddAsSource(
                          item.content.slice(0, 48) || 'Clipped Item',
                          item.content,
                          item.url ? 'url' : 'paste',
                          item.url
                        );
                        removeItem(item.id);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border zk-border zk-paper zk-hover font-medium"
                    >
                      <span>Save as Source</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Move,
  Send,
  Trash2,
  Volume2,
  X,
  FilePlus,
  Layers,
  Paperclip,
  RotateCcw,
  Square,
  Zap,
} from 'lucide-react';
import type { ChatMessage, CitationRef, Source, WebCitationRef } from '../types/domain';
import { callZinkChat, callZinkCoreAsk, callZinkCoreFastChat, callZinkCoreV2Ask, flattenSelectedSources } from '../services/aiClient';
import { RequestRaceGuard, defaultZinkCoreAi, DEFAULT_SOLO_SCOPE } from '@zink/core-ai';
import { canUsePowerFeature } from '../services/entitlements';
import { NotifyInterestButton, PRO_LOCK_CODE } from './ComingSoonGate';
import { MarkdownView } from './MarkdownView';
import { CitationPopover } from './CitationPopover';
import { triggerFileDownload, uid } from '../services/storage';

export type ZinkChatMode = 'closed' | 'floating' | 'split';

interface ZinkAiChatProps {
  mode: ZinkChatMode;
  onChangeMode: (mode: ZinkChatMode) => void;
  messages: ChatMessage[];
  onUpdateMessages: (next: ChatMessage[]) => void;
  sources: Source[];
  noteContext: string;
  canvasContext: string;
  allowWebSearch: boolean;
  onToggleWebSearch: (allow: boolean) => void;
  onSendToNotes: (text: string, citations?: CitationRef[]) => void;
  onSendToCanvas: (text: string, citations?: CitationRef[]) => void;
  onOpenSources?: (citation?: CitationRef) => void;
  defaultEngine?: 'sovereign' | 'hybrid' | 'turbo' | 'core';
  activeNoteId?: string;
  activeNoteTitle?: string;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

export const ZinkAiChat: React.FC<ZinkAiChatProps> = ({
  mode,
  onChangeMode,
  messages,
  onUpdateMessages,
  sources,
  noteContext,
  canvasContext,
  allowWebSearch,
  onToggleWebSearch,
  onSendToNotes,
  onSendToCanvas,
  onOpenSources,
  defaultEngine = 'sovereign',
  activeNoteId = 'workspace',
  activeNoteTitle = 'Active Note',
  onNotify,
}) => {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [responseMode, setResponseMode] = useState<'balanced' | 'teach' | 'concise' | 'research' | 'exam'>('balanced');
  const cloudAiGate = canUsePowerFeature({
    feature: 'optional_cloud_ai_escalation',
    devPowerUnlocked: false,
  });
  const isEngineLocked = (id: 'sovereign' | 'hybrid' | 'turbo' | 'core' | 'fast') =>
    !cloudAiGate.allowed && (id === 'hybrid' || id === 'turbo' || id === 'core');

  const safeInitialEngine = isEngineLocked(defaultEngine) ? 'sovereign' : defaultEngine;
  const [engineMode, setEngineMode] = useState<'sovereign' | 'hybrid' | 'turbo' | 'core' | 'fast'>(safeInitialEngine);
  const [lockedNoticeEngine, setLockedNoticeEngine] = useState<string | null>(null);
  const [lastMeta, setLastMeta] = useState<{
    latencyMs?: number;
    cached?: boolean;
    followUps?: string[];
    routeLabel?: string;
    confidencePct?: number;
  }>({});
  const [focusedSourceId, setFocusedSourceId] = useState<string>('all');
  const [attachNoteCtx, setAttachNoteCtx] = useState(true);
  const [attachCanvasCtx, setAttachCanvasCtx] = useState(true);
  const [threadScope, setThreadScope] = useState<'note' | 'workspace'>('note');
  const [noteThreads, setNoteThreads] = useState<Record<string, ChatMessage[]>>({});
  const [lastUserPrompt, setLastUserPrompt] = useState<string>('');
  const raceGuardRef = useRef<RequestRaceGuard | null>(null);
  if (!raceGuardRef.current) raceGuardRef.current = new RequestRaceGuard();

  useEffect(() => {
    setEngineMode(isEngineLocked(defaultEngine) ? 'sovereign' : defaultEngine);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultEngine]);

  useEffect(() => {
    return () => {
      raceGuardRef.current?.cancelActive();
    };
  }, [activeNoteId]);

  useEffect(() => {
    const onResize = () => setIsNarrow(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeCite, setActiveCite] = useState<{ citation: CitationRef; indexNumber: number } | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 416) : 600,
    y: 72,
  }));
  const [isNarrow, setIsNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const activeMessages =
    threadScope === 'note' ? noteThreads[activeNoteId] ?? messages : messages;

  const setActiveMessages = (next: ChatMessage[]) => {
    if (threadScope === 'note') {
      setNoteThreads((prev) => ({ ...prev, [activeNoteId]: next }));
    }
    onUpdateMessages(next);
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages, busy, mode]);

  if (mode === 'closed') return null;

  const effectiveSources =
    focusedSourceId === 'all' ? sources : sources.filter((s) => s.id === focusedSourceId);
  const selectedSourcesCount = effectiveSources.filter((s) => s.selected && s.status !== 'error').length;

  const effectiveNoteCtx = attachNoteCtx ? noteContext : '';
  const effectiveCanvasCtx = attachCanvasCtx ? canvasContext : '';

  const handleStop = () => {
    raceGuardRef.current?.cancelActive();
    setBusy(false);
    onNotify('Cancelled pending AI request.');
  };

  const handleSend = async (overridePrompt?: string) => {
    const q = (overridePrompt ?? input).trim();
    if (!q || busy) return;
    if (!overridePrompt) setInput('');
    setLastUserPrompt(q);

    const handle = raceGuardRef.current!.begin({ noteId: activeNoteId });
    const userMsg: ChatMessage = {
      id: uid('msg'),
      role: 'user',
      text: q,
      createdAt: new Date().toISOString(),
    };
    const nextList = [...activeMessages, userMsg];
    setActiveMessages(nextList);
    setBusy(true);

    try {
      const started = performance.now();
      if (engineMode === 'sovereign') {
        const flat = flattenSelectedSources(effectiveSources);
        const docs = flat.map((s) => ({
          docId: s.sourceId,
          title: s.sourceTitle,
          version: 'v1',
          pageOrSection: s.location,
          text: s.text,
          aclTags: ['solo:local'],
        }));
        if (effectiveNoteCtx.trim()) {
          docs.push({
            docId: activeNoteId,
            title: activeNoteTitle,
            version: 'live',
            pageOrSection: 'Active Note',
            text: effectiveNoteCtx,
            aclTags: ['solo:local'],
          });
        }
        const res = defaultZinkCoreAi.askGrounded({
          question: q,
          documents: docs,
          scope: DEFAULT_SOLO_SCOPE,
        });
        if (!handle.isCurrent({ noteId: activeNoteId })) return;
        setLastMeta({
          latencyMs: res.latencyMs,
          cached: res.cacheHit,
          followUps: res.abstention.abstained
            ? ['Attach a PDF or DOCX source', 'Summarize active note', 'Explain step by step']
            : ['Find conflicts across versions', 'Quiz me on this', 'Summarize as bullets'],
          routeLabel: res.abstention.abstained ? `Abstained (${res.abstention.code || 'ZK-AI'})` : 'Local Sovereign (@zink/core-ai)',
          confidencePct: res.abstention.abstained ? 0 : 88,
        });
        const mappedCitations: CitationRef[] = res.citations.map((c) => ({
          sourceId: c.docId,
          sourceTitle: c.title,
          location: `${c.pageOrSection} · chars ${c.startOffset}-${c.endOffset}`,
          excerpt: c.excerpt,
        }));
        const aiMsg: ChatMessage = {
          id: uid('msg'),
          role: 'assistant',
          text: `${res.answer}\n\n> **@zink/core-ai · Local Sovereign** · Intent: \`${res.intent}\`${res.errorCode ? ` · Code: \`${res.errorCode}\`` : ''}${res.aclFilteredOutCount > 0 ? ` · ACL filtered: ${res.aclFilteredOutCount}` : ''}`,
          citations: mappedCitations,
          webCitations: [],
          usedWebSearch: false,
          createdAt: new Date().toISOString(),
        };
        setActiveMessages([...nextList, aiMsg]);
      } else if (engineMode === 'hybrid') {
        const res = await callZinkCoreV2Ask({
          question: q,
          sources: effectiveSources,
          noteContext: effectiveNoteCtx,
          allowCloudEscalation: true,
          allowWebSearch,
          responseMode,
          signal: handle.signal,
        });
        if (!handle.isCurrent({ noteId: activeNoteId })) return;
        const escalated = res.engine !== 'local_sovereign';
        setLastMeta({
          latencyMs: res.latencyMs,
          cached: res.cacheHit,
          followUps: res.followUps || [],
          routeLabel: escalated ? (res.engine === 'escalated_web' ? 'Escalated (Web)' : 'Escalated (Cloud)') : 'Local Sovereign',
          confidencePct: Math.round(res.confidence * 100),
        });
        const aiMsg: ChatMessage = {
          id: uid('msg'),
          role: 'assistant',
          text: `${res.answer}\n\n> **${escalated ? 'Escalated' : 'Local Sovereign'}** · ${res.routingReason}`,
          citations: res.citations || [],
          webCitations: res.webCitations || [],
          usedWebSearch: res.engine === 'escalated_web',
          createdAt: new Date().toISOString(),
        };
        setActiveMessages([...nextList, aiMsg]);
      } else if (engineMode === 'turbo') {
        const turboRes = await callZinkCoreFastChat({
          message: q,
          history: nextList.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          sources: effectiveSources,
          noteContext: effectiveNoteCtx,
          canvasContext: effectiveCanvasCtx,
          allowWebSearch,
          signal: handle.signal,
          userMemory: { stylePreference: responseMode },
        });
        if (!handle.isCurrent({ noteId: activeNoteId })) return;
        setLastMeta({
          latencyMs: turboRes.latencyMs,
          cached: turboRes.cached,
          followUps: turboRes.followUps || [],
        });
        const aiMsg: ChatMessage = {
          id: uid('msg'),
          role: 'assistant',
          text: turboRes.reply,
          citations: turboRes.citations || [],
          webCitations: turboRes.webCitations || [],
          usedWebSearch: turboRes.usedWebSearch,
          createdAt: new Date().toISOString(),
        };
        setActiveMessages([...nextList, aiMsg]);
      } else if (engineMode === 'core') {
        const coreRes = await callZinkCoreAsk({
          message: q,
          history: nextList.slice(-10).map((m) => ({ role: m.role, text: m.text })),
          sources: effectiveSources,
          noteContext: effectiveNoteCtx,
          canvasContext: effectiveCanvasCtx,
          allowWebSearch,
          responseMode,
          signal: handle.signal,
        });
        if (!handle.isCurrent({ noteId: activeNoteId })) return;
        setLastMeta({
          latencyMs: Math.round(performance.now() - started),
          cached: false,
          followUps: ['Find contradictions across sources', 'Quiz me on this', 'Summarize as bullets'],
        });
        const metaLines: string[] = [];
        metaLines.push(`> **ZiinK Core v1** · Confidence: **${coreRes.confidence.toUpperCase()}**${coreRes.reasoningSummary ? ` — ${coreRes.reasoningSummary}` : ''}`);
        if (coreRes.contradictionsNoted && coreRes.contradictionsNoted.length > 0) {
          metaLines.push(`> **Contradiction check:** ${coreRes.contradictionsNoted.join(' · ')}`);
        }
        const aiMsg: ChatMessage = {
          id: uid('msg'),
          role: 'assistant',
          text: `${coreRes.reply}\n\n${metaLines.join('\n')}`,
          citations: coreRes.citations || [],
          webCitations: coreRes.webCitations || [],
          usedWebSearch: coreRes.usedWebSearch,
          createdAt: new Date().toISOString(),
        };
        setActiveMessages([...nextList, aiMsg]);
      } else {
        const res = await callZinkChat({
          message: q,
          history: nextList.slice(-10).map((m) => ({ role: m.role, text: m.text })),
          sources: effectiveSources,
          noteContext: effectiveNoteCtx,
          canvasContext: effectiveCanvasCtx,
          allowWebSearch,
          responseMode,
          signal: handle.signal,
        });
        if (!handle.isCurrent({ noteId: activeNoteId })) return;
        setLastMeta({
          latencyMs: Math.round(performance.now() - started),
          cached: false,
          followUps: ['Explain simpler', 'Give 3 exam questions', 'Compare pros & cons'],
        });
        const aiMsg: ChatMessage = {
          id: uid('msg'),
          role: 'assistant',
          text: res.reply,
          citations: res.citations || [],
          webCitations: res.webCitations || [],
          usedWebSearch: res.usedWebSearch,
          createdAt: new Date().toISOString(),
        };
        setActiveMessages([...nextList, aiMsg]);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || String(err).includes('ZK-AI-STALE-ABORTED')) return;
      onNotify(err instanceof Error ? err.message : 'ZiinK AI chat request failed.', 'error');
    } finally {
      if (raceGuardRef.current?.getCurrentVersion() === handle.requestVersion) {
        setBusy(false);
      }
    }
  };

  const handleSpeak = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify('Speech synthesis unavailable in this browser.', 'error');
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[#*_`[\]]/g, '').slice(0, 1200));
    u.rate = 1.02;
    window.speechSynthesis.speak(u);
    onNotify('Reading reply aloud…');
  };

  const handleExportThread = () => {
    if (activeMessages.length === 0) return;
    const md = activeMessages
      .map((m) => `### ${m.role === 'user' ? 'Question' : 'ZiinK AI'}\n\n${m.text}`)
      .join('\n\n---\n\n');
    onSendToNotes(md);
    onNotify('Exported chat thread to Notes (Undo restores previous note state).');
  };

  const handleDownloadThreadMd = () => {
    if (activeMessages.length === 0) return;
    const md = [
      `# ZiinK AI Thread — ${threadScope === 'note' ? activeNoteTitle : 'Workspace'}`,
      `Exported: ${new Date().toISOString()}`,
      '',
      ...activeMessages.map((m) => `### ${m.role === 'user' ? 'You' : 'ZiinK AI'}\n\n${m.text}`),
    ].join('\n\n---\n\n');
    triggerFileDownload(`zink-ai-${activeNoteId.slice(0, 12)}.md`, md, 'text/markdown;charset=utf-8');
    onNotify('Downloaded chat thread as Markdown.');
  };

  const startDrag = (e: React.PointerEvent) => {
    if (mode !== 'floating' || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
  };

  const onDrag = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const maxX = Math.max(12, window.innerWidth - 360);
    const maxY = Math.max(12, window.innerHeight - 120);
    setPos({
      x: Math.min(maxX, Math.max(8, dragRef.current.ox + (e.clientX - dragRef.current.sx))),
      y: Math.min(maxY, Math.max(52, dragRef.current.oy + (e.clientY - dragRef.current.sy))),
    });
  };

  const panelBody = (
    <div
      className={`flex flex-col zk-sidebar text-neutral-900 dark:text-neutral-100 ${
        mode === 'floating'
          ? `rounded-2xl border border-neutral-200 dark:border-neutral-700 shadow-2xl overflow-hidden w-full sm:w-[388px] ${
              minimized ? 'h-auto' : 'h-[min(560px,calc(100dvh-96px))]'
            }`
          : 'h-full w-full sm:w-[360px] xl:w-[390px] border-l zk-border'
      }`}
    >
      {/* Header */}
      <div
        onPointerDown={startDrag}
        onPointerMove={onDrag}
        onPointerUp={() => (dragRef.current = null)}
        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border-b zk-border bg-neutral-50 dark:bg-[#0E1117] ${
          mode === 'floating' ? 'cursor-move select-none' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {mode === 'floating' && <Move className="w-3.5 h-3.5 text-neutral-400 shrink-0" />}
          <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">⌘</span>
          <span className="font-display text-sm font-semibold truncate">ZiinK AI</span>
          <span className="text-[11px] text-neutral-400 tabular-nums shrink-0">
            · {selectedSourcesCount} src
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeMode(mode === 'floating' ? 'split' : 'floating')}
            title={mode === 'floating' ? 'Dock to Split View' : 'Float as Window'}
            className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
          >
            <Columns2 className="w-3.5 h-3.5" />
          </button>
          {mode === 'floating' && (
            <button
              type="button"
              onClick={() => setMinimized((m) => !m)}
              title={minimized ? 'Expand' : 'Minimize'}
              className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
            >
              {minimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          {activeMessages.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportThread}
                title="Insert thread into Notes"
                className="p-1.5 rounded-md zk-muted zk-hover"
              >
                <FilePlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDownloadThreadMd}
                title="Download thread as .md"
                className="p-1.5 rounded-md zk-muted zk-hover"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveMessages([])}
                title="Clear thread"
                className="p-1.5 rounded-md zk-muted hover:text-red-500 zk-hover"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onChangeMode('closed')}
            aria-label="Close ZiinK AI"
            className="p-1.5 rounded-md text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!minimized && (
        <>
          {/* Response Style + Source Focus + Web Search Bar */}
          <div className="px-3 py-2 border-b zk-border-soft space-y-1.5 text-[11px] zk-chrome">
            <div className="flex items-center gap-1 overflow-x-auto thin-scroll">
              {(
                [
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'teach', label: 'Teach Me' },
                  { id: 'concise', label: 'Concise' },
                  { id: 'research', label: 'Research' },
                  { id: 'exam', label: 'Exam Prep' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setResponseMode(opt.id)}
                  className={`px-2 py-0.5 rounded-md whitespace-nowrap font-medium ${
                    responseMode === opt.id ? 'zk-accent-soft zk-accent-text' : 'zk-muted zk-hover'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <div className="inline-flex items-center rounded border zk-border overflow-x-auto max-w-full text-[10px] font-mono">
                  {(
                    [
                      { id: 'sovereign', label: 'Local', tip: 'ZiinK Core v2 Sovereign: 100% local, zero API calls (Free & Unlocked)' },
                      { id: 'hybrid', label: 'Hybrid', tip: `Locked — Coming Soon: Auto-Hybrid cloud escalation is not live yet (${PRO_LOCK_CODE}).` },
                      { id: 'turbo', label: 'Turbo', tip: `Locked — Coming Soon: v1.1 Turbo cloud mode is not live yet (${PRO_LOCK_CODE}).` },
                      { id: 'core', label: 'Core', tip: `Locked — Coming Soon: Deep Audit cloud mode is not live yet (${PRO_LOCK_CODE}).` },
                      { id: 'fast', label: 'Std', tip: 'Standard fast grounded chat (Unlocked)' },
                    ] as const
                  ).map((eng) => {
                    const locked = isEngineLocked(eng.id);
                    return (
                      <button
                        key={eng.id}
                        type="button"
                        onClick={() => {
                          if (locked) {
                            setEngineMode('sovereign');
                            setLockedNoticeEngine(eng.label);
                            return;
                          }
                          setLockedNoticeEngine(null);
                          setEngineMode(eng.id);
                        }}
                        title={eng.tip}
                        aria-disabled={locked || undefined}
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 transition-colors ${
                          locked
                            ? 'opacity-65 zk-muted hover:opacity-100'
                            : engineMode === eng.id
                            ? 'zk-accent-soft zk-accent-text font-semibold'
                            : 'zk-muted zk-hover'
                        }`}
                      >
                        {locked ? (
                          <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                        ) : eng.id === 'turbo' ? (
                          <Zap className="w-2.5 h-2.5" />
                        ) : eng.id === 'core' || eng.id === 'sovereign' ? (
                          <Cpu className="w-2.5 h-2.5" />
                        ) : null}
                        <span>{eng.label}</span>
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center gap-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allowWebSearch}
                    onChange={(e) => onToggleWebSearch(e.target.checked)}
                    className="rounded border-neutral-300 text-blue-600"
                  />
                  <Globe className={`w-3.5 h-3.5 ${allowWebSearch ? 'zk-accent-text' : 'zk-muted'}`} />
                  <span>Web</span>
                </label>
              </div>
              {sources.length > 0 && (
                <select
                  value={focusedSourceId}
                  onChange={(e) => setFocusedSourceId(e.target.value)}
                  className="max-w-[165px] px-2 py-0.5 rounded-md zk-paper border zk-border text-[10.5px] truncate"
                  title="Focus on a specific source"
                >
                  <option value="all">All ({sources.filter((s) => s.selected).length})</option>
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>@{s.title}</option>
                  ))}
                </select>
              )}
            </div>
            {lockedNoticeEngine && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[10.5px] text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-start gap-1.5 min-w-0 flex-1">
                  <Lock className="w-3 h-3 shrink-0 mt-0.5" />
                  <span>
                    <strong>{lockedNoticeEngine}</strong> is <strong>Locked — Coming Soon</strong> ({PRO_LOCK_CODE}). Using <strong>Local Sovereign</strong> offline instead.
                  </span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <NotifyInterestButton
                    featureId="optional_cloud_ai_escalation"
                    compact
                    onNotify={onNotify}
                  />
                  <button
                    type="button"
                    onClick={() => setLockedNoticeEngine(null)}
                    aria-label="Dismiss locked AI notice"
                    className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto thin-scroll p-3.5 space-y-3">
            {activeMessages.length === 0 ? (
              <div className="py-10 px-3 text-center space-y-2.5">
                <div className="w-10 h-10 mx-auto rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center font-mono text-lg font-bold">
                  ⌘
                </div>
                <div className="text-sm font-display font-semibold">Ask ZiinK AI</div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Scoped to <span className="font-medium text-neutral-700 dark:text-neutral-200">{threadScope === 'note' ? activeNoteTitle : 'workspace'}</span>. Attach notes, canvas, or PDF/DOCX sources below for offset-cited local answers.
                </p>
                <div className="flex flex-wrap justify-center gap-1.5 pt-2">
                  {[
                    'Summarize my open note',
                    'Quiz me on key ideas',
                    'Find gaps in my sources',
                  ].map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => setInput(starter)}
                      className="px-2.5 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 text-[11px] text-neutral-600 dark:text-neutral-300 hover:border-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeMessages.map((m) => (
                <div
                  key={m.id}
                  className={`space-y-1.5 ${m.role === 'user' ? 'flex flex-col items-end' : ''}`}
                >
                  <div
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 max-w-[85%]'
                        : 'bg-neutral-50 dark:bg-[#0E1117] border zk-border text-neutral-800 dark:text-neutral-200 w-full'
                    }`}
                  >
                    {m.role === 'assistant' ? (
                      <MarkdownView
                        content={m.text}
                        citations={m.citations}
                        onCitationClick={(c, idx) => setActiveCite({ citation: c, indexNumber: idx || 1 })}
                        onOpenSources={onOpenSources}
                      />
                    ) : (
                      <p className="whitespace-pre-wrap">{m.text}</p>
                    )}

                    {/* Internal Citations */}
                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-2 pt-1.5 border-t zk-border flex flex-wrap gap-1 text-[10px]">
                        {m.citations.map((c, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setActiveCite({ citation: c, indexNumber: i + 1 })}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/70 hover:bg-blue-100 dark:hover:bg-blue-900/70 transition-colors cursor-pointer"
                          >
                            <span className="font-mono font-semibold">[{i + 1}]</span>
                            <span className="truncate max-w-[140px]">{c.sourceTitle}</span>
                            <span className="opacity-70">· {c.location}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Web Citations */}
                    {m.webCitations && m.webCitations.length > 0 && (
                      <div className="mt-2 pt-1.5 border-t zk-border space-y-1 text-[10px]">
                        <div className="font-medium text-neutral-500">Web sources</div>
                        {m.webCitations.slice(0, 5).map((wc: WebCitationRef, i) => (
                          <a
                            key={i}
                            href={wc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline truncate"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate">{wc.title || wc.url}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {m.role === 'assistant' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center flex-wrap gap-2 px-1 text-[11px] zk-muted">
                        <button
                          type="button"
                          onClick={() => onSendToCanvas(m.text, m.citations)}
                          className="flex items-center gap-1 hover:text-[var(--zk-accent)]"
                        >
                          <Layers className="w-3 h-3" />
                          <span>Canvas</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendToNotes(m.text, m.citations)}
                          className="flex items-center gap-1 hover:text-[var(--zk-accent)]"
                        >
                          <FilePlus className="w-3 h-3" />
                          <span>Notes</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(m.text);
                            setCopiedId(m.id);
                            window.setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="flex items-center gap-1 hover:text-[var(--zk-accent)]"
                        >
                          {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSpeak(m.text)}
                          className="flex items-center gap-1 hover:text-[var(--zk-accent)]"
                        >
                          <Volume2 className="w-3 h-3" />
                          <span>Read</span>
                        </button>
                        {lastUserPrompt && (
                          <button
                            type="button"
                            onClick={() => handleSend(lastUserPrompt)}
                            className="flex items-center gap-1 hover:text-[var(--zk-accent)]"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Retry</span>
                          </button>
                        )}
                      </div>
                      {m.id === activeMessages[activeMessages.length - 1]?.id && !busy && (
                        <div className="space-y-1 px-1">
                          {typeof lastMeta.latencyMs === 'number' && (
                            <div className="text-[10px] font-mono zk-muted tabular-nums flex flex-wrap items-center gap-1.5">
                              <span>
                                {lastMeta.routeLabel ||
                                  (engineMode === 'turbo' ? 'ZiinK Core v1.1 Turbo' : engineMode === 'core' ? 'ZiinK Core v1 Audit' : 'ZiinK AI')}
                              </span>
                              {typeof lastMeta.confidencePct === 'number' && (
                                <>
                                  <span>·</span>
                                  <span>{lastMeta.confidencePct}% conf</span>
                                </>
                              )}
                              <span>·</span>
                              <span className={lastMeta.cached ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                                {lastMeta.cached ? `${lastMeta.latencyMs}ms (cached)` : `${lastMeta.latencyMs}ms`}
                              </span>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-1">
                            {(lastMeta.followUps && lastMeta.followUps.length > 0
                              ? lastMeta.followUps.slice(0, 3)
                              : ['Explain simpler', 'Give 3 exam questions', 'Compare pros & cons']
                            ).map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                onClick={() => handleSend(chip)}
                                className="px-2 py-0.5 rounded-md border zk-border zk-card zk-hover text-[10.5px] zk-muted"
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            {busy && (
              <div className="flex items-center gap-2 text-xs text-neutral-500 px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                <span>{allowWebSearch ? 'ZiinK AI is searching sources & web...' : 'ZiinK AI is thinking...'}</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input + Attachable Context Chips + Stop/Cancel */}
          <div className="p-2.5 border-t zk-border zk-sidebar space-y-1.5">
            <div className="flex flex-wrap items-center gap-1 text-[10px]">
              <span className="inline-flex items-center gap-0.5 zk-muted mr-0.5">
                <Paperclip className="w-3 h-3" />
              </span>
              <button
                type="button"
                onClick={() => setThreadScope((s) => (s === 'note' ? 'workspace' : 'note'))}
                className="px-1.5 py-0.5 rounded border zk-border zk-card hover:border-blue-400 font-medium"
                title="Switch thread memory scope"
              >
                {threadScope === 'note' ? 'Thread: Note' : 'Thread: Workspace'}
              </button>
              <button
                type="button"
                onClick={() => setAttachNoteCtx((v) => !v)}
                className={`px-1.5 py-0.5 rounded border ${
                  attachNoteCtx ? 'zk-accent-soft zk-accent-text border-blue-300 dark:border-blue-700' : 'zk-border zk-muted'
                }`}
              >
                Note
              </button>
              <button
                type="button"
                onClick={() => setAttachCanvasCtx((v) => !v)}
                className={`px-1.5 py-0.5 rounded border ${
                  attachCanvasCtx ? 'zk-accent-soft zk-accent-text border-blue-300 dark:border-blue-700' : 'zk-border zk-muted'
                }`}
              >
                Canvas
              </button>
              <span className="zk-muted ml-auto tabular-nums">{selectedSourcesCount} PDF/DOCX/src</span>
            </div>
            <div className="flex items-end gap-1.5">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (!e.shiftKey || e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask about attached notes, PDFs, or DOCX… (Enter or Ctrl+Enter)"
                className="flex-1 max-h-28 px-3 py-2 text-xs rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 resize-none focus:outline-none"
              />
              {busy ? (
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label="Stop response"
                  title="Stop / Cancel"
                  className="p-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 shrink-0"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!input.trim()}
                  onClick={() => handleSend()}
                  aria-label="Send message"
                  className="p-2 rounded-lg zk-accent-btn disabled:opacity-40 shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  if (mode === 'floating') {
    return (
      <>
        <div
          className={isNarrow ? 'fixed inset-x-2 bottom-2 z-40' : 'fixed z-40'}
          style={isNarrow ? undefined : { left: Math.min(pos.x, Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 800) - 396)), top: pos.y }}
        >
          {panelBody}
        </div>
        {activeCite && (
          <CitationPopover
            citation={activeCite.citation}
            indexNumber={activeCite.indexNumber}
            onClose={() => setActiveCite(null)}
            onOpenSources={onOpenSources}
          />
        )}
      </>
    );
  }

  return (
    <div className="fixed inset-y-0 right-0 z-40 lg:static lg:z-auto shrink-0 shadow-2xl lg:shadow-none">
      {panelBody}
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

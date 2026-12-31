import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Download,
  Flag,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { defaultZinkCoreAi } from '@zink/core-ai';
import { runUglyNotesEvalSuite, type EvalSuiteReport } from '@zink/core-ai/evals';
import { createMockDb } from '../services/mockDb';
import { summarizePdfCapabilityMatrix } from '../services/pdfCapabilityMatrix';
import { triggerFileDownload } from '../services/storage';
import type { WorkspaceState } from '../types/domain';

interface FeatureFlag {
  key: string;
  label: string;
  scope: 'solo' | 'beta' | 'locked';
  enabled: boolean;
  rolloutPct: number;
  note: string;
}

interface OpsTicket {
  id: string;
  title: string;
  severity: 'sev1' | 'sev2' | 'sev3';
  status: 'open' | 'investigating' | 'resolved';
  team: 'Engineering' | 'Support' | 'Trust & Safety';
  code?: string;
  updatedAt: string;
}

const FLAG_STORAGE_KEY = 'zink_dev_ops_flags_v1';
const TICKET_STORAGE_KEY = 'zink_dev_ops_tickets_v1';

const DEFAULT_FLAGS: FeatureFlag[] = [
  {
    key: 'continue_intent_gate_v2',
    label: 'Intent-Gated AI Continue (@zink/core-ai)',
    scope: 'solo',
    enabled: true,
    rolloutPct: 100,
    note: 'Blocks interrogatives from Continue and routes to /ask or ?? with zero math boilerplate.',
  },
  {
    key: 'ctrl_enter_continue',
    label: 'Ctrl/Cmd+Enter AI Continue Shortcut',
    scope: 'solo',
    enabled: true,
    rolloutPct: 100,
    note: 'Active in Block Notes, Flow Markdown, and AI Chat.',
  },
  {
    key: 'smart_ink_cubic_bezier',
    label: 'Smart Ink Cubic Bézier & Corner Snapping',
    scope: 'solo',
    enabled: true,
    rolloutPct: 100,
    note: 'Endpoint tangent continuity + 0/15/30/45/60/90° locking.',
  },
  {
    key: 'cloud_rag_escalation_beta',
    label: 'Optional Cloud RAG Escalation (Opt-In)',
    scope: 'beta',
    enabled: false,
    rolloutPct: 15,
    note: 'Staged internal rollout only; regular ZiinK features remain free and local-first.',
  },
  {
    key: 'power_user_add_ons',
    label: 'Power User Add-Ons (Locked — Coming Soon)',
    scope: 'locked',
    enabled: false,
    rolloutPct: 0,
    note: 'Locked by default. Controlled exclusively by the hardened server-side /dev override.',
  },
];

const DEFAULT_TICKETS: OpsTicket[] = [
  {
    id: 'ZK-SUP-104',
    title: 'Continue appended math check to "what is chemistry?" (resolved in @zink/core-ai)',
    severity: 'sev2',
    status: 'resolved',
    team: 'Engineering',
    code: 'ZK-AI-QUESTION-ROUTE',
    updatedAt: '2026-12-28T03:00:00Z',
  },
  {
    id: 'ZK-SUP-106',
    title: 'User inquiry: AES-256 PDF trailer encryption worker timeline',
    severity: 'sev3',
    status: 'open',
    team: 'Support',
    code: 'ZK-PDF-EDT-15',
    updatedAt: '2026-12-28T03:12:00Z',
  },
];

const INTERNAL_RBAC_MATRIX = [
  { role: 'Engineering', betaFlags: true, qaEvals: true, proOverride: false },
  { role: 'Support', betaFlags: false, qaEvals: true, proOverride: false },
  { role: 'Trust & Safety', betaFlags: true, qaEvals: true, proOverride: false },
  { role: 'Verified Owner Admin', betaFlags: true, qaEvals: true, proOverride: true },
];

function loadSaved<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

interface DevOpsWorkbenchProps {
  mode: 'ops' | 'qa';
  workspace: WorkspaceState;
  onStatus: (msg: string) => void;
}

export const DevOpsWorkbench: React.FC<DevOpsWorkbenchProps> = ({ mode, workspace, onStatus }) => {
  const [flags, setFlags] = useState<FeatureFlag[]>(() => loadSaved(FLAG_STORAGE_KEY, DEFAULT_FLAGS));
  const [tickets, setTickets] = useState<OpsTicket[]>(() => loadSaved(TICKET_STORAGE_KEY, DEFAULT_TICKETS));
  const [flagAudit, setFlagAudit] = useState<string[]>([]);
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'investigating' | 'resolved'>('all');
  const [newTicketTitle, setNewTicketTitle] = useState('');
  const [newTicketSev, setNewTicketSev] = useState<'sev1' | 'sev2' | 'sev3'>('sev3');
  const [newTicketTeam, setNewTicketTeam] = useState<OpsTicket['team']>('Support');
  const [newTicketCode, setNewTicketCode] = useState('');

  // Isolated local MockDB for QA checks
  const [mockDb] = useState(() => createMockDb('owner_mock'));
  const [mockDbTick, setMockDbTick] = useState(0);

  // QA & Eval Runner state
  const [evalReport, setEvalReport] = useState<EvalSuiteReport | null>(null);
  const [sandboxText, setSandboxText] = useState('Photosynthesis converts light energy into');
  const [sandboxResult, setSandboxResult] = useState(() =>
    defaultZinkCoreAi.continueText({ text: 'Photosynthesis converts light energy into' })
  );
  const [gatewayTick, setGatewayTick] = useState(0);

  const pdfSummary = useMemo(() => summarizePdfCapabilityMatrix(), []);

  const persistFlags = (next: FeatureFlag[], logLine?: string) => {
    setFlags(next);
    try {
      localStorage.setItem(FLAG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors in sandbox
    }
    if (logLine) {
      setFlagAudit((prev) => [`${new Date().toISOString().slice(11, 19)} · ${logLine}`, ...prev].slice(0, 12));
    }
  };

  const persistTickets = (next: OpsTicket[]) => {
    setTickets(next);
    try {
      localStorage.setItem(TICKET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const filteredTickets = useMemo(() => {
    if (ticketFilter === 'all') return tickets;
    return tickets.filter((t) => t.status === ticketFilter);
  }, [tickets, ticketFilter]);

  const mockSnapshot = useMemo(() => {
    void mockDbTick;
    return mockDb.snapshot();
  }, [mockDb, mockDbTick]);

  const exportRedactedDiagnosticBundle = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      redactionPolicy: 'No note contents, emails, API keys, tokens, or PII included.',
      workspaceSummary: {
        booksCount: workspace.books.length,
        pagesCount: workspace.pages.length,
        sourcesCount: workspace.sources.length,
      },
      gateway: {
        circuitBreakerState: defaultZinkCoreAi.circuitBreaker.getState(),
        cacheEntries: defaultZinkCoreAi.cache.size,
        recentTelemetry: defaultZinkCoreAi.telemetry.list().slice(0, 10),
      },
      flags: flags.map((f) => ({ key: f.key, scope: f.scope, enabled: f.enabled, rolloutPct: f.rolloutPct })),
      ticketCounts: {
        open: tickets.filter((t) => t.status === 'open').length,
        investigating: tickets.filter((t) => t.status === 'investigating').length,
        resolved: tickets.filter((t) => t.status === 'resolved').length,
      },
      pdfMatrixSummary: pdfSummary,
      lastEvalSummary: evalReport
        ? { total: evalReport.total, passed: evalReport.passed, failed: evalReport.failed }
        : null,
    };
    triggerFileDownload(JSON.stringify(bundle, null, 2), 'zink-redacted-diagnostic-bundle.json', 'application/json');
    onStatus('Exported redacted diagnostic bundle (zero PII, zero tokens, zero note text).');
  };

  if (mode === 'ops') {
    return (
      <div className="space-y-4 text-xs">
        {/* Ops Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border zk-border zk-card p-3">
            <div className="text-[10px] uppercase zk-muted">Active Flags</div>
            <div className="font-display text-lg font-bold">
              {flags.filter((f) => f.enabled).length} / {flags.length}
            </div>
            <div className="text-[10px] zk-muted">Local Ops Console</div>
          </div>
          <div className="rounded-xl border zk-border zk-card p-3">
            <div className="text-[10px] uppercase zk-muted">Open Incidents</div>
            <div className="font-display text-lg font-bold">
              {tickets.filter((t) => t.status !== 'resolved').length}
            </div>
            <div className="text-[10px] zk-muted">{tickets.filter((t) => t.status === 'resolved').length} resolved</div>
          </div>
          <div className="rounded-xl border zk-border zk-card p-3">
            <div className="text-[10px] uppercase zk-muted">MockDB Isolation</div>
            <div className="font-display text-sm font-bold text-emerald-600 dark:text-emerald-400">
              prodWrites: {String(mockDb.productionWritesAllowed)}
            </div>
            <div className="text-[10px] zk-muted">Zero prod DB impact</div>
          </div>
          <div className="rounded-xl border zk-border zk-card p-3 flex flex-col justify-between gap-1.5">
            <div className="text-[10px] uppercase zk-muted">Diagnostics</div>
            <button
              type="button"
              onClick={exportRedactedDiagnosticBundle}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg zk-accent-btn font-medium text-[11px]"
            >
              <Download className="w-3 h-3" /> Redacted Bundle
            </button>
          </div>
        </div>

        {/* Feature Flags & Staged Rollouts */}
        <div className="rounded-2xl border zk-border zk-card overflow-hidden">
          <div className="px-4 py-3 border-b zk-border zk-chrome flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display font-bold text-sm">
              <Flag className="w-4 h-4 zk-accent-text" />
              Feature Flags &amp; Staged Rollouts
            </div>
            <button
              type="button"
              onClick={() => {
                persistFlags(DEFAULT_FLAGS, 'Flags reset to safe defaults');
                onStatus('Feature flags reset to safe defaults.');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border zk-border zk-card zk-hover text-[11px]"
            >
              <RotateCcw className="w-3 h-3" /> Reset Defaults
            </button>
          </div>
          <div className="divide-y divide-[var(--zk-border-soft)]">
            {flags.map((f) => {
              const isLocked = f.scope === 'locked';
              return (
                <div key={f.key} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{f.label}</span>
                      <code className="text-[10px] font-mono zk-muted">{f.key}</code>
                      <span className="px-1.5 py-0.5 rounded border zk-border zk-paper font-mono text-[9.5px] uppercase">
                        {f.scope}
                      </span>
                    </div>
                    <p className="text-[11px] zk-muted">{f.note}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <label className="flex items-center gap-1.5 text-[10.5px] font-mono zk-muted">
                      <span>{f.rolloutPct}%</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        disabled={isLocked}
                        value={f.rolloutPct}
                        onChange={(e) => {
                          const pct = Number(e.target.value);
                          persistFlags(
                            flags.map((x) => (x.key === f.key ? { ...x, rolloutPct: pct, enabled: pct > 0 } : x)),
                            `Set ${f.key} rollout -> ${pct}%`
                          );
                        }}
                        className="w-20 accent-[#1F5673]"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        const nextEnabled = !f.enabled;
                        persistFlags(
                          flags.map((x) =>
                            x.key === f.key ? { ...x, enabled: nextEnabled, rolloutPct: nextEnabled ? Math.max(x.rolloutPct, 100) : 0 } : x
                          ),
                          `Toggled ${f.key} -> ${nextEnabled ? 'ON' : 'OFF'}`
                        );
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                        isLocked
                          ? 'opacity-50 cursor-not-allowed zk-border zk-paper zk-muted'
                          : f.enabled
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'zk-border zk-paper zk-muted zk-hover'
                      }`}
                    >
                      {isLocked ? 'Server Override Only' : f.enabled ? 'Enabled' : 'Off'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {flagAudit.length > 0 && (
            <div className="px-4 py-2 border-t zk-border-soft zk-paper font-mono text-[10px] zk-muted space-y-0.5">
              {flagAudit.slice(0, 4).map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
          )}
        </div>

        {/* Support & Incident Queue */}
        <div className="rounded-2xl border zk-border zk-card overflow-hidden">
          <div className="px-4 py-3 border-b zk-border zk-chrome flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display font-bold text-sm">
              <AlertCircle className="w-4 h-4 zk-accent-text" />
              Support &amp; Incident Queue
            </div>
            <div className="flex items-center gap-1">
              {(['all', 'open', 'investigating', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setTicketFilter(st)}
                  className={`px-2 py-1 rounded-md text-[10.5px] capitalize font-medium ${
                    ticketFilter === st ? 'zk-accent-btn' : 'zk-muted zk-hover'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 border-b zk-border-soft zk-paper grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={newTicketTitle}
              onChange={(e) => setNewTicketTitle(e.target.value)}
              placeholder="Log incident or support issue (no customer PII)…"
              className="sm:col-span-5 rounded-lg border zk-border zk-card px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newTicketCode}
              onChange={(e) => setNewTicketCode(e.target.value)}
              placeholder="ZK-* code"
              className="sm:col-span-2 rounded-lg border zk-border zk-card px-2.5 py-1.5 text-xs font-mono"
            />
            <select
              value={newTicketSev}
              onChange={(e) => setNewTicketSev(e.target.value as OpsTicket['severity'])}
              className="sm:col-span-1 rounded-lg border zk-border zk-card px-2 py-1.5 text-xs"
            >
              <option value="sev1">SEV1</option>
              <option value="sev2">SEV2</option>
              <option value="sev3">SEV3</option>
            </select>
            <select
              value={newTicketTeam}
              onChange={(e) => setNewTicketTeam(e.target.value as OpsTicket['team'])}
              className="sm:col-span-2 rounded-lg border zk-border zk-card px-2 py-1.5 text-xs"
            >
              <option value="Engineering">Engineering</option>
              <option value="Support">Support</option>
              <option value="Trust & Safety">Trust &amp; Safety</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!newTicketTitle.trim()) return;
                const item: OpsTicket = {
                  id: `ZK-SUP-${107 + tickets.length}`,
                  title: newTicketTitle.trim(),
                  severity: newTicketSev,
                  status: 'open',
                  team: newTicketTeam,
                  code: newTicketCode.trim() || undefined,
                  updatedAt: new Date().toISOString(),
                };
                persistTickets([item, ...tickets]);
                setNewTicketTitle('');
                setNewTicketCode('');
                onStatus(`Logged ticket ${item.id} for ${item.team}.`);
              }}
              className="sm:col-span-2 rounded-lg zk-accent-btn font-semibold px-3 py-1.5"
            >
              Add Ticket
            </button>
          </div>

          <div className="divide-y divide-[var(--zk-border-soft)]">
            {filteredTickets.map((t) => (
              <div key={t.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10.5px] font-semibold">{t.id}</span>
                    <span className="font-medium">{t.title}</span>
                    {t.code && <code className="text-[10px] font-mono zk-muted">{t.code}</code>}
                  </div>
                  <div className="text-[10.5px] zk-muted">
                    {t.team} · {t.severity.toUpperCase()} · {t.updatedAt.slice(11, 19)} UTC
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    value={t.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as OpsTicket['status'];
                      persistTickets(
                        tickets.map((x) =>
                          x.id === t.id ? { ...x, status: nextStatus, updatedAt: new Date().toISOString() } : x
                        )
                      );
                    }}
                    className="rounded border zk-border zk-paper px-2 py-1 text-[10.5px]"
                  >
                    <option value="open">Open</option>
                    <option value="investigating">Investigating</option>
                    <option value="resolved">Resolved</option>
                  </select>
                  <button
                    type="button"
                    aria-label={`Delete ticket ${t.id}`}
                    onClick={() => persistTickets(tickets.filter((x) => x.id !== t.id))}
                    className="p-1 rounded zk-hover text-red-600/80"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Local MockDB Snapshot + Internal RBAC Matrix */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border zk-border zk-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display font-bold text-sm flex items-center gap-1.5">
                <Activity className="w-4 h-4 zk-accent-text" />
                Local QA MockDB Snapshot
              </div>
              <button
                type="button"
                onClick={() => {
                  mockDb.reset('owner_mock');
                  setMockDbTick((v) => v + 1);
                  onStatus('MockDB reset deterministically (production untouched).');
                }}
                className="text-[10.5px] px-2 py-1 rounded border zk-border zk-paper zk-hover"
              >
                Reset MockDB
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
              <div className="rounded-xl border zk-border zk-paper p-2.5">
                <div className="text-[10px] zk-muted">Sessions</div>
                <div className="font-semibold text-sm">{mockSnapshot.sessionCount}</div>
              </div>
              <div className="rounded-xl border zk-border zk-paper p-2.5">
                <div className="text-[10px] zk-muted">Active</div>
                <div className="font-semibold text-sm">{mockSnapshot.activeSessionCount}</div>
              </div>
              <div className="rounded-xl border zk-border zk-paper p-2.5">
                <div className="text-[10px] zk-muted">Audit Rows</div>
                <div className="font-semibold text-sm">{mockSnapshot.auditCount}</div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border zk-border zk-card p-4 space-y-3">
            <div className="font-display font-bold text-sm flex items-center gap-1.5">
              <Shield className="w-4 h-4 zk-accent-text" />
              Internal Employee RBAC Matrix
            </div>
            <div className="overflow-x-auto rounded-xl border zk-border zk-paper">
              <table className="w-full text-left text-[10.5px]">
                <thead className="zk-chrome border-b zk-border zk-muted">
                  <tr>
                    <th className="px-2.5 py-2">Team Role</th>
                    <th className="px-2 py-2 text-center">Flags</th>
                    <th className="px-2 py-2 text-center">QA</th>
                    <th className="px-2 py-2 text-center">Power Unlock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--zk-border-soft)] font-mono">
                  {INTERNAL_RBAC_MATRIX.map((r) => (
                    <tr key={r.role}>
                      <td className="px-2.5 py-2 font-sans font-medium">{r.role}</td>
                      <td className="px-2 py-2 text-center">{r.betaFlags ? 'Yes' : '—'}</td>
                      <td className="px-2 py-2 text-center">{r.qaEvals ? 'Yes' : '—'}</td>
                      <td className="px-2 py-2 text-center">{r.proOverride ? 'Yes' : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // QA & Evals Workbench
  const runSuite = () => {
    const report = runUglyNotesEvalSuite();
    setEvalReport(report);
    setGatewayTick((v) => v + 1);
    onStatus(`Executed @zink/core-ai Eval Suite: ${report.passed}/${report.total} passed.`);
  };

  const runSandbox = () => {
    const res = defaultZinkCoreAi.continueText({
      text: sandboxText,
      noteContext: 'Photosynthesis converts light energy into chemical energy stored inside glucose molecules in chloroplasts.',
    });
    setSandboxResult(res);
    setGatewayTick((v) => v + 1);
  };

  void gatewayTick;
  const breakerState = defaultZinkCoreAi.circuitBreaker.getState();
  const cacheSize = defaultZinkCoreAi.cache.size;
  const telemetryEvents = defaultZinkCoreAi.telemetry.list();

  return (
    <div className="space-y-4 text-xs">
      {/* Live Gateway Resilience Strip */}
      <div className="rounded-2xl border zk-border zk-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="font-display font-bold text-sm flex items-center gap-2">
            <Activity className="w-4 h-4 zk-accent-text" />
            @zink/core-ai Resilience Gateway Monitor
          </div>
          <div className="flex flex-wrap gap-3 font-mono text-[11px] zk-muted">
            <span>Breaker: <strong className={breakerState === 'closed' ? 'text-emerald-600' : 'text-amber-600'}>{breakerState}</strong></span>
            <span>LRU Cache: <strong>{cacheSize}</strong> entries</span>
            <span>Telemetry: <strong>{telemetryEvents.length}</strong> redacted events</span>
            <span>PDF Matrix: <strong>{pdfSummary.counts.native_client}</strong> native client / {pdfSummary.total}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              defaultZinkCoreAi.circuitBreaker.reset();
              setGatewayTick((v) => v + 1);
              onStatus('Reset @zink/core-ai circuit breaker to closed.');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border zk-border zk-paper zk-hover font-medium"
          >
            <RefreshCw className="w-3 h-3" /> Reset Breaker
          </button>
          <button
            type="button"
            onClick={() => {
              defaultZinkCoreAi.cache.clear();
              setGatewayTick((v) => v + 1);
              onStatus('Cleared scoped LRU cache.');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border zk-border zk-paper zk-hover font-medium"
          >
            <Trash2 className="w-3 h-3" /> Clear Cache
          </button>
        </div>
      </div>

      {/* Live AI Continue Sandbox */}
      <div className="rounded-2xl border zk-border zk-card p-4 space-y-3">
        <div className="font-display font-bold text-sm flex items-center gap-2">
          <Sparkles className="w-4 h-4 zk-accent-text" />
          Live AI Continue Intent Sandbox
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            'what is chemistry?',
            'Photosynthesis converts light energy into',
            '```sql\nSELECT id, email\n',
            'def compute_score(x, y',
            '- [ ] Test backup restore',
            'F = m * a',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setSandboxText(preset);
                setSandboxResult(
                  defaultZinkCoreAi.continueText({
                    text: preset,
                    noteContext: 'Photosynthesis converts light energy into chemical energy stored inside glucose molecules in chloroplasts.',
                  })
                );
              }}
              className="px-2 py-1 rounded-md border zk-border zk-paper zk-hover font-mono text-[10px]"
            >
              {preset.replace(/\n/g, ' ')}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={sandboxText}
            onChange={(e) => setSandboxText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runSandbox();
            }}
            className="flex-1 rounded-lg border zk-border zk-paper px-3 py-1.5 font-mono text-xs"
          />
          <button
            type="button"
            onClick={runSandbox}
            className="px-3.5 py-1.5 rounded-lg zk-accent-btn font-semibold"
          >
            Test Continue
          </button>
        </div>
        <div className="rounded-xl border zk-border-soft zk-paper p-3 space-y-1 font-mono text-[11px]">
          <div className="flex flex-wrap gap-3">
            <span>intent: <strong>{sandboxResult.intent}</strong></span>
            <span>routedToAsk: <strong>{String(sandboxResult.routedToAsk)}</strong></span>
            <span>latency: <strong>{sandboxResult.latencyMs}ms</strong></span>
            {sandboxResult.code && <span>code: <strong>{sandboxResult.code}</strong></span>}
          </div>
          <div className="font-sans text-xs pt-1">
            {sandboxResult.routedToAsk
              ? sandboxResult.notice
              : sandboxResult.completion || '(empty completion)'}
          </div>
        </div>
      </div>

      {/* Golden "Ugly Notes" Eval Suite */}
      <div className="rounded-2xl border zk-border zk-card overflow-hidden">
        <div className="px-4 py-3 border-b zk-border zk-chrome flex flex-wrap items-center justify-between gap-2">
          <div className="font-display font-bold text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Golden “Ugly Notes” Eval Suite ({evalReport ? `${evalReport.passed}/${evalReport.total} passed` : 'ready'})
          </div>
          <button
            type="button"
            onClick={runSuite}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg zk-accent-btn font-semibold"
          >
            <Play className="w-3.5 h-3.5" /> Run Eval Suite
          </button>
        </div>
        {!evalReport ? (
          <div className="p-6 text-center zk-muted">
            Click <strong>Run Eval Suite</strong> to execute all 8 live regression checks inside this browser session.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="zk-paper border-b zk-border zk-muted uppercase text-[10px]">
                <tr>
                  <th className="px-3 py-2">Case</th>
                  <th className="px-3 py-2">Prior Broken Behavior</th>
                  <th className="px-3 py-2">Current Output</th>
                  <th className="px-3 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--zk-border-soft)]">
                {evalReport.cases.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-medium">{c.input}</td>
                    <td className="px-3 py-2 zk-muted">{c.priorBrokenBehavior}</td>
                    <td className="px-3 py-2 font-mono text-[10.5px]">{c.currentOutput}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">
                      <span className={c.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'}>
                        {c.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

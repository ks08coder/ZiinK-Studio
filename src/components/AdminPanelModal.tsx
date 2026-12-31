import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  FlaskConical,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Sliders,
  Terminal,
  Trash2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { auth } from '../services/firebase';

interface AdminOverview {
  server: {
    status: string;
    uptimeSec: number;
    nodeVersion: string;
    platform: string;
    env: string;
    memoryMb: { rss: number; heapUsed: number; heapTotal: number };
    cpuLoad1m: number;
    models: { textModel: string; ttsModel: string; transcribeModel: string };
  };
  traffic: {
    totalApiRequests: number;
    totalApiErrors: number;
    errorRatePct: number;
    recentLogCount: number;
  };
  security: {
    geminiApiKeyConfigured: boolean;
    zinkCoreApiKeyConfigured: boolean;
    adminTokenConfigured: boolean;
    ssrfShieldEnabled: boolean;
    promptInjectionShieldEnabled: boolean;
    constantTimeAuthEnabled: boolean;
    safeMathParserEnabled: boolean;
  };
  aiEngine: {
    name?: string;
    version?: string;
    trainingSamples?: number;
    ontologyClusters?: number;
    hyperParams?: { confidenceThreshold?: number };
    metrics?: {
      intentAccuracy?: number;
      intentMacroF1?: number;
      domainAccuracy?: number;
      difficultyAccuracy?: number;
    };
    stats?: {
      totalRequests?: number;
      localHandled?: number;
      escalatedRecommended?: number;
      cacheHits?: number;
      avgLatencyMs?: number;
    };
  };
  logs: Array<{ id: number; at: string; method: string; path: string; status: number; latencyMs: number }>;
}

interface AdminPanelModalProps {
  open: boolean;
  onClose: () => void;
  onOpenAiLab: () => void;
  onNotify: (msg: string, kind?: 'info' | 'error') => void;
}

type AdminTab = 'overview' | 'ai' | 'logs' | 'security';

function fmtUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  open,
  onClose,
  onOpenAiLab,
  onNotify,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(0.42);
  const [adminToken, setAdminToken] = useState('');
  const [authError, setAuthError] = useState('');
  const [probeOut, setProbeOut] = useState('');

  const headers = useCallback(async (): Promise<Record<string, string>> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (adminToken.trim()) {
      h['X-Admin-Token'] = adminToken.trim();
    } else if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      h['Authorization'] = `Bearer ${idToken}`;
    }
    return h;
  }, [adminToken]);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/admin/overview', { headers: await headers() });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json?.error || `HTTP ${res.status}`);
        return;
      }
      setData(json as AdminOverview);
      const t = json?.aiEngine?.hyperParams?.confidenceThreshold;
      if (typeof t === 'number') setThreshold(t);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not reach backend.');
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => {
    if (!open) return;
    fetchOverview();
  }, [open, fetchOverview]);

  if (!open) return null;

  const runAction = async (key: string, url: string, body?: unknown, successMsg = 'Action completed.') => {
    setBusyAction(key);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: await headers(),
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      onNotify(successMsg);
      await fetchOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const runProbe = async (label: string, path: string, method: 'GET' | 'POST', body?: unknown) => {
    setBusyAction(label);
    const t0 = performance.now();
    try {
      const res = await fetch(path, {
        method,
        headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
        body: method === 'POST' ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      setProbeOut(
        `// ${method} ${path} -> HTTP ${res.status} (${(performance.now() - t0).toFixed(1)} ms)\n${JSON.stringify(json, null, 2)}`
      );
    } catch (err) {
      setProbeOut(`// Probe error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyAction(null);
    }
  };

  const aiMetrics = data?.aiEngine?.metrics;
  const aiStats = data?.aiEngine?.stats;

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 backdrop-blur-xs p-2 sm:p-4">
      <div className="relative flex w-full max-w-5xl max-h-[92dvh] flex-col overflow-hidden rounded-2xl border zk-border zk-paper text-neutral-900 dark:text-neutral-100 shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b zk-border zk-chrome px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl zk-accent-btn">
              <Server className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold truncate">Backend & AI Admin Console</h2>
              <p className="text-[11px] zk-muted truncate">
                Server health · ZiinK Core v2 lifecycle · API telemetry · Security posture
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={fetchOverview}
              disabled={loading}
              className="flex h-9 items-center gap-1.5 rounded-lg border zk-border zk-card px-2.5 text-xs zk-hover"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Admin Console"
              className="flex h-9 w-9 items-center justify-center rounded-lg border zk-border zk-card zk-hover"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Tabs */}
        <nav className="flex items-center gap-1 overflow-x-auto thin-scroll border-b zk-border zk-chrome px-3 sm:px-5">
          {(
            [
              { id: 'overview', label: 'Backend Overview', icon: Activity },
              { id: 'ai', label: 'AI Engine Manager', icon: Cpu },
              { id: 'logs', label: 'API Audit Log', icon: Terminal },
              { id: 'security', label: 'Security & Probes', icon: ShieldCheck },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                tab === id
                  ? 'border-[var(--zk-accent)] zk-accent-text'
                  : 'border-transparent zk-muted hover:text-current'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </nav>

        {/* Optional Admin Token Prompt if locked */}
        {authError && (
          <div className="m-4 rounded-xl border border-amber-400/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs space-y-2">
            <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
              <KeyRound className="h-4 w-4" /> {authError}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                value={adminToken}
                onChange={(e) => setAdminToken(e.target.value)}
                placeholder="Enter ZINK_ADMIN_TOKEN…"
                className="flex-1 min-w-[180px] rounded-lg border zk-border zk-card px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={fetchOverview}
                className="rounded-lg zk-accent-btn px-3 py-1.5 text-xs font-medium"
              >
                Unlock
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-4 sm:p-5 space-y-4">
          {tab === 'overview' && data && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Server Status', val: data.server.status.toUpperCase(), sub: `Uptime ${fmtUptime(data.server.uptimeSec)}` },
                  { label: 'Memory (Heap / RSS)', val: `${data.server.memoryMb.heapUsed} / ${data.server.memoryMb.rss} MB`, sub: `Node ${data.server.nodeVersion}` },
                  { label: 'API Traffic', val: String(data.traffic.totalApiRequests), sub: `${data.traffic.totalApiErrors} errors (${data.traffic.errorRatePct}%)` },
                  { label: 'Local AI Latency', val: `${aiStats?.avgLatencyMs ?? 0} ms`, sub: `${aiStats?.localHandled ?? 0} local · ${aiStats?.cacheHits ?? 0} cache` },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl border zk-border zk-card p-3.5">
                    <div className="text-[11px] uppercase tracking-wider zk-muted">{m.label}</div>
                    <div className="mt-0.5 font-mono text-base sm:text-lg font-semibold tabular-nums">{m.val}</div>
                    <div className="text-[11px] zk-muted">{m.sub}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border zk-border zk-card p-4 space-y-2 text-xs">
                  <div className="font-semibold">Runtime & Models</div>
                  <div className="flex justify-between gap-2"><span className="zk-muted">Environment</span><span className="font-mono">{data.server.env}</span></div>
                  <div className="flex justify-between gap-2"><span className="zk-muted">Platform</span><span className="font-mono">{data.server.platform}</span></div>
                  <div className="flex justify-between gap-2"><span className="zk-muted">Cloud Escalation Model</span><span className="font-mono">{data.server.models.textModel}</span></div>
                  <div className="flex justify-between gap-2"><span className="zk-muted">TTS Model</span><span className="font-mono">{data.server.models.ttsModel}</span></div>
                  <div className="flex justify-between gap-2"><span className="zk-muted">Transcription Model</span><span className="font-mono">{data.server.models.transcribeModel}</span></div>
                </div>

                <div className="rounded-xl border zk-border zk-card p-4 space-y-2.5 text-xs">
                  <div className="font-semibold">Quick Backend Actions</div>
                  <p className="text-[11px] zk-muted leading-relaxed">
                    Purge in-memory AI response caches or open the full ZiinK Core Lab to edit training samples, ontology clusters, and export JSONL datasets.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyAction === 'cache'}
                      onClick={() => runAction('cache', '/api/admin/cache/clear', {}, 'Cleared server AI caches.')}
                      className="flex items-center gap-1.5 rounded-lg border zk-border zk-paper px-3 py-2 font-medium zk-hover disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Clear AI Cache
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAiLab();
                      }}
                      className="flex items-center gap-1.5 rounded-lg zk-accent-btn px-3 py-2 font-medium"
                    >
                      <FlaskConical className="h-3.5 w-3.5" /> Open AI Training Lab
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'ai' && data && (
            <div className="space-y-4">
              <div className="rounded-xl border zk-border zk-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm">{data.aiEngine.name || 'ZiinK Core v2'} · v{data.aiEngine.version || '2.0.0'}</div>
                    <div className="text-[11px] zk-muted">
                      {data.aiEngine.trainingSamples ?? 0} labeled samples · {data.aiEngine.ontologyClusters ?? 0} ontology clusters · Runs locally on Node & Browser
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyAction === 'retrain'}
                      onClick={() => runAction('retrain', '/api/admin/ai/retrain', {}, 'Retrained server ZiinK Core v2.')}
                      className="flex items-center gap-1.5 rounded-lg zk-accent-btn px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Retrain Server Model
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === 'reset'}
                      onClick={() => runAction('reset', '/api/admin/ai/reset', {}, 'Reset server AI to defaults.')}
                      className="flex items-center gap-1.5 rounded-lg border zk-border px-3 py-1.5 text-xs zk-hover disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Built-in Corpus
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-lg border zk-border zk-paper p-3">
                    <div className="zk-muted text-[11px]">Intent Holdout Accuracy</div>
                    <div className="font-mono text-lg font-semibold tabular-nums">
                      {Math.round((aiMetrics?.intentAccuracy ?? 0) * 100)}%
                    </div>
                    <div className="text-[11px] zk-muted">Macro-F1 {(aiMetrics?.intentMacroF1 ?? 0).toFixed(2)}</div>
                  </div>
                  <div className="rounded-lg border zk-border zk-paper p-3">
                    <div className="zk-muted text-[11px]">Domain Holdout Accuracy</div>
                    <div className="font-mono text-lg font-semibold tabular-nums">
                      {Math.round((aiMetrics?.domainAccuracy ?? 0) * 100)}%
                    </div>
                    <div className="text-[11px] zk-muted">12 academic domains</div>
                  </div>
                  <div className="rounded-lg border zk-border zk-paper p-3">
                    <div className="zk-muted text-[11px]">Difficulty Accuracy</div>
                    <div className="font-mono text-lg font-semibold tabular-nums">
                      {Math.round((aiMetrics?.difficultyAccuracy ?? 0) * 100)}%
                    </div>
                    <div className="text-[11px] zk-muted">3 calibrated tiers</div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border zk-border zk-card p-4 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-semibold">
                  <Sliders className="h-4 w-4 zk-accent-text" /> Cloud Escalation Confidence Threshold
                </div>
                <p className="text-[11px] zk-muted">
                  In <strong>Auto-Hybrid</strong> mode, questions scoring below this confidence threshold escalate to the optional server cloud model (if <code>GEMINI_API_KEY</code> is set). Higher values escalate more often; lower values keep more requests 100% local.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="range"
                    min={0.2}
                    max={0.85}
                    step={0.02}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="flex-1 min-w-[160px] accent-[var(--zk-accent)]"
                  />
                  <span className="font-mono font-semibold tabular-nums w-12 text-right">{Math.round(threshold * 100)}%</span>
                  <button
                    type="button"
                    disabled={busyAction === 'threshold'}
                    onClick={() =>
                      runAction('threshold', '/api/admin/ai/threshold', { confidenceThreshold: threshold }, `Updated threshold to ${Math.round(threshold * 100)}%.`)
                    }
                    className="rounded-lg zk-accent-btn px-3 py-1.5 font-medium"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'logs' && data && (
            <div className="rounded-xl border zk-border zk-card overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b zk-border-soft text-xs">
                <span className="font-semibold">Recent API Requests (Sanitized — no bodies/secrets stored)</span>
                <button
                  type="button"
                  onClick={() => runAction('clearlogs', '/api/admin/logs/clear', {}, 'Cleared audit log.')}
                  className="text-[11px] text-rose-500 hover:underline"
                >
                  Clear logs
                </button>
              </div>
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-left text-[11px] font-mono tabular-nums">
                  <thead className="border-b zk-border-soft zk-chrome zk-muted">
                    <tr>
                      <th className="px-3 py-2">Time</th>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2">Path</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y zk-border-soft">
                    {data.logs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center zk-muted">
                          No API requests recorded yet. Try running a probe or sending a chat message.
                        </td>
                      </tr>
                    ) : (
                      data.logs.map((entry) => (
                        <tr key={entry.id}>
                          <td className="px-3 py-1.5 whitespace-nowrap zk-muted">
                            {new Date(entry.at).toLocaleTimeString()}
                          </td>
                          <td className="px-3 py-1.5 font-semibold zk-accent-text">{entry.method}</td>
                          <td className="px-3 py-1.5 truncate max-w-[260px]">{entry.path}</td>
                          <td className={`px-3 py-1.5 font-semibold ${entry.status >= 400 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                            {entry.status}
                          </td>
                          <td className="px-3 py-1.5 text-right">{entry.latencyMs} ms</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'security' && data && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {[
                  { label: 'GEMINI_API_KEY (Cloud Escalation)', ok: data.security.geminiApiKeyConfigured, note: data.security.geminiApiKeyConfigured ? 'Configured server-side' : 'Not set (Local Sovereign works 100%)' },
                  { label: 'ZINK_CORE_API_KEY (External REST Guard)', ok: data.security.zinkCoreApiKeyConfigured, note: data.security.zinkCoreApiKeyConfigured ? 'Protected (timingSafeEqual)' : 'Optional — open for local dev' },
                  { label: 'ZINK_ADMIN_TOKEN (Admin Console Lock)', ok: data.security.adminTokenConfigured, note: data.security.adminTokenConfigured ? 'Token required' : 'Optional — set in prod env' },
                  { label: 'SSRF URL Import Shield', ok: data.security.ssrfShieldEnabled, note: 'Blocks private/loopback/metadata IPs' },
                  { label: 'Prompt-Injection Isolation', ok: data.security.promptInjectionShieldEnabled, note: 'Sources fenced as untrusted data' },
                  { label: 'Safe Math Parser (Zero eval)', ok: data.security.safeMathParserEnabled, note: 'Pure recursive-descent evaluator' },
                ].map((item) => (
                  <div key={item.label} className="flex items-start gap-2.5 rounded-xl border zk-border zk-card p-3">
                    {item.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold">{item.label}</div>
                      <div className="text-[11px] zk-muted">{item.note}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border zk-border zk-card p-4 space-y-2.5">
                <div className="text-xs font-semibold">Live Endpoint Probes</div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => runProbe('health', '/api/health', 'GET')}
                    className="rounded-lg border zk-border zk-paper px-3 py-1.5 zk-hover"
                  >
                    GET /api/health
                  </button>
                  <button
                    type="button"
                    onClick={() => runProbe('info', '/api/v1/zink-core/info', 'GET')}
                    className="rounded-lg border zk-border zk-paper px-3 py-1.5 zk-hover"
                  >
                    GET /v1/zink-core/info
                  </button>
                  <button
                    type="button"
                    onClick={() => runProbe('math', '/api/v1/zink-core/math', 'POST', { expression: '2^10 + sqrt(144)' })}
                    className="rounded-lg border zk-border zk-paper px-3 py-1.5 zk-hover"
                  >
                    POST /v1/zink-core/math
                  </button>
                  <button
                    type="button"
                    onClick={() => runProbe('classify', '/api/v1/zink-core/classify', 'POST', { text: 'Explain entropy simply' })}
                    className="rounded-lg border zk-border zk-paper px-3 py-1.5 zk-hover"
                  >
                    POST /v1/zink-core/classify
                  </button>
                </div>
                <pre className="max-h-56 overflow-auto rounded-lg border zk-border zk-paper p-3 font-mono text-[11px]">
                  {probeOut || '// Click any probe above to verify live backend response.'}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

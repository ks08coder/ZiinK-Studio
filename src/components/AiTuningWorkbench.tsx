import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  GitCompare,
  Layers,
  Play,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_CHECKPOINT_MANIFESTS,
  DEFAULT_INCUMBENT_POLICY,
  DEFAULT_MODEL_POOL,
  FROZEN_REPLAY_FIXTURES,
  computePolicyChecksum,
  createCandidatePolicy,
  defaultZinkCoreAi,
  diffPolicies,
  runPolicyReplayDiff,
  simulateCascadeFallback,
  type CheckpointManifest,
  type ModelTierConfig,
  type PolicyVersion,
  type TraceRecord,
} from '@zink/core-ai';
import {
  buildExpanded1mManifestSummary,
  buildExpanded500kManifestSummary,
} from '../engine/zinkCoreV2/pipeline50k';
import { triggerFileDownload } from '../services/storage';

interface AiTuningWorkbenchProps {
  onStatus?: (msg: string) => void;
}

type SubTab = 'policy' | 'cascade' | 'corpus' | 'traces';

function realityBadge(label: CheckpointManifest['executionReality']) {
  if (label === 'local_runner') {
    return {
      text: 'Local / Runner',
      cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (label === 'queued_export_only') {
    return {
      text: 'Queued / Export-Only',
      cls: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
    };
  }
  return {
    text: 'External GPU Required',
    cls: 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  };
}

export const AiTuningWorkbench: React.FC<AiTuningWorkbenchProps> = ({ onStatus }) => {
  const [subTab, setSubTab] = useState<SubTab>('policy');

  // 1. Policy & Constitution state
  const [incumbent, setIncumbent] = useState<PolicyVersion>(() => defaultZinkCoreAi.activePolicy || DEFAULT_INCUMBENT_POLICY);
  const [previousPolicy, setPreviousPolicy] = useState<PolicyVersion | null>(null);
  const [draftLabel, setDraftLabel] = useState('Candidate v2.1 Anti-Loop');
  const [draftPrinciples, setDraftPrinciples] = useState(() => incumbent.principles.join('\n'));
  const [draftAbstention, setDraftAbstention] = useState(incumbent.abstentionThreshold);
  const [draftPenalty, setDraftPenalty] = useState(incumbent.repetitionPenalty);
  const [draftMinD2, setDraftMinD2] = useState(incumbent.minDistinct2);
  const [draftMinD3, setDraftMinD3] = useState(incumbent.minDistinct3);
  const [draftGates, setDraftGates] = useState(() => ({ ...incumbent.modeGates }));

  const candidatePolicy = useMemo(
    () =>
      createCandidatePolicy(
        incumbent,
        {
          label: draftLabel.trim() || 'Candidate Policy',
          principles: draftPrinciples
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean),
          abstentionThreshold: draftAbstention,
          repetitionPenalty: draftPenalty,
          minDistinct2: draftMinD2,
          minDistinct3: draftMinD3,
          modeGates: draftGates,
        },
        'dev_operator'
      ),
    [incumbent, draftLabel, draftPrinciples, draftAbstention, draftPenalty, draftMinD2, draftMinD3, draftGates]
  );

  const policyDiffs = useMemo(() => diffPolicies(incumbent, candidatePolicy), [incumbent, candidatePolicy]);
  const incumbentChecksum = useMemo(() => computePolicyChecksum(incumbent), [incumbent]);
  const candidateChecksum = useMemo(() => computePolicyChecksum(candidatePolicy), [candidatePolicy]);

  // 2. Model Pool & Cascade Simulator state
  const [pool, setPool] = useState<ModelTierConfig[]>(() => DEFAULT_MODEL_POOL.map((m) => ({ ...m })));
  const [startTier, setStartTier] = useState<ModelTierConfig['tier']>('reasoning');
  const [failedTiers, setFailedTiers] = useState<Array<ModelTierConfig['tier']>>(['reasoning', 'balanced']);

  const cascadeResult = useMemo(
    () => simulateCascadeFallback(pool, startTier, failedTiers),
    [pool, startTier, failedTiers]
  );

  // 3. Corpus & Training Lab state
  const [manifestBusy, setManifestBusy] = useState<'500k' | '1m' | null>(null);
  const [generatedManifests, setGeneratedManifests] = useState<
    Array<{
      label: string;
      targetCount: number;
      chunkCount: number;
      groupLeakageCount: number;
      manifestChecksum: string;
      fullFitExecuted: boolean;
      note: string;
      generatedAt: string;
    }>
  >([]);

  // 4. Trace Inspector & Replay Diff state
  const [traceTick, setTraceTick] = useState(0);
  const replayRows = useMemo(
    () => runPolicyReplayDiff(incumbent, candidatePolicy, FROZEN_REPLAY_FIXTURES),
    [incumbent, candidatePolicy]
  );
  const liveTraces: TraceRecord[] = useMemo(() => defaultZinkCoreAi.getTraces(40), [traceTick, incumbent]);

  const handlePromotePolicy = () => {
    setPreviousPolicy(incumbent);
    setIncumbent(candidatePolicy);
    defaultZinkCoreAi.activePolicy = candidatePolicy;
    onStatus?.(`Promoted ${candidatePolicy.versionId} (${computePolicyChecksum(candidatePolicy)}) to active session.`);
  };

  const handleRollbackPolicy = () => {
    if (!previousPolicy) return;
    setIncumbent(previousPolicy);
    defaultZinkCoreAi.activePolicy = previousPolicy;
    setDraftLabel(previousPolicy.label);
    setDraftPrinciples(previousPolicy.principles.join('\n'));
    setDraftAbstention(previousPolicy.abstentionThreshold);
    setDraftPenalty(previousPolicy.repetitionPenalty);
    setDraftMinD2(previousPolicy.minDistinct2);
    setDraftMinD3(previousPolicy.minDistinct3);
    setDraftGates({ ...previousPolicy.modeGates });
    setPreviousPolicy(null);
    onStatus?.(`Rolled back active policy to ${previousPolicy.versionId}.`);
  };

  const toggleTierEnabled = (tier: ModelTierConfig['tier']) => {
    if (tier === 'local') return; // solo-free invariant: local tier cannot be disabled
    setPool((prev) => prev.map((m) => (m.tier === tier ? { ...m, enabled: !m.enabled } : m)));
  };

  const toggleFailedTier = (tier: ModelTierConfig['tier']) => {
    setFailedTiers((prev) => (prev.includes(tier) ? prev.filter((t) => t !== tier) : [...prev, tier]));
  };

  const handleRunManifest = (size: '500k' | '1m') => {
    setManifestBusy(size);
    setTimeout(() => {
      try {
        const res = size === '500k' ? buildExpanded500kManifestSummary() : buildExpanded1mManifestSummary();
        setGeneratedManifests((prev) => [
          {
            label: size === '500k' ? '500k Streaming Manifest' : '1M Streaming Manifest',
            targetCount: res.targetCount,
            chunkCount: res.chunkCount,
            groupLeakageCount: res.splitSummary.groupLeakageCount,
            manifestChecksum: res.manifestChecksum,
            fullFitExecuted: res.fullFitExecuted,
            note: res.note,
            generatedAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        onStatus?.(
          `Verified ${res.targetCount.toLocaleString()} manifest (${res.manifestChecksum}, leakage=${res.splitSummary.groupLeakageCount}, fullFitExecuted=false).`
        );
      } finally {
        setManifestBusy(null);
      }
    }, 30);
  };

  const handleExportTraces = () => {
    triggerFileDownload(
      `zink-core-ai-traces-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ policy: incumbent.versionId, checksum: incumbentChecksum, traces: liveTraces }, null, 2),
      'application/json'
    );
    onStatus?.(`Exported ${liveTraces.length} redacted trace(s) to JSON.`);
  };

  const subTabs: Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'policy', label: 'Policy & Constitution', icon: Sliders },
    { id: 'cascade', label: 'Model Pool & Cascade', icon: Layers },
    { id: 'corpus', label: 'Corpus & Training Lab', icon: Cpu },
    { id: 'traces', label: 'Trace Inspector & Replay Diff', icon: GitCompare },
  ];

  return (
    <div className="space-y-4">
      {/* Header banner */}
      <div className="rounded-2xl border zk-border zk-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-display font-bold text-sm">
            <ShieldCheck className="w-4 h-4 text-[var(--zk-accent)]" />
            <span>@zink/core-ai Tuning Lab</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border zk-border zk-muted">
              {incumbentChecksum}
            </span>
          </div>
          <p className="text-xs zk-muted mt-1">
            Session-scoped policy tuning, anti-repetition controls, cascade fallback chaos drills, manifest checks, and redacted trace replay.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {previousPolicy && (
            <button
              type="button"
              onClick={handleRollbackPolicy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Rollback
            </button>
          )}
          <button
            type="button"
            onClick={() => setTraceTick((t) => t + 1)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border zk-border zk-paper text-xs font-medium hover:border-[var(--zk-accent)]"
          >
            <Activity className="w-3.5 h-3.5" />
            Traces ({liveTraces.length})
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto thin-scroll pb-1">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors ${
              subTab === t.id
                ? 'border-[var(--zk-accent)] bg-[var(--zk-accent-soft)] zk-accent-text'
                : 'zk-border zk-paper zk-muted hover:text-current'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: Policy & Constitution */}
      {subTab === 'policy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border zk-border zk-card p-5 space-y-4">
            <div className="font-display font-bold text-sm">Draft Candidate Policy</div>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium zk-muted">Policy Label</span>
              <input
                type="text"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                className="w-full rounded-xl border zk-border zk-paper px-3 py-1.5 text-xs outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium zk-muted">Constitution Principles (one per line)</span>
              <textarea
                rows={5}
                value={draftPrinciples}
                onChange={(e) => setDraftPrinciples(e.target.value)}
                className="w-full rounded-xl border zk-border zk-paper px-3 py-2 text-xs font-mono outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <div className="flex justify-between">
                  <span className="zk-muted">Repetition Penalty</span>
                  <span className="font-mono font-semibold">{draftPenalty.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1.05}
                  max={1.2}
                  step={0.01}
                  value={draftPenalty}
                  onChange={(e) => setDraftPenalty(Number(e.target.value))}
                  className="w-full"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span className="zk-muted">Abstention Threshold</span>
                  <span className="font-mono font-semibold">{draftAbstention.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.01}
                  value={draftAbstention}
                  onChange={(e) => setDraftAbstention(Number(e.target.value))}
                  className="w-full"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span className="zk-muted">Min Distinct-2</span>
                  <span className="font-mono font-semibold">{draftMinD2.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={0.95}
                  step={0.05}
                  value={draftMinD2}
                  onChange={(e) => setDraftMinD2(Number(e.target.value))}
                  className="w-full"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between">
                  <span className="zk-muted">Min Distinct-3</span>
                  <span className="font-mono font-semibold">{draftMinD3.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={0.95}
                  step={0.05}
                  value={draftMinD3}
                  onChange={(e) => setDraftMinD3(Number(e.target.value))}
                  className="w-full"
                />
              </label>
            </div>

            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-medium zk-muted">Mode Gates</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {(
                  [
                    ['blockInterrogativeContinue', 'Block interrogatives on Continue'],
                    ['strictSourcesDefault', 'Strict sources default'],
                    ['fenceUntrustedSources', 'Fence untrusted sources'],
                    ['allowCloudEscalation', 'Allow cloud escalation'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center gap-2 rounded-xl border zk-border zk-paper px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftGates[k]}
                      onChange={(e) => setDraftGates((prev) => ({ ...prev, [k]: e.target.checked }))}
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handlePromotePolicy}
                disabled={policyDiffs.length === 0}
                className="px-4 py-2 rounded-xl zk-accent-btn text-xs font-semibold disabled:opacity-50"
              >
                Promote to Session
              </button>
              <button
                type="button"
                onClick={() => setSubTab('traces')}
                className="px-3 py-2 rounded-xl border zk-border zk-paper text-xs font-medium hover:border-[var(--zk-accent)]"
              >
                Preview Replay Diff
              </button>
            </div>
          </div>

          <div className="rounded-2xl border zk-border zk-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display font-bold text-sm">Checksums & Policy Diff</div>
              <span className="text-[11px] zk-muted">{policyDiffs.length} change(s)</span>
            </div>

            <div className="grid grid-cols-1 gap-2 text-[11px] font-mono">
              <div className="rounded-xl border zk-border zk-paper p-3">
                <div className="zk-muted mb-0.5">Incumbent ({incumbent.versionId})</div>
                <div className="font-semibold">{incumbentChecksum}</div>
              </div>
              <div className="rounded-xl border zk-border zk-paper p-3">
                <div className="zk-muted mb-0.5">Candidate ({candidatePolicy.versionId})</div>
                <div className="font-semibold zk-accent-text">{candidateChecksum}</div>
              </div>
            </div>

            {policyDiffs.length === 0 ? (
              <div className="rounded-xl border zk-border zk-paper p-4 text-xs zk-muted flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                Candidate matches active incumbent policy. Adjust controls on the left to stage a diff.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border zk-border">
                <table className="w-full text-left text-[11px]">
                  <thead className="zk-paper border-b zk-border zk-muted">
                    <tr>
                      <th className="px-3 py-2">Field</th>
                      <th className="px-3 py-2">Incumbent</th>
                      <th className="px-3 py-2">Candidate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--zk-border)] font-mono">
                    {policyDiffs.map((d) => (
                      <tr key={d.field}>
                        <td className="px-3 py-2 font-semibold">{d.field}</td>
                        <td className="px-3 py-2 zk-muted max-w-[160px] truncate" title={d.incumbent}>
                          {d.incumbent}
                        </td>
                        <td className="px-3 py-2 zk-accent-text max-w-[160px] truncate" title={d.candidate}>
                          {d.candidate}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[11px] font-medium zk-muted">Target Quality Bands (Budget Guardrails)</div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                {incumbent.qualityBands.map((b) => (
                  <div key={b.stage} className="rounded-xl border zk-border zk-paper px-3 py-2 flex justify-between">
                    <span className="font-semibold capitalize">{b.stage}</span>
                    <span className="font-mono zk-muted">
                      ≥{b.minScore.toFixed(2)} · {b.maxLatencyMs}ms
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Model Pool & Cascade Matrix */}
      {subTab === 'cascade' && (
        <div className="space-y-4">
          <div className="rounded-2xl border zk-border zk-card p-5 space-y-3 overflow-x-auto">
            <div className="font-display font-bold text-sm">Model Pool & Tier Matrix</div>
            <p className="text-xs zk-muted">
              All regular usage routes through <code className="font-mono">local</code> (offline, free). Cloud tiers are opt-in and always fall back cleanly.
            </p>
            <table className="w-full text-left text-xs">
              <thead className="border-b zk-border zk-muted text-[11px]">
                <tr>
                  <th className="py-2 pr-3">Tier</th>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Timeout</th>
                  <th className="py-2 pr-3">Max Tokens</th>
                  <th className="py-2 pr-3">Rel. Cost / 1k</th>
                  <th className="py-2 pr-3">Fallback</th>
                  <th className="py-2">Enabled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--zk-border)]">
                {pool.map((m) => (
                  <tr key={m.tier}>
                    <td className="py-2.5 pr-3 font-mono font-semibold">{m.tier}</td>
                    <td className="py-2.5 pr-3 zk-muted">{m.provider}</td>
                    <td className="py-2.5 pr-3 font-mono">{m.timeoutMs}ms</td>
                    <td className="py-2.5 pr-3 font-mono">{m.maxTokens}</td>
                    <td className="py-2.5 pr-3 font-mono">{m.costPer1kTokensPaise}p</td>
                    <td className="py-2.5 pr-3 font-mono zk-muted">{m.fallbackTier || '—'}</td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        disabled={m.tier === 'local'}
                        onClick={() => toggleTierEnabled(m.tier)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                          m.enabled
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'zk-border zk-paper zk-muted'
                        } disabled:opacity-60`}
                      >
                        {m.enabled ? 'On' : 'Off'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border zk-border zk-card p-5 space-y-3">
            <div className="font-display font-bold text-sm">Cascade Chaos Drill Simulator</div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2">
                <span className="zk-muted">Start tier:</span>
                <select
                  value={startTier}
                  onChange={(e) => setStartTier(e.target.value as ModelTierConfig['tier'])}
                  className="rounded-lg border zk-border zk-paper px-2.5 py-1.5 font-mono"
                >
                  {pool.map((m) => (
                    <option key={m.tier} value={m.tier}>
                      {m.tier}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="zk-muted mr-1">Simulate failures:</span>
                {pool.map((m) => (
                  <button
                    key={m.tier}
                    type="button"
                    onClick={() => toggleFailedTier(m.tier)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono ${
                      failedTiers.includes(m.tier)
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : 'zk-border zk-paper zk-muted'
                    }`}
                  >
                    {failedTiers.includes(m.tier) ? `✕ ${m.tier}` : m.tier}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border zk-border zk-paper p-3.5 text-xs flex flex-wrap items-center gap-2">
              <span className="zk-muted">Cascade hops:</span>
              <span className="font-mono font-semibold">{cascadeResult.hops.join(' → ')}</span>
              <span className="mx-1 zk-muted">·</span>
              <span className="zk-muted">Resolved tier:</span>
              <span className="font-mono font-bold zk-accent-text">{cascadeResult.resolvedTier}</span>
              {cascadeResult.exhausted && (
                <span className="text-[11px] px-2 py-0.5 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300">
                  All higher tiers exhausted — defaulted to local
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Corpus & Training Lab */}
      {subTab === 'corpus' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Execution Reality Guarantee:</strong> Queued or export-only 500k/1M manifests are never labeled as “Trained”. Only the 20,251-sample baseline has <code className="font-mono">fullFitExecuted: true</code>.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {DEFAULT_CHECKPOINT_MANIFESTS.map((ckpt) => {
              const badge = realityBadge(ckpt.executionReality);
              return (
                <div key={ckpt.versionId} className="rounded-2xl border zk-border zk-card p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-mono text-xs font-bold break-all">{ckpt.versionId}</div>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${badge.cls}`}>
                      {badge.text}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono zk-muted space-y-1">
                    <div>Samples: {ckpt.sampleCount.toLocaleString()}</div>
                    <div>Group Leakage: {ckpt.groupLeakageCount}</div>
                    <div>fullFitExecuted: {String(ckpt.fullFitExecuted)}</div>
                    <div className="truncate" title={ckpt.checksum}>Checksum: {ckpt.checksum}</div>
                  </div>
                  <p className="text-[11px] zk-muted leading-relaxed">{ckpt.notes}</p>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border zk-border zk-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display font-bold text-sm">Verify Streaming Manifest Summaries</div>
                <p className="text-xs zk-muted">
                  Computes deterministic bounded-memory split & dedup manifests proving <code className="font-mono">groupLeakageCount === 0</code> (no full weight fit executed).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={manifestBusy !== null}
                  onClick={() => handleRunManifest('500k')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl zk-accent-btn text-xs font-semibold disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {manifestBusy === '500k' ? 'Verifying…' : 'Verify 500k Manifest'}
                </button>
                <button
                  type="button"
                  disabled={manifestBusy !== null}
                  onClick={() => handleRunManifest('1m')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border zk-border zk-paper text-xs font-semibold hover:border-[var(--zk-accent)] disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {manifestBusy === '1m' ? 'Verifying…' : 'Verify 1M Manifest'}
                </button>
              </div>
            </div>

            {generatedManifests.length > 0 && (
              <div className="space-y-2 pt-1">
                {generatedManifests.map((m) => (
                  <div key={`${m.manifestChecksum}-${m.generatedAt}`} className="rounded-xl border zk-border zk-paper p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{m.label}</span>
                      <span className="font-mono text-[11px] zk-muted">
                        {m.targetCount.toLocaleString()} samples · {m.chunkCount} chunks · leakage={m.groupLeakageCount} · fullFitExecuted={String(m.fullFitExecuted)}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] zk-accent-text break-all">{m.manifestChecksum}</div>
                    <div className="text-[11px] zk-muted">{m.note}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Trace Inspector & Replay Diff */}
      {subTab === 'traces' && (
        <div className="space-y-4">
          <div className="rounded-2xl border zk-border zk-card p-5 space-y-3 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-display font-bold text-sm">Frozen Replay Diff (Incumbent vs. Candidate)</div>
                <p className="text-xs zk-muted">
                  6 deterministic anti-echo / anti-loop / interrogative / code / SQL / checklist fixtures.
                </p>
              </div>
              <span className="text-[11px] font-mono zk-muted">
                {replayRows.filter((r) => r.changed).length}/{replayRows.length} fixture(s) changed
              </span>
            </div>

            <table className="w-full text-left text-[11px]">
              <thead className="border-b zk-border zk-muted">
                <tr>
                  <th className="py-2 pr-3">Fixture</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">Echo/Repeat</th>
                  <th className="py-2 pr-3">Incumbent Output</th>
                  <th className="py-2">Candidate Output</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--zk-border)]">
                {replayRows.map((row) => (
                  <tr key={row.fixtureId} className={row.changed ? 'bg-[var(--zk-accent-soft)]/30' : ''}>
                    <td className="py-2.5 pr-3 font-semibold whitespace-nowrap">{row.label}</td>
                    <td className="py-2.5 pr-3 font-mono whitespace-nowrap">
                      {row.incumbentSource === row.candidateSource
                        ? row.candidateSource
                        : `${row.incumbentSource} → ${row.candidateSource}`}
                    </td>
                    <td className="py-2.5 pr-3 font-mono zk-muted whitespace-nowrap">
                      {row.candidateEchoFiltered}e / {row.candidateRepeatBlocked}r
                    </td>
                    <td className="py-2.5 pr-3 zk-muted max-w-[220px] truncate" title={row.incumbentOutput}>
                      {row.incumbentOutput || '—'}
                    </td>
                    <td className="py-2.5 max-w-[220px] truncate" title={row.candidateOutput}>
                      {row.candidateOutput || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border zk-border zk-card p-5 space-y-3 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-display font-bold text-sm">Live Redacted Trace Buffer</div>
                <p className="text-xs zk-muted">
                  Redacted in-memory traces from <code className="font-mono">defaultZinkCoreAi</code> (zero secrets, hashed tenant ID).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportTraces}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border zk-border zk-paper text-xs font-medium hover:border-[var(--zk-accent)]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    defaultZinkCoreAi.clearTraces();
                    setTraceTick((t) => t + 1);
                    onStatus?.('Cleared live trace buffer.');
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border zk-border zk-paper text-xs font-medium hover:border-rose-500/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>
            </div>

            {liveTraces.length === 0 ? (
              <div className="rounded-xl border zk-border zk-paper p-4 text-xs zk-muted">
                No traces recorded yet. Run AI Continue or Ask in a note to inspect live routing telemetry here.
              </div>
            ) : (
              <table className="w-full text-left text-[11px] font-mono">
                <thead className="border-b zk-border zk-muted">
                  <tr>
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Mode</th>
                    <th className="py-2 pr-3">Intent</th>
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3">E/R</th>
                    <th className="py-2 pr-3">D2/D3</th>
                    <th className="py-2 pr-3">Latency</th>
                    <th className="py-2">Preview</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--zk-border)]">
                  {liveTraces.map((tr) => (
                    <tr key={tr.traceId}>
                      <td className="py-2 pr-3">{tr.traceId}</td>
                      <td className="py-2 pr-3">{tr.mode}</td>
                      <td className="py-2 pr-3">{tr.intent}</td>
                      <td className="py-2 pr-3 zk-accent-text">{tr.winnerSource}</td>
                      <td className="py-2 pr-3 zk-muted">{tr.echoFilteredCount}/{tr.repeatBlockedCount}</td>
                      <td className="py-2 pr-3 zk-muted">{tr.distinct2.toFixed(2)}/{tr.distinct3.toFixed(2)}</td>
                      <td className="py-2 pr-3">{tr.latencyMs}ms</td>
                      <td className="py-2 max-w-[240px] truncate" title={`${tr.inputPreview} -> ${tr.outputPreview}`}>
                        {tr.inputPreview} → {tr.outputPreview}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

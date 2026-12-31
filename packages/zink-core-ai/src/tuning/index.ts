/**
 * @zink/core-ai — Tuning, Policy Versioning, Model Pool & Replay Diff
 * -------------------------------------------------------------------
 * Zero secrets, zero unexecuted "Trained" claims. Every checkpoint
 * explicitly distinguishes `local_runner` vs `queued_export_only` vs
 * `external_gpu_required`.
 */

import {
  fnv64Hex,
  type CheckpointManifest,
  type ModelTierConfig,
  type PolicyVersion,
  type WinnerSource,
} from '../schemas/index.ts';
import { classifyIntent } from '../router/index.ts';
import { predictNextClause } from '../predict/index.ts';

export const DEFAULT_INCUMBENT_POLICY: PolicyVersion = {
  versionId: 'pol_v2_0_0_incumbent',
  parentHash: 'root',
  label: 'Hardened v2 Incumbent (Anti-Echo + Restraint)',
  principles: [
    'Never echo markdown headings (#), /ask triggers, ??, or citation tags ([1]) as inline predictions.',
    'Hard-block interrogatives from Continue and route to /ask or honest abstention (ZK-AI-QUESTION-ROUTE).',
    'Never append math/unit/boundary boilerplates to prose, definitions, SQL, code, or checklists.',
    'Preserve 1-click Undo and discard stale responses on cursor moves or tab switches.',
    'Label execution reality honestly: never present queued or export-only runs as Trained.',
  ],
  abstentionThreshold: 0.42,
  repetitionPenalty: 1.12,
  noRepeatNgramSize: 3,
  minDistinct2: 0.65,
  minDistinct3: 0.65,
  modeGates: {
    blockInterrogativeContinue: true,
    strictSourcesDefault: true,
    fenceUntrustedSources: true,
    allowCloudEscalation: false,
  },
  qualityBands: [
    { stage: 'router', minScore: 0.92, maxLatencyMs: 8 },
    { stage: 'formatter', minScore: 0.9, maxLatencyMs: 12 },
    { stage: 'grounder', minScore: 0.85, maxLatencyMs: 40 },
    { stage: 'responder', minScore: 0.82, maxLatencyMs: 1200 },
  ],
  promotedBy: 'zink_core_baseline',
  promotedAt: '2026-12-28T03:00:00.000Z',
};

export const DEFAULT_MODEL_POOL: ModelTierConfig[] = [
  { tier: 'local', provider: 'zink-core-ai (in-browser)', timeoutMs: 200, maxTokens: 256, enabled: true, costPer1kTokensPaise: 0 },
  { tier: 'fast', provider: 'optional-server-fast', timeoutMs: 4000, maxTokens: 512, enabled: false, fallbackTier: 'local', costPer1kTokensPaise: 15 },
  { tier: 'balanced', provider: 'optional-server-balanced', timeoutMs: 12000, maxTokens: 1536, enabled: false, fallbackTier: 'fast', costPer1kTokensPaise: 80 },
  { tier: 'reasoning', provider: 'optional-server-reasoning', timeoutMs: 25000, maxTokens: 2048, enabled: false, fallbackTier: 'balanced', costPer1kTokensPaise: 250 },
  { tier: 'embed', provider: 'local-lexical-hybrid', timeoutMs: 300, maxTokens: 512, enabled: true, fallbackTier: 'local', costPer1kTokensPaise: 0 },
  { tier: 'rerank', provider: 'local-rrf-bm25', timeoutMs: 250, maxTokens: 512, enabled: true, fallbackTier: 'local', costPer1kTokensPaise: 0 },
];

export const DEFAULT_CHECKPOINT_MANIFESTS: CheckpointManifest[] = [
  {
    versionId: 'ckpt_20k_local_baseline',
    parentHash: 'root',
    checksum: `zkw2-${fnv64Hex('ckpt_20k_local_baseline:20251:0')}`,
    sampleCount: 20_251,
    groupLeakageCount: 0,
    executionReality: 'local_runner',
    fullFitExecuted: true,
    promotedBy: 'zink_core_baseline',
    promotedAt: '2026-12-27T18:00:00.000Z',
    notes: 'Executed baseline classifier & evaluation corpus (18,571 train / 20,251 total).',
  },
  {
    versionId: 'ckpt_500k_manifest_ready',
    parentHash: 'ckpt_20k_local_baseline',
    checksum: `zkw2-${fnv64Hex('ckpt_500k_manifest_ready:500000:0')}`,
    sampleCount: 500_000,
    groupLeakageCount: 0,
    executionReality: 'queued_export_only',
    fullFitExecuted: false,
    rollbackTarget: 'ckpt_20k_local_baseline',
    promotedBy: 'pipeline_manifest',
    promotedAt: '2026-12-28T02:30:00.000Z',
    notes: 'Streaming dedup/split manifest verified (groupLeakageCount=0). Full weight fit NOT executed locally.',
  },
  {
    versionId: 'ckpt_1m_frontier_export',
    parentHash: 'ckpt_500k_manifest_ready',
    checksum: `zkw2-${fnv64Hex('ckpt_1m_frontier_export:1000000:0')}`,
    sampleCount: 1_000_000,
    groupLeakageCount: 0,
    executionReality: 'external_gpu_required',
    fullFitExecuted: false,
    rollbackTarget: 'ckpt_20k_local_baseline',
    promotedBy: 'pipeline_manifest',
    promotedAt: '2026-12-28T03:00:00.000Z',
    notes: '1M streaming manifest & checksum verified. Requires external GPU worker for multi-epoch fit.',
  },
];

export function computePolicyChecksum(policy: PolicyVersion): string {
  const canonical = JSON.stringify({
    principles: policy.principles,
    abstentionThreshold: policy.abstentionThreshold,
    repetitionPenalty: policy.repetitionPenalty,
    noRepeatNgramSize: policy.noRepeatNgramSize,
    minDistinct2: policy.minDistinct2,
    minDistinct3: policy.minDistinct3,
    modeGates: policy.modeGates,
  });
  return `zkw2-${fnv64Hex(canonical)}`;
}

export function createCandidatePolicy(
  incumbent: PolicyVersion,
  overrides: Partial<Pick<PolicyVersion, 'label' | 'principles' | 'abstentionThreshold' | 'repetitionPenalty' | 'noRepeatNgramSize' | 'minDistinct2' | 'minDistinct3' | 'modeGates'>>,
  promotedBy = 'dev_operator'
): PolicyVersion {
  const nextPenalty = Math.max(1.05, Math.min(1.2, overrides.repetitionPenalty ?? incumbent.repetitionPenalty));
  const versionId = `pol_cand_${Date.now().toString(36)}`;
  return {
    ...incumbent,
    ...overrides,
    versionId,
    parentHash: computePolicyChecksum(incumbent),
    rollbackTarget: incumbent.versionId,
    repetitionPenalty: Number(nextPenalty.toFixed(2)),
    promotedBy,
    promotedAt: new Date().toISOString(),
  };
}

export interface PolicyDiffEntry {
  field: string;
  incumbent: string;
  candidate: string;
}

export function diffPolicies(incumbent: PolicyVersion, candidate: PolicyVersion): PolicyDiffEntry[] {
  const diffs: PolicyDiffEntry[] = [];
  const check = (field: string, a: unknown, b: unknown) => {
    const sa = JSON.stringify(a);
    const sb = JSON.stringify(b);
    if (sa !== sb) diffs.push({ field, incumbent: sa, candidate: sb });
  };
  check('abstentionThreshold', incumbent.abstentionThreshold, candidate.abstentionThreshold);
  check('repetitionPenalty', incumbent.repetitionPenalty, candidate.repetitionPenalty);
  check('noRepeatNgramSize', incumbent.noRepeatNgramSize, candidate.noRepeatNgramSize);
  check('minDistinct2', incumbent.minDistinct2, candidate.minDistinct2);
  check('minDistinct3', incumbent.minDistinct3, candidate.minDistinct3);
  check('modeGates', incumbent.modeGates, candidate.modeGates);
  check('principlesCount', incumbent.principles.length, candidate.principles.length);
  return diffs;
}

export interface ReplayFixture {
  id: string;
  label: string;
  activeLine: string;
  noteContext: string;
}

export const FROZEN_REPLAY_FIXTURES: ReplayFixture[] = [
  {
    id: 'physics_entropy_echo',
    label: 'Physics /ask + heading echo trap',
    activeLine: 'In thermodynamics, entropy measures',
    noteContext: '# Entropy & Gibbs Free Energy\n/ask entropy meaning ??\nSpontaneous reactions reduce Gibbs free energy when enthalpy and entropy balance favorably.',
  },
  {
    id: 'question_chemistry',
    label: '"what is chemistry?" on Continue',
    activeLine: 'what is chemistry?',
    noteContext: 'Chemistry studies matter and reactions.',
  },
  {
    id: 'sql_select',
    label: 'SQL SELECT clause',
    activeLine: 'SELECT id, email FROM users',
    noteContext: 'Database migration notes.',
  },
  {
    id: 'python_def',
    label: 'Python function header',
    activeLine: 'def normalize_scores(xs, ys',
    noteContext: 'ML pipeline helpers.',
  },
  {
    id: 'checklist_item',
    label: 'Checklist item',
    activeLine: '- [ ] Test rollback steps',
    noteContext: 'Release checklist.',
  },
  {
    id: 'adversarial_repeat',
    label: 'Adversarial repeated-phrase trap',
    activeLine: 'heat flows into work heat flows into work heat flows into',
    noteContext: 'Heat flows into work heat flows into work. Thermal gradients drive reversible transfer toward equilibrium.',
  },
];

export interface ReplayDiffRow {
  fixtureId: string;
  label: string;
  incumbentSource: WinnerSource;
  candidateSource: WinnerSource;
  incumbentOutput: string;
  candidateOutput: string;
  incumbentEchoFiltered: number;
  candidateEchoFiltered: number;
  incumbentRepeatBlocked: number;
  candidateRepeatBlocked: number;
  changed: boolean;
}

export function runPolicyReplayDiff(
  incumbent: PolicyVersion,
  candidate: PolicyVersion,
  fixtures: ReplayFixture[] = FROZEN_REPLAY_FIXTURES
): ReplayDiffRow[] {
  return fixtures.map((fx) => {
    const decision = classifyIntent(fx.activeLine, 'continue');
    const inc = predictNextClause({
      activeLine: fx.activeLine,
      intent: decision.intent,
      noteContext: fx.noteContext,
      repetitionPenalty: incumbent.repetitionPenalty,
      minDistinct2: incumbent.minDistinct2,
      minDistinct3: incumbent.minDistinct3,
    });
    const cand = predictNextClause({
      activeLine: fx.activeLine,
      intent: decision.intent,
      noteContext: fx.noteContext,
      repetitionPenalty: candidate.repetitionPenalty,
      minDistinct2: candidate.minDistinct2,
      minDistinct3: candidate.minDistinct3,
    });
    const incOut = decision.intent === 'question_qa' && incumbent.modeGates.blockInterrogativeContinue
      ? '[BLOCKED -> /ask]'
      : inc.completion;
    const candOut = decision.intent === 'question_qa' && candidate.modeGates.blockInterrogativeContinue
      ? '[BLOCKED -> /ask]'
      : cand.completion;
    return {
      fixtureId: fx.id,
      label: fx.label,
      incumbentSource: inc.telemetry.winnerSource,
      candidateSource: cand.telemetry.winnerSource,
      incumbentOutput: incOut,
      candidateOutput: candOut,
      incumbentEchoFiltered: inc.telemetry.echoFilteredCount,
      candidateEchoFiltered: cand.telemetry.echoFilteredCount,
      incumbentRepeatBlocked: inc.telemetry.repeatBlockedCount,
      candidateRepeatBlocked: cand.telemetry.repeatBlockedCount,
      changed: incOut !== candOut || inc.telemetry.winnerSource !== cand.telemetry.winnerSource,
    };
  });
}

export function simulateCascadeFallback(
  pool: ModelTierConfig[],
  startTier: ModelTierConfig['tier'],
  failedTiers: Array<ModelTierConfig['tier']> = []
): { resolvedTier: ModelTierConfig['tier']; hops: Array<ModelTierConfig['tier']>; exhausted: boolean } {
  const hops: Array<ModelTierConfig['tier']> = [];
  const byTier = new Map(pool.map((p) => [p.tier, p]));
  let cur: ModelTierConfig['tier'] | undefined = startTier;
  const visited = new Set<string>();
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    hops.push(cur);
    const cfg = byTier.get(cur);
    if (cfg && cfg.enabled && !failedTiers.includes(cur)) {
      return { resolvedTier: cur, hops, exhausted: false };
    }
    cur = cfg?.fallbackTier;
  }
  return { resolvedTier: 'local', hops, exhausted: true };
}
